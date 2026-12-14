import { http } from '../../../shared/api/http.js';

export const billingApi = {
  async getDashboard(params = {}) {
    const res = await http.get('/billing/dashboard', { params });
    return res.data.data;
  },

  async listFolios(params = {}) {
    const res = await http.get('/billing/folios', { params });
    return res.data.data;
  },

  async getFolio(id) {
    const res = await http.get(`/billing/folios/${id}`);
    return res.data.data;
  },

  async postCharge(folioId, payload) {
    const res = await http.post(`/billing/folios/${folioId}/charges`, payload);
    return res.data.data;
  },

  async voidCharge(folioId, chargeId, payload) {
    const res = await http.post(`/billing/folios/${folioId}/charges/${chargeId}/void`, payload);
    return res.data.data;
  },

  async adjustCharge(folioId, chargeId, payload) {
    const res = await http.patch(`/billing/folios/${folioId}/charges/${chargeId}`, payload);
    return res.data.data;
  },

  async configureSplits(folioId, payload) {
    const res = await http.post(`/billing/folios/${folioId}/splits`, payload);
    return res.data.data;
  },

  async transferCharges(folioId, payload) {
    const res = await http.post(`/billing/folios/${folioId}/transfer`, payload);
    return res.data.data;
  },

  async capturePreauth(folioId, payload) {
    const res = await http.post(`/billing/folios/${folioId}/preauth/capture`, payload);
    return res.data.data;
  },

  async createFolioCardIntent(folioId, payload = {}) {
    const res = await http.post(`/billing/folios/${folioId}/payment-intent`, payload);
    return res.data.data;
  },

  async confirmPaymentIntent(intentId, payload) {
    const res = await http.post(`/payments/intents/${intentId}/confirm`, payload);
    return res.data.data;
  },

  async recordPayment(folioId, payload) {
    const res = await http.post(`/billing/folios/${folioId}/payments`, payload);
    return res.data.data;
  },

  async markBankTransferReceived(paymentId, payload = {}) {
    const res = await http.post(`/billing/payments/${paymentId}/mark-received`, payload);
    return res.data.data;
  },

  async createRefund(folioId, payload) {
    const res = await http.post(`/billing/folios/${folioId}/refunds`, payload);
    return res.data.data;
  },

  async listRefunds(params = {}) {
    const res = await http.get('/billing/refunds', { params });
    return res.data.data;
  },

  async decideRefund(refundId, payload) {
    const res = await http.post(`/billing/refunds/${refundId}/decide`, payload);
    return res.data.data;
  },

  async finaliseInvoice(folioId) {
    const res = await http.post(`/billing/folios/${folioId}/invoice`);
    return res.data.data;
  },

  async listInvoices(params = {}) {
    const res = await http.get('/billing/invoices', { params });
    return res.data.data;
  },

  async getInvoice(invoiceId) {
    const res = await http.get(`/billing/invoices/${invoiceId}`);
    return res.data.data;
  },

  async getInvoiceHtml(invoiceId) {
    const res = await http.get(`/billing/invoices/${invoiceId}/html`, { responseType: 'text' });
    return res.data;
  },

  async downloadInvoicePdf(invoiceId) {
    const res = await http.get(`/billing/invoices/${invoiceId}/pdf`, { responseType: 'blob' });
    return res.data;
  },

  async emailInvoice(invoiceId, payload = {}) {
    const res = await http.post(`/billing/invoices/${invoiceId}/email`, payload);
    return res.data.data;
  },

  async issueCreditNote(invoiceId, payload) {
    const res = await http.post(`/billing/invoices/${invoiceId}/credit-notes`, payload);
    return res.data.data;
  },

  async generateProforma(bookingId) {
    const res = await http.post(`/billing/bookings/${bookingId}/proforma`);
    return res.data.data;
  },

  async getCashUpPreview(params = {}) {
    const res = await http.get('/billing/cash-ups/preview', { params });
    return res.data.data;
  },

  async listCashUps(params = {}) {
    const res = await http.get('/billing/cash-ups', { params });
    return res.data.data;
  },

  async submitCashUp(payload) {
    const res = await http.post('/billing/cash-ups', payload);
    return res.data.data;
  },

  async getCityLedger(params = {}) {
    const res = await http.get('/billing/city-ledger', { params });
    return res.data.data;
  },

  async settleCityLedger(folioId, payload = {}) {
    const res = await http.post(`/billing/city-ledger/${folioId}/settle`, payload);
    return res.data.data;
  },

  async listNightAudits(params = {}) {
    const res = await http.get('/billing/night-audits', { params });
    return res.data.data;
  },

  async runNightAudit(payload = {}) {
    const res = await http.post('/billing/night-audits/run', payload);
    return res.data.data;
  },

  async reopenNightAudit(auditId, payload) {
    const res = await http.post(`/billing/night-audits/${auditId}/reopen`, payload);
    return res.data.data;
  },
};
