import { http } from '../../../shared/api/http.js';

export const notificationsApi = {
  async list(params = {}) {
    const res = await http.get('/notifications', { params });
    return res.data.data;
  },

  async getUnreadCount() {
    const res = await http.get('/notifications/unread-count');
    return res.data.data;
  },

  async markRead(id) {
    const res = await http.patch(`/notifications/${id}/read`);
    return res.data.data;
  },

  async markAllRead(payload = {}) {
    const res = await http.post('/notifications/mark-all-read', payload);
    return res.data.data;
  },

  async deleteNotification(id) {
    const res = await http.delete(`/notifications/${id}`);
    return res.data.data;
  },

  async getPreferences() {
    const res = await http.get('/notifications/preferences');
    return res.data.data;
  },

  async updatePreferences(payload) {
    const res = await http.put('/notifications/preferences', payload);
    return res.data.data;
  },

  async listActiveAnnouncements(params = {}) {
    const res = await http.get('/notifications/announcements/active', { params });
    return res.data.data;
  },

  async listAllAnnouncements(params = {}) {
    const res = await http.get('/notifications/announcements', { params });
    return res.data.data;
  },

  async createAnnouncement(payload) {
    const res = await http.post('/notifications/announcements', payload);
    return res.data.data;
  },

  async updateAnnouncement(id, payload) {
    const res = await http.patch(`/notifications/announcements/${id}`, payload);
    return res.data.data;
  },

  async deleteAnnouncement(id) {
    const res = await http.delete(`/notifications/announcements/${id}`);
    return res.data.data;
  },

  async listTemplates(params = {}) {
    const res = await http.get('/notifications/templates', { params });
    return res.data.data;
  },

  async upsertTemplate(key, payload) {
    const res = await http.put(`/notifications/templates/${encodeURIComponent(key)}`, payload);
    return res.data.data;
  },

  async resetTemplate(key, params = {}) {
    const res = await http.delete(`/notifications/templates/${encodeURIComponent(key)}`, {
      params,
    });
    return res.data.data;
  },

  async previewTemplate(key, payload = {}) {
    const res = await http.post(
      `/notifications/templates/${encodeURIComponent(key)}/preview`,
      payload
    );
    return res.data.data;
  },

  async testSendTemplate(key, payload = {}) {
    const res = await http.post(
      `/notifications/templates/${encodeURIComponent(key)}/test-send`,
      payload
    );
    return res.data.data;
  },
};
