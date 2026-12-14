import express from 'express';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { getDbState } from './config/db.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { noSqlSanitizer, securityMiddleware } from './middleware/security.js';
import { httpLogger } from './middleware/httpLogger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { getUploadDir } from './services/upload.service.js';
import { mountSwaggerDocs } from './docs/swagger.js';
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import roleRoutes from './routes/role.routes.js';
import guestRoutes from './routes/guest.routes.js';
import branchRoutes from './routes/branch.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import masterDataRoutes from './routes/masterData.routes.js';
import roomTypeRoutes from './routes/roomType.routes.js';
import roomRoutes from './routes/room.routes.js';
import availabilityRoutes from './routes/availability.routes.js';
import pricingRoutes from './routes/pricing.routes.js';
import publicRoutes from './routes/public.routes.js';
import reservationRoutes from './routes/reservation.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import frontDeskRoutes from './routes/frontDesk.routes.js';
import billingRoutes from './routes/billing.routes.js';
import housekeepingRoutes from './routes/housekeeping.routes.js';
import maintenanceRoutes from './routes/maintenance.routes.js';
import serviceRoutes from './routes/service.routes.js';
import feedbackRoutes from './routes/feedback.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import reportRoutes from './routes/report.routes.js';
import portalRoutes from './routes/portal.routes.js';
import loyaltyRoutes from './routes/loyalty.routes.js';
import adminGovernanceRoutes from './routes/adminGovernance.routes.js';
import { attachBranchContext } from './middleware/auth.js';
import { registerBillingEventListeners } from './events/billingListeners.js';
import { registerHousekeepingEventListeners } from './events/housekeepingListeners.js';
import { registerServiceEventListeners } from './events/serviceListeners.js';
import { registerFeedbackEventListeners } from './events/feedbackListeners.js';
import { registerNotificationEventListeners } from './events/notificationListeners.js';
import { registerLoyaltyEventListeners } from './events/loyaltyListeners.js';

// Register in-process event listeners before routes start firing domain events
registerBillingEventListeners();
registerHousekeepingEventListeners();
registerServiceEventListeners();
registerFeedbackEventListeners();
registerNotificationEventListeners();
registerLoyaltyEventListeners();

const app = express();

// Keep requestId + security ahead of body parsers so malformed payloads still get tagged
app.use(requestIdMiddleware);
app.use(securityMiddleware());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
// Sanitize query/body keys before branch context reads req.query
app.use(noSqlSanitizer);
app.use(attachBranchContext);
app.use(httpLogger);

app.use(
  '/uploads',
  express.static(getUploadDir(), {
    dotfiles: 'deny',
    index: false,
  })
);

mountSwaggerDocs(app);

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/roles', roleRoutes);
app.use('/api/v1/guests', guestRoutes);
app.use('/api/v1/branches', branchRoutes);
app.use('/api/v1/settings', settingsRoutes);
app.use('/api/v1/master-data', masterDataRoutes);
app.use('/api/v1/room-types', roomTypeRoutes);
app.use('/api/v1/rooms', roomRoutes);
app.use('/api/v1/availability', availabilityRoutes);
app.use('/api/v1/pricing', pricingRoutes);
app.use('/api/v1/public', publicRoutes);
app.use('/api/v1/reservations', reservationRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/front-desk', frontDeskRoutes);
app.use('/api/v1/billing', billingRoutes);
app.use('/api/v1/housekeeping', housekeepingRoutes);
app.use('/api/v1/maintenance', maintenanceRoutes);
app.use('/api/v1/services', serviceRoutes);
app.use('/api/v1/feedback', feedbackRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/portal', portalRoutes);
app.use('/api/v1/loyalty', loyaltyRoutes);
app.use('/api/v1/admin', adminGovernanceRoutes);

app.get('/api/v1/health', (_req, res) => {
  const database = getDbState();
  const isConnected = database === 'connected';

  res.status(isConnected ? 200 : 503).json({
    success: isConnected,
    data: {
      status: isConnected ? 'ok' : 'degraded',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      environment: env.NODE_ENV,
      database,
    },
    ...(isConnected ? {} : { message: 'Database is not connected' }),
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
