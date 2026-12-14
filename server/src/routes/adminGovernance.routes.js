import { Router } from 'express';
import * as adminController from '../controllers/adminGovernance.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, authorizeAny } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  backupIdParamSchema,
  exportAuditLogsSchema,
  listAuditLogsSchema,
  listBackupsSchema,
  listDataRequestsSchema,
  listSystemLogsSchema,
  processDataRequestSchema,
  restoreBackupSchema,
  updateMaintenanceSchema,
} from '../validators/adminGovernance.validator.js';

const router = Router();

router.use(authenticate);

router.get(
  '/audit-logs',
  authorize('audit.view'),
  validate(listAuditLogsSchema),
  adminController.listAuditLogs
);
router.get(
  '/audit-logs/export',
  authorize('audit.view'),
  validate(exportAuditLogsSchema),
  adminController.exportAuditLogs
);

router.get(
  '/privacy/requests',
  authorize('privacy.manage'),
  validate(listDataRequestsSchema),
  adminController.listDataRequests
);
router.post(
  '/privacy/requests/:id/process',
  authorize('privacy.manage'),
  validate(processDataRequestSchema),
  adminController.processDataRequest
);

router.get(
  '/backups',
  authorize('privacy.manage'),
  validate(listBackupsSchema),
  adminController.listBackups
);
router.post('/backups/run', authorize('privacy.manage'), adminController.runBackup);
router.get(
  '/backups/:id/download',
  authorize('privacy.manage'),
  validate(backupIdParamSchema),
  adminController.downloadBackup
);
router.post(
  '/backups/:id/restore',
  authorize('privacy.manage'),
  validate(restoreBackupSchema),
  adminController.restoreBackup
);

router.get(
  '/system/health',
  authorizeAny('settings.manage', 'audit.view'),
  adminController.getSystemHealth
);
router.get(
  '/system/logs',
  authorizeAny('settings.manage', 'audit.view'),
  validate(listSystemLogsSchema),
  adminController.listSystemLogs
);
router.get(
  '/system/maintenance',
  authorizeAny('settings.manage', 'audit.view'),
  adminController.getMaintenanceStatus
);
router.patch(
  '/system/maintenance',
  authorize('settings.manage'),
  validate(updateMaintenanceSchema),
  adminController.updateMaintenanceStatus
);
router.post(
  '/system/retention/run',
  authorize('privacy.manage'),
  adminController.runRetentionPolicy
);

registerRouteDocs('/admin/audit-logs', {
  get: {
    tags: ['Administration & Governance'],
    summary: 'Search immutable redacted audit trail entries with branch isolation',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated audit log entries' } },
  },
});
registerRouteDocs('/admin/audit-logs/export', {
  get: {
    tags: ['Administration & Governance'],
    summary: 'Export filtered audit logs',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Exported audit logs' } },
  },
});
registerRouteDocs('/admin/privacy/requests', {
  get: {
    tags: ['Administration & Governance'],
    summary: 'List guest GDPR export, rectification, and erasure requests with SLA status',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated data subject requests' } },
  },
});
registerRouteDocs('/admin/privacy/requests/{id}/process', {
  post: {
    tags: ['Administration & Governance'],
    summary: 'Process a guest GDPR data subject request',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Privacy request processed' } },
  },
});
registerRouteDocs('/admin/backups', {
  get: {
    tags: ['Administration & Governance'],
    summary: 'List database backup archives',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Backups list' } },
  },
});
registerRouteDocs('/admin/backups/run', {
  post: {
    tags: ['Administration & Governance'],
    summary: 'Generate a verified .json.gz database backup outside web-public storage',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Backup archive generated' } },
  },
});
registerRouteDocs('/admin/backups/{id}/download', {
  get: {
    tags: ['Administration & Governance'],
    summary: 'Download a database backup archive',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Backup archive stream' } },
  },
});
registerRouteDocs('/admin/backups/{id}/restore', {
  post: {
    tags: ['Administration & Governance'],
    summary: 'Restore database from a backup archive',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Backup restored' } },
  },
});
registerRouteDocs('/admin/system/health', {
  get: {
    tags: ['Administration & Governance'],
    summary:
      'Inspect uptime, memory usage, DB ping latency, error rate sparkline, and job statuses',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'System health diagnostics' } },
  },
});
registerRouteDocs('/admin/system/logs', {
  get: {
    tags: ['Administration & Governance'],
    summary: 'List system application logs',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'System logs' } },
  },
});
registerRouteDocs('/admin/system/maintenance', {
  get: {
    tags: ['Administration & Governance'],
    summary: 'Get system maintenance mode status',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Maintenance status' } },
  },
  patch: {
    tags: ['Administration & Governance'],
    summary: 'Update system maintenance mode status',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Maintenance status updated' } },
  },
});
registerRouteDocs('/admin/system/retention/run', {
  post: {
    tags: ['Administration & Governance'],
    summary: 'Run data retention policy purge/anonymization',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Retention policy executed' } },
  },
});

export default router;
