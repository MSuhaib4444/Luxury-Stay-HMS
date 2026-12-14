import { http } from './http.js';

export const authApi = {
  async register(payload, signal) {
    const res = await http.post('/auth/register', payload, { signal });
    return res.data.data;
  },
  async verifyEmail(token, signal) {
    const res = await http.post('/auth/verify-email', { token }, { signal });
    return res.data.data;
  },
  async resendVerification(email, signal) {
    const res = await http.post('/auth/resend-verification', { email }, { signal });
    return res.data.data;
  },
  async login(payload, signal) {
    const res = await http.post('/auth/login', payload, { signal });
    return res.data.data;
  },
  async verifyOtp(payload, signal) {
    const res = await http.post('/auth/2fa/verify', payload, { signal });
    return res.data.data;
  },
  async refresh(signal) {
    const res = await http.post('/auth/refresh', {}, { signal });
    return res.data.data;
  },
  async logout() {
    const res = await http.post('/auth/logout');
    return res.data.data;
  },
  async logoutAll() {
    const res = await http.post('/auth/logout-all');
    return res.data.data;
  },
  async forgotPassword(email, signal) {
    const res = await http.post('/auth/forgot-password', { email }, { signal });
    return res.data.data;
  },
  async resetPassword(payload, signal) {
    const res = await http.post('/auth/reset-password', payload, { signal });
    return res.data.data;
  },
  async changePassword(payload, signal) {
    const res = await http.post('/auth/change-password', payload, { signal });
    return res.data.data;
  },
  async me(signal) {
    const res = await http.get('/auth/me', { signal });
    return res.data.data;
  },
};
