import * as authService from '../services/auth.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { getRefreshCookieOptions, REFRESH_COOKIE_NAME } from '../utils/jwt.js';

function getMeta(req) {
  return {
    ip: req.ip || '',
    userAgent: req.headers['user-agent'] || '',
    req,
  };
}

export const register = asyncHandler(async (req, res) => {
  const data = await authService.registerGuest(req.body, getMeta(req));
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Account created. Please verify your email.',
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const data = await authService.verifyEmail(req.body.token);
  return sendSuccess(res, { data, message: 'Email verified successfully' });
});

export const resendVerification = asyncHandler(async (req, res) => {
  const data = await authService.resendVerification(req.body.email);
  return sendSuccess(res, { data, message: 'Verification email sent if account exists' });
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body, getMeta(req));

  if (result.requiresTwoFactor) {
    return sendSuccess(res, {
      data: result,
      message: 'Verification code sent to your email',
    });
  }

  const { refreshToken, ...payload } = result;
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
  console.log('[auth] login succeeded:', payload.user?.email, `(${payload.user?.roleName || 'unknown'})`);

  return sendSuccess(res, { data: payload, message: 'Signed in successfully' });
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const result = await authService.verifyLoginOtp(req.body, getMeta(req));
  const { refreshToken, ...payload } = result;
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
  console.log('[auth] login succeeded:', payload.user?.email, `(${payload.user?.roleName || 'unknown'})`);

  return sendSuccess(res, { data: payload, message: 'Signed in successfully' });
});

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  const result = await authService.refreshSession(token, getMeta(req));
  const { refreshToken, ...payload } = result;

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
  return sendSuccess(res, { data: payload, message: 'Session refreshed' });
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout(req.cookies?.[REFRESH_COOKIE_NAME], req);
  // Cookie path must match what getRefreshCookieOptions() sets or the browser ignores clearCookie
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  console.log('[auth] logout:', req.user?.email || 'anonymous');
  return sendSuccess(res, { data: { loggedOut: true }, message: 'Signed out' });
});

export const logoutAll = asyncHandler(async (req, res) => {
  const data = await authService.logoutAll(req.user.id, req);
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  return sendSuccess(res, { data, message: 'All sessions revoked' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const data = await authService.forgotPassword(req.body.email);
  return sendSuccess(res, {
    data,
    message: 'If an account matches that email, a reset link has been sent.',
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const data = await authService.resetPassword(req.body, req);
  return sendSuccess(res, { data, message: 'Password updated successfully' });
});

export const changePassword = asyncHandler(async (req, res) => {
  const data = await authService.changePassword(req.user.id, req.body, req);
  return sendSuccess(res, { data, message: 'Password changed successfully' });
});

export const me = asyncHandler(async (req, res) => {
  const user = await authService.getMe(req.user.id);
  return sendSuccess(res, { data: { user } });
});

export const sessions = asyncHandler(async (req, res) => {
  const items = await authService.listSessions(req.user.id);
  return sendSuccess(res, { data: { items } });
});

export const revokeSession = asyncHandler(async (req, res) => {
  const data = await authService.revokeSession(req.user.id, req.params.familyId, req);
  return sendSuccess(res, { data, message: 'Session revoked' });
});

export const enableTwoFactor = asyncHandler(async (req, res) => {
  const data = await authService.setTwoFactor(req.user.id, true, req);
  return sendSuccess(res, { data, message: 'Two-factor authentication enabled' });
});

export const disableTwoFactor = asyncHandler(async (req, res) => {
  const data = await authService.setTwoFactor(req.user.id, false, req);
  return sendSuccess(res, { data, message: 'Two-factor authentication disabled' });
});

export const unlockUser = asyncHandler(async (req, res) => {
  const data = await authService.unlockUserAccount(req.params.id, req);
  return sendSuccess(res, { data, message: 'Account unlocked' });
});
