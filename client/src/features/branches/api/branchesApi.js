import { http } from '../../../shared/api/http.js';

export const branchesApi = {
  async list(params = {}) {
    const res = await http.get('/branches', { params });
    return res.data.data;
  },
  async getById(id) {
    const res = await http.get(`/branches/${id}`);
    return res.data.data;
  },
  async create(payload) {
    const res = await http.post('/branches', payload);
    return res.data.data;
  },
  async update(id, payload) {
    const res = await http.patch(`/branches/${id}`, payload);
    return res.data.data;
  },
  async uploadGalleryImage(file) {
    const formData = new FormData();
    formData.append('image', file);
    const res = await http.post('/branches/gallery', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },
};
