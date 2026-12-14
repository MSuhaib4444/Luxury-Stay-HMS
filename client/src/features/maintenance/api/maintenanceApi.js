import { http } from '../../../shared/api/http.js';

export const maintenanceApi = {
  async listTickets(params = {}) {
    const res = await http.get('/maintenance/tickets', { params });
    return res.data.data;
  },

  async getTicket(ticketId) {
    const res = await http.get(`/maintenance/tickets/${ticketId}`);
    return res.data.data;
  },

  async createTicket({ files = [], ...payload }) {
    if (files.length > 0) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') {
          formData.append(key, String(val));
        }
      });
      for (const f of files) {
        formData.append('photos', f);
      }
      const res = await http.post('/maintenance/tickets', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data.data;
    }
    const res = await http.post('/maintenance/tickets', payload);
    return res.data.data;
  },

  async suggestTechnicians(params = {}) {
    const res = await http.get('/maintenance/technicians/suggest', { params });
    return res.data.data;
  },

  async assignTicket(ticketId, payload) {
    const res = await http.post(`/maintenance/tickets/${ticketId}/assign`, payload);
    return res.data.data;
  },

  async transitionTicket(ticketId, payload) {
    const res = await http.post(`/maintenance/tickets/${ticketId}/transition`, payload);
    return res.data.data;
  },

  async applyRoomImpact(ticketId, payload) {
    const res = await http.post(`/maintenance/tickets/${ticketId}/room-impact`, payload);
    return res.data.data;
  },

  async addComment(ticketId, body) {
    const res = await http.post(`/maintenance/tickets/${ticketId}/comments`, { body });
    return res.data.data;
  },

  async addWorkLog(ticketId, payload) {
    const res = await http.post(`/maintenance/tickets/${ticketId}/work-log`, payload);
    return res.data.data;
  },

  async uploadPhotos(ticketId, files) {
    const formData = new FormData();
    for (const f of files) {
      formData.append('photos', f);
    }
    const res = await http.post(`/maintenance/tickets/${ticketId}/photos`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async runSlaScan(payload = {}) {
    const res = await http.post('/maintenance/jobs/sla-scan', payload);
    return res.data.data;
  },

  async listSchedules(params = {}) {
    const res = await http.get('/maintenance/schedules', { params });
    return res.data.data;
  },

  async createSchedule(payload) {
    const res = await http.post('/maintenance/schedules', payload);
    return res.data.data;
  },

  async runDueSchedules(payload = {}) {
    const res = await http.post('/maintenance/schedules/run-due', payload);
    return res.data.data;
  },

  async getReports(params = {}) {
    const res = await http.get('/maintenance/reports', { params });
    return res.data.data;
  },
};
