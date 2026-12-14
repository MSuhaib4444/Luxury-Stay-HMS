import { http } from '../../../shared/api/http.js';

export const feedbackApi = {
  async verifyPublicToken(token) {
    const res = await http.get(`/public/feedback/token/${encodeURIComponent(token)}`);
    return res.data.data;
  },

  async submitPublicTokenFeedback(token, payload) {
    const res = await http.post(`/public/feedback/token/${encodeURIComponent(token)}`, payload);
    return res.data.data;
  },

  async listPublicTestimonials(params = {}) {
    const res = await http.get('/public/testimonials', { params });
    return res.data.data;
  },

  async listFeedback(params = {}) {
    const res = await http.get('/feedback', { params });
    return res.data.data;
  },

  async getAnalytics(params = {}) {
    const res = await http.get('/feedback/analytics', { params });
    return res.data.data;
  },

  async getDetail(id) {
    const res = await http.get(`/feedback/${id}`);
    return res.data.data;
  },

  async submitInStay(payload) {
    const res = await http.post('/feedback/in-stay', payload);
    return res.data.data;
  },

  async issueToken(payload) {
    const res = await http.post('/feedback/tokens/issue', payload);
    return res.data.data;
  },

  async moderate(id, payload) {
    const res = await http.patch(`/feedback/${id}/moderate`, payload);
    return res.data.data;
  },

  async reply(id, payload) {
    const res = await http.post(`/feedback/${id}/reply`, payload);
    return res.data.data;
  },

  async updateComplaint(id, payload) {
    const res = await http.patch(`/feedback/${id}/complaint`, payload);
    return res.data.data;
  },
};
