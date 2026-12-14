import { Permission, Role } from '../models/index.js';
import { slugify } from '../utils/slugify.js';

export const PERMISSIONS_CATALOGUE = [
  { key: 'rooms.read', module: 'Rooms', description: 'View rooms and room types' },
  { key: 'rooms.write', module: 'Rooms', description: 'Create and edit rooms and room types' },
  { key: 'rooms.status', module: 'Rooms', description: 'Update room operational status' },
  {
    key: 'bookings.read',
    module: 'Reservations',
    description: 'View reservations and availability',
  },
  { key: 'bookings.create', module: 'Reservations', description: 'Create reservations' },
  {
    key: 'bookings.update',
    module: 'Reservations',
    description: 'Modify reservations and check-in/out',
  },
  {
    key: 'bookings.cancel',
    module: 'Reservations',
    description: 'Cancel or mark no-show reservations',
  },
  {
    key: 'checkin.execute',
    module: 'FrontDesk',
    description: 'Perform guest check-in and check-out',
  },
  { key: 'billing.read', module: 'Billing', description: 'View folios, payments, and invoices' },
  {
    key: 'billing.write',
    module: 'Billing',
    description: 'Post charges, record payments, issue invoices',
  },
  { key: 'billing.refund', module: 'Billing', description: 'Issue refunds and credit notes' },
  {
    key: 'billing.override',
    module: 'Billing',
    description: 'Override unpaid checkout or discount limits',
  },
  { key: 'housekeeping.read', module: 'Housekeeping', description: 'View housekeeping tasks' },
  {
    key: 'housekeeping.write',
    module: 'Housekeeping',
    description: 'Manage and complete housekeeping tasks',
  },
  {
    key: 'housekeeping.inspect',
    module: 'Housekeeping',
    description: 'Inspect completed tasks, assign housekeepers, and manage schedules and supplies',
  },
  { key: 'maintenance.read', module: 'Maintenance', description: 'View maintenance tickets' },
  {
    key: 'maintenance.write',
    module: 'Maintenance',
    description: 'Create and update maintenance tickets',
  },
  {
    key: 'maintenance.verify',
    module: 'Maintenance',
    description: 'Verify resolved tickets, escalate SLAs, and manage preventive schedules',
  },
  {
    key: 'services.read',
    module: 'Services',
    description: 'View guest service requests and catalog',
  },
  {
    key: 'services.write',
    module: 'Services',
    description: 'Manage and fulfill guest service requests',
  },
  {
    key: 'services.manage',
    module: 'Services',
    description: 'Manage service catalogue, pricing, ordering, and availability',
  },
  { key: 'feedback.read', module: 'Feedback', description: 'View guest feedback and ratings' },
  { key: 'feedback.respond', module: 'Feedback', description: 'Respond to guest feedback' },
  { key: 'reports.view', module: 'Reports', description: 'View analytics and financial reports' },
  { key: 'users.read', module: 'Users', description: 'View staff and guest accounts' },
  {
    key: 'users.manage',
    module: 'Users',
    description: 'Create, edit, lock/unlock, and deactivate users',
  },
  { key: 'roles.read', module: 'Roles', description: 'View roles and permission matrix' },
  {
    key: 'roles.manage',
    module: 'Roles',
    description: 'Create, edit, and delete custom roles and permission assignments',
  },
  { key: 'guests.read', module: 'Guests', description: 'View guest directory and profiles' },
  {
    key: 'guests.write',
    module: 'Guests',
    description: 'Create and update guest profiles, preferences, and notes',
  },
  {
    key: 'guests.manage_dnr',
    module: 'Guests',
    description: 'Set or clear the guest do-not-rent flag',
  },
  {
    key: 'guests.merge',
    module: 'Guests',
    description: 'Detect and merge duplicate guest profiles',
  },
  {
    key: 'guests.reveal_id',
    module: 'Guests',
    description: 'Reveal unmasked guest ID numbers with an audited reason',
  },
  { key: 'branches.read', module: 'Branches', description: 'View branch details' },
  {
    key: 'branches.manage',
    module: 'Branches',
    description: 'Create and update branches and policies',
  },
  { key: 'rates.read', module: 'Rates', description: 'View rate plans, rules, and promos' },
  {
    key: 'rates.manage',
    module: 'Rates',
    description: 'Manage rates, seasonal rules, and promos',
  },
  {
    key: 'notifications.read',
    module: 'Notifications',
    description: 'View notifications and announcements',
  },
  {
    key: 'notifications.manage',
    module: 'Notifications',
    description: 'Send announcements and edit templates',
  },
  { key: 'settings.manage', module: 'Admin', description: 'Manage system and branch settings' },
  { key: 'audit.view', module: 'Audit', description: 'View security and compliance audit logs' },
  {
    key: 'privacy.manage',
    module: 'Privacy',
    description: 'Process GDPR data requests and backups',
  },
  { key: 'loyalty.read', module: 'Loyalty', description: 'View loyalty accounts and tiers' },
  {
    key: 'loyalty.manage',
    module: 'Loyalty',
    description: 'Adjust loyalty points and manage tiers',
  },
  {
    key: 'guest.self',
    module: 'GuestPortal',
    description: 'Access own guest bookings, folio, and loyalty',
  },
];

export const ALL_PERMISSION_KEYS = PERMISSIONS_CATALOGUE.map((p) => p.key);

export const DEFAULT_ROLE_PERMISSIONS = {
  'Super Admin': ALL_PERMISSION_KEYS,
  'Branch Manager': [
    'rooms.read',
    'rooms.write',
    'rooms.status',
    'bookings.read',
    'bookings.create',
    'bookings.update',
    'bookings.cancel',
    'checkin.execute',
    'billing.read',
    'billing.write',
    'billing.refund',
    'billing.override',
    'housekeeping.read',
    'housekeeping.write',
    'housekeeping.inspect',
    'maintenance.read',
    'maintenance.write',
    'maintenance.verify',
    'services.read',
    'services.write',
    'services.manage',
    'feedback.read',
    'feedback.respond',
    'reports.view',
    'users.read',
    'users.manage',
    'roles.read',
    'guests.read',
    'guests.write',
    'guests.manage_dnr',
    'guests.merge',
    'guests.reveal_id',
    'branches.read',
    'rates.read',
    'rates.manage',
    'notifications.read',
    'notifications.manage',
    'settings.manage',
    'audit.view',
    'loyalty.read',
    'loyalty.manage',
  ],
  Receptionist: [
    'rooms.read',
    'rooms.status',
    'bookings.read',
    'bookings.create',
    'bookings.update',
    'bookings.cancel',
    'checkin.execute',
    'billing.read',
    'billing.write',
    'housekeeping.read',
    'maintenance.read',
    'maintenance.write',
    'services.read',
    'services.write',
    'feedback.read',
    'users.read',
    'guests.read',
    'guests.write',
    'guests.reveal_id',
    'branches.read',
    'rates.read',
    'notifications.read',
    'loyalty.read',
  ],
  'Housekeeping Supervisor': [
    'rooms.read',
    'rooms.status',
    'housekeeping.read',
    'housekeeping.write',
    'housekeeping.inspect',
    'maintenance.read',
    'maintenance.write',
    'guests.read',
    'branches.read',
    'notifications.read',
  ],
  'Housekeeping Staff': [
    'rooms.read',
    'rooms.status',
    'housekeeping.read',
    'housekeeping.write',
    'maintenance.write',
    'notifications.read',
  ],
  'Maintenance Technician': [
    'rooms.read',
    'rooms.status',
    'maintenance.read',
    'maintenance.write',
    'notifications.read',
  ],
  Accountant: [
    'bookings.read',
    'billing.read',
    'billing.write',
    'billing.refund',
    'reports.view',
    'guests.read',
    'branches.read',
    'rates.read',
    'audit.view',
    'notifications.read',
  ],
  'Service Staff': [
    'rooms.read',
    'bookings.read',
    'maintenance.write',
    'services.read',
    'services.write',
    'guests.read',
    'notifications.read',
  ],
  Guest: [
    'guest.self',
    'bookings.read',
    'bookings.create',
    'bookings.cancel',
    'notifications.read',
  ],
};

export async function syncSystemRoles() {
  await Promise.all(
    PERMISSIONS_CATALOGUE.map((perm) =>
      Permission.findOneAndUpdate({ key: perm.key }, { $set: perm }, { upsert: true, new: true })
    )
  );

  const roles = {};
  for (const [name, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    const slug = slugify(name);

    if (slug === 'super-admin') {
      roles[name] = await Role.findOneAndUpdate(
        { slug },
        {
          $setOnInsert: {
            name,
            slug,
            isSystem: true,
            isActive: true,
            permissionsCustomized: false,
          },
          $set: { permissions: ALL_PERMISSION_KEYS },
        },
        { upsert: true, new: true }
      );
      continue;
    }

    const existing = await Role.findOne({ slug });
    if (!existing) {
      roles[name] = await Role.create({
        name,
        slug,
        isSystem: true,
        isActive: true,
        permissions,
        permissionsCustomized: false,
      });
    } else if (!existing.permissionsCustomized) {
      existing.permissions = permissions;
      await existing.save();
      roles[name] = existing;
    } else {
      roles[name] = existing;
    }
  }
  return roles;
}
