import { Role, User } from '../models/index.js';
import {
  ALL_PERMISSION_KEYS,
  PERMISSIONS_CATALOGUE,
  syncSystemRoles,
} from '../config/permissions.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { slugify } from '../utils/slugify.js';
import { audit } from '../utils/audit.js';

function validatePermissionsList(permissions = []) {
  const validSet = new Set(ALL_PERMISSION_KEYS);
  const invalid = permissions.filter((p) => !validSet.has(p));
  if (invalid.length > 0) {
    throw new ValidationError(
      `Unknown permission key(s): ${invalid.join(', ')}`,
      invalid.map((k) => ({ field: 'permissions', message: `Unknown permission: ${k}` }))
    );
  }
  return Array.from(new Set(permissions));
}

export async function listRolesAndCatalogue() {
  await syncSystemRoles();
  const [roles, counts] = await Promise.all([
    Role.find({ isActive: true }).sort({ isSystem: -1, name: 1 }).lean(),
    User.aggregate([
      { $match: { isDeleted: false } },
      { $group: { _id: '$role', userCount: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(counts.map((c) => [String(c._id), c.userCount]));
  const enrichedRoles = roles.map((r) => ({
    ...r,
    userCount: countMap.get(String(r._id)) || 0,
  }));

  return {
    roles: enrichedRoles,
    catalogue: PERMISSIONS_CATALOGUE,
  };
}

export async function createCustomRole(req, payload) {
  await syncSystemRoles();
  const permissions = validatePermissionsList(payload.permissions);
  const slug = slugify(payload.name);
  if (!slug) {
    throw new BadRequestError('Role name must contain alphanumeric characters');
  }

  const existing = await Role.findOne({ $or: [{ slug }, { name: payload.name }] }).lean();
  if (existing) {
    throw new ConflictError('A role with this name already exists');
  }

  const role = await Role.create({
    name: payload.name,
    slug,
    description: payload.description || '',
    isSystem: false,
    permissions,
    permissionsCustomized: true,
    isActive: true,
  });

  await audit(req, 'role.create', 'Role', null, role.toObject(), String(role._id));
  return { role };
}

export async function updateRole(req, id, payload) {
  const role = await Role.findById(id);
  if (!role || !role.isActive) {
    throw new NotFoundError('Role not found');
  }

  if (role.slug === 'super-admin') {
    if (payload.name && payload.name !== role.name) {
      throw new ForbiddenError('Super Admin role name cannot be modified');
    }
    if (payload.permissions) {
      const incoming = new Set(payload.permissions);
      const missing = ALL_PERMISSION_KEYS.some((k) => !incoming.has(k));
      if (missing) {
        throw new ForbiddenError('Super Admin permissions cannot be restricted');
      }
    }
  }

  if (role.isSystem && payload.name && payload.name !== role.name) {
    throw new BadRequestError('System role names cannot be changed');
  }

  const before = role.toObject();

  if (payload.name && payload.name !== role.name) {
    const nextSlug = slugify(payload.name);
    const conflict = await Role.findOne({
      _id: { $ne: role._id },
      $or: [{ slug: nextSlug }, { name: payload.name }],
    }).lean();
    if (conflict) {
      throw new ConflictError('Another role with this name already exists');
    }
    role.name = payload.name;
    role.slug = nextSlug;
  }

  if (payload.description !== undefined) {
    role.description = payload.description;
  }

  if (payload.permissions !== undefined) {
    role.permissions = validatePermissionsList(payload.permissions);
    role.permissionsCustomized = true;
  }

  await role.save();
  await audit(req, 'role.update', 'Role', before, role.toObject(), String(role._id));

  return { role };
}

export async function deleteRole(req, id) {
  const role = await Role.findById(id);
  if (!role) {
    throw new NotFoundError('Role not found');
  }

  if (role.isSystem) {
    throw new ForbiddenError('System roles cannot be deleted');
  }

  const assignedUsers = await User.countDocuments({ role: role._id, isDeleted: false });
  if (assignedUsers > 0) {
    throw new ConflictError('Cannot delete a role that is still assigned to active users');
  }

  const before = role.toObject();
  await Role.deleteOne({ _id: role._id });
  await audit(req, 'role.delete', 'Role', before, null, String(role._id));

  return { deleted: true };
}
