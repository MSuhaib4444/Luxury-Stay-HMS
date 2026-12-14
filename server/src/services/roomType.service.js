import { Branch, Room, RoomType } from '../models/index.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { slugify } from '../utils/slugify.js';

export function resolveBranchForRequest(req, explicitBranch = null) {
  const candidate = explicitBranch || req.branchId || req.headers['x-branch-id'] || null;
  if (req.user.roleName === 'Super Admin') {
    return candidate ? String(candidate) : req.branchContextId || null;
  }

  const allowed = (req.user.branches || []).map(String);
  if (candidate) {
    if (!allowed.includes(String(candidate))) {
      throw new ForbiddenError('Access denied for the requested branch');
    }
    return String(candidate);
  }
  if (allowed.length === 0) {
    throw new ForbiddenError('No branch assigned to your account');
  }
  return allowed[0];
}

export function ensureBranchAccess(req, branchId) {
  if (req.user.roleName === 'Super Admin') return;
  const allowed = (req.user.branches || []).map(String);
  if (!allowed.includes(String(branchId))) {
    throw new ForbiddenError('Access denied for the requested branch');
  }
}

function serializeRoomType(doc) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    ...obj,
    gallery: obj.images || [],
  };
}

export async function listRoomTypes(req, query = {}) {
  const filter = {};
  if (query.includeArchived !== 'true') {
    filter.isArchived = { $ne: true };
  }
  if (query.isActive === 'true') filter.isActive = true;
  if (query.isActive === 'false') filter.isActive = false;

  if (req.branchFilter) {
    filter.branch = req.branchFilter;
  } else if (req.user.roleName !== 'Super Admin') {
    filter.branch = { $in: req.user.branches || [] };
  }

  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { code: regex }, { view: regex }, { bedConfig: regex }];
  }

  const items = await RoomType.find(filter)
    .populate('amenities', 'name slug icon category')
    .sort({ sortOrder: 1, name: 1 })
    .lean();

  const ids = items.map((rt) => rt._id);
  const roomCounts = await Room.aggregate([
    { $match: { roomType: { $in: ids }, isArchived: { $ne: true } } },
    { $group: { _id: '$roomType', count: { $sum: 1 } } },
  ]);
  const countMap = Object.fromEntries(roomCounts.map((r) => [String(r._id), r.count]));

  return {
    items: items.map((rt) => ({
      ...serializeRoomType(rt),
      roomCount: countMap[String(rt._id)] || 0,
    })),
  };
}

export async function getRoomTypeById(req, id) {
  const rt = await RoomType.findById(id).populate('amenities', 'name slug icon category').lean();
  if (!rt) throw new NotFoundError('Room type not found');
  ensureBranchAccess(req, rt.branch);
  const roomCount = await Room.countDocuments({ roomType: rt._id, isArchived: { $ne: true } });
  return { roomType: { ...serializeRoomType(rt), roomCount } };
}

export async function createRoomType(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required to create a room type');

  const branchExists = await Branch.exists({ _id: branchId, isDeleted: false });
  if (!branchExists) throw new NotFoundError('Branch not found');

  const code = payload.code.toUpperCase();
  const slug = slugify(payload.name);

  const clash = await RoomType.findOne({
    branch: branchId,
    $or: [{ code }, { slug }],
  }).lean();
  if (clash) {
    throw new ConflictError('A room type with this code or name already exists in this branch');
  }

  const maxAdults = payload.maxAdults ?? 2;
  const maxChildren = payload.maxChildren ?? 1;
  const maxOccupancy = payload.maxOccupancy ?? maxAdults + maxChildren;

  const rt = await RoomType.create({
    branch: branchId,
    name: payload.name,
    slug,
    code,
    description: payload.description || '',
    maxAdults,
    maxChildren,
    maxOccupancy,
    bedConfig: payload.bedConfig || '1 King Bed',
    sizeSqm: payload.sizeSqm ?? 38,
    view: payload.view || '',
    baseRateMinor: payload.baseRateMinor,
    includedAdults: payload.includedAdults ?? 2,
    extraAdultMinor: payload.extraAdultMinor ?? 0,
    extraChildMinor: payload.extraChildMinor ?? 0,
    childFreeAge: payload.childFreeAge ?? 12,
    amenities: payload.amenities || [],
    images: payload.gallery ?? payload.images ?? [],
    sortOrder: payload.sortOrder ?? 0,
    isActive: payload.isActive ?? true,
    isArchived: false,
  });

  await audit(req, 'room_type.create', 'RoomType', null, rt.toObject(), String(rt._id));
  return { roomType: serializeRoomType(rt) };
}

export async function updateRoomType(req, id, payload) {
  const rt = await RoomType.findById(id);
  if (!rt) throw new NotFoundError('Room type not found');
  ensureBranchAccess(req, rt.branch);

  const before = rt.toObject();

  const nextCode = payload.code ? payload.code.toUpperCase() : rt.code;
  const nextSlug = payload.name ? slugify(payload.name) : rt.slug;

  if (nextCode !== rt.code || nextSlug !== rt.slug) {
    const clash = await RoomType.findOne({
      _id: { $ne: rt._id },
      branch: rt.branch,
      $or: [{ code: nextCode }, { slug: nextSlug }],
    }).lean();
    if (clash) {
      throw new ConflictError('Another room type in this branch uses that code or name');
    }
  }

  const nextAdults = payload.maxAdults ?? rt.maxAdults;
  const nextOcc = payload.maxOccupancy ?? rt.maxOccupancy;
  if (nextOcc < nextAdults) {
    throw new BadRequestError('maxOccupancy must be greater than or equal to maxAdults');
  }

  Object.assign(rt, {
    ...(payload.name !== undefined ? { name: payload.name, slug: nextSlug } : {}),
    ...(payload.code !== undefined ? { code: nextCode } : {}),
    ...(payload.description !== undefined ? { description: payload.description } : {}),
    ...(payload.maxAdults !== undefined ? { maxAdults: payload.maxAdults } : {}),
    ...(payload.maxChildren !== undefined ? { maxChildren: payload.maxChildren } : {}),
    ...(payload.maxOccupancy !== undefined ? { maxOccupancy: payload.maxOccupancy } : {}),
    ...(payload.bedConfig !== undefined ? { bedConfig: payload.bedConfig } : {}),
    ...(payload.sizeSqm !== undefined ? { sizeSqm: payload.sizeSqm } : {}),
    ...(payload.view !== undefined ? { view: payload.view } : {}),
    ...(payload.baseRateMinor !== undefined ? { baseRateMinor: payload.baseRateMinor } : {}),
    ...(payload.includedAdults !== undefined ? { includedAdults: payload.includedAdults } : {}),
    ...(payload.extraAdultMinor !== undefined ? { extraAdultMinor: payload.extraAdultMinor } : {}),
    ...(payload.extraChildMinor !== undefined ? { extraChildMinor: payload.extraChildMinor } : {}),
    ...(payload.childFreeAge !== undefined ? { childFreeAge: payload.childFreeAge } : {}),
    ...(payload.amenities !== undefined ? { amenities: payload.amenities } : {}),
    ...(payload.gallery !== undefined || payload.images !== undefined
      ? { images: payload.gallery ?? payload.images }
      : {}),
    ...(payload.sortOrder !== undefined ? { sortOrder: payload.sortOrder } : {}),
    ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
  });

  await rt.save();
  await audit(req, 'room_type.update', 'RoomType', before, rt.toObject(), String(rt._id));
  return { roomType: serializeRoomType(rt) };
}

export async function deleteOrArchiveRoomType(req, id) {
  const rt = await RoomType.findById(id);
  if (!rt) throw new NotFoundError('Room type not found');
  ensureBranchAccess(req, rt.branch);

  const before = rt.toObject();
  const linkedRoomCount = await Room.countDocuments({ roomType: rt._id });

  if (linkedRoomCount > 0) {
    rt.isActive = false;
    rt.isArchived = true;
    await rt.save();
    await audit(req, 'room_type.archive', 'RoomType', before, rt.toObject(), String(rt._id));
    return {
      archived: true,
      deleted: false,
      linkedRoomCount,
      roomType: serializeRoomType(rt),
    };
  }

  await RoomType.deleteOne({ _id: rt._id });
  await audit(req, 'room_type.delete', 'RoomType', before, null, String(rt._id));
  return { archived: false, deleted: true };
}
