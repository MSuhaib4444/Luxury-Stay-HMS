import { http } from '../../../shared/api/http.js';

export const frontDeskApi = {
  async getDashboard(params = {}) {
    const res = await http.get('/front-desk/dashboard', { params });
    return res.data.data;
  },

  async uploadIdDocument(file) {
    const formData = new FormData();
    formData.append('idDocument', file);
    const res = await http.post('/front-desk/upload-id', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async getCheckInPreview(bookingId) {
    const res = await http.get(`/front-desk/bookings/${bookingId}/check-in-preview`);
    return res.data.data;
  },

  async createBookingPaymentIntent(bookingId, payload = {}) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/payment-intent`, payload);
    return res.data.data;
  },

  async createWalkInPaymentIntent(payload) {
    const res = await http.post('/front-desk/walk-in/payment-intent', payload);
    return res.data.data;
  },

  async confirmPaymentIntent(intentId, payload) {
    const res = await http.post(`/payments/intents/${intentId}/confirm`, payload);
    return res.data.data;
  },

  async checkIn(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/check-in`, payload);
    return res.data.data;
  },

  async walkInCheckIn(payload) {
    const res = await http.post('/front-desk/walk-in', payload);
    return res.data.data;
  },

  async downloadRegistrationCardPdf(bookingId) {
    const res = await http.get(`/front-desk/bookings/${bookingId}/registration-card.pdf`, {
      responseType: 'blob',
    });
    return res.data;
  },

  async getFolio(bookingId) {
    const res = await http.get(`/front-desk/bookings/${bookingId}/folio`);
    return res.data.data;
  },

  async postCharge(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/folio/charges`, payload);
    return res.data.data;
  },

  async recordPayment(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/folio/payments`, payload);
    return res.data.data;
  },

  async checkOut(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/check-out`, payload);
    return res.data.data;
  },

  async requestLateCheckout(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/late-checkout`, payload);
    return res.data.data;
  },

  async decideLateCheckout(bookingId, payload) {
    const res = await http.patch(`/front-desk/bookings/${bookingId}/late-checkout`, payload);
    return res.data.data;
  },

  async roomChange(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/room-change`, payload);
    return res.data.data;
  },

  async extendStay(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/extend-stay`, payload);
    return res.data.data;
  },

  async earlyDeparture(bookingId, payload) {
    const res = await http.post(`/front-desk/bookings/${bookingId}/early-departure`, payload);
    return res.data.data;
  },

  async listHandovers(params = {}) {
    const res = await http.get('/front-desk/handovers', { params });
    return res.data.data;
  },

  async createHandover(payload) {
    const res = await http.post('/front-desk/handovers', payload);
    return res.data.data;
  },

  async acknowledgeHandover(handoverId, payload = {}) {
    const res = await http.post(`/front-desk/handovers/${handoverId}/acknowledge`, payload);
    return res.data.data;
  },

  async searchGuests(search) {
    const res = await http.get('/guests', { params: { search, limit: 10 } });
    return res.data.data;
  },

  async listBranchRooms(params = {}) {
    const res = await http.get('/rooms', { params: { limit: 100, ...params } });
    return res.data.data;
  },

  async listBranchRoomTypes(params = {}) {
    const res = await http.get('/room-types', { params: { limit: 50, ...params } });
    return res.data.data;
  },

  async listRatePlans(params = {}) {
    const res = await http.get('/pricing/rate-plans', { params });
    return res.data.data;
  },

  async quoteStay(payload) {
    const res = await http.post('/pricing/quote', payload);
    return res.data.data;
  },
};
