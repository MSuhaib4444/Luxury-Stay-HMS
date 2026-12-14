import { http } from '../../../shared/api/http.js';

export const portalApi = {
  async getDashboard() {
    const res = await http.get('/portal/dashboard');
    return res.data.data;
  },

  async listStays(params = {}) {
    const res = await http.get('/portal/stays', { params });
    return res.data.data;
  },

  async getStayDetail(id) {
    const res = await http.get(`/portal/stays/${id}`);
    return res.data.data;
  },

  async modifyStay(id, payload) {
    const res = await http.patch(`/reservations/${id}`, payload);
    return res.data.data;
  },

  async updateSpecialRequests(id, payload) {
    const res = await http.patch(`/reservations/${id}/special-requests`, payload);
    return res.data.data;
  },

  async getCancellationPreview(id) {
    const res = await http.get(`/reservations/${id}/cancellation-preview`);
    return res.data.data;
  },

  async cancelStay(id, payload = {}) {
    const res = await http.post(`/reservations/${id}/cancel`, payload);
    return res.data.data;
  },

  async uploadPreCheckInDoc(file) {
    const formData = new FormData();
    formData.append('document', file);
    const res = await http.post('/portal/upload-id', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async submitPreCheckIn(id, payload) {
    const res = await http.post(`/portal/stays/${id}/pre-checkin`, payload);
    return res.data.data;
  },

  async downloadConfirmationPdf(id) {
    const res = await http.get(`/portal/stays/${id}/confirmation-pdf`, {
      responseType: 'blob',
    });
    return res.data;
  },

  async listBilling() {
    const res = await http.get('/portal/billing');
    return res.data.data;
  },

  async createFolioPaymentIntent(folioId, payload = {}) {
    const res = await http.post(`/portal/folios/${folioId}/payment-intent`, payload);
    return res.data.data;
  },

  async confirmPaymentIntent(intentId, payload) {
    const res = await http.post(`/payments/intents/${intentId}/confirm`, payload);
    return res.data.data;
  },

  async downloadInvoicePdf(invoiceId) {
    const res = await http.get(`/portal/invoices/${invoiceId}/pdf`, {
      responseType: 'blob',
    });
    return res.data;
  },

  async listFeedback() {
    const res = await http.get('/portal/feedback');
    return res.data.data;
  },

  async getProfile() {
    const res = await http.get('/portal/profile');
    return res.data.data;
  },

  async updateProfile(payload) {
    const res = await http.patch('/portal/profile', payload);
    return res.data.data;
  },

  async getMyLoyalty() {
    const res = await http.get('/loyalty/me');
    return res.data.data;
  },

  async redeemLoyalty(payload) {
    const res = await http.post('/loyalty/me/redeem', payload);
    return res.data.data;
  },

  async listTiers() {
    const res = await http.get('/loyalty/tiers');
    return res.data.data;
  },

  async getPrivacyOverview() {
    const res = await http.get('/portal/privacy');
    return res.data.data;
  },

  async updatePrivacyConsents(payload) {
    const res = await http.patch('/portal/privacy/consents', payload);
    return res.data.data;
  },

  async exportPrivacyData(format = 'json') {
    const res = await http.get('/portal/privacy/export', {
      params: { format },
      responseType: 'blob',
    });
    return res.data;
  },

  async submitDataRequest(payload) {
    const res = await http.post('/portal/privacy/requests', payload);
    return res.data.data;
  },
};

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
