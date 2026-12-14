import { GuestProfile, LoyaltyAccount, User } from '../../models/index.js';
import * as authService from '../../services/auth.service.js';
import * as guestService from '../../services/guest.service.js';
import { ensureLoyaltyAccountForGuest } from '../../services/loyalty.service.js';
import {
  DUPLICATE_PROFILES,
  FLAGGED_GUEST,
  GUEST_PERSONAS,
  buildGuestPool,
} from '../data/people.js';
import { asReq, DEFAULT_DEMO_PASSWORD } from '../lib/context.js';
import { runPool } from '../lib/random.js';

function makeIdNumber(idType, index, rng) {
  if (idType === 'NationalID') {
    return `${rng.int(42101, 42501)}-${rng.int(1000000, 9999999)}-${(index % 9) + 1}`;
  }
  return `P${String(100450 + index * 17).padStart(7, '0')}`;
}

function idCountryForNationality(nationality) {
  if (nationality === 'Pakistani') return 'Pakistan';
  if (nationality === 'British') return 'United Kingdom';
  if (nationality === 'Emirati') return 'United Arab Emirates';
  if (nationality === 'Saudi') return 'Saudi Arabia';
  if (nationality === 'American') return 'United States';
  if (nationality === 'Indian') return 'India';
  if (nationality === 'German') return 'Germany';
  if (nationality === 'Chinese') return 'China';
  if (nationality === 'Turkish') return 'Turkey';
  if (nationality === 'Canadian') return 'Canada';
  return 'Pakistan';
}

// Guest profiles: portal test accounts, general guest pool, duplicate pairs, and one DNR guest
export async function seedGuests({ adminUser, branches, staffByBranch, demoPasswordHash, rng }) {
  const adminReq = asReq(adminUser, null);
  const khiMgr = staffByBranch.KHI.find((u) => u.role?.name === 'Branch Manager') || adminUser;
  const khiMgrReq = asReq(khiMgr, branches.KHI._id);

  const poolSpecs = buildGuestPool(rng);
  const personasByKey = {};
  const guestUsers = [];
  const allGuests = [];
  const primaryMergeIds = new Map();

  let seqIdx = 1;

  // 1. Pool guests (including the 5 portal personas)
  const preparedPool = poolSpecs.map((spec) => {
    seqIdx += 1;
    return {
      spec,
      idNumber: makeIdNumber(spec.idType, seqIdx, rng),
    };
  });

  const personaEntries = preparedPool.filter((p) => p.spec.persona);
  const regularEntries = preparedPool.filter((p) => !p.spec.persona);

  for (const { spec, idNumber } of personaEntries) {
    let userDoc = await User.findOne({ email: spec.email, isDeleted: false }).populate('role');
    if (!userDoc) {
      await authService.registerGuest(
        {
          email: spec.email,
          password: DEFAULT_DEMO_PASSWORD,
          firstName: spec.firstName,
          lastName: spec.lastName,
          phone: spec.phone,
          consents: {
            termsAccepted: true,
            privacyAccepted: true,
            dataProcessing: true,
            marketingEmail: true,
          },
        },
        { precomputedPasswordHash: demoPasswordHash }
      );
      userDoc = await User.findOne({ email: spec.email }).populate('role');
    }

    await User.updateOne(
      { _id: userDoc._id },
      {
        $set: {
          passwordHash: demoPasswordHash,
          status: 'Active',
          isEmailVerified: true,
          emailVerificationTokenHash: '',
          emailVerificationExpiresAt: null,
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockUntil: null,
          'twoFactor.enabled': false,
        },
      }
    );
    userDoc = await User.findById(userDoc._id).populate('role');

    let guestDoc = await GuestProfile.findById(userDoc.guestProfile);
    const { maskedNumber, last4 } = GuestProfile.maskIdNumber(idNumber);
    await GuestProfile.updateOne(
      { _id: guestDoc._id },
      {
        $set: {
          phone: spec.phone,
          nationality: spec.nationality,
          preferences: spec.preferences,
          vipTier: spec.vipTier || 'None',
          isVip: Boolean(spec.vipTier && spec.vipTier !== 'None'),
          tags: spec.vipTier === 'Gold' ? ['VIP', 'Repeat'] : ['PortalUser'],
          idDocument: {
            type: spec.idType,
            maskedNumber,
            fullNumber: idNumber,
            last4,
            country: idCountryForNationality(spec.nationality),
            expiryDate: new Date(Date.UTC(2030, 5, 15)),
          },
        },
      }
    );
    guestDoc = await GuestProfile.findById(guestDoc._id);
    await ensureLoyaltyAccountForGuest(guestDoc._id);

    personasByKey[spec.persona] = {
      ...spec,
      guest: guestDoc,
      user: userDoc,
    };
    guestUsers.push({ user: userDoc, persona: spec });
    allGuests.push(guestDoc);
  }

  const createdRegularGuests = await runPool(regularEntries, 6, async ({ spec, idNumber }) => {
    let guestDoc = await GuestProfile.findOne({ email: spec.email, isDeleted: false });
    if (!guestDoc) {
      const res = await guestService.createGuest(adminReq, {
        firstName: spec.firstName,
        lastName: spec.lastName,
        email: spec.email,
        phone: spec.phone,
        nationality: spec.nationality,
        idDocument: {
          type: spec.idType,
          number: idNumber,
          country: idCountryForNationality(spec.nationality),
          expiryDate: '2030-06-15',
        },
        preferences: spec.preferences,
        tags: spec.vipTier && spec.vipTier !== 'None' ? ['VIP'] : [],
        isVip: Boolean(spec.vipTier && spec.vipTier !== 'None'),
        vipTier: spec.vipTier || 'None',
      });
      guestDoc = await GuestProfile.findById(res.guest._id);
    }

    if (!guestDoc.loyaltyAccount) {
      await ensureLoyaltyAccountForGuest(guestDoc._id);
    }
    return guestDoc;
  });
  allGuests.push(...createdRegularGuests);

  // 2. Four duplicate pairs (4 primaries + 4 duplicates = 8 profiles)
  for (const pair of DUPLICATE_PROFILES) {
    seqIdx += 1;
    let primaryDoc = await GuestProfile.findOne({ email: pair.primary.email, isDeleted: false });
    if (!primaryDoc) {
      const res = await guestService.createGuest(adminReq, {
        firstName: pair.primary.firstName,
        lastName: pair.primary.lastName,
        email: pair.primary.email,
        phone: pair.primary.phone,
        nationality: pair.nationality,
        idDocument: {
          type: pair.idType,
          number: makeIdNumber(pair.idType, seqIdx, rng),
          country: idCountryForNationality(pair.nationality),
          expiryDate: '2031-04-01',
        },
        tags: ['Repeat'],
      });
      primaryDoc = await GuestProfile.findById(res.guest._id);
      await ensureLoyaltyAccountForGuest(primaryDoc._id);
    }
    primaryMergeIds.set(pair.primary.email, primaryDoc);
    allGuests.push(primaryDoc);

    let dupDoc = await GuestProfile.findOne({ email: pair.email, isDeleted: false });
    if (!dupDoc) {
      const res = await guestService.createGuest(adminReq, {
        firstName: pair.firstName,
        lastName: pair.lastName,
        email: pair.email,
        phone: pair.phone,
        nationality: pair.nationality,
        tags: ['PossibleDuplicate'],
      });
      dupDoc = await GuestProfile.findById(res.guest._id);
      await guestService.addGuestNote(khiMgrReq, String(dupDoc._id), {
        note: `Created from walk-in desk enquiry; matches phone ${pair.phone} for ${pair.primary.firstName} ${pair.primary.lastName}.`,
      });
    }
    allGuests.push(dupDoc);
  }

  // 3. One flagged Do-Not-Rent guest
  let flaggedDoc = await GuestProfile.findOne({ email: FLAGGED_GUEST.email, isDeleted: false });
  if (!flaggedDoc) {
    const res = await guestService.createGuest(adminReq, {
      firstName: FLAGGED_GUEST.firstName,
      lastName: FLAGGED_GUEST.lastName,
      email: FLAGGED_GUEST.email,
      phone: FLAGGED_GUEST.phone,
      nationality: FLAGGED_GUEST.nationality,
      idDocument: {
        type: FLAGGED_GUEST.idType,
        number: 'P99881122',
        country: 'United Kingdom',
        expiryDate: '2029-11-20',
      },
      tags: ['Incident', 'DoNotRent'],
    });
    await guestService.updateGuest(khiMgrReq, String(res.guest._id), {
      doNotRent: true,
      doNotRentReason: FLAGGED_GUEST.reason,
    });
    await guestService.addGuestNote(khiMgrReq, String(res.guest._id), {
      note: 'Front desk supervisor note: escalated to branch manager on 18 Sep 2026.',
    });
    flaggedDoc = await GuestProfile.findById(res.guest._id);
  }
  allGuests.push(flaggedDoc);

  // Ensure loyalty tier summary count is consistent
  const loyaltyCount = await LoyaltyAccount.countDocuments();
  return {
    allGuests,
    personasByKey,
    guestUsers,
    flaggedGuest: flaggedDoc,
    duplicatePrimaries: primaryMergeIds,
    loyaltyCount,
    personaDefs: GUEST_PERSONAS,
  };
}
