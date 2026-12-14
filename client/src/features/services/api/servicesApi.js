import { http } from '../../../shared/api/http.js';

export const servicesApi = {
  async listCatalog(params = {}) {
    const res = await http.get('/services/catalogue', { params });
    return res.data.data;
  },

  async createCatalogItem({ file = null, ...payload }) {
    if (file) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, val]) => {
        if (val === undefined || val === null) return;
        formData.append(key, typeof val === 'object' ? JSON.stringify(val) : String(val));
      });
      formData.append('image', file);
      const res = await http.post('/services/catalogue', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data.data;
    }
    const res = await http.post('/services/catalogue', payload);
    return res.data.data;
  },

  async updateCatalogItem(itemId, { file = null, ...payload }) {
    if (file) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, val]) => {
        if (val === undefined || val === null) return;
        formData.append(key, typeof val === 'object' ? JSON.stringify(val) : String(val));
      });
      formData.append('image', file);
      const res = await http.patch(`/services/catalogue/${itemId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data.data;
    }
    const res = await http.patch(`/services/catalogue/${itemId}`, payload);
    return res.data.data;
  },

  async reorderCatalog(payload) {
    const res = await http.post('/services/catalogue/reorder', payload);
    return res.data.data;
  },

  async listRequests(params = {}) {
    const res = await http.get('/services/requests', { params });
    return res.data.data;
  },

  async createRequest(payload) {
    const res = await http.post('/services/requests', payload);
    return res.data.data;
  },

  async transitionRequest(requestId, payload) {
    const res = await http.post(`/services/requests/${requestId}/transition`, payload);
    return res.data.data;
  },

  async updateTransport(requestId, payload) {
    const res = await http.patch(`/services/requests/${requestId}/transport`, payload);
    return res.data.data;
  },

  async rateRequest(requestId, payload) {
    const res = await http.post(`/services/requests/${requestId}/rate`, payload);
    return res.data.data;
  },

  async listWakeUpCalls(params = {}) {
    const res = await http.get('/services/wake-up-calls', { params });
    return res.data.data;
  },

  async scheduleWakeUpCall(payload) {
    const res = await http.post('/services/wake-up-calls', payload);
    return res.data.data;
  },

  async updateWakeUpStatus(wakeUpId, payload) {
    const res = await http.patch(`/services/wake-up-calls/${wakeUpId}/status`, payload);
    return res.data.data;
  },

  async processDueWakeUpCalls(payload = {}) {
    const res = await http.post('/services/wake-up-calls/process-due', payload);
    return res.data.data;
  },

  async generateOccasions(payload = {}) {
    const res = await http.post('/services/occasions/generate', payload);
    return res.data.data;
  },
};
