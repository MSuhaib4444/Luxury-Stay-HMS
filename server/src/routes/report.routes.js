import { Router } from 'express';
import * as reportController from '../controllers/report.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  analyticsQuerySchema,
  createSavedReportSchema,
  exportReportQuerySchema,
  forecastQuerySchema,
  generateForecastSuggestionsSchema,
  runReportSchema,
  savedReportIdParamSchema,
  updateSavedReportSchema,
} from '../validators/report.validator.js';

const router = Router();

router.get(
  '/dashboard',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(analyticsQuerySchema),
  reportController.getDashboard
);

router.get(
  '/analytics',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(analyticsQuerySchema),
  reportController.getAnalytics
);

router.get(
  '/forecast',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(forecastQuerySchema),
  reportController.getForecast
);

router.post(
  '/forecast/generate-suggestions',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  authorize('rates.manage'),
  validate(generateForecastSuggestionsSchema),
  reportController.generateForecastSuggestions
);

router.get(
  '/catalog',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  reportController.getCatalog
);

router.post(
  '/run',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(runReportSchema),
  reportController.runReport
);

router.post(
  '/export',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(runReportSchema),
  reportController.exportReport
);

router.get(
  '/export',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(exportReportQuerySchema),
  reportController.exportReport
);

router.get(
  '/saved',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  reportController.listSavedReports
);

router.post(
  '/saved',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(createSavedReportSchema),
  reportController.createSavedReport
);

router.patch(
  '/saved/:id',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(updateSavedReportSchema),
  reportController.updateSavedReport
);

router.delete(
  '/saved/:id',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(savedReportIdParamSchema),
  reportController.deleteSavedReport
);

router.get(
  '/saved/:id/run',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(savedReportIdParamSchema),
  reportController.runSavedReport
);

router.post(
  '/saved/:id/send-now',
  authenticate,
  requireStaff,
  authorize('reports.view'),
  validate(savedReportIdParamSchema),
  reportController.sendSavedReportNow
);

registerRouteDocs('/reports/dashboard', {
  get: {
    summary: 'Role-specific executive dashboard KPIs, charts, branch comparison & anomalies',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Dashboard data' } },
  },
});
registerRouteDocs('/reports/analytics', {
  get: {
    summary: 'Aggregated KPIs (Occupancy, ADR, RevPAR, revenue, demographics, SLAs, taxes)',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Analytics metrics' } },
  },
});
registerRouteDocs('/reports/forecast', {
  get: {
    summary:
      '30/60/90-day seasonal + WMA + OTB occupancy forecast with backtest MAPE & pricing signals',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Forecast data' } },
  },
});
registerRouteDocs('/reports/forecast/generate-suggestions', {
  post: {
    summary: 'Generate rate pricing suggestions from occupancy forecast',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Pricing suggestions generated' } },
  },
});
registerRouteDocs('/reports/catalog', {
  get: {
    summary: 'List available report types and filter schemas',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Report catalog' } },
  },
});
registerRouteDocs('/reports/run', {
  post: {
    summary: 'Run parameterized custom report with filters, grouping & server pagination',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Report results' } },
  },
});
registerRouteDocs('/reports/export', {
  post: {
    summary: 'Stream report export in CSV, Excel (.xlsx) or Branded PDF format',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Exported report stream' } },
  },
  get: {
    summary: 'Stream report export via query parameters',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Exported report stream' } },
  },
});
registerRouteDocs('/reports/saved', {
  get: {
    summary: 'List saved & scheduled reports',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Saved reports list' } },
  },
  post: {
    summary: 'Create a saved or scheduled report',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Saved report created' } },
  },
});
registerRouteDocs('/reports/saved/{id}', {
  patch: {
    summary: 'Update a saved report',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Saved report updated' } },
  },
  delete: {
    summary: 'Delete a saved report',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Saved report deleted' } },
  },
});
registerRouteDocs('/reports/saved/{id}/run', {
  get: {
    summary: 'Execute a saved report',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Saved report results' } },
  },
});
registerRouteDocs('/reports/saved/{id}/send-now', {
  post: {
    summary: 'Trigger immediate email delivery of a saved report',
    tags: ['Reports & Analytics'],
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Saved report sent' } },
  },
});

export default router;
