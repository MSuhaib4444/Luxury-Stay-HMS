import { http } from '../../../shared/api/http.js';

function unwrap(res) {
  return res.data?.data ?? res.data;
}

function parseDownloadFilename(headers, fallbackName) {
  const disp = headers?.['content-disposition'] || headers?.['Content-Disposition'] || '';
  const match = disp.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i);
  if (match && match[1]) {
    return match[1].replace(/"/g, '').trim();
  }
  return fallbackName;
}

export const reportsApi = {
  getDashboard: async (params = {}) => unwrap(await http.get('/reports/dashboard', { params })),
  getAnalytics: async (params = {}) => unwrap(await http.get('/reports/analytics', { params })),
  getForecast: async (params = {}) => unwrap(await http.get('/reports/forecast', { params })),
  generateForecastSuggestions: async (body = {}) =>
    unwrap(await http.post('/reports/forecast/generate-suggestions', body)),
  getCatalog: async () => unwrap(await http.get('/reports/catalog')),
  runReport: async (payload = {}) => unwrap(await http.post('/reports/run', payload)),
  exportReportFile: async (payload = {}) => {
    const format = payload.format || 'csv';
    const res = await http.post('/reports/export', payload, {
      responseType: 'blob',
    });
    const fallback = `luxurystay-${payload.baseReport || 'report'}.${format}`;
    const filename = parseDownloadFilename(res.headers, fallback);
    const blobUrl = URL.createObjectURL(res.data);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    return { filename, size: res.data?.size || 0 };
  },
  listSaved: async (params = {}) => unwrap(await http.get('/reports/saved', { params })),
  createSaved: async (body) => unwrap(await http.post('/reports/saved', body)),
  updateSaved: async (id, body) => unwrap(await http.patch(`/reports/saved/${id}`, body)),
  deleteSaved: async (id) => unwrap(await http.delete(`/reports/saved/${id}`)),
  runSaved: async (id, params = {}) =>
    unwrap(await http.get(`/reports/saved/${id}/run`, { params })),
  sendSavedNow: async (id) => unwrap(await http.post(`/reports/saved/${id}/send-now`)),
};
