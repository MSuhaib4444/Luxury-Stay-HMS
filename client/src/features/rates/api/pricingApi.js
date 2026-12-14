import { http } from '../../../shared/api/http.js';

export const pricingApi = {
  async quote(payload) {
    const res = await http.post('/pricing/quote', payload);
    return res.data.data;
  },
  async validatePromo(payload) {
    const res = await http.post('/pricing/promos/validate', payload);
    return res.data.data;
  },

  async getCalendar(params = {}) {
    const res = await http.get('/pricing/calendar', { params });
    return res.data.data;
  },
  async upsertOverride(payload) {
    const res = await http.put('/pricing/calendar/override', payload);
    return res.data.data;
  },
  async bulkApplyCalendar(payload) {
    const res = await http.post('/pricing/calendar/bulk', payload);
    return res.data.data;
  },

  async listSeasons(params = {}) {
    const res = await http.get('/pricing/seasons', { params });
    return res.data.data;
  },
  async createSeason(payload) {
    const res = await http.post('/pricing/seasons', payload);
    return res.data.data;
  },
  async updateSeason(id, payload) {
    const res = await http.patch(`/pricing/seasons/${id}`, payload);
    return res.data.data;
  },
  async deleteSeason(id) {
    const res = await http.delete(`/pricing/seasons/${id}`);
    return res.data.data;
  },

  async listRatePlans(params = {}) {
    const res = await http.get('/pricing/rate-plans', { params });
    return res.data.data;
  },
  async createRatePlan(payload) {
    const res = await http.post('/pricing/rate-plans', payload);
    return res.data.data;
  },
  async updateRatePlan(id, payload) {
    const res = await http.patch(`/pricing/rate-plans/${id}`, payload);
    return res.data.data;
  },
  async deleteRatePlan(id) {
    const res = await http.delete(`/pricing/rate-plans/${id}`);
    return res.data.data;
  },

  async listRateRules(params = {}) {
    const res = await http.get('/pricing/rules', { params });
    return res.data.data;
  },
  async createRateRule(payload) {
    const res = await http.post('/pricing/rules', payload);
    return res.data.data;
  },
  async updateRateRule(id, payload) {
    const res = await http.patch(`/pricing/rules/${id}`, payload);
    return res.data.data;
  },
  async deleteRateRule(id) {
    const res = await http.delete(`/pricing/rules/${id}`);
    return res.data.data;
  },

  async listCorporateRates(params = {}) {
    const res = await http.get('/pricing/corporate', { params });
    return res.data.data;
  },
  async createCorporateRate(payload) {
    const res = await http.post('/pricing/corporate', payload);
    return res.data.data;
  },
  async updateCorporateRate(id, payload) {
    const res = await http.patch(`/pricing/corporate/${id}`, payload);
    return res.data.data;
  },
  async deleteCorporateRate(id) {
    const res = await http.delete(`/pricing/corporate/${id}`);
    return res.data.data;
  },

  async listPromos(params = {}) {
    const res = await http.get('/pricing/promos', { params });
    return res.data.data;
  },
  async createPromo(payload) {
    const res = await http.post('/pricing/promos', payload);
    return res.data.data;
  },
  async updatePromo(id, payload) {
    const res = await http.patch(`/pricing/promos/${id}`, payload);
    return res.data.data;
  },
  async deletePromo(id) {
    const res = await http.delete(`/pricing/promos/${id}`);
    return res.data.data;
  },

  async listSuggestions(params = {}) {
    const res = await http.get('/pricing/suggestions', { params });
    return res.data.data;
  },
  async generateSuggestions(payload = {}) {
    const res = await http.post('/pricing/suggestions/generate', payload);
    return res.data.data;
  },
  async approveSuggestion(id, payload = {}) {
    const res = await http.post(`/pricing/suggestions/${id}/approve`, payload);
    return res.data.data;
  },
  async rejectSuggestion(id, payload = {}) {
    const res = await http.post(`/pricing/suggestions/${id}/reject`, payload);
    return res.data.data;
  },
};
