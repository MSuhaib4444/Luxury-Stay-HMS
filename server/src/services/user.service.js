import { AuditLog, Branch, GuestProfile, Role, User } from '../models/index.js';
import { env } from '../config/env.js';
import { syncSystemRoles } from '../config/permissions.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { generateRandomToken, hashPassword } from '../utils/password.js';
import { renderStaffInviteEmail } from '../utils/emailTemplates.js';
import { sendMail } from './mail.service.js';
import { audit } from '../utils/audit.js';
import { parseCsv } from '../utils/csv.js';

function generateTempPassword() {
  return `Ls#${generateRandomToken(4)}A9!`;
}

function assertBranchAccess(caller, targetBranchIds = []) {
  if (caller.roleName === 'Super Admin') return;
  const allowed = new Set((caller.branches || []).map(String));
  const invalid = targetBranchIds.some((id) => !allowed.has(String(id)));
  if (invalid) {
    throw new ForbiddenError('You can only assign staff to your own branches');
  }
}

function assertStaffBranchOverlap(req, targetUser) {
  if (req.user.roleName === 'Super Admin') return;
  const callerBranches = new Set((req.user.branches || []).map(String));
  const targetBranches = (targetUser.branches || []).map((b) => String(b._id || b));
  const hasOverlap = targetBranches.some((b) => callerBranches.has(b));
  if (!hasOverlap) {
    throw new ForbiddenError('Access denied for staff outside your branch');
  }
}

async function assertNotLastSuperAdmin(targetUser, { nextRoleId, nextStatus } = {}) {
  const superAdminRole = await Role.findOne({ slug: 'super-admin' }).lean();
  if (!superAdminRole) return;

  const currentRoleId = String(targetUser.role?._id || targetUser.role);
  const isCurrentlySuperAdmin = currentRoleId === String(superAdminRole._id);
  if (!isCurrentlySuperAdmin) return;

  const roleChanging = nextRoleId && String(nextRoleId) !== String(superAdminRole._id);
  const deactivating = nextStatus && nextStatus !== 'Active';

  if (!roleChanging && !deactivating) return;

  const otherActiveAdmins = await User.countDocuments({
    _id: { $ne: targetUser._id },
    role: superAdminRole._id,
    status: 'Active',
    isDeleted: false,
  });

  if (otherActiveAdmins === 0) {
    throw new ConflictError('Cannot remove or deactivate the last active Super Admin');
  }
}

function buildStaffScopeFilter(req, requestedBranch) {
  if (req.user.roleName === 'Super Admin') {
    if (requestedBranch) return { branches: requestedBranch };
    if (req.branchFilter) return { branches: req.branchFilter };
    return {};
  }

  const callerBranches = req.user.branches || [];
  if (requestedBranch) {
    if (!callerBranches.includes(String(requestedBranch))) {
      throw new ForbiddenError('Access denied for the requested branch');
    }
    return { branches: requestedBranch };
  }

  return { branches: { $in: callerBranches } };
}

export async function getUsersSummary(req) {
  await syncSystemRoles();
  const guestRole = await Role.findOne({ slug: 'guest' }).lean();
  const branchFilter = buildStaffScopeFilter(req);

  const staffBase = {
    isDeleted: false,
    ...(guestRole ? { role: { $ne: guestRole._id } } : {}),
    ...branchFilter,
  };

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const activityFilter = req.branchFilter ? { branch: req.branchFilter } : {};

  const [
    totalStaff,
    activeGuests,
    lockedAccounts,
    newStaffCount,
    newGuestCount,
    byRoleRaw,
    recentActivity,
  ] = await Promise.all([
    User.countDocuments(staffBase),
    GuestProfile.countDocuments({ isDeleted: false, mergedInto: null }),
    User.countDocuments({
      ...staffBase,
      $or: [{ status: 'Locked' }, { lockUntil: { $gt: now } }],
    }),
    User.countDocuments({ ...staffBase, createdAt: { $gte: sevenDaysAgo } }),
    GuestProfile.countDocuments({
      isDeleted: false,
      mergedInto: null,
      createdAt: { $gte: sevenDaysAgo },
    }),
    User.aggregate([
      {
        $match: {
          isDeleted: false,
          ...(guestRole ? { role: { $ne: guestRole._id } } : {}),
        },
      },
      {
        $lookup: {
          from: 'roles',
          localField: 'role',
          foreignField: '_id',
          as: 'roleDoc',
        },
      },
      { $unwind: '$roleDoc' },
      { $group: { _id: '$roleDoc.name', count: { $sum: 1 } } },
      { $project: { _id: 0, role: '$_id', count: 1 } },
      { $sort: { count: -1, role: 1 } },
    ]),
    AuditLog.find(activityFilter)
      .sort({ createdAt: -1 })
      .limit(15)
      .populate('actor', 'firstName lastName email')
      .lean(),
  ]);

  return {
    totalStaff,
    activeGuests,
    lockedAccounts,
    newThisWeek: newStaffCount + newGuestCount,
    staffByRole: byRoleRaw,
    recentActivity,
  };
}

export async function listAccessibleBranches(req) {
  const query = { isDeleted: false };
  if (req.user.roleName !== 'Super Admin') {
    query._id = { $in: req.user.branches || [] };
  }
  const items = await Branch.find(query).select('name code slug status').sort('name').lean();
  return { items };
}

export async function listUsers(req, query = {}) {
  await syncSystemRoles();
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {
    isDeleted: false,
    ...buildStaffScopeFilter(req, query.branch),
  };

  if (query.includeGuests !== 'true') {
    const guestRole = await Role.findOne({ slug: 'guest' }).lean();
    if (guestRole) {
      filter.role = { $ne: guestRole._id };
    }
  }

  if (query.role) {
    if (/^[0-9a-fA-F]{24}$/.test(query.role)) {
      filter.role = query.role;
    } else {
      const roleDoc = await Role.findOne({ slug: query.role.toLowerCase() }).lean();
      if (!roleDoc) {
        return { items: [], page, limit, total: 0, totalPages: 1 };
      }
      filter.role = roleDoc._id;
    }
  }

  if (query.status) {
    filter.status = query.status;
  }

  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ firstName: regex }, { lastName: regex }, { email: regex }, { jobTitle: regex }];
  }

  const sortField = query.sort || '-createdAt';

  const [docs, total] = await Promise.all([
    User.find(filter)
      .sort(sortField)
      .skip(skip)
      .limit(limit)
      .populate('role', 'name slug')
      .populate('branches', 'name code slug'),
    User.countDocuments(filter),
  ]);

  return {
    items: docs.map((d) => User.toSafeObject(d)),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function createStaffUser(req, payload, internalOptions = {}) {
  await syncSystemRoles();

  const existing = await User.findOne({ email: payload.email }).lean();
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const role = await Role.findById(payload.roleId);
  if (!role || !role.isActive) {
    throw new NotFoundError('Role not found');
  }
  if (role.slug === 'guest') {
    throw new BadRequestError('Use guest registration or guest quick-create for Guest accounts');
  }
  if (role.slug === 'super-admin' && req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only a Super Admin can assign the Super Admin role');
  }

  const branchIds = payload.branches?.length
    ? payload.branches
    : req.user.roleName !== 'Super Admin'
      ? req.user.branches.slice(0, 1)
      : [];

  assertBranchAccess(req.user, branchIds);

  if (branchIds.length > 0) {
    const validBranches = await Branch.countDocuments({
      _id: { $in: branchIds },
      isDeleted: false,
    });
    if (validBranches !== branchIds.length) {
      throw new NotFoundError('One or more selected branches do not exist');
    }
  }

  const tempPassword = generateTempPassword();
  const passwordHash =
    internalOptions.precomputedPasswordHash || (await hashPassword(tempPassword));

  const created = await User.create({
    email: payload.email,
    passwordHash,
    firstName: payload.firstName,
    lastName: payload.lastName,
    phone: payload.phone || '',
    jobTitle: payload.jobTitle || '',
    avatarUrl: payload.avatarUrl || '',
    role: role._id,
    branches: branchIds,
    status: 'Active',
    isEmailVerified: true,
    mustChangePassword:
      internalOptions.mustChangePassword !== undefined
        ? Boolean(internalOptions.mustChangePassword)
        : true,
  });

  await sendMail({
    to: created.email,
    subject: 'Your LuxuryStay Staff Console Account',
    html: renderStaffInviteEmail({
      firstName: created.firstName,
      email: created.email,
      tempPassword,
      loginUrl: `${env.CLIENT_URL}/login`,
    }),
  });

  const populated = await User.findById(created._id)
    .populate('role', 'name slug permissions')
    .populate('branches', 'name code slug');

  const safeUser = User.toSafeObject(populated);
  await audit(req, 'user.create', 'User', null, safeUser, String(created._id));

  return {
    user: safeUser,
    ...(env.NODE_ENV === 'test' ? { devTempPassword: tempPassword } : {}),
  };
}

export async function getStaffDetail(req, id) {
  const user = await User.findOne({ _id: id, isDeleted: false })
    .populate('role', 'name slug permissions isSystem')
    .populate('branches', 'name code slug');

  if (!user) {
    throw new NotFoundError('Staff member not found');
  }

  assertStaffBranchOverlap(req, user);
  return { user: User.toSafeObject(user) };
}

export async function updateStaffUser(req, id, payload) {
  const user = await User.findOne({ _id: id, isDeleted: false })
    .populate('role', 'name slug')
    .populate('branches', 'name code slug');

  if (!user) {
    throw new NotFoundError('Staff member not found');
  }

  assertStaffBranchOverlap(req, user);
  const before = User.toSafeObject(user);

  if (payload.roleId) {
    const nextRole = await Role.findById(payload.roleId);
    if (!nextRole || !nextRole.isActive) {
      throw new NotFoundError('Role not found');
    }
    if (nextRole.slug === 'super-admin' && req.user.roleName !== 'Super Admin') {
      throw new ForbiddenError('Only a Super Admin can assign the Super Admin role');
    }
    await assertNotLastSuperAdmin(user, { nextRoleId: nextRole._id });
    user.role = nextRole._id;
  }

  if (payload.branches) {
    assertBranchAccess(req.user, payload.branches);
    user.branches = payload.branches;
  }

  if (payload.firstName !== undefined) user.firstName = payload.firstName;
  if (payload.lastName !== undefined) user.lastName = payload.lastName;
  if (payload.phone !== undefined) user.phone = payload.phone;
  if (payload.jobTitle !== undefined) user.jobTitle = payload.jobTitle;
  if (payload.avatarUrl !== undefined) user.avatarUrl = payload.avatarUrl;

  await user.save();

  const updated = await User.findById(user._id)
    .populate('role', 'name slug permissions')
    .populate('branches', 'name code slug');

  const after = User.toSafeObject(updated);
  await audit(req, 'user.update', 'User', before, after, String(user._id));

  return { user: after };
}

export async function deactivateUser(req, id) {
  if (String(req.user.id) === String(id)) {
    throw new BadRequestError('You cannot deactivate your own account');
  }

  const user = await User.findOne({ _id: id, isDeleted: false })
    .select('+refreshTokenFamilies')
    .populate('role', 'name slug');

  if (!user) {
    throw new NotFoundError('User not found');
  }

  assertStaffBranchOverlap(req, user);
  await assertNotLastSuperAdmin(user, { nextStatus: 'Inactive' });

  const before = { status: user.status };
  const now = new Date();
  user.status = 'Inactive';
  user.refreshTokenFamilies.forEach((f) => {
    if (!f.revokedAt) f.revokedAt = now;
  });
  await user.save();

  await audit(req, 'user.deactivate', 'User', before, { status: 'Inactive' }, String(user._id));
  return { deactivated: true };
}

export async function reactivateUser(req, id) {
  const user = await User.findOne({ _id: id, isDeleted: false }).populate('role', 'name slug');
  if (!user) {
    throw new NotFoundError('User not found');
  }

  assertStaffBranchOverlap(req, user);
  const before = { status: user.status };
  user.status = 'Active';
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  await audit(req, 'user.reactivate', 'User', before, { status: 'Active' }, String(user._id));
  return { reactivated: true };
}

export async function resetStaffPassword(req, id) {
  const user = await User.findOne({ _id: id, isDeleted: false })
    .select('+passwordHash +refreshTokenFamilies')
    .populate('role', 'name slug');

  if (!user) {
    throw new NotFoundError('User not found');
  }

  assertStaffBranchOverlap(req, user);

  const tempPassword = generateTempPassword();
  user.passwordHash = await hashPassword(tempPassword);
  user.mustChangePassword = true;
  user.passwordChangedAt = new Date();
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.refreshTokenFamilies.forEach((f) => {
    if (!f.revokedAt) f.revokedAt = new Date();
  });
  await user.save();

  await sendMail({
    to: user.email,
    subject: 'Your LuxuryStay Password Has Been Reset',
    html: renderStaffInviteEmail({
      firstName: user.firstName,
      email: user.email,
      tempPassword,
      loginUrl: `${env.CLIENT_URL}/login`,
    }),
  });

  await audit(
    req,
    'user.reset_password',
    'User',
    null,
    { userId: String(user._id) },
    String(user._id)
  );

  return {
    reset: true,
    ...(env.NODE_ENV === 'test' ? { devTempPassword: tempPassword } : {}),
  };
}

export async function getUserActivity(req, id) {
  const user = await User.findOne({ _id: id, isDeleted: false }).select('loginHistory branches');
  if (!user) {
    throw new NotFoundError('User not found');
  }

  assertStaffBranchOverlap(req, user);

  const actions = await AuditLog.find({
    $or: [{ actor: user._id }, { entityType: 'User', entityId: String(user._id) }],
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('actor', 'firstName lastName email')
    .lean();

  return {
    loginHistory: [...(user.loginHistory || [])].reverse(),
    actions,
  };
}

export async function importStaffCsv(req, { csvText, dryRun = false }) {
  await syncSystemRoles();
  const { rows } = parseCsv(csvText);

  if (rows.length === 0) {
    throw new BadRequestError('CSV contains no data rows');
  }

  const [rolesList, branchesList, existingUsers] = await Promise.all([
    Role.find({ isActive: true }).lean(),
    Branch.find({ isDeleted: false }).lean(),
    User.find({}).select('email').lean(),
  ]);

  const roleMap = new Map();
  for (const r of rolesList) {
    roleMap.set(r.slug.toLowerCase(), r);
    roleMap.set(r.name.toLowerCase(), r);
  }

  const branchByCode = new Map(branchesList.map((b) => [b.code.toUpperCase(), b]));
  const existingEmails = new Set(existingUsers.map((u) => u.email.toLowerCase()));
  const seenEmails = new Set();

  const results = [];
  const validPayloads = [];

  for (const { rowNumber, data } of rows) {
    const rowErrors = [];
    const firstName = (data.firstName || '').trim();
    const lastName = (data.lastName || '').trim();
    const email = (data.email || '').trim().toLowerCase();
    const phone = (data.phone || '').trim();
    const jobTitle = (data.jobTitle || '').trim();
    const roleRaw = (data.role || '').trim().toLowerCase();
    const branchCodes = (data.branches || '')
      .split(/[;|]/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (!firstName) rowErrors.push('firstName is required');
    if (!lastName) rowErrors.push('lastName is required');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      rowErrors.push('valid email is required');
    } else if (existingEmails.has(email) || seenEmails.has(email)) {
      rowErrors.push('email already exists');
    }

    const roleDoc = roleMap.get(roleRaw);
    if (!roleDoc) {
      rowErrors.push(`unknown role "${data.role || ''}"`);
    } else if (roleDoc.slug === 'guest') {
      rowErrors.push('cannot bulk-import Guest accounts here');
    } else if (roleDoc.slug === 'super-admin' && req.user.roleName !== 'Super Admin') {
      rowErrors.push('only Super Admin can assign Super Admin role');
    }

    const resolvedBranchIds = [];
    for (const code of branchCodes) {
      const branchDoc = branchByCode.get(code);
      if (!branchDoc) {
        rowErrors.push(`unknown branch code "${code}"`);
      } else {
        resolvedBranchIds.push(String(branchDoc._id));
      }
    }

    if (req.user.roleName !== 'Super Admin') {
      const allowed = new Set((req.user.branches || []).map(String));
      const unauthorizedBranch = resolvedBranchIds.some((id) => !allowed.has(id));
      if (unauthorizedBranch) {
        rowErrors.push('one or more branches are outside your scope');
      }
    }

    if (rowErrors.length > 0) {
      results.push({
        rowNumber,
        email: email || '(blank)',
        status: 'error',
        errors: rowErrors,
      });
    } else {
      seenEmails.add(email);
      validPayloads.push({
        rowNumber,
        firstName,
        lastName,
        email,
        phone,
        jobTitle,
        role: roleDoc._id,
        branches: resolvedBranchIds,
      });
      results.push({
        rowNumber,
        email,
        status: dryRun ? 'valid' : 'created',
        errors: [],
      });
    }
  }

  let createdCount = 0;
  if (!dryRun && validPayloads.length > 0) {
    for (const item of validPayloads) {
      const tempPassword = generateTempPassword();
      const passwordHash = await hashPassword(tempPassword);
      await User.create({
        email: item.email,
        passwordHash,
        firstName: item.firstName,
        lastName: item.lastName,
        phone: item.phone,
        jobTitle: item.jobTitle,
        role: item.role,
        branches: item.branches,
        status: 'Active',
        isEmailVerified: true,
        mustChangePassword: true,
      });
      await sendMail({
        to: item.email,
        subject: 'Your LuxuryStay Staff Console Account',
        html: renderStaffInviteEmail({
          firstName: item.firstName,
          email: item.email,
          tempPassword,
          loginUrl: `${env.CLIENT_URL}/login`,
        }),
      });
      createdCount += 1;
    }

    await audit(req, 'user.bulk_import', 'User', null, {
      totalRows: rows.length,
      created: createdCount,
      failed: rows.length - validPayloads.length,
    });
  }

  return {
    dryRun,
    summary: {
      total: rows.length,
      valid: validPayloads.length,
      created: createdCount,
      failed: rows.length - validPayloads.length,
    },
    results,
  };
}
