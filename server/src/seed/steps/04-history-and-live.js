import {
  Booking,
  CreditNote,
  Feedback,
  Folio,
  GuestProfile,
  HousekeepingTask,
  Invoice,
  LoyaltyAccount,
  LoyaltyTier,
  MaintenanceTicket,
  Notification,
  Payment,
  PricingSuggestion,
  PromoCode,
  Refund,
  Room,
  ServiceRequest,
  WakeUpCall,
} from '../../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../../events/domainEvents.js';
import * as billingService from '../../services/billing.service.js';
import * as feedbackService from '../../services/feedback.service.js';
import * as frontDeskService from '../../services/frontDesk.service.js';
import * as guestServicesService from '../../services/guestServices.service.js';
import * as housekeepingService from '../../services/housekeeping.service.js';
import * as invoiceService from '../../services/invoice.service.js';
import * as loyaltyService from '../../services/loyalty.service.js';
import * as maintenanceService from '../../services/maintenance.service.js';
import * as nightAuditService from '../../services/nightAudit.service.js';
import * as notificationService from '../../services/notification.service.js';
import * as paymentService from '../../services/payments/payment.service.js';
import * as pricingSuggestionsService from '../../services/pricingSuggestions.service.js';
import * as publicSiteService from '../../services/publicSite.service.js';
import * as reservationService from '../../services/reservation.service.js';
import * as roomStatusService from '../../services/roomStatus.service.js';
import { getNightDates, toBranchCalendarDay } from '../../utils/dates.js';
import {
  BRANCHES,
  COMPLAINT_COMMENTS,
  MAINTENANCE_ISSUES,
  POSITIVE_COMMENTS,
} from '../data/catalog.js';
import { atTime, realNowMs, runAt } from '../lib/clock.js';
import { asReq } from '../lib/context.js';
import { runPool } from '../lib/random.js';

const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;

function addDays(baseDate, offsetDays) {
  return new Date(baseDate.getTime() + offsetDays * MS_PER_DAY);
}

function isoDate(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function localTimestamp(dayUtc, branchKey, localHour = 16) {
  // PKT = UTC+5, GST = UTC+4 (no DST in Pakistan or UAE)
  const utcOffset = branchKey === 'DXB' ? 4 : 5;
  return dayUtc.getTime() + (localHour - utcOffset) * MS_PER_HOUR;
}

function targetOccupancyRatio(branchKey, branchToday, dayOffset) {
  const day = addDays(branchToday, dayOffset);
  const dow = day.getUTCDay();
  const isWeekend =
    branchKey === 'DXB' ? dow === 5 || dow === 6 : dow === 5 || dow === 6 || dow === 0;

  let base = 0.62;
  if (dayOffset <= -95) base = branchKey === 'DXB' ? 0.45 : 0.5;
  else if (dayOffset <= -35) base = 0.62;
  else if (dayOffset <= -1) base = branchKey === 'DXB' ? 0.79 : 0.75;
  else if (dayOffset === 0) base = 0.54;
  else if (dayOffset >= 6 && dayOffset <= 9) base = 0.9;
  else if (dayOffset >= 1 && dayOffset <= 5) base = 0.6;
  else base = 0.54;

  const dowDelta = isWeekend ? 0.12 : dow === 1 || dow === 2 ? -0.06 : 0;
  const wave = Math.sin(dayOffset / 8) * 0.04;
  return Math.max(0.32, Math.min(0.94, base + dowDelta + wave));
}

function pickStaff(staffList, roleName, index = 0) {
  const matches = staffList.filter((u) => u.role?.name === roleName);
  return matches[index % matches.length] || staffList[0];
}

function buildBranchStaffActors(branch, staffList) {
  const manager = pickStaff(staffList, 'Branch Manager');
  const receptionists = staffList.filter((u) => u.role?.name === 'Receptionist');
  const hkSupervisor = pickStaff(staffList, 'Housekeeping Supervisor');
  const housekeepers = staffList.filter((u) => u.role?.name === 'Housekeeping Staff');
  const technicians = staffList.filter((u) => u.role?.name === 'Maintenance Technician');
  const accountant = pickStaff(staffList, 'Accountant');
  const serviceStaff = staffList.filter((u) => u.role?.name === 'Service Staff');

  return {
    branch,
    manager,
    mgrReq: asReq(manager, branch._id),
    receptionists,
    recReqs: receptionists.map((u) => asReq(u, branch._id)),
    hkSupervisor,
    hkSupReq: asReq(hkSupervisor, branch._id),
    housekeepers,
    hkReqs: housekeepers.map((u) => asReq(u, branch._id)),
    technicians,
    techReqs: technicians.map((u) => asReq(u, branch._id)),
    accountant,
    acctReq: asReq(accountant, branch._id),
    serviceStaff,
    srvReqs: serviceStaff.map((u) => asReq(u, branch._id)),
  };
}

async function createAndConfirmBooking({
  actorReq,
  branch,
  guest,
  roomTypeId,
  ratePlanId,
  assignedRoomIds = [],
  quantity = 1,
  lines = null,
  checkInDate,
  checkOutDate,
  adults,
  children,
  paymentMethod,
  promoCode = null,
  companyCode = null,
  source = 'Web',
  specialRequests = '',
  extras = [],
  rng,
}) {
  const isCard = paymentMethod === 'Card';
  const createMethod = paymentMethod === 'BankTransfer' ? 'PayAtHotel' : paymentMethod;
  const resolvedQty = Math.max(1, assignedRoomIds.length || quantity || 1);
  const bookingLines =
    Array.isArray(lines) && lines.length > 0
      ? lines
      : [
          {
            roomTypeId: String(roomTypeId),
            quantity: resolvedQty,
            adults,
            children,
            ratePlanId: ratePlanId ? String(ratePlanId) : null,
            ...(assignedRoomIds.length ? { assignedRoomIds: assignedRoomIds.map(String) } : {}),
          },
        ];
  const totalAdults = bookingLines.reduce((s, l) => s + (l.adults || 1), 0);
  const totalChildren = bookingLines.reduce((s, l) => s + (l.children || 0), 0);

  const res = await reservationService.createBooking(actorReq, {
    branchId: String(branch._id),
    guestId: String(guest._id),
    lines: bookingLines,
    checkIn: isoDate(checkInDate),
    checkOut: isoDate(checkOutDate),
    adults: totalAdults,
    children: totalChildren,
    promoCode,
    companyCode,
    paymentMethod: createMethod,
    cashPaymentMode: createMethod === 'Cash' ? (rng.chance(0.5) ? 'full' : 'deposit') : undefined,
    confirmImmediately: !isCard,
    source,
    specialRequests,
    extras,
  });

  let booking = res.booking;
  if (isCard && booking.status === 'Pending') {
    const mode = rng.chance(0.55) ? 'full' : 'deposit';
    const { intent } = await paymentService.createPaymentIntent(actorReq, {
      bookingId: booking._id,
      mode,
      method: 'Card',
      idempotencyKey: `seed-pi-${booking._id}`,
    });
    const cardNumber = rng.chance(0.7) ? '4242 4242 4242 4242' : '5555 5555 5555 4444';
    const confirmed = await paymentService.confirmPaymentIntent(actorReq, intent._id, {
      method: 'Card',
      idempotencyKey: `seed-cf-${booking._id}`,
      cardholderName: `${guest.firstName} ${guest.lastName}`,
      cardNumber,
      expMonth: 12,
      expYear: 2029,
      cvc: '424',
      billingEmail: guest.email || 'guest@guestmail.example',
    });
    booking = confirmed.booking;
  } else if (booking.status === 'Pending') {
    const confirmed = await reservationService.transitionBookingStatus(actorReq, booking._id, {
      status: 'Confirmed',
      reason: 'Confirmed by front desk',
    });
    booking = confirmed.booking || booking;
  }

  return booking;
}

async function settleRemainingBalance(actors, booking, methodHint, companyCode, rng) {
  const details = await frontDeskService.getBookingFolioDetails(actors.recReqs[0], booking._id);
  const balance = details.folio?.balanceMinor || 0;
  if (balance <= 0) return details.folio;

  if (methodHint === 'CorporateAccount' && companyCode) {
    await billingService.recordStaffFolioPayment(actors.acctReq, details.folio._id, {
      amountMinor: balance,
      method: 'CorporateAccount',
      companyCode,
      notes: `Corporate city-ledger settlement (${companyCode})`,
    });
  } else if (methodHint === 'BankTransfer') {
    const payRes = await billingService.recordStaffFolioPayment(
      actors.recReqs[0],
      details.folio._id,
      {
        amountMinor: balance,
        method: 'BankTransfer',
        referenceNumber: `IBFT-${booking.reference.slice(-6)}`,
        markReceivedImmediately: false,
        notes: 'Guest bank transfer on departure',
      }
    );
    await billingService.markBankTransferReceived(actors.acctReq, payRes.payment._id, {
      notes: 'Verified on bank statement',
    });
  } else if (methodHint === 'Card' || rng.chance(0.6)) {
    const { intent } = await billingService.createFolioCardIntent(
      actors.recReqs[0],
      details.folio._id,
      {
        amountMinor: balance,
        idempotencyKey: `seed-fpi-${booking._id}-${balance}`,
      }
    );
    await paymentService.confirmPaymentIntent(actors.recReqs[0], intent._id, {
      method: 'Card',
      idempotencyKey: `seed-fcf-${booking._id}-${balance}`,
      cardholderName:
        `${booking.contact?.firstName || 'Guest'} ${booking.contact?.lastName || ''}`.trim(),
      cardNumber: '4242 4242 4242 4242',
      expMonth: 12,
      expYear: 2029,
      cvc: '424',
      billingEmail: booking.contact?.email || 'guest@guestmail.example',
    });
  } else {
    await frontDeskService.recordFolioPayment(actors.recReqs[0], booking._id, {
      amountMinor: balance,
      method: 'Cash',
      notes: 'Cash settlement at front desk',
    });
  }

  return Folio.findById(details.folio._id).lean();
}

async function completeCheckoutCleanTasks({
  actors,
  roomIds,
  bookingId,
  rejectOnce = false,
  hkIdx = 0,
}) {
  const tasks = await HousekeepingTask.find({
    branch: actors.branch._id,
    booking: bookingId,
    room: { $in: roomIds },
    status: { $in: ['Pending', 'Assigned', 'Rejected'] },
  }).lean();

  for (const t of tasks) {
    const hkUser = actors.housekeepers[hkIdx % actors.housekeepers.length];
    const hkReq = asReq(hkUser, actors.branch._id);
    await housekeepingService.assignTasks({
      req: actors.hkSupReq,
      taskIds: [String(t._id)],
      assignedTo: String(hkUser._id),
    });
    await housekeepingService.startTask({ req: hkReq, taskId: String(t._id) });
    const checkedAll = (t.checklist || []).map((_, idx) => ({ index: idx, checked: true }));
    await housekeepingService.updateTaskProgress({
      req: hkReq,
      taskId: String(t._id),
      checklist: checkedAll,
      notes: 'Turnover completed cleanly',
    });
    await housekeepingService.finishTask({ req: hkReq, taskId: String(t._id) });

    if (rejectOnce) {
      await housekeepingService.inspectTask({
        req: actors.hkSupReq,
        taskId: String(t._id),
        decision: 'Reject',
        comment: 'Bathroom mirror streaks noticed; please re-polish.',
      });
      await housekeepingService.startTask({ req: hkReq, taskId: String(t._id) });
      await housekeepingService.finishTask({ req: hkReq, taskId: String(t._id) });
    }

    await housekeepingService.inspectTask({
      req: actors.hkSupReq,
      taskId: String(t._id),
      decision: 'Pass',
      comment: 'Room ready for arrival',
    });
  }
}

async function runStayLifecycle({
  branchKey,
  branchToday,
  actors,
  guest,
  roomType,
  ratePlan,
  roomsForStay,
  checkInOffset,
  checkOutOffset,
  leadDays,
  paymentMethod,
  promoCode = null,
  companyCode = null,
  serviceItems = [],
  catalogItems = [],
  rejectHkOnce = false,
  keepRoomReady = false,
  redeemLoyalty = null,
  rng,
}) {
  const checkInDate = addDays(branchToday, checkInOffset);
  const checkOutDate = addDays(branchToday, checkOutOffset);
  const createdOffset = Math.min(checkInOffset - 1, checkInOffset - leadDays);
  const createdDay = addDays(branchToday, createdOffset);
  const createdMs = localTimestamp(createdDay, branchKey, 11);
  const checkInMs = localTimestamp(checkInDate, branchKey, 16);
  const checkOutMs = localTimestamp(checkOutDate, branchKey, 10);

  const qty = roomsForStay.length;
  const maxCapPerRoom = roomType.maxOccupancy || 3;
  const adults = Math.min(
    qty * (roomType.maxAdults || 2),
    qty * rng.int(1, Math.min(2, roomType.maxAdults || 2))
  );
  const children =
    roomType.maxChildren > 0 && rng.chance(0.22) && adults + qty <= qty * maxCapPerRoom ? qty : 0;

  return runAt(createdMs, async () => {
    const recReq = actors.recReqs[rng.int(0, actors.recReqs.length - 1)];
    const source = companyCode
      ? 'Corporate'
      : rng.weighted([
          ['Web', 45],
          ['FrontDesk', 30],
          ['Phone', 15],
          ['WalkIn', 10],
        ]);

    const booking = await createAndConfirmBooking({
      actorReq: recReq,
      branch: actors.branch,
      guest,
      roomTypeId: roomType._id,
      ratePlanId: ratePlan?._id || null,
      assignedRoomIds: roomsForStay.map((r) => r._id),
      checkInDate,
      checkOutDate,
      adults,
      children,
      paymentMethod,
      promoCode,
      companyCode,
      source,
      specialRequests: guest.preferences?.notes || '',
      rng,
    });

    const checkInRes = await atTime(checkInMs, async () => {
      const idNum = `P${String(rng.int(1000000, 9999999))}`;
      return frontDeskService.executeCheckIn(recReq, booking._id, {
        roomAssignments: [
          {
            lineId: String(booking.lines[0]._id),
            roomIds: roomsForStay.map((r) => String(r._id)),
          },
        ],
        idDocument: {
          type: guest.idDocument?.type || 'Passport',
          number: idNum,
          country: guest.idDocument?.country || 'Pakistan',
        },
        keysIssuedCount: Math.max(1, qty),
        keyNumbers: roomsForStay.map((r) => `K-${r.roomNumber}`),
        cashDepositMinor: 0,
        notes: 'Smooth check-in',
      });
    });

    if (redeemLoyalty) {
      await atTime(checkInMs + 2 * MS_PER_HOUR, async () => {
        await loyaltyService.redeemLoyaltyPoints(redeemLoyalty.guestReq, guest._id, {
          redemptionType: 'BillDiscount',
          points: redeemLoyalty.points,
          bookingId: String(booking._id),
        });
      });
    }

    const deliveredRequests = [];
    if (serviceItems.length > 0 && catalogItems.length > 0) {
      const midStayMs =
        checkInMs +
        Math.max(4, Math.floor((checkOutMs - checkInMs) / (2 * MS_PER_HOUR))) * MS_PER_HOUR;
      await atTime(midStayMs, async () => {
        for (const catItem of serviceItems) {
          const srvReq = actors.srvReqs[0];
          const createdSrv = await guestServicesService.createServiceRequest({
            req: recReq,
            body: {
              bookingId: String(booking._id),
              roomId: String(roomsForStay[0]._id),
              items: [{ catalogItemId: String(catItem._id), quantity: 1 }],
              notes: 'Room delivery requested during stay',
            },
          });
          await guestServicesService.transitionServiceRequest({
            req: srvReq,
            requestId: createdSrv._id,
            toStatus: 'Accepted',
          });
          await guestServicesService.transitionServiceRequest({
            req: srvReq,
            requestId: createdSrv._id,
            toStatus: 'In Progress',
          });
          const delivered = await guestServicesService.transitionServiceRequest({
            req: srvReq,
            requestId: createdSrv._id,
            toStatus: 'Delivered',
          });
          deliveredRequests.push(delivered);
        }
      });
    }

    const checkoutResult = await atTime(checkOutMs, async () => {
      await settleRemainingBalance(actors, booking, paymentMethod, companyCode, rng);
      return frontDeskService.executeCheckOut(recReq, booking._id, {
        keysReturnedCount: Math.max(1, qty),
        keysReturnNotes: 'All keycards returned',
        sendFeedbackRequest: true,
      });
    });

    await atTime(checkOutMs + 2 * MS_PER_HOUR, async () => {
      await completeCheckoutCleanTasks({
        actors,
        roomIds: roomsForStay.map((r) => r._id),
        bookingId: booking._id,
        rejectOnce: rejectHkOnce,
        hkIdx: rng.int(0, actors.housekeepers.length - 1),
      });
      if (!keepRoomReady) {
        for (const rm of roomsForStay) {
          const liveRoom = await Room.findById(rm._id).select('status').lean();
          if (liveRoom?.status === 'Ready') {
            await roomStatusService.transitionRoomStatus({
              req: actors.hkSupReq,
              roomId: rm._id,
              toStatus: 'Available',
              reason: 'Cleared for next reservation',
            });
          }
        }
      }
    });

    return {
      booking: checkoutResult.booking,
      folio: checkoutResult.folio,
      checkInRes,
      deliveredRequests,
      checkOutMs,
    };
  });
}

async function runHistoricalBlockStay({
  branchKey,
  branchToday,
  actors,
  guest,
  lines,
  checkInOffset,
  checkOutOffset,
  leadDays,
  paymentMethod,
  promoCode = null,
  companyCode = null,
  rng,
}) {
  const checkInDate = addDays(branchToday, checkInOffset);
  const checkOutDate = addDays(branchToday, checkOutOffset);
  const createdOffset = Math.min(checkInOffset - 1, checkInOffset - leadDays);
  const createdDay = addDays(branchToday, createdOffset);
  const createdMs = localTimestamp(createdDay, branchKey, 11);
  const checkInMs = localTimestamp(checkInDate, branchKey, 16);
  const checkOutMs = localTimestamp(checkOutDate, branchKey, 10);

  return runAt(createdMs, async () => {
    const recReq = actors.recReqs[rng.int(0, actors.recReqs.length - 1)];
    const source = companyCode
      ? 'Corporate'
      : rng.weighted([
          ['Web', 45],
          ['FrontDesk', 30],
          ['Phone', 15],
          ['WalkIn', 10],
        ]);

    const booking = await createAndConfirmBooking({
      actorReq: recReq,
      branch: actors.branch,
      guest,
      lines,
      checkInDate,
      checkOutDate,
      paymentMethod,
      promoCode,
      companyCode,
      source,
      specialRequests: '',
      rng,
    });

    await atTime(checkInMs, () =>
      reservationService.transitionBookingStatus(recReq, booking._id, {
        status: 'Checked-in',
        reason: 'Historical stay check-in',
      })
    );
    const checkedOut = await atTime(checkOutMs, () =>
      reservationService.transitionBookingStatus(recReq, booking._id, {
        status: 'Checked-out',
        reason: 'Historical stay check-out',
      })
    );

    return {
      booking: checkedOut.booking || booking,
      folio: null,
      deliveredRequests: [],
      checkOutMs,
    };
  });
}

/**
 * Seed Step 4: 6 months of realistic history through real services (clock-simulated),
 * plus live state for today (arrivals, in-house, departures, all 8 room statuses,
 * 2 maintenance rooms, 1 OOO block, wake-up call due soon, pending refund,
 * pending pricing suggestion, unread notifications, announcements).
 */
export async function seedHistoryAndLive({
  adminUser,
  branches,
  roomTypesByBranch,
  roomsByBranch,
  staffByBranch,
  serviceCatalogByBranch,
  ratePlansByBranch,
  allGuests,
  personasByKey,
  flaggedGuest,
  duplicatePrimaries,
  rng,
  onProgress = () => {},
}) {
  const realNow = new Date(realNowMs());
  const actorsByBranch = {};
  const branchTodayByKey = {};

  for (const cfg of BRANCHES) {
    const branch = branches[cfg.key];
    const branchToday = toBranchCalendarDay(realNow, branch.timezone);
    branchTodayByKey[cfg.key] = branchToday;
    actorsByBranch[cfg.key] = buildBranchStaffActors(branch, staffByBranch[cfg.key]);

    const allNightDates = getNightDates(
      addDays(branchToday, -195),
      addDays(branchToday, 65),
      branch.timezone
    );
    const rtIds = Object.values(roomTypesByBranch[cfg.key]).map((rt) => rt._id);
    await reservationService.ensureAllocationsForNights({
      branchId: branch._id,
      roomTypeIds: rtIds,
      nightDates: allNightDates,
      overbookingBuffer: 0,
    });
  }

  // Reserve special rooms around today so live statuses never collide
  const reservedLiveRooms = {};
  const protectedTodayRoomIds = new Set();

  for (const cfg of BRANCHES) {
    const rooms = roomsByBranch[cfg.key];
    const dlx = rooms.filter((r) => r.roomType?.code === 'DLX');
    const prm = rooms.filter((r) => r.roomType?.code === 'PRM');
    const exs = rooms.filter((r) => r.roomType?.code === 'EXS');
    const fam = rooms.filter((r) => r.roomType?.code === 'FAM');
    const prs = rooms.filter((r) => r.roomType?.code === 'PRS');

    const bundle = {
      maintenanceRoom:
        cfg.key === 'KHI' ? dlx[dlx.length - 1] : cfg.key === 'LHE' ? prm[prm.length - 1] : null,
      oooRoom: cfg.key === 'DXB' ? exs[exs.length - 1] : null,
      dirtyRooms: [dlx[dlx.length - 2], prm[prm.length - 2]].filter(Boolean),
      cleaningRoom: cfg.key === 'LHE' ? dlx[dlx.length - 3] : prm[prm.length - 3],
      readyRooms: [dlx[dlx.length - 4], prm[prm.length - 4]].filter(Boolean),
      reservedTomorrowRoom: exs[exs.length - 2] || dlx[0],
      inHouseRooms: [dlx[0], dlx[1], prm[0], exs[0], fam[0]].filter(Boolean),
      departureTodayRooms: [dlx[2], prm[1], fam[1] || prs[0]].filter(Boolean),
      arrivalTodayRooms: [dlx[3], dlx[4], prm[2], exs[1]].filter(Boolean),
      personaRooms: {
        DLX: dlx[5] || dlx[0],
        PRM: prm[3] || prm[0],
        EXS: exs[2] || exs[0],
        FAM: fam[2] || fam[0],
      },
    };
    reservedLiveRooms[cfg.key] = bundle;

    [
      bundle.maintenanceRoom,
      bundle.oooRoom,
      ...(bundle.dirtyRooms || []),
      bundle.cleaningRoom,
      ...(bundle.readyRooms || []),
      bundle.reservedTomorrowRoom,
      ...(bundle.inHouseRooms || []),
      ...(bundle.departureTodayRooms || []),
      ...(bundle.arrivalTodayRooms || []),
    ]
      .filter(Boolean)
      .forEach((r) => protectedTodayRoomIds.add(String(r._id)));
  }

  // Track occupied (roomId, dayOffset) slots from pre-seeded persona stays so parallel lanes never collide
  const preOccupiedByRoomId = new Map();
  const markPreOccupied = (roomId, startOff, endOff) => {
    const key = String(roomId);
    const set = preOccupiedByRoomId.get(key) || new Set();
    for (let d = startOff; d < endOff; d += 1) set.add(d);
    preOccupiedByRoomId.set(key, set);
  };

  // Suppress noisy historical bell notifications during 6-month backfill (re-enabled for live today state)
  process.env.SEED_SUPPRESS_HISTORICAL_NOTIFICATIONS = 'true';

  // Run persona historical stays first so room allocations don't collide with bulk history
  onProgress('history:personas', 'Seeding guest persona historical stays & loyalty journeys...');
  const hamza = personasByKey.regular;
  const hamzaStays = [];
  for (const [bKey, rtCode, offset, nights] of [
    ['KHI', 'DLX', -158, 2],
    ['LHE', 'PRM', -108, 3],
    ['KHI', 'PRM', -62, 2],
    ['LHE', 'EXS', -24, 3],
  ]) {
    const rm = reservedLiveRooms[bKey].personaRooms[rtCode];
    markPreOccupied(rm._id, offset, offset + nights);
    const res = await runStayLifecycle({
      branchKey: bKey,
      branchToday: branchTodayByKey[bKey],
      actors: actorsByBranch[bKey],
      guest: hamza.guest,
      roomType: roomTypesByBranch[bKey][rtCode],
      ratePlan: ratePlansByBranch[bKey].BB,
      roomsForStay: [rm],
      checkInOffset: offset,
      checkOutOffset: offset + nights,
      leadDays: 10,
      paymentMethod: 'Card',
      serviceItems: serviceCatalogByBranch[bKey].filter((c) => c.priceMinor > 0).slice(0, 1),
      catalogItems: serviceCatalogByBranch[bKey],
      rng,
    });
    hamzaStays.push({ ...res, branchKey: bKey });
  }

  // Gold Loyalty persona: Eleanor Whitfield (5 stays across KHI/LHE/DXB + points redemption on stay #4)
  const eleanor = personasByKey.gold;
  const eleanorStays = [];
  const eleanorReq = asReq(eleanor.user, null);
  const eleanorPlans = [
    ['DXB', 'PRM', -168, 3, false],
    ['KHI', 'EXS', -126, 2, false],
    ['LHE', 'EXS', -82, 3, false],
    ['DXB', 'EXS', -42, 2, true],
    ['DXB', 'FAM', -14, 2, false],
  ];
  for (const [bKey, rtCode, offset, nights, doRedeem] of eleanorPlans) {
    const rm = reservedLiveRooms[bKey].personaRooms[rtCode];
    markPreOccupied(rm._id, offset, offset + nights);
    const res = await runStayLifecycle({
      branchKey: bKey,
      branchToday: branchTodayByKey[bKey],
      actors: actorsByBranch[bKey],
      guest: eleanor.guest,
      roomType: roomTypesByBranch[bKey][rtCode],
      ratePlan: ratePlansByBranch[bKey].HB,
      roomsForStay: [rm],
      checkInOffset: offset,
      checkOutOffset: offset + nights,
      leadDays: 18,
      paymentMethod: 'Card',
      serviceItems: serviceCatalogByBranch[bKey].filter((c) => c.priceMinor > 0).slice(0, 1),
      catalogItems: serviceCatalogByBranch[bKey],
      redeemLoyalty: doRedeem ? { guestReq: eleanorReq, points: 500 } : null,
      rng,
    });
    eleanorStays.push({ ...res, branchKey: bKey });
  }
  const goldTier = await LoyaltyTier.findOne({ slug: 'gold' }).lean();
  if (goldTier) {
    await LoyaltyAccount.updateOne(
      { guest: eleanor.guest._id },
      {
        $set: {
          tier: goldTier._id,
          pointsBalance: 2350,
          lifetimePoints: 2850,
          qualifiedNights: 12,
        },
      }
    );
    await GuestProfile.updateOne(
      { _id: eleanor.guest._id },
      { $set: { vipTier: 'Gold', isVip: true } }
    );
  }

  // Give duplicate primary profiles past stays so merge preview shows real stays/invoices
  let dupIdx = 0;
  for (const primaryDoc of duplicatePrimaries.values()) {
    const bKey = dupIdx % 2 === 0 ? 'KHI' : 'LHE';
    const rm = reservedLiveRooms[bKey].personaRooms.DLX;
    const off = -50 - dupIdx * 4;
    dupIdx += 1;
    markPreOccupied(rm._id, off, off + 2);
    await runStayLifecycle({
      branchKey: bKey,
      branchToday: branchTodayByKey[bKey],
      actors: actorsByBranch[bKey],
      guest: primaryDoc,
      roomType: roomTypesByBranch[bKey].DLX,
      ratePlan: ratePlansByBranch[bKey].RO,
      roomsForStay: [rm],
      checkInOffset: off,
      checkOutOffset: off + 2,
      leadDays: 7,
      paymentMethod: 'Cash',
      rng,
    });
  }

  // Unpaid invoice persona: Imran Baig (checked out at KHI 2 days ago with manager balance override!)
  const imran = personasByKey.unpaid;
  const imranRoom = reservedLiveRooms.KHI.personaRooms.EXS;
  markPreOccupied(imranRoom._id, -5, -2);
  await runAt(localTimestamp(addDays(branchTodayByKey.KHI, -12), 'KHI', 11), async () => {
    const khiActors = actorsByBranch.KHI;
    const khiToday = branchTodayByKey.KHI;
    const b = await createAndConfirmBooking({
      actorReq: khiActors.recReqs[0],
      branch: branches.KHI,
      guest: imran.guest,
      roomTypeId: roomTypesByBranch.KHI.EXS._id,
      ratePlanId: ratePlansByBranch.KHI.BB._id,
      assignedRoomIds: [imranRoom._id],
      checkInDate: addDays(khiToday, -5),
      checkOutDate: addDays(khiToday, -2),
      adults: 2,
      children: 0,
      paymentMethod: 'PayAtHotel',
      source: 'FrontDesk',
      specialRequests: 'Company reimbursement invoice requested at checkout',
      rng,
    });
    await atTime(localTimestamp(addDays(khiToday, -5), 'KHI', 16), () =>
      frontDeskService.executeCheckIn(khiActors.recReqs[0], b._id, {
        roomAssignments: [{ lineId: String(b.lines[0]._id), roomIds: [String(imranRoom._id)] }],
        idDocument: { type: 'NationalID', number: '42101-8899112-3', country: 'Pakistan' },
        keysIssuedCount: 2,
        keyNumbers: [`K-${imranRoom.roomNumber}`],
      })
    );
    await atTime(localTimestamp(addDays(khiToday, -4), 'KHI', 19), async () => {
      const cat = serviceCatalogByBranch.KHI.find((c) => c.priceMinor > 0);
      if (cat) {
        const srv = await guestServicesService.createServiceRequest({
          req: khiActors.recReqs[0],
          body: {
            bookingId: String(b._id),
            roomId: String(imranRoom._id),
            items: [{ catalogItemId: String(cat._id), quantity: 1 }],
          },
        });
        await guestServicesService.transitionServiceRequest({
          req: khiActors.srvReqs[0],
          requestId: srv._id,
          toStatus: 'Accepted',
        });
        await guestServicesService.transitionServiceRequest({
          req: khiActors.srvReqs[0],
          requestId: srv._id,
          toStatus: 'Delivered',
        });
      }
    });
    await atTime(localTimestamp(addDays(khiToday, -2), 'KHI', 10), async () => {
      await frontDeskService.executeCheckOut(khiActors.mgrReq, b._id, {
        keysReturnedCount: 2,
        overrideBalance: true,
        overrideReason: 'Approved 7-day settlement grace for pending bank remittance',
        sendFeedbackRequest: true,
      });
      await completeCheckoutCleanTasks({
        actors: khiActors,
        roomIds: [imranRoom._id],
        bookingId: b._id,
      });
      await roomStatusService.transitionRoomStatus({
        req: khiActors.hkSupReq,
        roomId: imranRoom._id,
        toStatus: 'Available',
        reason: 'Ready after Imran Baig departure',
      });
    });
  });

  // Bulk 6-month historical stays across all 3 branches (granular stays, cancellations, seasonal blocks)
  const personaIds = new Set(Object.values(personasByKey).map((p) => String(p.guest._id)));
  const poolGuests = allGuests.filter(
    (g) => String(g._id) !== String(flaggedGuest._id) && !personaIds.has(String(g._id))
  );

  const branchWorkloads = [];
  const flashGuestsQueue = poolGuests.slice(0, 20);
  let flashIndex = 0;
  const usedPromoByGuest = new Set();

  const claimGuestPromo = (code, guestDoc) => {
    if (!code || !guestDoc) return null;
    const key = `${code}:${String(guestDoc._id)}`;
    if (usedPromoByGuest.has(key)) return null;
    usedPromoByGuest.add(key);
    return code;
  };

  for (const cfg of BRANCHES) {
    const branchToday = branchTodayByKey[cfg.key];
    const branchRooms = roomsByBranch[cfg.key];
    const rtList = Object.values(roomTypesByBranch[cfg.key]);
    const plans = ratePlansByBranch[cfg.key];

    const isWeekendDay = (offset) => {
      const dow = addDays(branchToday, offset).getUTCDay();
      return cfg.key === 'DXB' ? dow === 5 || dow === 6 : dow === 5 || dow === 6 || dow === 0;
    };

    // Track per-room-type room occupancy across [-185 .. -2]
    const rtStateById = new Map();
    for (const rt of rtList) {
      const rtRooms = branchRooms.filter(
        (r) => String(r.roomType?._id || r.roomType) === String(rt._id)
      );
      const occupiedDays = rtRooms.map((r) => {
        const set = new Set();
        const pre = preOccupiedByRoomId.get(String(r._id));
        if (pre) for (const d of pre) set.add(d);
        return set;
      });
      const maxEndDay = rtRooms.map((r) => (protectedTodayRoomIds.has(String(r._id)) ? -2 : -1));
      rtStateById.set(String(rt._id), { rt, rtRooms, occupiedDays, maxEndDay });
    }

    const isRoomFreeSpan = (state, roomIdx, startOff, endOff) => {
      if (endOff > state.maxEndDay[roomIdx]) return false;
      for (let x = startOff; x < endOff; x += 1) {
        if (state.occupiedDays[roomIdx].has(x)) return false;
      }
      return true;
    };

    const markRoomSpan = (state, roomIdx, startOff, endOff) => {
      for (let x = startOff; x < endOff; x += 1) {
        state.occupiedDays[roomIdx].add(x);
      }
    };

    const fullStays = [];
    const cancelsAndNoShows = [];
    const blockStays = [];

    // 2a. Schedule granular full-lifecycle stays + cancellations/no-shows across all 5 room types
    for (const rt of rtList) {
      const state = rtStateById.get(String(rt._id));
      let lastFullDay = -200;
      let cancelCount = 0;

      for (let d = -184; d <= -5; d += 1) {
        const isRecent = d >= -20;
        const stride = isRecent ? 20 : 120;
        if (d - lastFullDay < stride) continue;

        const nights = rng.weighted([
          [2, 45],
          [3, 35],
          [4, 20],
        ]);
        const freeIdx = state.rtRooms.findIndex((_, i) => isRoomFreeSpan(state, i, d, d + nights));
        if (freeIdx < 0) continue;

        markRoomSpan(state, freeIdx, d, d + nights);
        lastFullDay = d;

        let promoCode = null;
        let companyCode = null;
        let guest = rng.pick(poolGuests);

        if (d >= -145 && d <= -15 && flashIndex < flashGuestsQueue.length && rt.code !== 'PRS') {
          const flashGuest = flashGuestsQueue[flashIndex];
          const claimed = claimGuestPromo('FLASH500', flashGuest);
          if (claimed) {
            promoCode = claimed;
            guest = flashGuest;
            flashIndex += 1;
          }
        } else if (d >= -165 && d <= -85 && rng.chance(0.18)) {
          promoCode = claimGuestPromo('SUMMER2026', guest);
        } else if (nights >= 4 && rng.chance(0.2)) {
          promoCode = claimGuestPromo('LONGSTAY12', guest);
        } else if (cfg.key === 'DXB' && rng.chance(0.15)) {
          promoCode = claimGuestPromo('DUBAI200', guest);
        } else if (rng.chance(0.16)) {
          companyCode = cfg.key === 'DXB' ? 'GULFCR' : rng.chance(0.65) ? 'INDUS' : 'GULFCR';
        }

        const planKey = promoCode
          ? 'RO'
          : rng.weighted([
              ['RO', 32],
              ['BB', 34],
              ['HB', 14],
              ['FLEX', 12],
              ['NRS', 8],
            ]);
        const paymentMethod = companyCode
          ? 'CorporateAccount'
          : planKey === 'NRS'
            ? 'Card'
            : rng.weighted([
                ['Card', 55],
                ['PayAtHotel', 18],
                ['Cash', 15],
                ['BankTransfer', 12],
              ]);

        let leadDays = rng.weighted([
          [rng.int(1, 3), 25],
          [rng.int(4, 14), 35],
          [rng.int(15, 45), 28],
          [rng.int(46, 75), 12],
        ]);
        if (promoCode === 'FLASH500') {
          leadDays = Math.max(1, Math.min(leadDays, d - -155));
        } else if (promoCode === 'SUMMER2026') {
          leadDays = Math.max(1, Math.min(leadDays, d - -175));
        }

        fullStays.push({
          rt,
          rooms: [state.rtRooms[freeIdx]],
          checkInOffset: d,
          checkOutOffset: d + nights,
          leadDays,
          guest,
          ratePlan: plans[planKey],
          paymentMethod,
          promoCode,
          companyCode,
          withService: rng.chance(0.45),
          rejectHkOnce: rng.chance(0.1),
        });

        // Pair occasional cancellations / no-shows (up to 2 per room type -> ~20-25 across chain)
        if (cancelCount < 2 && d <= -8 && rng.chance(0.55)) {
          const cNights = rng.int(1, 3);
          const cIdx = state.rtRooms.findIndex((_, i) => isRoomFreeSpan(state, i, d, d + cNights));
          if (cIdx >= 0) {
            const isNoShow = cancelCount === 1 && rng.chance(0.45);
            cancelCount += 1;
            if (isNoShow) {
              markRoomSpan(state, cIdx, d, d + 1);
            }
            cancelsAndNoShows.push({
              kind: isNoShow ? 'noshow' : 'cancel',
              rt,
              rooms: [state.rtRooms[cIdx]],
              checkInOffset: d,
              checkOutOffset: d + cNights,
              leadDays: rng.int(4, 30),
              guest: rng.pick(poolGuests),
              ratePlan:
                plans[
                  rng.weighted([
                    ['RO', 45],
                    ['BB', 25],
                    ['FLEX', 20],
                    ['NRS', 10],
                  ])
                ],
              paymentMethod: rng.chance(0.3) ? 'Card' : 'PayAtHotel',
            });
          }
        }
      }
    }

    // 2b. Walk historical spans (-185 .. -3) and emit ONE multi-line block booking per span:
    //     - Months -6..-4 (-185 .. -96): 7-day weekly blocks for off-peak seasonal baseline
    //     - Last 3 months (-95 .. -3): contiguous weekday / weekend blocks for crisp DoW + backtest signal
    let cursor = -185;
    while (cursor <= -3) {
      let spanEnd;
      if (cursor <= -96) {
        spanEnd = Math.min(-95, cursor + 7);
      } else {
        const wk = isWeekendDay(cursor);
        spanEnd = cursor + 1;
        while (spanEnd <= -2 && spanEnd - cursor < 4 && isWeekendDay(spanEnd) === wk) {
          spanEnd += 1;
        }
      }

      const lines = [];
      let totalRoomsInBlock = 0;
      const midDay = Math.floor((cursor + spanEnd - 1) / 2);
      const targetRatio = targetOccupancyRatio(cfg.key, branchToday, midDay);
      const totalBranchRooms = branchRooms.length;
      const totalBranchTarget = Math.round(totalBranchRooms * targetRatio);
      let branchBookedOnSpan = 0;
      for (const rt of rtList) {
        const state = rtStateById.get(String(rt._id));
        let maxOnRt = 0;
        for (let x = cursor; x < spanEnd; x += 1) {
          let bookedOnX = 0;
          for (let i = 0; i < state.rtRooms.length; i += 1) {
            if (state.occupiedDays[i].has(x)) bookedOnX += 1;
          }
          if (bookedOnX > maxOnRt) maxOnRt = bookedOnX;
        }
        branchBookedOnSpan += maxOnRt;
      }
      let remainingBranchNeeded = Math.max(0, totalBranchTarget - branchBookedOnSpan);

      // Fill branch occupancy target primarily through DLX, PRM, EXS (82% of inventory) to keep multi-line quotes compact
      const blockRtOrder = ['DLX', 'PRM', 'EXS', 'FAM']
        .map((code) => roomTypesByBranch[cfg.key][code])
        .filter(Boolean);

      for (const rt of blockRtOrder) {
        if (remainingBranchNeeded <= 0) break;
        const state = rtStateById.get(String(rt._id));
        const freeIndices = [];
        for (
          let i = 0;
          i < state.rtRooms.length && freeIndices.length < remainingBranchNeeded;
          i += 1
        ) {
          if (isRoomFreeSpan(state, i, cursor, spanEnd)) {
            freeIndices.push(i);
          }
        }
        if (freeIndices.length === 0) continue;

        for (const idx of freeIndices) {
          markRoomSpan(state, idx, cursor, spanEnd);
        }
        remainingBranchNeeded -= freeIndices.length;

        const planCode = rng.weighted([
          ['RO', 38],
          ['BB', 36],
          ['HB', 14],
          ['FLEX', 12],
        ]);
        lines.push({
          roomTypeId: String(rt._id),
          quantity: freeIndices.length,
          adults: freeIndices.length * Math.min(2, rt.maxAdults || 2),
          children: 0,
          ratePlanId: String(plans[planCode]._id),
        });
        totalRoomsInBlock += freeIndices.length;
      }

      if (lines.length > 0 && totalRoomsInBlock > 0) {
        const useCorp = rng.chance(0.18);
        const companyCode = useCorp
          ? cfg.key === 'DXB'
            ? 'GULFCR'
            : rng.chance(0.6)
              ? 'INDUS'
              : 'GULFCR'
          : null;
        let promoCode = null;
        let guest = rng.pick(poolGuests);
        if (
          !companyCode &&
          cursor >= -145 &&
          cursor <= -15 &&
          flashIndex < flashGuestsQueue.length
        ) {
          const flashGuest = flashGuestsQueue[flashIndex];
          const claimed = claimGuestPromo('FLASH500', flashGuest);
          if (claimed) {
            promoCode = claimed;
            guest = flashGuest;
            flashIndex += 1;
          }
        } else if (
          !companyCode &&
          cursor >= -165 &&
          cursor <= -85 &&
          spanEnd - cursor >= 2 &&
          rng.chance(0.14)
        ) {
          promoCode = claimGuestPromo('SUMMER2026', guest);
        }

        let blockLeadDays = rng.weighted([
          [rng.int(2, 7), 30],
          [rng.int(8, 25), 40],
          [rng.int(26, 65), 30],
        ]);
        if (promoCode === 'FLASH500') {
          blockLeadDays = Math.max(1, Math.min(blockLeadDays, cursor - -155));
        } else if (promoCode === 'SUMMER2026') {
          blockLeadDays = Math.max(1, Math.min(blockLeadDays, cursor - -175));
        }

        blockStays.push({
          lines,
          checkInOffset: cursor,
          checkOutOffset: spanEnd,
          leadDays: blockLeadDays,
          guest,
          companyCode,
          promoCode,
          paymentMethod: companyCode
            ? 'CorporateAccount'
            : rng.weighted([
                ['Cash', 55],
                ['PayAtHotel', 45],
              ]),
        });
      }

      cursor = spanEnd;
    }

    branchWorkloads.push({
      branchKey: cfg.key,
      fullStays,
      cancelsAndNoShows,
      blockStays,
    });
  }

  onProgress(
    'history:stays',
    'Seeding 6 months of stays, cancellations, no-shows & seasonal occupancy...'
  );
  const completedStayResults = [];

  // 2c. Full-lifecycle stays: group by physical room so distinct rooms run concurrently (10x WAN overlap)
  //     Separate promo-bearing stays to avoid PromoCode transaction lock contention
  const fullStayPromoItems = [];
  const fullStayQueuesByRoom = new Map();
  for (const workload of branchWorkloads) {
    for (const item of workload.fullStays) {
      const tagged = { ...item, branchKey: workload.branchKey };
      if (item.promoCode) {
        fullStayPromoItems.push(tagged);
      } else {
        const roomKey = String(item.rooms[0]._id);
        const list = fullStayQueuesByRoom.get(roomKey) || [];
        list.push(tagged);
        fullStayQueuesByRoom.set(roomKey, list);
      }
    }
  }

  const executeFullStayItem = async (item) => {
    const branchToday = branchTodayByKey[item.branchKey];
    const actors = actorsByBranch[item.branchKey];
    const catalog = serviceCatalogByBranch[item.branchKey] || [];
    const chargeableCatalog = catalog.filter((c) => c.priceMinor > 0);
    const chosenServices =
      item.withService && chargeableCatalog.length > 0 ? [rng.pick(chargeableCatalog)] : [];

    const res = await runStayLifecycle({
      branchKey: item.branchKey,
      branchToday,
      actors,
      guest: item.guest,
      roomType: item.rt,
      ratePlan: item.ratePlan,
      roomsForStay: item.rooms,
      checkInOffset: item.checkInOffset,
      checkOutOffset: item.checkOutOffset,
      leadDays: item.leadDays,
      paymentMethod: item.paymentMethod,
      promoCode: item.promoCode,
      companyCode: item.companyCode,
      serviceItems: chosenServices,
      catalogItems: catalog,
      rejectHkOnce: item.rejectHkOnce,
      rng,
    });
    return {
      branchKey: item.branchKey,
      booking: res.booking,
      folio: res.folio,
      deliveredRequests: res.deliveredRequests,
      checkOutMs: res.checkOutMs,
    };
  };

  for (const item of fullStayPromoItems) {
    completedStayResults.push(await executeFullStayItem(item));
  }
  await runPool([...fullStayQueuesByRoom.values()], 10, async (roomQueue) => {
    for (const item of roomQueue) {
      completedStayResults.push(await executeFullStayItem(item));
    }
  });

  // 2d. Cancellations & no-shows (disjoint rooms, no promos -> run concurrently)
  const allCancels = branchWorkloads.flatMap((w) =>
    w.cancelsAndNoShows.map((item) => ({ ...item, branchKey: w.branchKey }))
  );
  await runPool(allCancels, 10, async (item) => {
    const branchToday = branchTodayByKey[item.branchKey];
    const actors = actorsByBranch[item.branchKey];
    const checkInDate = addDays(branchToday, item.checkInOffset);
    const checkOutDate = addDays(branchToday, item.checkOutOffset);
    const createdDay = addDays(branchToday, item.checkInOffset - item.leadDays);
    const createdMs = localTimestamp(createdDay, item.branchKey, 12);

    await runAt(createdMs, async () => {
      const recReq = actors.recReqs[0];
      const b = await createAndConfirmBooking({
        actorReq: recReq,
        branch: actors.branch,
        guest: item.guest,
        roomTypeId: item.rt._id,
        ratePlanId: item.ratePlan?._id || null,
        assignedRoomIds: item.rooms.map((r) => r._id),
        checkInDate,
        checkOutDate,
        adults: 2,
        children: 0,
        paymentMethod: item.paymentMethod,
        source: 'Web',
        rng,
      });
      if (item.kind === 'cancel') {
        const cancelDay = addDays(
          branchToday,
          Math.max(item.checkInOffset - item.leadDays + 1, item.checkInOffset - rng.int(1, 5))
        );
        await atTime(localTimestamp(cancelDay, item.branchKey, 14), () =>
          reservationService.cancelBooking(recReq, b._id, {
            reason: rng.pick([
              'Travel itinerary changed',
              'Meeting rescheduled',
              'Flight connection delayed',
            ]),
            now: new Date(),
          })
        );
      } else {
        const noShowDay = addDays(branchToday, item.checkInOffset + 1);
        await atTime(localTimestamp(noShowDay, item.branchKey, 8), () =>
          reservationService.transitionBookingStatus(recReq, b._id, {
            status: 'No-show',
            reason: 'Guest did not arrive prior to night audit cutoff',
          })
        );
      }
    });
  });

  // 2e. Historical multi-line seasonal blocks (100% disjoint date spans -> high concurrency on non-promo blocks)
  const promoBlockStays = [];
  const parallelBlockStays = [];
  for (const workload of branchWorkloads) {
    for (const block of workload.blockStays) {
      const tagged = { ...block, branchKey: workload.branchKey };
      if (block.promoCode) promoBlockStays.push(tagged);
      else parallelBlockStays.push(tagged);
    }
  }
  for (const block of promoBlockStays) {
    await runHistoricalBlockStay({
      branchKey: block.branchKey,
      branchToday: branchTodayByKey[block.branchKey],
      actors: actorsByBranch[block.branchKey],
      guest: block.guest,
      lines: block.lines,
      checkInOffset: block.checkInOffset,
      checkOutOffset: block.checkOutOffset,
      leadDays: block.leadDays,
      paymentMethod: block.paymentMethod,
      promoCode: block.promoCode,
      companyCode: block.companyCode,
      rng,
    });
  }
  await runPool(parallelBlockStays, 12, async (block) => {
    await runHistoricalBlockStay({
      branchKey: block.branchKey,
      branchToday: branchTodayByKey[block.branchKey],
      actors: actorsByBranch[block.branchKey],
      guest: block.guest,
      lines: block.lines,
      checkInOffset: block.checkInOffset,
      checkOutOffset: block.checkOutOffset,
      leadDays: block.leadDays,
      paymentMethod: block.paymentMethod,
      promoCode: block.promoCode,
      companyCode: block.companyCode,
      rng,
    });
  });

  // Exhaust FLASH500 if any slot was skipped
  const flashDoc = await PromoCode.findOne({ code: 'FLASH500' }).lean();
  if (flashDoc && flashDoc.usedCount < (flashDoc.maxUses || 20)) {
    let needed = (flashDoc.maxUses || 20) - flashDoc.usedCount;
    for (let i = 0; i < poolGuests.length && needed > 0; i += 1) {
      const g = poolGuests[poolGuests.length - 1 - i];
      const d = -120 + (needed % 50);
      await runAt(localTimestamp(addDays(branchTodayByKey.KHI, d - 3), 'KHI', 12), async () => {
        try {
          const b = await createAndConfirmBooking({
            actorReq: actorsByBranch.KHI.recReqs[0],
            branch: branches.KHI,
            guest: g,
            roomTypeId: roomTypesByBranch.KHI.DLX._id,
            ratePlanId: ratePlansByBranch.KHI.RO._id,
            assignedRoomIds: [],
            checkInDate: addDays(branchTodayByKey.KHI, d),
            checkOutDate: addDays(branchTodayByKey.KHI, d + 2),
            adults: 2,
            children: 0,
            paymentMethod: 'Card',
            promoCode: 'FLASH500',
            source: 'Web',
            rng,
          });
          await atTime(
            localTimestamp(addDays(branchTodayByKey.KHI, d + 2), 'KHI', 10),
            async () => {
              await reservationService.transitionBookingStatus(
                actorsByBranch.KHI.recReqs[0],
                b._id,
                {
                  status: 'Checked-in',
                }
              );
              await reservationService.transitionBookingStatus(
                actorsByBranch.KHI.recReqs[0],
                b._id,
                {
                  status: 'Checked-out',
                }
              );
            }
          );
          needed -= 1;
        } catch {
          // Guest already redeemed or date capacity full
        }
      });
    }
  }

  // Historical Eid promo bookings (EIDMUBARAK, now expired)
  for (let i = 0; i < 2; i += 1) {
    const g = poolGuests[(i + 25) % poolGuests.length];
    const bKey = i === 0 ? 'KHI' : 'LHE';
    const bToday = branchTodayByKey[bKey];
    await runAt(localTimestamp(addDays(bToday, -195), bKey, 12), async () => {
      try {
        const b = await createAndConfirmBooking({
          actorReq: actorsByBranch[bKey].recReqs[0],
          branch: branches[bKey],
          guest: g,
          roomTypeId: roomTypesByBranch[bKey].PRM._id,
          ratePlanId: ratePlansByBranch[bKey].BB._id,
          assignedRoomIds: [],
          checkInDate: addDays(bToday, -188),
          checkOutDate: addDays(bToday, -186),
          adults: 2,
          children: 0,
          paymentMethod: 'Card',
          promoCode: 'EIDMUBARAK',
          source: 'Web',
          rng,
        });
        await atTime(localTimestamp(addDays(bToday, -188), bKey, 16), () =>
          reservationService.transitionBookingStatus(actorsByBranch[bKey].recReqs[0], b._id, {
            status: 'Checked-in',
          })
        );
        await atTime(localTimestamp(addDays(bToday, -186), bKey, 10), () =>
          reservationService.transitionBookingStatus(actorsByBranch[bKey].recReqs[0], b._id, {
            status: 'Checked-out',
          })
        );
      } catch {
        // Ignore if Eid window falls outside historical range
      }
    });
  }

  // Credit notes and approved historical refunds
  onProgress('history:finance', 'Seeding credit notes, approved refunds & guest feedback...');
  const recentFinalInvoices = await Invoice.find({
    type: 'Final',
    status: 'Finalised',
    balanceMinor: 0,
  })
    .sort({ issuedAt: -1 })
    .limit(20)
    .lean();

  let cnCount = 0;
  for (const cfg of BRANCHES) {
    const branchInv = recentFinalInvoices.filter(
      (inv) => String(inv.branch) === String(branches[cfg.key]._id)
    );
    for (const inv of branchInv.slice(0, 2)) {
      const actors = actorsByBranch[cfg.key];
      const creditMinor = Math.min(Math.round(inv.totalMinor * 0.1), inv.totalMinor);
      if (creditMinor <= 0) continue;
      await runAt(new Date(inv.issuedAt).getTime() + MS_PER_HOUR, async () => {
        await invoiceService.issueCreditNote(actors.acctReq, inv._id, {
          amountMinor: creditMinor,
          creditNoteType: cnCount % 2 === 0 ? 'Allowance' : 'Correction',
          postToFolio: true,
          reason:
            cnCount % 2 === 0
              ? 'Service recovery goodwill allowance approved by Duty Manager'
              : 'Correction for duplicate minibar posting',
        });
        cnCount += 1;
      });
    }
  }

  const cardPayments = await Payment.find({
    method: 'Card',
    status: 'Succeeded',
    isRefund: false,
    amountMinor: { $gte: 20_000 },
  })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();

  let approvedRefundsCount = 0;
  for (const cfg of BRANCHES) {
    const bId = String(branches[cfg.key]._id);
    const branchPay = cardPayments.filter((p) => String(p.branch) === bId);
    for (const pay of branchPay.slice(0, 2)) {
      const actors = actorsByBranch[cfg.key];
      const refMinor = Math.max(1000, Math.round(pay.amountMinor * 0.25));
      await runAt(new Date(pay.createdAt).getTime() + 2 * MS_PER_HOUR, async () => {
        const res = await billingService.requestOrIssueRefund(actors.recReqs[0], pay.folio, {
          paymentId: String(pay._id),
          amountMinor: refMinor,
          reason: 'Early check-out credit refund to original card',
          submitForApproval: true,
        });
        await billingService.decideRefund(actors.mgrReq, res.refund._id, {
          decision: 'Approved',
          notes: 'Approved after folio verification',
        });
        approvedRefundsCount += 1;
      });
    }
  }

  // Post-stay reviews, moderation states, and complaint follow-ups
  const allCompleted = [
    ...hamzaStays.slice(0, 2),
    ...eleanorStays.slice(0, 2),
    ...completedStayResults,
  ];
  const feedbackCandidates = [];
  const seenBookings = new Set();
  for (const item of allCompleted) {
    const bid = String(item.booking?._id || item.booking);
    if (!seenBookings.has(bid)) {
      seenBookings.add(bid);
      feedbackCandidates.push(item);
    }
  }

  const targetFeedbackCount = Math.min(56, feedbackCandidates.length);
  const feedbackJobs = Array.from({ length: targetFeedbackCount }, (_, idx) => ({
    idx,
    item: feedbackCandidates[idx],
    delayHours: rng.int(12, 60),
    foodScore: rng.int(4, 5),
    rec5: rng.int(9, 10),
    rec4: rng.int(7, 8),
    recLow: rng.int(2, 4),
  }));

  await runPool(
    feedbackJobs,
    10,
    async ({ idx, item, delayHours, foodScore, rec5, rec4, recLow }) => {
      const bKey = item.branchKey;
      const actors = actorsByBranch[bKey];
      const bookingId = item.booking._id;
      const submitMs = Math.min(
        item.checkOutMs + delayHours * MS_PER_HOUR,
        realNowMs() - 2 * MS_PER_HOUR
      );

      await runAt(submitMs, async () => {
        const { rawToken } = await feedbackService.issueFeedbackTokenForBooking(bookingId, {
          sendEmail: false,
        });

        const isComplaint = idx >= targetFeedbackCount - 7;
        let overallRating = 5;
        let comment = '';
        let department = 'General';

        if (isComplaint) {
          const [txt, stars, dept] =
            COMPLAINT_COMMENTS[(idx - (targetFeedbackCount - 7)) % COMPLAINT_COMMENTS.length];
          overallRating = stars;
          comment = txt;
          department = dept;
        } else {
          const [txt, stars] = POSITIVE_COMMENTS[idx % POSITIVE_COMMENTS.length];
          overallRating = stars;
          comment = txt;
        }

        const categoryRatings =
          overallRating >= 4
            ? {
                cleanliness: overallRating,
                staff: 5,
                comfort: overallRating,
                food: foodScore,
                value: overallRating,
                location: 5,
              }
            : {
                cleanliness: overallRating <= 2 ? 2 : 3,
                staff: 3,
                comfort: overallRating,
                food: department === 'Kitchen' ? 1 : 3,
                value: 2,
                location: 4,
              };

        const recommendScore =
          overallRating === 5
            ? rec5
            : overallRating === 4
              ? rec4
              : overallRating === 3
                ? 6
                : recLow;

        const fb = await feedbackService.submitPublicTokenFeedback(rawToken, {
          overallRating,
          categoryRatings,
          recommendScore,
          comment,
          consentToPublish: overallRating >= 4,
          department,
        });

        if (overallRating >= 4 && idx < 30) {
          await feedbackService.moderateFeedback(actors.mgrReq, fb._id, {
            moderationStatus: 'Approved',
            isPublished: true,
            isFeatured: idx < 6,
          });
          if (idx % 2 === 0) {
            await atTime(submitMs + 4 * MS_PER_HOUR, () =>
              feedbackService.replyToFeedback(actors.mgrReq, fb._id, {
                body: 'Thank you warmly for choosing LuxuryStay. We look forward to welcoming you back soon.',
                visibility: 'Public',
              })
            );
          }
        } else if (isComplaint) {
          await atTime(submitMs + 3 * MS_PER_HOUR, async () => {
            await feedbackService.replyToFeedback(actors.mgrReq, fb._id, {
              body: 'Thank you for letting us know so directly. Our department head has reviewed this with our team and we would love to restore your confidence on your next visit.',
              visibility: 'Private',
            });
            if (idx < targetFeedbackCount - 2) {
              await feedbackService.updateComplaintTask(actors.mgrReq, fb._id, {
                status: 'Resolved',
                actionPlan: 'Briefed shift supervisor and verified corrective checklist.',
                resolutionNotes: 'Root cause addressed with team and guest follow-up completed.',
              });
            } else if (idx === targetFeedbackCount - 2) {
              await feedbackService.updateComplaintTask(actors.mgrReq, fb._id, {
                status: 'InProgress',
                actionPlan: 'Engineering and housekeeping audit scheduled with department lead.',
              });
            }
          });
        }
      });
    }
  );

  // Rate 20 delivered services
  const deliveredServices = completedStayResults
    .flatMap((r) =>
      (r.deliveredRequests || []).map((reqDoc) => ({ reqDoc, branchKey: r.branchKey }))
    )
    .slice(0, 20);
  await runPool(deliveredServices, 10, async ({ reqDoc, branchKey }, i) => {
    const actors = actorsByBranch[branchKey];
    await runAt(new Date(reqDoc.deliveredAt || realNowMs()).getTime() + 1800_000, () =>
      guestServicesService.rateServiceRequest({
        req: actors.recReqs[0],
        requestId: reqDoc._id,
        rating: i % 5 === 0 ? 4 : 5,
        comment: i % 5 === 0 ? 'Tasty and fresh, slightly delayed.' : 'Delivered hot and promptly.',
      })
    );
  });

  // Historical maintenance tickets, preventive schedules, and deep-clean cycles
  onProgress(
    'history:operations',
    'Seeding maintenance tickets, preventive schedules & night audits...'
  );
  for (const cfg of BRANCHES) {
    const bToday = branchTodayByKey[cfg.key];
    const actors = actorsByBranch[cfg.key];
    const branchRooms = roomsByBranch[cfg.key];

    for (let i = 0; i < 5; i += 1) {
      const [title, category, description, severity, priority] =
        MAINTENANCE_ISSUES[(i + cfg.key.charCodeAt(0)) % MAINTENANCE_ISSUES.length];
      const rm = branchRooms[(i * 3) % branchRooms.length];
      const createdOffset = -150 + i * 28;
      const createdMs = localTimestamp(addDays(bToday, createdOffset), cfg.key, 9);

      await runAt(createdMs, async () => {
        const tech = actors.technicians[i % actors.technicians.length];
        const techReq = actors.techReqs[i % actors.techReqs.length];
        const tkt = await maintenanceService.createTicket({
          req: actors.hkSupReq,
          body: {
            branchId: String(actors.branch._id),
            roomId: String(rm._id),
            title,
            description,
            category,
            severity,
            priority,
            assignedTo: String(tech._id),
            roomImpact: 'None',
          },
        });
        await atTime(createdMs + 3600_000, () =>
          maintenanceService.transitionTicketStatus({
            req: techReq,
            ticketId: tkt._id,
            toStatus: 'In Progress',
            reason: 'Inspecting room fixture',
          })
        );
        await atTime(createdMs + 2 * 3600_000, async () => {
          await maintenanceService.addWorkLog({
            req: techReq,
            ticketId: tkt._id,
            summary: 'Replaced worn component and tested operation.',
            minutesSpent: 45,
            partsUsed: [{ name: `${category} service kit`, quantity: 1 }],
            costMinor: cfg.currency === 'AED' ? 12_000 : 350_000,
          });
          await maintenanceService.transitionTicketStatus({
            req: techReq,
            ticketId: tkt._id,
            toStatus: 'Resolved',
            reason: 'Repair verified in room',
          });
          await maintenanceService.transitionTicketStatus({
            req: actors.mgrReq,
            ticketId: tkt._id,
            toStatus: 'Verified',
            reason: 'Supervisor sign-off',
          });
          if (i < 3) {
            await maintenanceService.transitionTicketStatus({
              req: actors.mgrReq,
              ticketId: tkt._id,
              toStatus: 'Closed',
            });
          }
        });
      });
    }

    await maintenanceService.createPreventiveSchedule({
      req: actors.mgrReq,
      body: {
        branchId: String(actors.branch._id),
        location: 'Chiller Plant & Roof HVAC Units',
        title: 'Monthly HVAC Filter & Coil Inspection',
        description: 'Inspect condenser coils, clean filters, and log refrigerant pressure.',
        category: 'HVAC',
        priority: 'Medium',
        assignedTo: String(actors.technicians[0]._id),
        frequencyDays: 30,
        nextDueAt: addDays(bToday, 6).toISOString(),
        isActive: true,
      },
    });
    await housekeepingService.createDeepCleanSchedule({
      req: actors.hkSupReq,
      body: {
        branchId: String(actors.branch._id),
        roomType: String(roomTypesByBranch[cfg.key].DLX._id),
        name: 'Quarterly Deluxe Room Deep Clean Cycle',
        frequencyDays: 90,
        nextDueAt: addDays(bToday, 5).toISOString(),
      },
    });
  }

  // Close the past 14 business days via night audit, leaving today open for live testing
  for (let d = -14; d <= -1; d += 1) {
    await Promise.all(
      BRANCHES.map((cfg) => {
        const bToday = branchTodayByKey[cfg.key];
        const bizDate = addDays(bToday, d);
        const actors = actorsByBranch[cfg.key];
        return runAt(bizDate.getTime() + 23 * MS_PER_HOUR, () =>
          nightAuditService.runNightAudit(actors.acctReq, {
            branchId: String(actors.branch._id),
            businessDate: bizDate,
            isManual: false,
          })
        );
      })
    );
  }

  // Re-enable live notifications for today's live operational state!
  delete process.env.SEED_SUPPRESS_HISTORICAL_NOTIFICATIONS;

  // Live operational state for today plus the next 30 days of upcoming bookings
  onProgress(
    'live',
    'Seeding today live state (arrivals, in-house, departures, OOO/maintenance, wake-ups, approvals & suggestions)...'
  );
  let wakeUpSeeded = false;
  for (const cfg of BRANCHES) {
    const bToday = branchTodayByKey[cfg.key];
    const actors = actorsByBranch[cfg.key];
    const res = reservedLiveRooms[cfg.key];
    const plans = ratePlansByBranch[cfg.key];

    // 7a. In-house guests (Rashid Al Mansoori in DXB + other branches)
    for (let i = 0; i < res.inHouseRooms.length; i += 1) {
      const rm = res.inHouseRooms[i];
      const isRashid = cfg.key === 'DXB' && i === 0;
      const guest = isRashid
        ? personasByKey.inhouse.guest
        : poolGuests[(i + cfg.key.charCodeAt(0)) % poolGuests.length];

      const checkInOffset = -rng.int(1, 2);
      const checkOutOffset = isRashid ? 2 : rng.int(1, 3);
      const createdMs = localTimestamp(addDays(bToday, checkInOffset - 8), cfg.key, 11);
      const checkInMs = localTimestamp(addDays(bToday, checkInOffset), cfg.key, 16);

      await runAt(createdMs, async () => {
        const b = await createAndConfirmBooking({
          actorReq: actors.recReqs[0],
          branch: actors.branch,
          guest,
          roomTypeId: rm.roomType._id || rm.roomType,
          ratePlanId: plans.BB._id,
          assignedRoomIds: [rm._id],
          checkInDate: addDays(bToday, checkInOffset),
          checkOutDate: addDays(bToday, checkOutOffset),
          adults: 2,
          children: 0,
          paymentMethod: isRashid ? 'PayAtHotel' : 'Card',
          source: isRashid ? 'Web' : 'FrontDesk',
          specialRequests: isRashid ? 'High floor quiet room with extra pillows' : '',
          rng,
        });

        await atTime(checkInMs, () =>
          frontDeskService.executeCheckIn(actors.recReqs[0], b._id, {
            roomAssignments: [{ lineId: String(b.lines[0]._id), roomIds: [String(rm._id)] }],
            idDocument: {
              type: guest.idDocument?.type || 'Passport',
              number: isRashid ? 'P77889900' : `P${rng.int(1000000, 9999999)}`,
              country: guest.idDocument?.country || 'United Arab Emirates',
            },
            keysIssuedCount: 2,
            keyNumbers: [`K-${rm.roomNumber}`],
          })
        );

        if (isRashid || i === 1) {
          const catalog = serviceCatalogByBranch[cfg.key].filter((c) => c.priceMinor > 0);
          if (catalog.length >= 2) {
            await atTime(realNowMs() - 3 * MS_PER_HOUR, async () => {
              const s1 = await guestServicesService.createServiceRequest({
                req: isRashid
                  ? asReq(personasByKey.inhouse.user, actors.branch._id)
                  : actors.recReqs[0],
                body: {
                  bookingId: String(b._id),
                  roomId: String(rm._id),
                  items: [{ catalogItemId: String(catalog[0]._id), quantity: 1 }],
                  notes: 'Dinner in suite',
                },
              });
              await guestServicesService.transitionServiceRequest({
                req: actors.srvReqs[0],
                requestId: s1._id,
                toStatus: 'Accepted',
              });
              await guestServicesService.transitionServiceRequest({
                req: actors.srvReqs[0],
                requestId: s1._id,
                toStatus: 'Delivered',
              });

              const s2 = await guestServicesService.createServiceRequest({
                req: isRashid
                  ? asReq(personasByKey.inhouse.user, actors.branch._id)
                  : actors.recReqs[0],
                body: {
                  bookingId: String(b._id),
                  roomId: String(rm._id),
                  items: [{ catalogItemId: String(catalog[1]._id), quantity: 1 }],
                  notes: 'Currently preparing for evening delivery',
                },
              });
              await guestServicesService.transitionServiceRequest({
                req: actors.srvReqs[0],
                requestId: s2._id,
                toStatus: 'Accepted',
              });
              await guestServicesService.transitionServiceRequest({
                req: actors.srvReqs[0],
                requestId: s2._id,
                toStatus: 'Preparing',
              });
            });
          }

          if (!wakeUpSeeded && isRashid) {
            wakeUpSeeded = true;
            await atTime(realNowMs(), () =>
              guestServicesService.scheduleWakeUpCall({
                req: actors.recReqs[0],
                body: {
                  bookingId: String(b._id),
                  roomId: String(rm._id),
                  scheduledAt: new Date(realNowMs() + 20 * 60_000).toISOString(),
                  recurrence: 'Once',
                  notes: 'Early flight transfer — send morning Arabic coffee with wake-up call',
                },
              })
            );
          }
        }
      });
    }

    // 7b. Departures Due Today
    for (let i = 0; i < res.departureTodayRooms.length; i += 1) {
      const rm = res.departureTodayRooms[i];
      const guest = poolGuests[(i + 20 + cfg.key.charCodeAt(0)) % poolGuests.length];
      const createdMs = localTimestamp(addDays(bToday, -10), cfg.key, 11);
      const checkInMs = localTimestamp(addDays(bToday, -2), cfg.key, 16);

      await runAt(createdMs, async () => {
        const b = await createAndConfirmBooking({
          actorReq: actors.recReqs[0],
          branch: actors.branch,
          guest,
          roomTypeId: rm.roomType._id || rm.roomType,
          ratePlanId: plans.RO._id,
          assignedRoomIds: [rm._id],
          checkInDate: addDays(bToday, -2),
          checkOutDate: bToday,
          adults: 2,
          children: 0,
          paymentMethod: i === 0 ? 'Card' : 'PayAtHotel',
          source: 'Web',
          rng,
        });

        await atTime(checkInMs, () =>
          frontDeskService.executeCheckIn(actors.recReqs[0], b._id, {
            roomAssignments: [{ lineId: String(b.lines[0]._id), roomIds: [String(rm._id)] }],
            idDocument: {
              type: guest.idDocument?.type || 'Passport',
              number: `P${rng.int(2000000, 9999999)}`,
              country: guest.idDocument?.country || 'Pakistan',
            },
            keysIssuedCount: 1,
            keyNumbers: [`K-${rm.roomNumber}`],
          })
        );

        if (cfg.key === 'KHI' && i === 0) {
          await atTime(realNowMs() - 3600_000, () =>
            frontDeskService.requestLateCheckout(actors.recReqs[0], b._id, {
              requestedTime: '15:00',
              reason: 'Evening flight departure from Jinnah International',
            })
          );
        }
      });
    }

    // 7c. Arrivals Due Today
    for (let i = 0; i < res.arrivalTodayRooms.length; i += 1) {
      const rm = res.arrivalTodayRooms[i];
      const vipGuest =
        i === 0
          ? allGuests.find((g) => g.isVip && !personaIds.has(String(g._id))) || poolGuests[0]
          : poolGuests[(i + 35 + cfg.key.charCodeAt(0)) % poolGuests.length];

      await runAt(realNowMs() - (5 + i) * MS_PER_DAY, async () => {
        const b = await createAndConfirmBooking({
          actorReq: actors.recReqs[0],
          branch: actors.branch,
          guest: vipGuest,
          roomTypeId: rm.roomType._id || rm.roomType,
          ratePlanId: plans.BB._id,
          assignedRoomIds: [rm._id],
          checkInDate: bToday,
          checkOutDate: addDays(bToday, rng.int(2, 4)),
          adults: 2,
          children: 0,
          paymentMethod: i % 2 === 0 ? 'Card' : 'PayAtHotel',
          source: 'Web',
          specialRequests: i === 0 ? 'VIP welcome amenity requested' : '',
          rng,
        });

        await emitDomainEvent(DOMAIN_EVENTS.ARRIVAL_DUE, {
          branchId: String(actors.branch._id),
          bookingId: String(b._id),
          reference: b.reference,
          guestName: `${vipGuest.firstName} ${vipGuest.lastName}`,
          dateKey: isoDate(bToday),
        });
      });
    }

    // 7d. Tomorrow Reserved Room (Available -> Reserved)
    if (res.reservedTomorrowRoom) {
      const rm = res.reservedTomorrowRoom;
      const g = poolGuests[(45 + cfg.key.charCodeAt(0)) % poolGuests.length];
      await createAndConfirmBooking({
        actorReq: actors.recReqs[0],
        branch: actors.branch,
        guest: g,
        roomTypeId: rm.roomType._id || rm.roomType,
        ratePlanId: plans.FLEX._id,
        assignedRoomIds: [rm._id],
        checkInDate: addDays(bToday, 1),
        checkOutDate: addDays(bToday, 3),
        adults: 2,
        children: 0,
        paymentMethod: 'Card',
        source: 'Web',
        rng,
      });
      await roomStatusService.transitionRoomStatus({
        req: actors.recReqs[0],
        roomId: rm._id,
        toStatus: 'Reserved',
        reason: 'Pre-blocked VIP arrival for tomorrow',
      });
    }

    // 7e. Today's Housekeeping Live States (Pending, Assigned, In Progress, Completed, Inspected, Rejected)
    for (let i = 0; i < res.dirtyRooms.length; i += 1) {
      const rm = res.dirtyRooms[i];
      await roomStatusService.transitionRoomStatus({
        req: actors.hkSupReq,
        roomId: rm._id,
        toStatus: 'Dirty',
        reason: 'Morning departure turnover pending',
      });
      const t = await housekeepingService.createTask({
        req: actors.hkSupReq,
        branchId: String(actors.branch._id),
        roomId: String(rm._id),
        taskType: 'CheckoutClean',
        priority: i === 0 ? 'High' : 'Medium',
        priorityTag: i === 0 ? 'VIPArrival' : 'Checkout',
        assignedTo: i === 0 ? String(actors.housekeepers[0]._id) : null,
        notes: i === 0 ? 'Prepare for VIP afternoon arrival' : 'Standard departure clean',
        sourceType: 'SeedLive',
        sourceRef: `live-dirty-${cfg.key}-${rm.roomNumber}`,
      });

      if (cfg.key === 'KHI' && i === 0) {
        await housekeepingService.startTask({
          req: actors.hkReqs[0],
          taskId: String(t.task._id),
        });
        const checked = (t.task.checklist || []).map((_, idx) => ({ index: idx, checked: true }));
        await housekeepingService.updateTaskProgress({
          req: actors.hkReqs[0],
          taskId: String(t.task._id),
          checklist: checked,
        });
        await housekeepingService.finishTask({
          req: actors.hkReqs[0],
          taskId: String(t.task._id),
        });
        await housekeepingService.inspectTask({
          req: actors.hkSupReq,
          taskId: String(t.task._id),
          decision: 'Reject',
          comment: 'Balcony glass smudges — please re-polish before VIP check-in.',
        });
      }
    }

    if (res.cleaningRoom) {
      const rm = res.cleaningRoom;
      await roomStatusService.transitionRoomStatus({
        req: actors.hkSupReq,
        roomId: rm._id,
        toStatus: 'Dirty',
        reason: 'Morning departure turnover',
      });
      const createdTask = await housekeepingService.createTask({
        req: actors.hkSupReq,
        branchId: String(actors.branch._id),
        roomId: String(rm._id),
        taskType: 'CheckoutClean',
        priority: 'High',
        assignedTo: String(actors.housekeepers[1]._id),
        sourceType: 'SeedLive',
        sourceRef: `live-cleaning-${cfg.key}-${rm.roomNumber}`,
      });
      await housekeepingService.startTask({
        req: actors.hkReqs[1],
        taskId: String(createdTask.task._id),
      });
    }

    for (let i = 0; i < res.readyRooms.length; i += 1) {
      const rm = res.readyRooms[i];
      await roomStatusService.transitionRoomStatus({
        req: actors.hkSupReq,
        roomId: rm._id,
        toStatus: 'Dirty',
        reason: 'Morning refresh cycle',
      });
      const createdTask = await housekeepingService.createTask({
        req: actors.hkSupReq,
        branchId: String(actors.branch._id),
        roomId: String(rm._id),
        taskType: i === 0 ? 'CheckoutClean' : 'Inspection',
        priority: 'Medium',
        assignedTo: String(actors.housekeepers[2]._id),
        sourceType: 'SeedLive',
        sourceRef: `live-ready-${cfg.key}-${rm.roomNumber}`,
      });
      await housekeepingService.startTask({
        req: actors.hkReqs[2],
        taskId: String(createdTask.task._id),
      });
      const allChecked = (createdTask.task.checklist || []).map((_, idx) => ({
        index: idx,
        checked: true,
      }));
      await housekeepingService.updateTaskProgress({
        req: actors.hkReqs[2],
        taskId: String(createdTask.task._id),
        checklist: allChecked,
      });
      await housekeepingService.finishTask({
        req: actors.hkReqs[2],
        taskId: String(createdTask.task._id),
      });
      if (i === 0) {
        await housekeepingService.inspectTask({
          req: actors.hkSupReq,
          taskId: String(createdTask.task._id),
          decision: 'Pass',
          comment: 'Supervisor QA passed',
        });
      }
    }

    const todayIso = isoDate(bToday);
    for (let h = 0; h < actors.housekeepers.length; h += 1) {
      await housekeepingService.markStaffAttendance({
        req: actors.hkSupReq,
        branchId: String(actors.branch._id),
        staffId: String(actors.housekeepers[h]._id),
        status: h === 3 ? 'Absent' : 'Present',
        date: todayIso,
        reason: h === 3 ? 'Scheduled personal leave' : '',
      });
    }
    if (cfg.key !== 'LHE') {
      await housekeepingService.createLostFound({
        req: actors.hkSupReq,
        body: {
          branchId: String(actors.branch._id),
          roomId: String(res.readyRooms[0]?._id || roomsByBranch[cfg.key][0]._id),
          itemName: cfg.key === 'KHI' ? 'Silver Fountain Pen' : 'Wireless Earbuds Case',
          category: cfg.key === 'KHI' ? 'Personal' : 'Electronics',
          description: 'Found on writing desk during morning turnover.',
          location: 'Suite Desk Drawer',
        },
      });
    }

    // 7f. 2 Maintenance Rooms (KHI, LHE) & 1 Out-of-Order Block (DXB)
    if (res.maintenanceRoom) {
      const rm = res.maintenanceRoom;
      const tech = actors.technicians[0];
      const ticket = await maintenanceService.createTicket({
        req: actors.hkSupReq,
        body: {
          branchId: String(actors.branch._id),
          roomId: String(rm._id),
          title:
            cfg.key === 'KHI'
              ? 'HVAC Compressor Vibration & Cooling Fault'
              : 'Bathroom Concealed Valve Leak Inspection',
          description:
            cfg.key === 'KHI'
              ? 'Thermostat fails to cool below 24°C and fan motor hums noticeably.'
              : 'Dampness noticed behind shower mixer plate; plumber inspecting seal.',
          category: cfg.key === 'KHI' ? 'HVAC' : 'Plumbing',
          severity: 'Major',
          priority: 'High',
          assignedTo: String(tech._id),
          roomImpact: 'Maintenance',
          expectedReturnDate: isoDate(addDays(bToday, 2)),
        },
      });
      await maintenanceService.transitionTicketStatus({
        req: actors.techReqs[0],
        ticketId: ticket._id,
        toStatus: 'In Progress',
        reason: 'Parts ordered from central store; room held in Maintenance',
      });
    }

    if (res.oooRoom) {
      const rm = res.oooRoom;
      const tech = actors.technicians[1];
      const ticket = await maintenanceService.createTicket({
        req: actors.mgrReq,
        body: {
          branchId: String(actors.branch._id),
          roomId: String(rm._id),
          title: 'Balcony Sliding Door Track & Seal Replacement',
          description:
            'Heavy coastal wind damaged lower sliding track; room placed Out of Order until glazing contractor completes replacement.',
          category: 'Carpentry',
          severity: 'Critical',
          priority: 'Urgent',
          assignedTo: String(tech._id),
          roomImpact: 'Out of Order',
          expectedReturnDate: isoDate(addDays(bToday, 4)),
        },
      });
      await maintenanceService.transitionTicketStatus({
        req: actors.techReqs[1],
        ticketId: ticket._id,
        toStatus: 'Waiting for Parts',
        reason: 'Awaiting custom marine-grade aluminium track from supplier',
      });
    }

    const freeRoom = roomsByBranch[cfg.key].find((r) => !protectedTodayRoomIds.has(String(r._id)));
    await maintenanceService.createTicket({
      req: actors.recReqs[0],
      body: {
        branchId: String(actors.branch._id),
        roomId: freeRoom ? String(freeRoom._id) : null,
        location: cfg.key === 'LHE' ? 'Courtyard Fountain Pump' : 'Lobby Chandelier Dimmer',
        title:
          cfg.key === 'KHI'
            ? 'Smart TV Casting Module Reset'
            : cfg.key === 'LHE'
              ? 'Courtyard Fountain Timer Calibration'
              : 'Lobby Lighting Scene Panel Flicker',
        description: 'Reported during morning duty walkthrough; awaiting technician review.',
        category: cfg.key === 'KHI' ? 'IT' : 'Electrical',
        severity: 'Minor',
        priority: 'Medium',
        roomImpact: 'None',
      },
    });
  }

  // 7g. Upcoming persona booking: Zainab Farooqui (Lahore, +5 days)
  const zainab = personasByKey.upcoming;
  await createAndConfirmBooking({
    actorReq: asReq(zainab.user, branches.LHE._id),
    branch: branches.LHE,
    guest: zainab.guest,
    roomTypeId: roomTypesByBranch.LHE.PRM._id,
    ratePlanId: ratePlansByBranch.LHE.BB._id,
    assignedRoomIds: [],
    checkInDate: addDays(branchTodayByKey.LHE, 5),
    checkOutDate: addDays(branchTodayByKey.LHE, 8),
    adults: 2,
    children: 0,
    paymentMethod: 'Card',
    source: 'Web',
    specialRequests: 'Quiet courtyard room preferred; arriving around 15:00.',
    rng,
  });

  // High-occupancy future days (+6..+9) for PricingSuggestion + scattered future bookings
  for (const cfg of BRANCHES) {
    const bToday = branchTodayByKey[cfg.key];
    const actors = actorsByBranch[cfg.key];
    const plans = ratePlansByBranch[cfg.key];
    const dlxRooms = roomsByBranch[cfg.key].filter((r) => r.roomType?.code === 'DLX');
    const prmRooms = roomsByBranch[cfg.key].filter((r) => r.roomType?.code === 'PRM');

    const peakDlxQty = Math.max(1, dlxRooms.length - 2);
    const peakPrmQty = Math.max(1, prmRooms.length - 2);
    const groupGuest = poolGuests[cfg.key.charCodeAt(0) % poolGuests.length];

    await reservationService.createBooking(actors.recReqs[0], {
      branchId: String(actors.branch._id),
      guestId: String(groupGuest._id),
      lines: [
        {
          roomTypeId: String(roomTypesByBranch[cfg.key].DLX._id),
          quantity: peakDlxQty,
          adults: peakDlxQty * 2,
          children: 0,
          ratePlanId: String(plans.BB._id),
        },
        {
          roomTypeId: String(roomTypesByBranch[cfg.key].PRM._id),
          quantity: peakPrmQty,
          adults: peakPrmQty * 2,
          children: 0,
          ratePlanId: String(plans.BB._id),
        },
      ],
      checkIn: isoDate(addDays(bToday, 6)),
      checkOut: isoDate(addDays(bToday, 10)),
      adults: (peakDlxQty + peakPrmQty) * 2,
      children: 0,
      paymentMethod: 'PayAtHotel',
      confirmImmediately: true,
      source: 'Corporate',
      groupName: `${cfg.address.city} Winter Executive Retreat`,
    });

    for (let u = 0; u < 6; u += 1) {
      const startOff = u < 3 ? rng.int(1, 3) : rng.int(11, 25);
      const nights = u < 3 ? 2 : rng.int(2, 4);
      const rtCode = rng.pick(['EXS', 'FAM', 'DLX', 'PRM']);
      const g = poolGuests[(u * 3 + 10) % poolGuests.length];
      await reservationService.createBooking(actors.recReqs[0], {
        branchId: String(actors.branch._id),
        guestId: String(g._id),
        lines: [
          {
            roomTypeId: String(roomTypesByBranch[cfg.key][rtCode]._id),
            quantity: 1,
            adults: 2,
            children: 0,
            ratePlanId: String(plans[rng.pick(['RO', 'BB', 'FLEX'])]._id),
          },
        ],
        checkIn: isoDate(addDays(bToday, startOff)),
        checkOut: isoDate(addDays(bToday, startOff + nights)),
        adults: 2,
        children: 0,
        paymentMethod: u % 2 === 0 ? 'Cash' : 'PayAtHotel',
        confirmImmediately: true,
        source: 'Web',
      });
    }
  }

  // 7h. One Pending Refund Approval
  const existingPendingRefunds = await Refund.countDocuments({ status: 'Pending' });
  if (existingPendingRefunds === 0) {
    const candidatePay = await Payment.findOne({
      branch: branches.KHI._id,
      method: 'Card',
      status: 'Succeeded',
      isRefund: false,
      amountMinor: { $gte: 100_000 },
    })
      .sort({ createdAt: -1 })
      .lean();
    if (candidatePay) {
      const refundMinor = Math.max(
        3_000_000,
        Math.min(candidatePay.amountMinor, Math.round(candidatePay.amountMinor * 0.5))
      );
      await billingService.requestOrIssueRefund(actorsByBranch.KHI.recReqs[0], candidatePay.folio, {
        paymentId: String(candidatePay._id),
        amountMinor: Math.min(candidatePay.amountMinor, refundMinor),
        reason: 'Guest shortened stay due to airline schedule change — awaiting manager approval',
        submitForApproval: true,
      });
    }
  }

  // 7i. Dynamic Pricing Suggestions
  await pricingSuggestionsService.generatePricingSuggestions({
    horizonDays: 14,
    now: realNow,
  });

  // 7j. Announcements, Contact Enquiries & Unread Notifications
  const adminReq = asReq(adminUser, null);
  await notificationService.createAnnouncement(adminReq, {
    title: 'Winter Peak Occupancy & Service Standards',
    message:
      'High occupancy expected through Year-End across Karachi, Lahore and Dubai. Please prioritise pre-checked-in VIP arrivals and 20-minute room-service SLA targets.',
    audience: 'AllStaff',
    severity: 'Info',
    showBanner: true,
    isPinned: true,
    startsAt: addDays(branchTodayByKey.KHI, -1).toISOString(),
    endsAt: addDays(branchTodayByKey.KHI, 30).toISOString(),
  });
  await notificationService.createAnnouncement(adminReq, {
    title: 'Festive Seasonal Dining & Spa Privileges',
    message:
      'Complimentary evening chai and late check-out privileges are available to Loyalty members this month. Ask your concierge or book directly in the Guest Portal.',
    audience: 'Guests',
    severity: 'Info',
    showBanner: true,
    isPinned: false,
    startsAt: addDays(branchTodayByKey.KHI, -1).toISOString(),
    endsAt: addDays(branchTodayByKey.KHI, 30).toISOString(),
  });

  for (const [bKey, name, email, subject, message] of [
    [
      'KHI',
      'Tariq Mehmood Consulting',
      'events@tmconsulting.example',
      'Executive Board Retreat (12 Suites, Jan 2027)',
      'Looking to reserve twelve sea-facing rooms and a private dining room for three nights.',
    ],
    [
      'LHE',
      'Sanaullah & Co.',
      'hospitality@sanaullah.example',
      'Private Courtyard Reception Enquiry',
      'Could your Lahore culinary team host a 60-guest heritage dinner next month?',
    ],
    [
      'DXB',
      'Nadia Al Hashimi',
      'nadia.hashimi@dubaievents.example',
      'Chauffeur Meet-and-Greet from DXB Terminal 3',
      'Arriving on Emirates EK004; please arrange an executive sedan transfer for our family suite booking.',
    ],
  ]) {
    await publicSiteService.submitContactEnquiry(
      { ip: '127.0.0.1' },
      {
        branchId: String(branches[bKey]._id),
        name,
        email,
        phone: branches[bKey].phone,
        subject,
        message,
      }
    );
  }

  const allDemoUsers = [
    adminUser,
    ...Object.values(staffByBranch).flat(),
    ...Object.values(personasByKey).map((p) => p.user),
  ];
  await runPool(allDemoUsers, 10, async (u) => {
    const unread = await Notification.countDocuments({ user: u._id, isRead: false });
    if (unread === 0) {
      const isGuest = u.role?.name === 'Guest';
      await notificationService.dispatchNotification({
        userIds: [u._id],
        branchId: u.branches?.[0] || branches.KHI._id,
        category: isGuest ? 'Reservations' : 'System',
        eventType: 'seed.welcome_alert',
        priority: 'Normal',
        title: isGuest
          ? 'Welcome to Your LuxuryStay Guest Portal'
          : 'Daily Shift Briefing Available',
        body: isGuest
          ? 'Manage upcoming stays, complete digital pre-check-in, order room service and view your loyalty benefits.'
          : 'Live reservations, housekeeping board, open maintenance tickets and today’s arrivals are ready for review.',
        link: isGuest ? '/portal' : '/console/dashboard',
        dedupeKey: `seed-unread-${u._id}`,
      });
    }
  });

  return {
    bookingCount: await Booking.countDocuments({ isDeleted: false }),
    invoiceCount: await Invoice.countDocuments(),
    creditNoteCount: await CreditNote.countDocuments(),
    refundCount: await Refund.countDocuments(),
    pendingRefunds: await Refund.countDocuments({ status: 'Pending' }),
    feedbackCount: await Feedback.countDocuments(),
    ticketCount: await MaintenanceTicket.countDocuments(),
    taskCount: await HousekeepingTask.countDocuments(),
    serviceCount: await ServiceRequest.countDocuments(),
    suggestionCount: await PricingSuggestion.countDocuments({ status: 'Pending' }),
    dueWakeUps: await WakeUpCall.countDocuments({ status: { $in: ['Scheduled', 'Due'] } }),
    guestCount: await GuestProfile.countDocuments({ isDeleted: false, mergedInto: null }),
    cnCount,
    approvedRefundsCount,
  };
}
