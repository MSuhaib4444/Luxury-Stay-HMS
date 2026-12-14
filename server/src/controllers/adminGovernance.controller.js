import * as auditQueryService from '../services/auditQuery.service.js';
import * as backupService from '../services/backup.service.js';
import * as privacyService from '../services/privacy.service.js';
import * as systemHealthService from '../services/systemHealth.service.js';
import { audit } from '../utils/audit.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const listAuditLogs = asyncHandler(async (req, res) => {
  const data = await auditQueryService.listAuditLogs(req, req.query);
  return sendSuccess(res, { data, message: 'Audit logs loaded' });
});

export const exportAuditLogs = asyncHandler(async (req, res) => {
  const exported = await auditQueryService.exportAuditLogs(req, req.query);
  res.setHeader('Content-Type', exported.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
  return res.status(200).send(exported.body);
});

export const listDataRequests = asyncHandler(async (req, res) => {
  const data = await privacyService.listDataRequestsAdmin(req.query);
  return sendSuccess(res, { data, message: 'Data subject requests loaded' });
});

export const processDataRequest = asyncHandler(async (req, res) => {
  const data = await privacyService.processDataRequestAdmin(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Data subject request updated' });
});

export const listBackups = asyncHandler(async (req, res) => {
  const data = await backupService.listBackups(req.query);
  return sendSuccess(res, { data, message: 'Backups loaded' });
});

export const runBackup = asyncHandler(async (req, res) => {
  const data = await backupService.createBackupArchive({
    initiatedBy: req.user.id,
    type: 'Manual',
    req,
  });
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Database backup archive created and verified',
  });
});

export const downloadBackup = asyncHandler(async (req, res) => {
  const { filename, buffer } = await backupService.getBackupDownloadBuffer(req, req.params.id);
  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(buffer);
});

export const restoreBackup = asyncHandler(async (req, res) => {
  const data = await backupService.restoreBackupArchive({
    backupId: req.params.id,
    confirmPhrase: req.body.confirmPhrase,
    req,
  });
  return sendSuccess(res, {
    data,
    message: 'Database state restored from selected archive',
  });
});

export const getSystemHealth = asyncHandler(async (_req, res) => {
  const data = await systemHealthService.getSystemHealth();
  return sendSuccess(res, { data, message: 'System health diagnostics loaded' });
});

export const listSystemLogs = asyncHandler(async (req, res) => {
  const data = await systemHealthService.readRedactedLogs(req.query);
  return sendSuccess(res, { data, message: 'Redacted system logs loaded' });
});

export const getMaintenanceStatus = asyncHandler(async (_req, res) => {
  const data = await systemHealthService.getMaintenanceStatus();
  return sendSuccess(res, { data, message: 'Maintenance status loaded' });
});

export const updateMaintenanceStatus = asyncHandler(async (req, res) => {
  const data = await systemHealthService.updateMaintenanceSettings(req, req.body);
  return sendSuccess(res, {
    data,
    message: data.maintenanceMode
      ? 'Maintenance notice published across guest platforms'
      : 'Maintenance window cleared; public bookings resumed',
  });
});

export const runRetentionPolicy = asyncHandler(async (req, res) => {
  const stats = await privacyService.runGovernanceRetentionJob();
  await audit(req, 'governance.retention_run', 'Setting', null, stats, 'retention');
  return sendSuccess(res, {
    data: stats,
    message: 'Data retention policy run completed',
  });
});
