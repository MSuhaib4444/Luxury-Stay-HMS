import { http } from '../../../shared/api/http.js';

export const settingsApi = {
  async getBundle() {
    const res = await http.get('/settings');
    return res.data.data;
  },
  async updateSettings(payload) {
    const body = payload.entries
      ? payload
      : {
          scope: payload.scope,
          branchId: payload.branchId,
          entries: Object.entries(payload.values || {}).map(([key, value]) => ({ key, value })),
        };
    const res = await http.put('/settings', body);
    return res.data.data;
  },
  async resetOverride(key, branchId) {
    const res = await http.delete(`/settings/${encodeURIComponent(key)}`, {
      params: branchId ? { branchId } : {},
    });
    return res.data.data;
  },

  async createTaxRule(payload) {
    const res = await http.post('/settings/tax-rules', payload);
    return res.data.data;
  },
  async updateTaxRule(id, payload) {
    const res = await http.patch(`/settings/tax-rules/${id}`, payload);
    return res.data.data;
  },
  async deleteTaxRule(id) {
    const res = await http.delete(`/settings/tax-rules/${id}`);
    return res.data.data;
  },

  async createServiceCharge(payload) {
    const res = await http.post('/settings/service-charges', payload);
    return res.data.data;
  },
  async updateServiceCharge(id, payload) {
    const res = await http.patch(`/settings/service-charges/${id}`, payload);
    return res.data.data;
  },
  async deleteServiceCharge(id) {
    const res = await http.delete(`/settings/service-charges/${id}`);
    return res.data.data;
  },

  async createPolicy(payload) {
    const res = await http.post('/settings/policies', payload);
    return res.data.data;
  },
  async updatePolicy(id, payload) {
    const res = await http.patch(`/settings/policies/${id}`, payload);
    return res.data.data;
  },
  async deletePolicy(id) {
    const res = await http.delete(`/settings/policies/${id}`);
    return res.data.data;
  },

  async listMasterData() {
    const res = await http.get('/master-data');
    return res.data.data;
  },
  async createMasterItem(category, payload) {
    const res = await http.post(`/master-data/${category}`, payload);
    return res.data.data;
  },
  async updateMasterItem(category, id, payload) {
    const res = await http.patch(`/master-data/${category}/${id}`, payload);
    return res.data.data;
  },
  async deleteMasterItem(category, id) {
    const res = await http.delete(`/master-data/${category}/${id}`);
    return res.data.data;
  },
};
