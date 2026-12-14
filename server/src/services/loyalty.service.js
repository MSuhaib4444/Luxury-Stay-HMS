import mongoose from 'mongoose';
import {
  Booking,
  Branch,
  Charge,
  Folio,
  GuestProfile,
  LoyaltyAccount,
  LoyaltyTier,
  LoyaltyTransaction,
  RoomType,
} from '../models/index.js';
import { audit } from '../utils/audit.js';
import { emitToBranch, emitToUser } from '../sockets/index.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { formatMoney } from '../utils/money.js';
import { buildListQuery } from '../utils/query.js';
import { recalculateFolioTotals } from './billing.service.js';
import { nextSequence } from './sequence.service.js';

export const LOYALTY_EXPIRY_MONTHS = 18;
export const UPGRADE_REQUEST_DEFAULT_POINTS = 750;
export const MIN_BILL_DISCOUNT_POINTS = 100; // 100 pts = 100 minor units ($1.00)

export const DEFAULT_LOYALTY_TIERS = [
  {
    name: 'Silver',
    slug: 'silver',
    minPoints: 0,
    minNights: 0,
    minSpendMinor: 0,
    pointsMultiplier: 1,
    discountPercent: 0,
    lateCheckoutHours: 0,
    upgradePriority: 1,
    sortOrder: 1,
    perks: [
      'Complimentary chilled welcome beverage on arrival',
      'Member-only seasonal privileges and pre-check-in',
      'Earn 10 points per currency unit on room stays',
    ],
    isActive: true,
  },
  {
    name: 'Gold',
    slug: 'gold',
    minPoints: 1000,
    minNights: 5,
    minSpendMinor: 150000,
    pointsMultiplier: 1.25,
    discountPercent: 5,
    lateCheckoutHours: 2,
    upgradePriority: 2,
    sortOrder: 2,
    perks: [
      '5% member stay savings on eligible direct bookings',
      'Complimentary 2-hour late check-out (subject to availability)',
      'Priority room upgrade consideration at check-in',
      '1.25x points multiplier across rooms and dining',
    ],
    isActive: true,
  },
  {
    name: 'Platinum',
    slug: 'platinum',
    minPoints: 3000,
    minNights: 15,
    minSpendMinor: 500000,
    pointsMultiplier: 1.5,
    discountPercent: 10,
    lateCheckoutHours: 4,
    upgradePriority: 3,
    sortOrder: 3,
    perks: [
      '10% member stay savings on direct bookings',
      '4-hour extended late check-out privilege',
      'Highest room upgrade priority upon arrival',
      '1.5x points multiplier and dedicated concierge recognition',
    ],
    isActive: true,
  },
];

export const LOYALTY_EARN_RULES = [
  {
    category: 'Room',
    label: 'Room Accommodations',
    pointsPerCurrencyUnit: 10,
    eligible: true,
    note: '10 base points per currency unit (e.g. $1.00) before tier multiplier',
  },
  {
    category: 'RoomService',
    label: 'In-Room Dining & Room Service',
    pointsPerCurrencyUnit: 5,
    eligible: true,
    note: '5 base points per currency unit after tier multiplier',
  },
  {
    category: 'FoodBeverage',
    label: 'Restaurants & Lounge',
    pointsPerCurrencyUnit: 5,
    eligible: true,
    note: '5 base points per currency unit after tier multiplier',
  },
  {
    category: 'Spa',
    label: 'Spa & Wellness',
    pointsPerCurrencyUnit: 5,
    eligible: true,
    note: '5 base points per currency unit after tier multiplier',
  },
  {
    category: 'Laundry',
    label: 'Laundry & Valet Pressing',
    pointsPerCurrencyUnit: 5,
    eligible: true,
    note: '5 base points per currency unit after tier multiplier',
  },
  {
    category: 'Minibar',
    label: 'Minibar Selections',
    pointsPerCurrencyUnit: 5,
    eligible: true,
    note: '5 base points per currency unit after tier multiplier',
  },
  {
    category: 'Transport',
    label: 'Chauffeur & Transfers',
    pointsPerCurrencyUnit: 5,
    eligible: true,
    note: '5 base points per currency unit after tier multiplier',
  },
  {
    category: 'Tax',
    label: 'Taxes, Fees & Penalties',
    pointsPerCurrencyUnit: 0,
    eligible: false,
    note: 'Government taxes, service charges, discounts, and penalties do not earn points',
  },
];

const EARN_RATE_MAP = new Map(
  LOYALTY_EARN_RULES.map((r) => [r.category, r.eligible ? r.pointsPerCurrencyUnit : 0])
);

function addMonthsUtc(date, months) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

export async function ensureDefaultLoyaltyTiers() {
  const count = await LoyaltyTier.countDocuments();
  if (count === 0) {
    for (const tier of DEFAULT_LOYALTY_TIERS) {
      await LoyaltyTier.findOneAndUpdate(
        { slug: tier.slug },
        { $setOnInsert: tier },
        { upsert: true, new: true }
      );
    }
  }
  return LoyaltyTier.find({ isActive: { $ne: false } })
    .sort({ sortOrder: 1, minPoints: 1 })
    .lean();
}

export function evaluateBestTierForStats(
  tiers,
  { lifetimePoints = 0, qualifiedNights = 0, qualifiedSpendMinor = 0 } = {}
) {
  if (!tiers || tiers.length === 0) return null;
  const sorted = [...tiers].sort((a, b) => (a.minPoints || 0) - (b.minPoints || 0));
  let matched = sorted[0];
  for (const tier of sorted) {
    const meetsPoints = lifetimePoints >= (tier.minPoints || 0);
    const meetsNights = (tier.minNights || 0) > 0 && qualifiedNights >= tier.minNights;
    const meetsSpend = (tier.minSpendMinor || 0) > 0 && qualifiedSpendMinor >= tier.minSpendMinor;
    if (meetsPoints || meetsNights || meetsSpend) {
      matched = tier;
    }
  }
  return matched;
}

export async function ensureLoyaltyAccountForGuest(guestId) {
  if (!guestId) throw new ValidationError('Guest profile identifier is required');
  const tiers = await ensureDefaultLoyaltyTiers();
  const baseTier = tiers[0];

  let account = await LoyaltyAccount.findOne({ guest: guestId }).populate('tier');
  if (account) return { account, tiers };

  const guest = await GuestProfile.findById(guestId).lean();
  if (!guest) throw new NotFoundError('Guest profile not found');

  const initialTier =
    (guest.vipTier &&
      guest.vipTier !== 'None' &&
      tiers.find((t) => t.name.toLowerCase() === String(guest.vipTier).toLowerCase())) ||
    baseTier;

  const accountNumber = await nextSequence('LYL', { padLength: 6 });

  try {
    account = await LoyaltyAccount.create({
      guest: guestId,
      tier: initialTier._id,
      accountNumber,
      pointsBalance: 0,
      lifetimePoints: 0,
      qualifiedNights: 0,
      qualifiedSpendMinor: 0,
      pointsExpiresAt: null,
      lastActivityAt: new Date(),
      tierEvaluatedAt: new Date(),
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    account = await LoyaltyAccount.findOne({ guest: guestId });
  }

  await GuestProfile.updateOne(
    { _id: guestId, loyaltyAccount: { $ne: account._id } },
    { $set: { loyaltyAccount: account._id } }
  );

  account = await LoyaltyAccount.findById(account._id).populate('tier');
  return { account, tiers };
}

export async function resolveGuestTierForQuote({ guestId, loyaltyTierName }) {
  const tierCount = await LoyaltyTier.countDocuments();
  if (tierCount === 0) return null;

  if (guestId) {
    const account = await LoyaltyAccount.findOne({ guest: guestId }).populate('tier').lean();
    if (account?.tier) return account.tier;
  }

  if (loyaltyTierName) {
    const tier = await LoyaltyTier.findOne({
      $or: [
        { slug: String(loyaltyTierName).trim().toLowerCase() },
        { name: new RegExp(`^${String(loyaltyTierName).trim()}$`, 'i') },
      ],
      isActive: { $ne: false },
    }).lean();
    if (tier) return tier;
  }

  return null;
}

export async function getGuestLoyaltyBenefitsMap(guestIds = []) {
  const uniqueIds = [...new Set(guestIds.filter(Boolean).map(String))];
  if (uniqueIds.length === 0) return new Map();

  const accounts = await LoyaltyAccount.find({
    guest: { $in: uniqueIds.map((id) => new mongoose.Types.ObjectId(id)) },
  })
    .populate('tier')
    .lean();

  const map = new Map();
  for (const acc of accounts) {
    const tier = acc.tier || {};
    map.set(String(acc.guest), {
      accountNumber: acc.accountNumber,
      tierName: tier.name || 'Silver',
      tierSlug: tier.slug || 'silver',
      pointsBalance: acc.pointsBalance || 0,
      lifetimePoints: acc.lifetimePoints || 0,
      pointsMultiplier: tier.pointsMultiplier || 1,
      discountPercent: tier.discountPercent || 0,
      lateCheckoutHours: tier.lateCheckoutHours || 0,
      upgradePriority: tier.upgradePriority || 1,
      perks: tier.perks || [],
    });
  }
  return map;
}

async function syncGuestProfileTier(guestId, tier) {
  if (!guestId || !tier) return;
  const vipTierMap = {
    silver: 'Silver',
    gold: 'Gold',
    platinum: 'Platinum',
  };
  const vipTier = vipTierMap[tier.slug] || 'None';
  await GuestProfile.updateOne(
    { _id: guestId },
    {
      $set: {
        vipTier,
        isVip: vipTier === 'Gold' || vipTier === 'Platinum',
      },
    }
  );
}

export async function computeAccrualForBooking({
  bookingId,
  eligibleSpendMinor = 0,
  tierMultiplier = 1,
}) {
  const folio = await Folio.findOne({ booking: bookingId }).select('_id').lean();
  let charges = [];
  if (folio) {
    charges = await Charge.find({ folio: folio._id, voided: { $ne: true } })
      .select('category totalMinor netBaseMinor unitPriceMinor quantity')
      .lean();
  }

  let basePoints = 0;
  const categoryBreakdown = [];

  if (charges.length > 0) {
    for (const ch of charges) {
      const rate = EARN_RATE_MAP.get(ch.category) ?? 2;
      if (rate <= 0) continue;
      const taxableOrBaseMinor = Math.max(
        0,
        Number.isInteger(ch.unitPriceMinor) && ch.unitPriceMinor > 0
          ? ch.unitPriceMinor * (ch.quantity || 1)
          : ch.totalMinor || 0
      );
      if (taxableOrBaseMinor <= 0) continue;
      const pts = Math.round((taxableOrBaseMinor / 100) * rate);
      if (pts > 0) {
        basePoints += pts;
        categoryBreakdown.push({
          category: ch.category,
          amountMinor: taxableOrBaseMinor,
          basePoints: pts,
        });
      }
    }
  } else if (eligibleSpendMinor > 0) {
    basePoints = Math.round((eligibleSpendMinor / 100) * 10);
    if (basePoints > 0) {
      categoryBreakdown.push({
        category: 'Room',
        amountMinor: eligibleSpendMinor,
        basePoints,
      });
    }
  }

  const totalPoints = Math.max(0, Math.round(basePoints * Math.max(1, tierMultiplier || 1)));
  return {
    basePoints,
    tierMultiplier: Math.max(1, tierMultiplier || 1),
    totalPoints,
    categoryBreakdown,
  };
}

export async function accrueLoyaltyOnCheckout(payload = {}) {
  const { bookingId, guestId, eligibleSpendMinor = 0, checkedOutAt } = payload;
  if (!bookingId || !guestId) return { skipped: true, reason: 'Missing bookingId or guestId' };

  const existingEarn = await LoyaltyTransaction.findOne({
    booking: bookingId,
    type: 'Earn',
  }).lean();
  if (existingEarn) {
    return { skipped: true, reason: 'Already accrued for booking', transaction: existingEarn };
  }

  const booking = await Booking.findById(bookingId)
    .select('reference branch nights status guest priceSnapshot')
    .lean();
  if (!booking) return { skipped: true, reason: 'Booking not found' };

  const { account, tiers } = await ensureLoyaltyAccountForGuest(guestId);
  const currentTier = account.tier || tiers[0];
  const calc = await computeAccrualForBooking({
    bookingId,
    eligibleSpendMinor: eligibleSpendMinor || booking.priceSnapshot?.grandTotalMinor || 0,
    tierMultiplier: currentTier?.pointsMultiplier || 1,
  });

  if (calc.totalPoints <= 0) {
    return { skipped: true, reason: 'Zero eligible loyalty points' };
  }

  const now = checkedOutAt ? new Date(checkedOutAt) : new Date();
  const nextExpiry = addMonthsUtc(now, LOYALTY_EXPIRY_MONTHS);
  const nextBalance = (account.pointsBalance || 0) + calc.totalPoints;
  const nextLifetime = (account.lifetimePoints || 0) + calc.totalPoints;
  const nextNights = (account.qualifiedNights || 0) + Math.max(1, booking.nights || 1);
  const nextSpend = (account.qualifiedSpendMinor || 0) + Math.max(0, eligibleSpendMinor || 0);

  const nextTier = evaluateBestTierForStats(tiers, {
    lifetimePoints: nextLifetime,
    qualifiedNights: nextNights,
    qualifiedSpendMinor: nextSpend,
  });

  let txn;
  try {
    txn = await LoyaltyTransaction.create({
      account: account._id,
      guest: guestId,
      booking: booking._id,
      type: 'Earn',
      points: calc.totalPoints,
      balanceAfter: nextBalance,
      sourceRef: `CHECKOUT:${booking.reference}`,
      description: `Stay earn for ${booking.reference} (${currentTier?.pointsMultiplier || 1}x ${currentTier?.name || 'Silver'})`,
      expiresAt: nextExpiry,
    });
  } catch (err) {
    if (err?.code === 11000) {
      const dup = await LoyaltyTransaction.findOne({ booking: booking._id, type: 'Earn' }).lean();
      return { skipped: true, reason: 'Concurrent duplicate suppressed', transaction: dup };
    }
    throw err;
  }

  const tierChanged = nextTier && String(nextTier._id) !== String(currentTier?._id);

  await LoyaltyAccount.updateOne(
    { _id: account._id },
    {
      $inc: {
        pointsBalance: calc.totalPoints,
        lifetimePoints: calc.totalPoints,
        qualifiedNights: Math.max(1, booking.nights || 1),
        qualifiedSpendMinor: Math.max(0, eligibleSpendMinor || 0),
      },
      $set: {
        tier: nextTier?._id || account.tier,
        pointsExpiresAt: nextExpiry,
        lastActivityAt: now,
        ...(tierChanged ? { tierEvaluatedAt: now } : {}),
      },
    }
  );

  if (tierChanged && nextTier) {
    await syncGuestProfileTier(guestId, nextTier);
  }

  const guestProfile = await GuestProfile.findById(guestId).select('user').lean();
  if (guestProfile?.user) {
    emitToUser(guestProfile.user, 'loyalty:updated', {
      pointsEarned: calc.totalPoints,
      pointsBalance: nextBalance,
      tierName: nextTier?.name || currentTier?.name,
      tierChanged,
    });
  }

  return {
    skipped: false,
    pointsEarned: calc.totalPoints,
    balanceAfter: nextBalance,
    tierUpgradedTo: tierChanged ? nextTier?.name : null,
    transaction: txn.toObject(),
  };
}

export async function getGuestLoyaltySummary(guestId) {
  const { account, tiers } = await ensureLoyaltyAccountForGuest(guestId);
  const currentTier =
    tiers.find((t) => String(t._id) === String(account.tier?._id || account.tier)) || tiers[0];
  const currentIdx = tiers.findIndex((t) => String(t._id) === String(currentTier._id));
  const nextTier = currentIdx >= 0 && currentIdx + 1 < tiers.length ? tiers[currentIdx + 1] : null;

  let progressPercent = 100;
  let pointsToNext = 0;
  let nightsToNext = 0;
  let spendToNextMinor = 0;

  if (nextTier) {
    const spanPoints = Math.max(1, (nextTier.minPoints || 0) - (currentTier.minPoints || 0));
    const gainedInBand = Math.max(0, (account.lifetimePoints || 0) - (currentTier.minPoints || 0));
    const pointsPct = Math.min(100, Math.round((gainedInBand / spanPoints) * 100));
    const nightsPct = nextTier.minNights
      ? Math.min(100, Math.round(((account.qualifiedNights || 0) / nextTier.minNights) * 100))
      : 0;
    progressPercent = Math.max(pointsPct, nightsPct);
    pointsToNext = Math.max(0, (nextTier.minPoints || 0) - (account.lifetimePoints || 0));
    nightsToNext = Math.max(0, (nextTier.minNights || 0) - (account.qualifiedNights || 0));
    spendToNextMinor = Math.max(
      0,
      (nextTier.minSpendMinor || 0) - (account.qualifiedSpendMinor || 0)
    );
  }

  const transactions = await LoyaltyTransaction.find({ guest: guestId })
    .populate('booking', 'reference checkIn checkOut')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return {
    account: {
      _id: String(account._id),
      accountNumber: account.accountNumber,
      pointsBalance: account.pointsBalance,
      lifetimePoints: account.lifetimePoints,
      qualifiedNights: account.qualifiedNights || 0,
      qualifiedSpendMinor: account.qualifiedSpendMinor || 0,
      pointsExpiresAt: account.pointsExpiresAt,
      lastActivityAt: account.lastActivityAt,
    },
    currentTier,
    nextTier,
    progress: {
      progressPercent,
      pointsToNext,
      nightsToNext,
      spendToNextMinor,
    },
    tiers,
    earnRules: LOYALTY_EARN_RULES,
    redemptionOptions: [
      {
        type: 'BillDiscount',
        title: 'Folio & Stay Credit',
        minPoints: MIN_BILL_DISCOUNT_POINTS,
        conversionText: '100 points = USD 1.00 toward your stay balance',
      },
      {
        type: 'UpgradeRequest',
        title: 'Priority Room Upgrade Request',
        minPoints: UPGRADE_REQUEST_DEFAULT_POINTS,
        conversionText: `${UPGRADE_REQUEST_DEFAULT_POINTS} points to request a higher room category at check-in`,
      },
    ],
    transactions,
  };
}

export async function redeemLoyaltyPoints(req, guestId, payload) {
  const { redemptionType, points, bookingId, requestedRoomTypeId, notes = '' } = payload;

  const { account } = await ensureLoyaltyAccountForGuest(guestId);
  const booking = await Booking.findOne({
    _id: bookingId,
    guest: guestId,
    isDeleted: false,
  });
  if (!booking) throw new NotFoundError('Reservation not found for your account');

  if (redemptionType === 'BillDiscount') {
    if (!['Pending', 'Confirmed', 'Checked-in'].includes(booking.status)) {
      throw new ConflictError(`Cannot apply loyalty credit to a ${booking.status} reservation`);
    }
    if (points < MIN_BILL_DISCOUNT_POINTS) {
      throw new ValidationError(
        `Minimum redemption for a bill discount is ${MIN_BILL_DISCOUNT_POINTS} points`
      );
    }

    const folio = await Folio.findOne({ booking: booking._id });
    const maxApplicableMinor = folio
      ? Math.max(0, folio.balanceMinor > 0 ? folio.balanceMinor : folio.chargesTotalMinor)
      : Math.max(0, booking.priceSnapshot?.grandTotalMinor || 0);

    if (maxApplicableMinor < 100) {
      throw new ConflictError('No eligible balance remaining on this reservation for a credit');
    }

    const discountMinor = Math.min(points, maxApplicableMinor);
    const pointsToDeduct = discountMinor;

    if (account.pointsBalance < pointsToDeduct) {
      throw new ValidationError(
        `Insufficient points balance (${account.pointsBalance} available, ${pointsToDeduct} needed)`
      );
    }

    const updatedAccount = await LoyaltyAccount.findOneAndUpdate(
      { _id: account._id, pointsBalance: { $gte: pointsToDeduct } },
      {
        $inc: { pointsBalance: -pointsToDeduct },
        $set: { lastActivityAt: new Date() },
      },
      { new: true }
    );
    if (!updatedAccount) {
      throw new ValidationError('Insufficient loyalty points balance');
    }

    const branchDoc = await Branch.findById(booking.branch).select('currency').lean();
    const currency = booking.priceSnapshot?.currency || branchDoc?.currency || 'USD';

    const txn = await LoyaltyTransaction.create({
      account: account._id,
      guest: guestId,
      booking: booking._id,
      type: 'Redeem',
      points: -pointsToDeduct,
      balanceAfter: updatedAccount.pointsBalance,
      redemptionType: 'BillDiscount',
      discountMinor,
      sourceRef: `BOOKING:${booking.reference}`,
      reason: `Redeemed ${pointsToDeduct} pts for ${formatMoney(discountMinor, currency)} credit on ${booking.reference}`,
      description: `Redeemed ${pointsToDeduct} pts for ${formatMoney(discountMinor, currency)} stay credit (${booking.reference})`,
    });

    if (folio) {
      await Charge.create({
        folio: folio._id,
        branch: booking.branch,
        category: 'Discount',
        description: `Loyalty points credit (${pointsToDeduct} pts)`,
        serviceDate: new Date(),
        quantity: 1,
        unitPriceMinor: -discountMinor,
        discountMinor: 0,
        serviceChargeMinor: 0,
        taxMinor: 0,
        inclusiveTaxMinor: 0,
        exclusiveTaxMinor: 0,
        taxBreakdown: [],
        totalMinor: -discountMinor,
        sourceType: 'LoyaltyRedemption',
        sourceRef: String(txn._id),
        postedBy: req?.user?.id || null,
      });
      await recalculateFolioTotals(folio);
    } else {
      booking.priceSnapshot.discountTotalMinor =
        (booking.priceSnapshot.discountTotalMinor || 0) + discountMinor;
      booking.priceSnapshot.grandTotalMinor = Math.max(
        0,
        (booking.priceSnapshot.grandTotalMinor || 0) - discountMinor
      );
      booking.statusHistory.push({
        fromStatus: booking.status,
        toStatus: booking.status,
        changedBy: req?.user?.id || null,
        changedAt: new Date(),
        reason: `Loyalty bill credit redeemed (-${formatMoney(discountMinor, currency)}, ${pointsToDeduct} pts)`,
      });
      await booking.save();
    }

    await audit(
      req,
      'loyalty.redeem_discount',
      'LoyaltyAccount',
      { pointsBalance: account.pointsBalance },
      { pointsBalance: updatedAccount.pointsBalance, discountMinor, bookingRef: booking.reference },
      String(account._id)
    );

    return {
      transaction: txn.toObject(),
      pointsBalance: updatedAccount.pointsBalance,
      discountMinor,
      currency,
      bookingReference: booking.reference,
    };
  }

  if (redemptionType === 'UpgradeRequest') {
    if (!['Pending', 'Confirmed'].includes(booking.status)) {
      throw new ConflictError('Room upgrades can only be requested before check-in');
    }
    if (booking.upgradeRequest?.requested && booking.upgradeRequest?.status === 'Pending') {
      throw new ConflictError('An upgrade request is already pending for this stay');
    }

    const pointsRequired = Math.max(UPGRADE_REQUEST_DEFAULT_POINTS, points || 0);
    let requestedRoomTypeName = '';
    let roomTypeObjId = null;
    if (requestedRoomTypeId) {
      const rt = await RoomType.findOne({ _id: requestedRoomTypeId, branch: booking.branch })
        .select('name')
        .lean();
      if (!rt) throw new NotFoundError('Requested upgrade room category not found');
      roomTypeObjId = rt._id;
      requestedRoomTypeName = rt.name;
    }

    const updatedAccount = await LoyaltyAccount.findOneAndUpdate(
      { _id: account._id, pointsBalance: { $gte: pointsRequired } },
      {
        $inc: { pointsBalance: -pointsRequired },
        $set: { lastActivityAt: new Date() },
      },
      { new: true }
    );
    if (!updatedAccount) {
      throw new ValidationError(
        `Insufficient loyalty points balance (${account.pointsBalance} available, ${pointsRequired} required)`
      );
    }

    booking.upgradeRequest = {
      requested: true,
      status: 'Pending',
      pointsRedeemed: pointsRequired,
      requestedRoomType: roomTypeObjId,
      requestedRoomTypeName,
      notes: notes.trim(),
      requestedAt: new Date(),
    };
    booking.statusHistory.push({
      fromStatus: booking.status,
      toStatus: booking.status,
      changedBy: req?.user?.id || null,
      changedAt: new Date(),
      reason: `Guest requested loyalty upgrade (${pointsRequired} pts${requestedRoomTypeName ? ` to ${requestedRoomTypeName}` : ''})`,
    });
    await booking.save();

    const txn = await LoyaltyTransaction.create({
      account: account._id,
      guest: guestId,
      booking: booking._id,
      type: 'Redeem',
      points: -pointsRequired,
      balanceAfter: updatedAccount.pointsBalance,
      redemptionType: 'UpgradeRequest',
      sourceRef: `BOOKING:${booking.reference}`,
      reason: `Priority upgrade request${requestedRoomTypeName ? ` (${requestedRoomTypeName})` : ''}`,
      description: `Redeemed ${pointsRequired} pts for priority room upgrade on ${booking.reference}`,
    });

    emitToBranch(booking.branch, 'reservation:updated', {
      bookingId: String(booking._id),
      action: 'upgrade_requested',
      reference: booking.reference,
    });

    await audit(
      req,
      'loyalty.redeem_upgrade',
      'LoyaltyAccount',
      { pointsBalance: account.pointsBalance },
      { pointsBalance: updatedAccount.pointsBalance, bookingRef: booking.reference },
      String(account._id)
    );

    return {
      transaction: txn.toObject(),
      pointsBalance: updatedAccount.pointsBalance,
      upgradeRequest: booking.upgradeRequest,
      bookingReference: booking.reference,
    };
  }

  throw new ValidationError(`Unsupported redemption type "${redemptionType}"`);
}

export async function adjustLoyaltyPoints(req, guestId, { pointsDelta, reason }) {
  if (!Number.isInteger(pointsDelta) || pointsDelta === 0) {
    throw new ValidationError('pointsDelta must be a non-zero integer');
  }
  if (!reason || String(reason).trim().length < 3) {
    throw new ValidationError('Adjustment reason (at least 3 characters) is required');
  }

  const { account, tiers } = await ensureLoyaltyAccountForGuest(guestId);
  const newBalance = (account.pointsBalance || 0) + pointsDelta;
  if (newBalance < 0) {
    throw new ValidationError(
      `Cannot deduct ${Math.abs(pointsDelta)} points; current balance is ${account.pointsBalance}`
    );
  }

  const nextLifetime =
    pointsDelta > 0 ? (account.lifetimePoints || 0) + pointsDelta : account.lifetimePoints || 0;
  const nextTier = evaluateBestTierForStats(tiers, {
    lifetimePoints: nextLifetime,
    qualifiedNights: account.qualifiedNights || 0,
    qualifiedSpendMinor: account.qualifiedSpendMinor || 0,
  });

  const now = new Date();
  const nextExpiry =
    newBalance > 0 ? addMonthsUtc(now, LOYALTY_EXPIRY_MONTHS) : account.pointsExpiresAt;

  const updated = await LoyaltyAccount.findByIdAndUpdate(
    account._id,
    {
      $set: {
        pointsBalance: newBalance,
        lifetimePoints: nextLifetime,
        tier: nextTier?._id || account.tier,
        pointsExpiresAt: nextExpiry,
        lastActivityAt: now,
        tierEvaluatedAt: now,
      },
    },
    { new: true }
  ).populate('tier');

  if (nextTier) {
    await syncGuestProfileTier(guestId, nextTier);
  }

  const txn = await LoyaltyTransaction.create({
    account: account._id,
    guest: guestId,
    type: 'Adjust',
    points: pointsDelta,
    balanceAfter: newBalance,
    reason: reason.trim(),
    adjustedBy: req?.user?.id || null,
    description: `Manual adjustment by staff: ${reason.trim()}`,
    expiresAt: pointsDelta > 0 ? nextExpiry : null,
  });

  await audit(
    req,
    'loyalty.manual_adjust',
    'LoyaltyAccount',
    { pointsBalance: account.pointsBalance, tier: account.tier?.name },
    { pointsBalance: newBalance, tier: updated.tier?.name, reason: reason.trim(), pointsDelta },
    String(account._id)
  );

  return {
    account: updated.toObject(),
    transaction: txn.toObject(),
  };
}

export async function expireInactiveLoyaltyPoints(now = new Date()) {
  const candidates = await LoyaltyAccount.find({
    pointsBalance: { $gt: 0 },
    pointsExpiresAt: { $ne: null, $lte: now },
  }).lean();

  let expiredAccounts = 0;
  let totalPointsExpired = 0;

  for (const acc of candidates) {
    const previousBalance = acc.pointsBalance;
    const locked = await LoyaltyAccount.findOneAndUpdate(
      {
        _id: acc._id,
        pointsBalance: previousBalance,
        pointsExpiresAt: { $lte: now },
      },
      {
        $set: {
          pointsBalance: 0,
          pointsExpiresAt: null,
        },
      },
      { new: true }
    );
    if (!locked) continue;

    await LoyaltyTransaction.create({
      account: acc._id,
      guest: acc.guest,
      type: 'Expire',
      points: -previousBalance,
      balanceAfter: 0,
      sourceRef: `EXPIRY:${now.toISOString().slice(0, 10)}`,
      reason: 'Scheduled inactivity points expiry',
      description: `${previousBalance} inactive loyalty points expired on ${now.toISOString().slice(0, 10)}`,
    });

    expiredAccounts += 1;
    totalPointsExpired += previousBalance;
  }

  return { expiredAccounts, totalPointsExpired };
}

export async function listLoyaltyTiersAdmin() {
  return ensureDefaultLoyaltyTiers();
}

export async function updateLoyaltyTierAdmin(req, id, payload) {
  await ensureDefaultLoyaltyTiers();
  const existing = await LoyaltyTier.findById(id);
  if (!existing) throw new NotFoundError('Loyalty tier not found');

  const before = existing.toObject();
  const fields = [
    'name',
    'minPoints',
    'minNights',
    'minSpendMinor',
    'pointsMultiplier',
    'discountPercent',
    'lateCheckoutHours',
    'upgradePriority',
    'perks',
    'isActive',
  ];
  for (const f of fields) {
    if (payload[f] !== undefined) {
      existing[f] = payload[f];
    }
  }
  await existing.save();

  await audit(req, 'loyalty.tier_update', 'LoyaltyTier', before, existing.toObject(), String(id));
  return existing.toObject();
}

export async function listLoyaltyAccountsAdmin(query = {}) {
  await ensureDefaultLoyaltyTiers();
  const { page, limit, skip } = buildListQuery(query, {
    defaultSort: '-lifetimePoints',
    allowedSorts: ['lifetimePoints', 'pointsBalance', 'createdAt', 'qualifiedNights'],
  });

  const filter = {};
  if (query.tierId) filter.tier = query.tierId;

  const [items, total] = await Promise.all([
    LoyaltyAccount.find(filter)
      .populate('guest', 'firstName lastName email phone vipTier')
      .populate('tier', 'name slug discountPercent lateCheckoutHours pointsMultiplier')
      .sort({ lifetimePoints: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    LoyaltyAccount.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
