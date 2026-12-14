import { User } from '../models/index.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

export async function resolveActiveUserFromToken(token) {
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }

  const user = await User.findById(decoded.sub).populate('role');
  if (!user || user.isDeleted) {
    throw new UnauthorizedError('Account is no longer active');
  }

  if (user.status !== 'Active') {
    throw new UnauthorizedError(`Account is ${user.status.toLowerCase()}`);
  }

  if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
    throw new UnauthorizedError('Account is temporarily locked');
  }

  if (user.passwordChangedAt && decoded.iat) {
    const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
    if (decoded.iat < changedAtSec) {
      throw new UnauthorizedError('Password was recently changed; please sign in again');
    }
  }

  return {
    id: String(user._id),
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roleId: user.role ? String(user.role._id) : null,
    roleName: user.role?.name || '',
    roleSlug: user.role?.slug || '',
    permissions: user.role?.permissions || [],
    branches: (user.branches || []).map((b) => String(b)),
    guestProfile: user.guestProfile ? String(user.guestProfile) : null,
    mustChangePassword: Boolean(user.mustChangePassword),
  };
}

export async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return next(new UnauthorizedError('Missing or malformed authorization header'));
    }

    req.user = await resolveActiveUserFromToken(token);
    const headerBranch = req.headers['x-branch-id'];
    if (req.user.roleName === 'Super Admin') {
      req.branchContextId = headerBranch ? String(headerBranch) : null;
    } else if (headerBranch && req.user.branches.includes(String(headerBranch))) {
      req.branchContextId = String(headerBranch);
    } else {
      req.branchContextId = req.user.branches?.[0] || null;
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuthenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      req.user = null;
      return next();
    }

    req.user = await resolveActiveUserFromToken(token);
    const headerBranch = req.headers['x-branch-id'];
    if (req.user.roleName === 'Super Admin') {
      req.branchContextId = headerBranch ? String(headerBranch) : null;
    } else if (headerBranch && req.user.branches.includes(String(headerBranch))) {
      req.branchContextId = String(headerBranch);
    } else {
      req.branchContextId = req.user.branches?.[0] || null;
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

export function authorize(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }

    if (req.user.roleName === 'Super Admin') {
      return next();
    }

    const userPerms = new Set(req.user.permissions || []);
    const hasAll = requiredPermissions.every((perm) => userPerms.has(perm));
    if (!hasAll) {
      return next(new ForbiddenError('Insufficient permissions for this action'));
    }

    return next();
  };
}

export function authorizeAny(...candidatePermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }

    if (req.user.roleName === 'Super Admin') {
      return next();
    }

    const userPerms = new Set(req.user.permissions || []);
    const hasAny = candidatePermissions.some((perm) => userPerms.has(perm));
    if (!hasAny) {
      return next(new ForbiddenError('Insufficient permissions for this action'));
    }

    return next();
  };
}

export function branchScope({
  paramKey = 'branchId',
  queryKey = 'branchId',
  bodyKey = 'branch',
  required = false,
} = {}) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }

    const requestedBranch =
      req.headers['x-branch-id'] ||
      req.params?.[paramKey] ||
      req.query?.[queryKey] ||
      req.body?.[bodyKey] ||
      null;

    if (req.user.roleName === 'Super Admin') {
      req.branchId = requestedBranch ? String(requestedBranch) : null;
      req.branchFilter = requestedBranch ? String(requestedBranch) : null;
      return next();
    }

    const allowed = req.user.branches || [];
    if (requestedBranch) {
      const target = String(requestedBranch);
      if (!allowed.includes(target)) {
        return next(new ForbiddenError('Access denied for the requested branch'));
      }
      req.branchId = target;
      req.branchFilter = target;
      return next();
    }

    if (allowed.length === 0) {
      return next(new ForbiddenError('No branch assigned to your account'));
    }

    if (required && allowed.length > 1) {
      req.branchId = allowed[0];
    } else {
      req.branchId = allowed.length === 1 ? allowed[0] : null;
    }
    req.branchFilter = allowed.length === 1 ? allowed[0] : { $in: allowed };
    return next();
  };
}

export function buildBranchScopedQuery(req, baseQuery = {}, field = 'branch') {
  const query = { ...baseQuery };
  if (req?.branchFilter) {
    query[field] = req.branchFilter;
  }
  return query;
}

export function attachBranchContext(req, _res, next) {
  const headerBranch = req.headers['x-branch-id'];
  if (!req.branchContextId) {
    req.branchContextId =
      typeof headerBranch === 'string' && headerBranch.trim() ? headerBranch.trim() : null;
  }
  next();
}

export function requireStaff(req, _res, next) {
  if (!req.user) {
    return next(new UnauthorizedError());
  }
  if (req.user.roleName === 'Guest') {
    return next(new ForbiddenError('Staff access is required for this endpoint'));
  }
  return next();
}

export function ownOnly(resolveOwnerId) {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        return next(new UnauthorizedError());
      }

      if (req.user.roleName !== 'Guest') {
        return next();
      }

      const ownerId = await resolveOwnerId(req);
      const userIdentifiers = new Set(
        [req.user.id, req.user.guestProfile].filter(Boolean).map(String)
      );

      if (!ownerId || !userIdentifiers.has(String(ownerId))) {
        return next(new ForbiddenError('Guests can only access their own records'));
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}
