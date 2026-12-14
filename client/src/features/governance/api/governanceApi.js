import { http } from '../../../shared/api/http.js';

export const governanceApi = {
  async listAuditLogs(params = {}) {
    const res = await http.get('/admin/audit-logs', { params });
    return res.data.data;
  },

  async downloadAuditExport(format = 'csv', params = {}) {
    const res = await http.get('/admin/audit-logs/export', {
      params: { ...params, format },
      responseType: 'blob',
    });
    return res.data;
  },

  async listDataRequests(params = {}) {
    const res = await http.get('/admin/privacy/requests', { params });
    return res.data.data;
  },

  async processDataRequest(id, payload) {
    const res = await http.post(`/admin/privacy/requests/${id}/process`, payload);
    return res.data.data;
  },

  async listBackups(params = {}) {
    const res = await http.get('/admin/backups', { params });
    return res.data.data;
  },

  async runBackup() {
    const res = await http.post('/admin/backups/run');
    return res.data.data;
  },

  async downloadBackup(id) {
    const res = await http.get(`/admin/backups/${id}/download`, {
      responseType: 'blob',
    });
    return res.data;
  },

  async restoreBackup(id, confirmPhrase) {
    const res = await http.post(`/admin/backups/${id}/restore`, { confirmPhrase });
    return res.data.data;
  },

  async getSystemHealth() {
    const res = await http.get('/admin/system/health');
    return res.data.data;
  },

  async listSystemLogs(params = {}) {
    const res = await http.get('/admin/system/logs', { params });
    return res.data.data;
  },

  async getMaintenanceStatus() {
    const res = await http.get('/admin/system/maintenance');
    return res.data.data;
  },

  async updateMaintenanceStatus(payload) {
    const res = await http.patch('/admin/system/maintenance', payload);
    return res.data.data;
  },

  async runRetentionPolicy() {
    const res = await http.post('/admin/system/retention/run');
    return res.data.data;
  },

  async getPublicSystemStatus() {
    const res = await http.get('/public/system-status');
    return res.data.data;
  },

  async savePublicCookieConsent(payload) {
    const res = await http.post('/public/cookie-consent', payload);
    return res.data.data;
  },
};

export function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
