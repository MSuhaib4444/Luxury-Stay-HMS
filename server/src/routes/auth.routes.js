import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/security.js';
import { validate } from '../middleware/validate.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  sessionParamsSchema,
  userIdParamsSchema,
  verifyEmailSchema,
  verifyOtpSchema,
} from '../validators/auth.validator.js';

const router = Router();

router.post('/register', authRateLimiter, validate(registerSchema), authController.register);
router.post(
  '/verify-email',
  authRateLimiter,
  validate(verifyEmailSchema),
  authController.verifyEmail
);
router.post(
  '/resend-verification',
  authRateLimiter,
  validate(resendVerificationSchema),
  authController.resendVerification
);
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post('/2fa/verify', authRateLimiter, validate(verifyOtpSchema), authController.verifyOtp);
router.post('/refresh', authRateLimiter, authController.refresh);
router.post('/logout', authController.logout);
router.post('/logout-all', authenticate, authController.logoutAll);
router.post(
  '/forgot-password',
  authRateLimiter,
  validate(forgotPasswordSchema),
  authController.forgotPassword
);
router.post(
  '/reset-password',
  authRateLimiter,
  validate(resetPasswordSchema),
  authController.resetPassword
);
router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  authController.changePassword
);
router.get('/me', authenticate, authController.me);
router.get('/sessions', authenticate, authController.sessions);
router.delete(
  '/sessions/:familyId',
  authenticate,
  validate(sessionParamsSchema),
  authController.revokeSession
);
router.post('/2fa/enable', authenticate, authController.enableTwoFactor);
router.post('/2fa/disable', authenticate, authController.disableTwoFactor);
router.post(
  '/users/:id/unlock',
  authenticate,
  authorize('users.manage'),
  validate(userIdParamsSchema),
  authController.unlockUser
);

registerRouteDocs('/auth/register', {
  post: {
    tags: ['Auth'],
    summary: 'Register a guest account',
    responses: { 201: { description: 'Registered' } },
  },
});
registerRouteDocs('/auth/verify-email', {
  post: {
    tags: ['Auth'],
    summary: 'Verify email address using token',
    responses: { 200: { description: 'Email verified' } },
  },
});
registerRouteDocs('/auth/resend-verification', {
  post: {
    tags: ['Auth'],
    summary: 'Resend verification email',
    responses: { 200: { description: 'Verification email resent' } },
  },
});
registerRouteDocs('/auth/login', {
  post: {
    tags: ['Auth'],
    summary: 'Sign in (staff or guest)',
    responses: { 200: { description: 'Signed in or 2FA challenge' } },
  },
});
registerRouteDocs('/auth/2fa/verify', {
  post: {
    tags: ['Auth'],
    summary: 'Verify 2FA OTP challenge',
    responses: { 200: { description: '2FA verified and signed in' } },
  },
});
registerRouteDocs('/auth/2fa/enable', {
  post: {
    tags: ['Auth'],
    summary: 'Enable 2FA for authenticated user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: '2FA enabled' } },
  },
});
registerRouteDocs('/auth/2fa/disable', {
  post: {
    tags: ['Auth'],
    summary: 'Disable 2FA for authenticated user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: '2FA disabled' } },
  },
});
registerRouteDocs('/auth/refresh', {
  post: {
    tags: ['Auth'],
    summary: 'Rotate refresh token cookie',
    responses: { 200: { description: 'New access token' } },
  },
});
registerRouteDocs('/auth/logout', {
  post: {
    tags: ['Auth'],
    summary: 'Logout current session and clear refresh cookie',
    responses: { 200: { description: 'Logged out' } },
  },
});
registerRouteDocs('/auth/logout-all', {
  post: {
    tags: ['Auth'],
    summary: 'Revoke all refresh token sessions for current user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'All sessions revoked' } },
  },
});
registerRouteDocs('/auth/forgot-password', {
  post: {
    tags: ['Auth'],
    summary: 'Request password reset email',
    responses: { 200: { description: 'Reset link sent if account exists' } },
  },
});
registerRouteDocs('/auth/reset-password', {
  post: {
    tags: ['Auth'],
    summary: 'Reset password using reset token',
    responses: { 200: { description: 'Password reset' } },
  },
});
registerRouteDocs('/auth/change-password', {
  post: {
    tags: ['Auth'],
    summary: 'Change password for authenticated user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Password changed' } },
  },
});
registerRouteDocs('/auth/me', {
  get: {
    tags: ['Auth'],
    summary: 'Get authenticated profile',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Current user' } },
  },
});
registerRouteDocs('/auth/sessions', {
  get: {
    tags: ['Auth'],
    summary: 'List active sessions for authenticated user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Active sessions list' } },
  },
});
registerRouteDocs('/auth/sessions/{familyId}', {
  delete: {
    tags: ['Auth'],
    summary: 'Revoke a specific session family',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Session revoked' } },
  },
});
registerRouteDocs('/auth/users/{id}/unlock', {
  post: {
    tags: ['Auth'],
    summary: 'Unlock a locked user account (admin)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'User unlocked' } },
  },
});

export default router;
