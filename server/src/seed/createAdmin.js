import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { syncSystemRoles } from '../config/permissions.js';
import { Role, User } from '../models/index.js';
import { hashPassword, validatePasswordPolicy } from '../utils/password.js';
import { logger } from '../utils/logger.js';

/**
 * Create the first Super Admin account from ADMIN_EMAIL and ADMIN_PASSWORD.
 * Refuses to run if a Super Admin already exists.
 */
export async function bootstrapSuperAdmin({
  email = env.ADMIN_EMAIL,
  password = env.ADMIN_PASSWORD,
} = {}) {
  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in environment variables');
  }

  validatePasswordPolicy(password);

  const roles = await syncSystemRoles();
  const superAdminRole = roles['Super Admin'] || (await Role.findOne({ slug: 'super-admin' }));

  const existingAdmin = await User.findOne({
    role: superAdminRole._id,
    isDeleted: false,
  }).lean();

  if (existingAdmin) {
    throw new Error('A Super Admin account already exists. Refusing to create another.');
  }

  const passwordHash = await hashPassword(password);
  const admin = await User.create({
    email: email.toLowerCase().trim(),
    passwordHash,
    firstName: 'System',
    lastName: 'Administrator',
    role: superAdminRole._id,
    status: 'Active',
    isEmailVerified: true,
    mustChangePassword: false,
  });

  return User.toSafeObject(admin);
}

const isMainModule =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMainModule) {
  connectDatabase()
    .then(() => bootstrapSuperAdmin())
    .then((admin) => {
      logger.info(`Super Admin created successfully: ${admin.email}`);
      return disconnectDatabase();
    })
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err.message);
      await disconnectDatabase().catch(() => {});
      process.exit(1);
    });
}
