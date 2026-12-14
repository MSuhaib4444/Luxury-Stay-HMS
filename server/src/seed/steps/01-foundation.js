import { syncSystemRoles } from '../../config/permissions.js';
import {
  Amenity,
  Branch,
  ChecklistTemplate,
  PolicyTemplate,
  Room,
  RoomType,
  ServiceCatalogItem,
  ServiceCharge,
  SupplyItem,
  TaxRule,
  User,
} from '../../models/index.js';
import * as branchService from '../../services/branch.service.js';
import * as guestServicesService from '../../services/guestServices.service.js';
import * as housekeepingService from '../../services/housekeeping.service.js';
import { ensureDefaultLoyaltyTiers } from '../../services/loyalty.service.js';
import * as roomService from '../../services/room.service.js';
import * as roomTypeService from '../../services/roomType.service.js';
import * as settingsService from '../../services/settings.service.js';
import * as userService from '../../services/user.service.js';
import { hashPassword } from '../../utils/password.js';
import { slugify } from '../../utils/slugify.js';
import {
  AMENITIES,
  AMENITY_SETS,
  BRANCHES,
  ROOM_TYPE_DESCRIPTIONS,
  SERVICE_CATALOG,
  SUPPLY_ITEMS,
  roomTypeGallery,
  serviceCategoryImage,
} from '../data/catalog.js';
import { STAFF_BY_BRANCH, SUPER_ADMIN } from '../data/people.js';
import { asReq, DEFAULT_DEMO_PASSWORD } from '../lib/context.js';
import { runPool } from '../lib/random.js';

const CHECKLIST_DEFS = [
  {
    name: 'Standard Departure Clean',
    taskType: 'CheckoutClean',
    items: [
      { label: 'Strip bed linen and remake with crisp percale sheets', required: true },
      { label: 'Sanitise bathroom, marble vanity, and glass shower', required: true },
      { label: 'Replenish bath robes, towels, and botanical amenities', required: true },
      { label: 'Vacuum carpets, dust fixtures, and polish mirrors', required: true },
      { label: 'Inspect minibar, espresso station, and room electronics', required: true },
    ],
  },
  {
    name: 'Stayover Refresh',
    taskType: 'Stayover',
    items: [
      { label: 'Make bed neatly and fluff pillows', required: true },
      { label: 'Replace used towels and tidy bathroom', required: true },
      { label: 'Empty bins and refresh glassware and water', required: true },
      { label: 'Light vacuum and arrange guest items neatly', required: false },
    ],
  },
  {
    name: 'Quarterly Deep Clean',
    taskType: 'DeepClean',
    items: [
      { label: 'Move furniture and deep vacuum carpets and under bed', required: true },
      { label: 'Descale showerheads, grout lines, and marble polish', required: true },
      { label: 'Clean HVAC vents, drapery, and window interiors', required: true },
      { label: 'Rotate mattress and steam upholstery', required: true },
      { label: 'Verify lighting scenes, safe battery, and HVAC calibration', required: true },
    ],
  },
  {
    name: 'Evening Turndown Service',
    taskType: 'Turndown',
    items: [
      { label: 'Draw curtains and dim ambient bedside lighting', required: true },
      { label: 'Fold back coverlet and place evening slippers', required: true },
      { label: 'Refresh ice bucket and water carafes', required: false },
    ],
  },
  {
    name: 'Supervisor QA Inspection',
    taskType: 'Inspection',
    items: [
      { label: 'Verify signature room scent, temperature, and lighting', required: true },
      { label: 'Inspect linen presentation and spotless bath finish', required: true },
      { label: 'Confirm amenity count and welcome stationery', required: true },
    ],
  },
];

function computeRoomFloorAssignments(branchCfg) {
  const floors = branchCfg.floors;
  const plan = [];
  const floorSlots = new Map(floors.map((f) => [f, 1]));
  const totalFloors = floors.length;

  branchCfg.roomTypes.forEach(([code, , slugKey, , count], rtIdx) => {
    const isTop = slugKey === 'presidential';
    const isUpper = slugKey === 'executive' || slugKey === 'family';
    const startFloorIdx = isTop
      ? totalFloors - 1
      : isUpper
        ? Math.max(0, totalFloors - 2)
        : Math.min(rtIdx, Math.max(0, totalFloors - 3));

    const roomsForType = [];
    for (let i = 0; i < count; i += 1) {
      const floorIdx = isTop
        ? totalFloors - 1
        : isUpper
          ? Math.max(0, totalFloors - 2 + (i % 2))
          : (startFloorIdx + Math.floor(i / 6)) % Math.max(1, totalFloors - 1);
      const floor = floors[floorIdx];
      const seq = floorSlots.get(floor) || 1;
      floorSlots.set(floor, seq + 1);
      const roomNumber = `${floor}${String(seq).padStart(2, '0')}`;
      roomsForType.push({
        roomNumber,
        floor,
        wing:
          branchCfg.key === 'KHI'
            ? seq % 2 === 0
              ? 'Arabian Sea Wing'
              : 'Clifton Wing'
            : branchCfg.key === 'LHE'
              ? seq % 2 === 0
                ? 'Haveli Courtyard'
                : 'Badshahi Terrace'
              : seq % 2 === 0
                ? 'Marina Promenade'
                : 'Gulf Horizon',
        isAccessible: slugKey === 'deluxe' && i === 0,
        features:
          slugKey === 'presidential'
            ? ['Panoramic View', 'Private Terrace', 'Dining Salon']
            : slugKey === 'executive' || slugKey === 'family'
              ? ['Corner Suite', 'High Floor', 'Connecting Option']
              : i % 3 === 0
                ? ['Balcony', 'Quiet Wing']
                : ['High Floor'],
      });
    }
    plan.push({ code, slugKey, rooms: roomsForType });
  });
  return plan;
}

// Foundation data: roles, loyalty tiers, admin, branches, rooms, staff, and catalogs
export async function seedFoundation() {
  const roles = await syncSystemRoles();
  const loyaltyTiers = await ensureDefaultLoyaltyTiers();
  const demoPasswordHash = await hashPassword(DEFAULT_DEMO_PASSWORD);

  // 1. Super Admin
  let adminUser = await User.findOne({ email: SUPER_ADMIN.email, isDeleted: false });
  if (!adminUser) {
    adminUser = await User.create({
      email: SUPER_ADMIN.email,
      passwordHash: demoPasswordHash,
      firstName: SUPER_ADMIN.firstName,
      lastName: SUPER_ADMIN.lastName,
      phone: SUPER_ADMIN.phone,
      jobTitle: SUPER_ADMIN.jobTitle,
      role: roles['Super Admin']._id,
      branches: [],
      status: 'Active',
      isEmailVerified: true,
      mustChangePassword: false,
      failedLoginAttempts: 0,
      lockUntil: null,
      twoFactor: { enabled: false },
    });
  } else {
    await User.updateOne(
      { _id: adminUser._id },
      {
        $set: {
          passwordHash: demoPasswordHash,
          status: 'Active',
          isEmailVerified: true,
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockUntil: null,
          'twoFactor.enabled': false,
        },
      }
    );
    adminUser = await User.findById(adminUser._id);
  }
  const adminPop = await User.findById(adminUser._id).populate('role');
  const adminReq = asReq(adminPop, null);

  // 2. Global settings (explicitly disable forced admin 2FA so demo logins go straight to dashboard)
  await settingsService.updateSettings(adminReq, {
    scope: 'global',
    values: {
      'general.hotelGroupName': 'LuxuryStay Hospitality',
      'general.supportEmail': 'concierge@luxurystay.example',
      'auth.enforceAdmin2FA': false,
      'governance.auditRetentionDays': 730,
      'feedback.lowRatingThreshold': 3,
      'feedback.complaintSlaHours': 24,
      'booking.holdMinutes': 15,
    },
  });

  // 3. Global Amenities
  const amenityByKey = new Map();
  for (let idx = 0; idx < AMENITIES.length; idx += 1) {
    const [name, key, category, icon] = AMENITIES[idx];
    const generatedSlug = slugify(name);
    let doc = await Amenity.findOne({ slug: { $in: [key, generatedSlug] } }).lean();
    if (!doc) {
      const res = await settingsService.createMasterItem(adminReq, 'amenities', {
        name,
        icon,
        amenityCategory: category,
        sortOrder: idx + 1,
        isActive: true,
      });
      doc = res.item;
    }
    amenityByKey.set(key, doc);
  }

  // 4. Branches, Taxes, Policies, Room Types, Rooms, Staff, Catalogs
  const branches = {};
  const roomTypesByBranch = {};
  const roomsByBranch = {};
  const staffByBranch = {};
  const serviceCatalogByBranch = {};

  for (const cfg of BRANCHES) {
    let branch = await Branch.findOne({ code: cfg.code, isDeleted: false });
    if (!branch) {
      const created = await branchService.createBranch(adminReq, {
        name: cfg.name,
        code: cfg.code,
        timezone: cfg.timezone,
        currency: cfg.currency,
        email: cfg.email,
        phone: cfg.phone,
        address: cfg.address,
        coordinates: cfg.coordinates,
        starRating: cfg.starRating,
        description: cfg.description,
        gallery: cfg.gallery,
        facilities: cfg.facilities,
        checkInTime: cfg.checkInTime,
        checkOutTime: cfg.checkOutTime,
        status: 'Active',
        isActive: true,
      });
      branch = created.branch;
    }
    branches[cfg.key] = branch;

    // Branch settings
    await settingsService.updateSettings(adminReq, {
      scope: 'branch',
      branchId: branch._id,
      values: cfg.settings,
    });

    // Tax rules
    for (const tax of cfg.taxRules) {
      const existsTax = await TaxRule.findOne({ branch: branch._id, code: tax.code }).lean();
      if (!existsTax) {
        await settingsService.createTaxRule(adminReq, {
          branch: String(branch._id),
          name: tax.name,
          code: tax.code,
          ratePercent: tax.ratePercent,
          appliesTo: ['Room', 'Service'],
          isInclusive: false,
          isCompound: false,
          isActive: true,
        });
      }
    }

    // Service charge
    const existingSc = await ServiceCharge.findOne({ branch: branch._id }).lean();
    if (!existingSc && cfg.serviceChargePercent > 0) {
      await settingsService.createServiceCharge(adminReq, {
        branch: String(branch._id),
        name: 'Hospitality Service Charge',
        ratePercent: cfg.serviceChargePercent,
        flatMinor: 0,
        appliesTo: ['Room', 'Service'],
        isActive: true,
      });
    }

    // Policies per branch
    const existingPolicies = await PolicyTemplate.find({ branch: branch._id }).lean();
    if (existingPolicies.length === 0) {
      const cancelHours = cfg.key === 'KHI' ? 24 : 48;
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: 'Standard Flexible Cancellation',
        type: 'Cancellation',
        freeCancelHours: cancelHours,
        penaltyType: 'FirstNight',
        penaltyValue: 100,
        description: `Complimentary cancellation up to ${cancelHours} hours before check-in; first night fee thereafter.`,
        isDefault: true,
      });
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: 'Non-Refundable Advance Policy',
        type: 'Cancellation',
        freeCancelHours: 0,
        penaltyType: 'Percent',
        penaltyValue: 100,
        description: 'Prepaid promotional rate; non-refundable after confirmation.',
        isDefault: false,
      });
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: `Standard ${cfg.depositPercent}% Reservation Deposit`,
        type: 'Deposit',
        depositPercent: cfg.depositPercent,
        description: `${cfg.depositPercent}% deposit required at booking confirmation; balance settled at check-in.`,
        isDefault: true,
      });
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: 'Full Prepayment Deposit',
        type: 'Deposit',
        depositPercent: 100,
        description: 'Full stay prepayment required upon reservation.',
        isDefault: false,
      });
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: 'Standard No-Show Fee',
        type: 'NoShow',
        penaltyType: 'FirstNight',
        penaltyValue: 100,
        graceHours: 6,
        description: 'Unarrived reservations 6 hours past check-in incur one night room fee.',
        isDefault: true,
      });
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: 'Late Check-Out Allowance',
        type: 'LateCheckout',
        feeMinor: cfg.settings['frontDesk.lateCheckoutFeeMinor'],
        graceHours: 1,
        description: '1-hour courtesy grace; standard late departure fee applies until 16:00.',
        isDefault: true,
      });
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: 'Early Check-In Policy',
        type: 'EarlyCheckin',
        feeMinor: cfg.settings['frontDesk.earlyCheckInFeeMinor'],
        graceHours: 1,
        description:
          'Subject to room readiness; early check-in fee applies before standard check-in.',
        isDefault: true,
      });
      await settingsService.createPolicyTemplate(adminReq, {
        branch: String(branch._id),
        name: 'Family & Pet Policy',
        type: 'ChildAndPet',
        childFreeAge: 12,
        petsAllowed: false,
        petFeeMinor: 0,
        description:
          'Children 12 and under stay complimentary with existing bedding. Pets are not permitted.',
        isDefault: true,
      });
    }

    // Room types (5 per branch)
    roomTypesByBranch[cfg.key] = {};
    for (let idx = 0; idx < cfg.roomTypes.length; idx += 1) {
      const [
        code,
        name,
        slugKey,
        baseRateMinor,
        ,
        view,
        maxAdults,
        maxChildren,
        sizeSqm,
        bedConfig,
      ] = cfg.roomTypes[idx];
      let rt = await RoomType.findOne({ branch: branch._id, code }).lean();
      if (!rt) {
        const amenityIds = (AMENITY_SETS[slugKey] || [])
          .map((k) => amenityByKey.get(k)?._id)
          .filter(Boolean);
        const res = await roomTypeService.createRoomType(adminReq, {
          branch: String(branch._id),
          name,
          code,
          description: ROOM_TYPE_DESCRIPTIONS[slugKey] || '',
          maxAdults,
          maxChildren,
          maxOccupancy: maxAdults + maxChildren,
          bedConfig,
          sizeSqm,
          view,
          baseRateMinor,
          includedAdults: Math.min(2, maxAdults),
          extraAdultMinor: Math.round(baseRateMinor * 0.15),
          extraChildMinor: Math.round(baseRateMinor * 0.08),
          childFreeAge: 12,
          amenities: amenityIds,
          images: roomTypeGallery(slugKey, name, cfg.name),
          sortOrder: idx + 1,
          isActive: true,
        });
        rt = res.roomType;
      }
      roomTypesByBranch[cfg.key][code] = rt;
    }

    // Rooms (44 KHI, 36 LHE, 40 DXB = 120 rooms)
    const existingRooms = await Room.find({ branch: branch._id, isArchived: { $ne: true } })
      .sort({ floor: 1, roomNumber: 1 })
      .lean();
    if (existingRooms.length === 0) {
      const floorPlan = computeRoomFloorAssignments(cfg);
      const roomSpecs = [];
      for (const group of floorPlan) {
        const rt = roomTypesByBranch[cfg.key][group.code];
        for (const r of group.rooms) {
          roomSpecs.push({ rt, r });
        }
      }
      await runPool(roomSpecs, 6, async ({ rt, r }) => {
        await roomService.createRoom(adminReq, {
          branch: String(branch._id),
          roomType: String(rt._id),
          roomNumber: r.roomNumber,
          floor: r.floor,
          wing: r.wing,
          isAccessible: r.isAccessible,
          isSmoking: false,
          features: r.features,
          notes: '',
          isActive: true,
        });
      });
    }
    roomsByBranch[cfg.key] = await Room.find({ branch: branch._id, isArchived: { $ne: true } })
      .populate('roomType', 'code name baseRateMinor')
      .sort({ floor: 1, roomNumber: 1 })
      .lean();

    // Staff (13 per branch)
    staffByBranch[cfg.key] = await runPool(STAFF_BY_BRANCH[cfg.key], 6, async (member) => {
      let user = await User.findOne({ email: member.email, isDeleted: false }).populate('role');
      if (!user) {
        const roleDoc = roles[member.roleName];
        const created = await userService.createStaffUser(
          adminReq,
          {
            email: member.email,
            firstName: member.firstName,
            lastName: member.lastName,
            phone: cfg.phone,
            jobTitle: member.jobTitle,
            roleId: String(roleDoc._id),
            branches: [String(branch._id)],
          },
          {
            precomputedPasswordHash: demoPasswordHash,
            mustChangePassword: false,
          }
        );
        await User.updateOne(
          { _id: created.user._id },
          {
            $set: {
              mustChangePassword: false,
              isEmailVerified: true,
              failedLoginAttempts: 0,
              lockUntil: null,
              'twoFactor.enabled': false,
              specialties: member.specialties || [],
            },
          }
        );
        user = await User.findById(created.user._id).populate('role');
      } else {
        await User.updateOne(
          { _id: user._id },
          {
            $set: {
              passwordHash: demoPasswordHash,
              mustChangePassword: false,
              isEmailVerified: true,
              status: 'Active',
              failedLoginAttempts: 0,
              lockUntil: null,
              'twoFactor.enabled': false,
              specialties: member.specialties || user.specialties || [],
            },
          }
        );
        user = await User.findById(user._id).populate('role');
      }
      return user;
    });

    const mgrUser =
      staffByBranch[cfg.key].find((u) => u.role?.name === 'Branch Manager') || adminPop;
    const mgrReq = asReq(mgrUser, branch._id);

    // Checklist templates & Supplies
    for (const tpl of CHECKLIST_DEFS) {
      const existing = await ChecklistTemplate.findOne({
        branch: branch._id,
        taskType: tpl.taskType,
        roomType: null,
      }).lean();
      if (!existing) {
        await housekeepingService.upsertChecklistTemplate({
          req: mgrReq,
          body: {
            branchId: String(branch._id),
            name: tpl.name,
            taskType: tpl.taskType,
            items: tpl.items,
            isActive: true,
          },
        });
      }
    }

    for (const [
      name,
      sku,
      category,
      unit,
      stockQty,
      reorderLevel,
      defaultUsagePerTask,
    ] of SUPPLY_ITEMS) {
      const existing = await SupplyItem.findOne({ branch: branch._id, name }).lean();
      if (!existing) {
        await housekeepingService.upsertSupplyItem({
          req: mgrReq,
          body: {
            branchId: String(branch._id),
            name,
            sku: `${cfg.code}-${sku}`,
            category,
            unit,
            stockQty,
            reorderLevel,
            defaultUsagePerTask,
          },
        });
      }
    }

    // Service catalog items
    const existingCatalog = await ServiceCatalogItem.find({ branch: branch._id })
      .sort({ sortOrder: 1 })
      .lean();
    if (existingCatalog.length === 0) {
      const items = SERVICE_CATALOG[cfg.key] || [];
      for (let i = 0; i < items.length; i += 1) {
        const [name, category, priceMinor, prepMinutes, dietaryTags] = items[i];
        await guestServicesService.createCatalogItem({
          req: mgrReq,
          body: {
            branchId: String(branch._id),
            name,
            category,
            description: `${name} prepared fresh by our ${cfg.address.city} hospitality team.`,
            priceMinor,
            taxTreatment: priceMinor === 0 ? 'TaxExempt' : 'Taxable',
            prepMinutes,
            dietaryTags,
            imageUrl: serviceCategoryImage(category),
            sortOrder: i + 1,
            isAvailable: true,
            isActive: true,
          },
        });
      }
    }
    serviceCatalogByBranch[cfg.key] = await ServiceCatalogItem.find({
      branch: branch._id,
      isActive: true,
    })
      .sort({ sortOrder: 1 })
      .lean();
  }

  return {
    roles,
    loyaltyTiers,
    adminUser: adminPop,
    branches,
    roomTypesByBranch,
    roomsByBranch,
    staffByBranch,
    serviceCatalogByBranch,
    demoPasswordHash,
  };
}
