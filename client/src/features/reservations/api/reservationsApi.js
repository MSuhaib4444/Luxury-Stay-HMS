import { http } from '../../../shared/api/http.js';

export const reservationsApi = {
  async getCalendar(params = {}) {
    const res = await http.get('/reservations/calendar', { params });
    return res.data.data;
  },
  async getDayLists(params = {}) {
    const res = await http.get('/reservations/day-lists', { params });
    return res.data.data;
  },
  async listBookings(params = {}) {
    const res = await http.get('/reservations', { params });
    return res.data.data;
  },
  async getBooking(id) {
    const res = await http.get(`/reservations/${id}`);
    return res.data.data;
  },
  async createBooking(payload) {
    const res = await http.post('/reservations', payload);
    return res.data.data;
  },
  async modifyBooking(id, payload) {
    const res = await http.patch(`/reservations/${id}`, payload);
    return res.data.data;
  },
  async validateMove(id, payload) {
    const res = await http.post(`/reservations/${id}/validate-move`, payload);
    return res.data.data;
  },
  async moveBooking(id, payload) {
    const res = await http.post(`/reservations/${id}/move`, payload);
    return res.data.data;
  },
  async assignRoom(id, payload) {
    const res = await http.patch(`/reservations/${id}/assign-room`, payload);
    return res.data.data;
  },
  async transitionStatus(id, payload) {
    const res = await http.patch(`/reservations/${id}/status`, payload);
    return res.data.data;
  },
  async getCancellationPreview(id) {
    const res = await http.get(`/reservations/${id}/cancellation-preview`);
    return res.data.data;
  },
  async cancelBooking(id, payload = {}) {
    const res = await http.post(`/reservations/${id}/cancel`, payload);
    return res.data.data;
  },
  async addNote(id, payload) {
    const res = await http.post(`/reservations/${id}/notes`, payload);
    return res.data.data;
  },
  async resendConfirmation(id) {
    const res = await http.post(`/reservations/${id}/resend-confirmation`);
    return res.data.data;
  },
  async convertToGroup(id, payload) {
    const res = await http.post(`/reservations/${id}/convert-to-group`, payload);
    return res.data.data;
  },
  async confirmPayAtHotel(id) {
    const res = await http.post(`/reservations/${id}/confirm`, { method: 'PayAtHotel' });
    return res.data.data;
  },
  async createPaymentIntent(payload) {
    const res = await http.post('/payments/intents', payload);
    return res.data.data;
  },
  async confirmPaymentIntent(intentId, payload) {
    const res = await http.post(`/payments/intents/${intentId}/confirm`, payload);
    return res.data.data;
  },
  async getExtrasCatalog() {
    const res = await http.get('/public/extras');
    return res.data.data;
  },
};
