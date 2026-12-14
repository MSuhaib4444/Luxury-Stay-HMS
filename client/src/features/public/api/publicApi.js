import { http } from '../../../shared/api/http.js';

function bookingHeaders(bookingToken) {
  return bookingToken ? { 'x-booking-token': bookingToken } : {};
}

export const publicApi = {
  async getHighlights() {
    const res = await http.get('/public/highlights');
    return res.data.data;
  },
  async listBranches() {
    const res = await http.get('/public/branches');
    return res.data.data;
  },
  async getBranchDetail(idOrSlug) {
    const res = await http.get(`/public/branches/${idOrSlug}`);
    return res.data.data;
  },
  async listRoomTypes(params = {}) {
    const res = await http.get('/public/room-types', { params });
    return res.data.data;
  },
  async getRoomTypeDetail(idOrSlug, params = {}) {
    const res = await http.get(`/public/room-types/${idOrSlug}`, { params });
    return res.data.data;
  },
  async listRatePlans(params = {}) {
    const res = await http.get('/public/rate-plans', { params });
    return res.data.data;
  },
  async getOffers() {
    const res = await http.get('/public/offers');
    return res.data.data;
  },
  async getServices(params = {}) {
    const res = await http.get('/public/services', { params });
    return res.data.data;
  },
  async getExtrasCatalog() {
    const res = await http.get('/public/extras');
    return res.data.data;
  },
  async searchAvailability(params) {
    const res = await http.get('/public/availability', { params });
    return res.data.data;
  },
  async quote(payload) {
    const res = await http.post('/pricing/public/quote', payload);
    return res.data.data;
  },
  async validatePromo(payload) {
    const res = await http.post('/pricing/public/promos/validate', payload);
    return res.data.data;
  },
  async submitContactEnquiry(payload) {
    const res = await http.post('/public/contact', payload);
    return res.data.data;
  },
  async createHold(payload) {
    const res = await http.post('/public/holds', payload);
    return res.data.data;
  },
  async getHold(holdToken) {
    const res = await http.get(`/public/holds/${holdToken}`);
    return res.data.data;
  },
  async releaseHold(holdToken) {
    const res = await http.delete(`/public/holds/${holdToken}`);
    return res.data.data;
  },
  async createOrUpdateBooking(payload, bookingToken) {
    const res = await http.post('/public/bookings', payload, {
      headers: bookingHeaders(bookingToken),
    });
    return res.data.data;
  },
  async getBooking(bookingId, bookingToken) {
    const res = await http.get(`/public/bookings/${bookingId}`, {
      headers: bookingHeaders(bookingToken),
    });
    return res.data.data;
  },
  async updateBooking(bookingId, payload, bookingToken) {
    const res = await http.patch(`/public/bookings/${bookingId}`, payload, {
      headers: bookingHeaders(bookingToken),
    });
    return res.data.data;
  },
  async confirmPayAtHotel(bookingId, payload, bookingToken) {
    const res = await http.post(`/public/bookings/${bookingId}/confirm`, payload, {
      headers: bookingHeaders(bookingToken),
    });
    return res.data.data;
  },
  async createPaymentIntent(payload, bookingToken) {
    const res = await http.post('/public/payments/intents', payload, {
      headers: bookingHeaders(bookingToken),
    });
    return res.data.data;
  },
  async confirmPaymentIntent(intentId, payload, bookingToken) {
    const res = await http.post(`/public/payments/intents/${intentId}/confirm`, payload, {
      headers: bookingHeaders(bookingToken),
    });
    return res.data.data;
  },
  getCalendarDownloadUrl(bookingId, bookingToken) {
    const qs = bookingToken ? `?token=${encodeURIComponent(bookingToken)}` : '';
    return `/api/v1/public/bookings/${bookingId}/calendar.ics${qs}`;
  },
};
