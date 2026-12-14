import { Branch } from '../models/index.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { slugify } from '../utils/slugify.js';
import { audit } from '../utils/audit.js';

export async function listBranches(req, query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = { isDeleted: false };

  if (req.branchFilter) {
    filter._id = req.branchFilter;
  }

  if (query.status) {
    filter.status = query.status;
  }

  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === 'true';
  }

  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: regex },
      { code: regex },
      { 'address.city': regex },
      { 'address.country': regex },
    ];
  }

  const [items, total] = await Promise.all([
    Branch.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Branch.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getBranchById(req, id) {
  if (req.user.roleName !== 'Super Admin' && !req.user.branches.includes(String(id))) {
    throw new ForbiddenError('Access denied for the requested branch');
  }

  const branch = await Branch.findOne({ _id: id, isDeleted: false }).lean();
  if (!branch) {
    throw new NotFoundError('Branch not found');
  }
  return { branch };
}

export async function createBranch(req, payload) {
  const slug = slugify(payload.slug || payload.name);
  const code = payload.code.toUpperCase();

  const clash = await Branch.findOne({ $or: [{ slug }, { code }] }).lean();
  if (clash) {
    throw new ConflictError(
      clash.code === code ? 'Branch code already exists' : 'Branch slug already exists'
    );
  }

  const isActive = payload.isActive ?? payload.status === 'Active';
  const status = payload.status || (isActive ? 'Active' : 'Inactive');

  const branch = await Branch.create({
    ...payload,
    slug,
    code,
    isActive,
    status,
  });

  await audit(req, 'branch.create', 'Branch', null, branch.toObject(), String(branch._id));
  return { branch };
}

export async function updateBranch(req, id, payload) {
  const branch = await Branch.findOne({ _id: id, isDeleted: false });
  if (!branch) {
    throw new NotFoundError('Branch not found');
  }

  const before = branch.toObject();
  const nextSlug = payload.slug ? slugify(payload.slug) : undefined;
  const nextCode = payload.code ? payload.code.toUpperCase() : undefined;

  if (nextSlug || nextCode) {
    const orClauses = [];
    if (nextSlug && nextSlug !== branch.slug) orClauses.push({ slug: nextSlug });
    if (nextCode && nextCode !== branch.code) orClauses.push({ code: nextCode });

    if (orClauses.length > 0) {
      const clash = await Branch.findOne({ _id: { $ne: branch._id }, $or: orClauses }).lean();
      if (clash) {
        throw new ConflictError(
          nextCode && clash.code === nextCode
            ? 'Branch code already exists'
            : 'Branch slug already exists'
        );
      }
    }
  }

  if (payload.name !== undefined) branch.name = payload.name;
  if (nextSlug !== undefined) branch.slug = nextSlug;
  if (nextCode !== undefined) branch.code = nextCode;
  if (payload.timezone !== undefined) branch.timezone = payload.timezone;
  if (payload.currency !== undefined) branch.currency = payload.currency;
  if (payload.email !== undefined) branch.email = payload.email;
  if (payload.phone !== undefined) branch.phone = payload.phone;
  if (payload.address !== undefined) {
    branch.address = {
      ...(branch.address?.toObject?.() || branch.address || {}),
      ...payload.address,
    };
  }
  if (payload.coordinates !== undefined) {
    branch.coordinates = {
      ...(branch.coordinates?.toObject?.() || branch.coordinates || {}),
      ...payload.coordinates,
    };
  }
  if (payload.starRating !== undefined) branch.starRating = payload.starRating;
  if (payload.description !== undefined) branch.description = payload.description;
  if (payload.gallery !== undefined) branch.gallery = payload.gallery;
  if (payload.facilities !== undefined) branch.facilities = Array.from(new Set(payload.facilities));
  if (payload.checkInTime !== undefined) branch.checkInTime = payload.checkInTime;
  if (payload.checkOutTime !== undefined) branch.checkOutTime = payload.checkOutTime;

  if (payload.isActive !== undefined) {
    branch.isActive = payload.isActive;
    if (payload.status === undefined) {
      branch.status = payload.isActive ? 'Active' : 'Inactive';
    }
  }
  if (payload.status !== undefined) {
    branch.status = payload.status;
    if (payload.isActive === undefined) {
      branch.isActive = payload.status === 'Active';
    }
  }

  await branch.save();
  await audit(req, 'branch.update', 'Branch', before, branch.toObject(), String(branch._id));
  return { branch };
}
