import * as analyticsService from '../services/analytics.service.js';
import * as forecastingService from '../services/forecasting.service.js';
import * as reportsService from '../services/reports.service.js';
import * as exportService from '../services/reportExport.service.js';
import { processScheduledReports } from '../jobs/reportJobs.js';
import { audit } from '../utils/audit.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const data = await analyticsService.getRoleDashboard(req, req.query);
  return sendSuccess(res, { data });
});

export const getAnalytics = asyncHandler(async (req, res) => {
  const data = await analyticsService.getAnalyticsSummary(req, req.query);
  return sendSuccess(res, { data });
});

export const getForecast = asyncHandler(async (req, res) => {
  const data = await forecastingService.getOccupancyForecast(req, req.query);
  return sendSuccess(res, { data });
});

export const generateForecastSuggestions = asyncHandler(async (req, res) => {
  const data = await forecastingService.generateForecastDrivenPricing(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: `Generated ${data.generatedCount} forecast-backed pricing suggestion(s)`,
  });
});

export const getCatalog = asyncHandler(async (_req, res) => {
  const items = reportsService.getReportCatalog();
  return sendSuccess(res, { data: { items } });
});

export const runReport = asyncHandler(async (req, res) => {
  const data = await reportsService.runCustomReport(req, req.body);
  return sendSuccess(res, { data });
});

export const exportReport = asyncHandler(async (req, res) => {
  const raw = req.method === 'GET' ? req.query : req.body;
  const cols =
    typeof raw.columns === 'string' && raw.columns.trim()
      ? raw.columns.split(',').map((s) => s.trim())
      : raw.columns;

  const reportData = raw.savedReportId
    ? await reportsService.runSavedReportById(req, raw.savedReportId, {
        ...raw,
        includeAllRows: true,
      })
    : await reportsService.runCustomReport(req, {
        ...raw,
        columns: cols,
        page: 1,
        limit: 200,
        includeAllRows: true,
      });

  const fmt = raw.format || 'csv';
  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeBase = reportData.reportKey.replace(/[^a-z0-9_-]/gi, '_');
  const ext = fmt === 'xlsx' ? 'xlsx' : fmt === 'pdf' ? 'pdf' : 'csv';
  const filename = `luxurystay-${safeBase}-${dateStamp}.${ext}`;

  await audit(req, 'report.export', 'Report', safeBase, {
    format: fmt,
    branchId: reportData.branch?._id || 'all',
  });

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  if (fmt === 'xlsx') {
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    await exportService.streamExcelReport(res, reportData);
    return undefined;
  }

  if (fmt === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    await exportService.streamPdfReport(res, reportData);
    return undefined;
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  await exportService.streamCsvReport(res, reportData);
  return undefined;
});

export const listSavedReports = asyncHandler(async (req, res) => {
  const data = await reportsService.listSavedReports(req, req.query);
  return sendSuccess(res, { data });
});

export const createSavedReport = asyncHandler(async (req, res) => {
  const report = await reportsService.createSavedReport(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data: { report },
    message: 'Report configuration saved',
  });
});

export const updateSavedReport = asyncHandler(async (req, res) => {
  const report = await reportsService.updateSavedReport(req, req.params.id, req.body);
  return sendSuccess(res, { data: { report }, message: 'Saved report updated' });
});

export const deleteSavedReport = asyncHandler(async (req, res) => {
  const data = await reportsService.deleteSavedReport(req, req.params.id);
  return sendSuccess(res, { data, message: 'Saved report deleted' });
});

export const runSavedReport = asyncHandler(async (req, res) => {
  const data = await reportsService.runSavedReportById(req, req.params.id, req.query);
  return sendSuccess(res, { data });
});

export const sendSavedReportNow = asyncHandler(async (req, res) => {
  const report = await reportsService.runSavedReportById(req, req.params.id, { page: 1, limit: 1 });
  const delivery = await processScheduledReports({ forceReportId: req.params.id });
  return sendSuccess(res, {
    data: { ...delivery, reportTitle: report.title },
    message:
      delivery.sentCount > 0
        ? 'Scheduled report emailed successfully'
        : 'Add at least one schedule recipient email before sending',
  });
});
