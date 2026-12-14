import { env } from '../../config/env.js';

export const DEFAULT_DEMO_PASSWORD = env.SEED_DEMO_PASSWORD || 'LuxuryStay#2026';

/**
 * Build a synthetic Express-like `req` object for calling real domain services
 * so permissions, branch scoping, and audit trails work identically to HTTP requests.
 */
export function asReq(userDoc, branchId = null) {
  const userId = String(userDoc._id || userDoc.id);
  const roleName = userDoc.role?.name || userDoc.roleName || '';
  const roleSlug = userDoc.role?.slug || userDoc.roleSlug || '';
  const permissions = userDoc.role?.permissions || userDoc.permissions || [];
  const branches = (userDoc.branches || []).map((b) => String(b._id || b));
  const resolvedBranch = branchId ? String(branchId) : branches[0] || null;

  return {
    user: {
      id: userId,
      email: userDoc.email,
      firstName: userDoc.firstName,
      lastName: userDoc.lastName,
      roleId: userDoc.role?._id ? String(userDoc.role._id) : null,
      roleName,
      roleSlug,
      permissions,
      branches,
      guestProfile: userDoc.guestProfile ? String(userDoc.guestProfile) : null,
      mustChangePassword: false,
    },
    branchId: resolvedBranch,
    branchContextId: resolvedBranch,
    headers: {},
    ip: '127.0.0.1',
    requestId: `seed-${userId.slice(-6)}`,
  };
}

/** Parse seed CLI flags (--reset, --allow-production, --force). */
export function parseSeedArgs(argv = process.argv.slice(2)) {
  const flags = new Set(argv.map((a) => String(a).trim()));
  return {
    reset: flags.has('--reset'),
    allowProduction: flags.has('--allow-production') || flags.has('--force'),
  };
}

/**
 * Guard against accidental execution in production without an explicit override flag.
 */
export function assertSeedAllowed({
  nodeEnv = process.env.NODE_ENV || env.NODE_ENV,
  allowProduction = false,
} = {}) {
  if (nodeEnv === 'production' && !allowProduction) {
    throw new Error(
      'Refusing to run seed in NODE_ENV=production without explicit --allow-production (or --force) flag.'
    );
  }
}
