import { http } from '../../../shared/api/http.js';

export const usersApi = {
  async getSummary() {
    const res = await http.get('/users/summary');
    return res.data.data;
  },
  async getAccessibleBranches() {
    const res = await http.get('/users/branches');
    return res.data.data;
  },

  async listUsers(params = {}) {
    const res = await http.get('/users', { params });
    return res.data.data;
  },
  async getUser(id) {
    const res = await http.get(`/users/${id}`);
    return res.data.data;
  },
  async createUser(payload) {
    const res = await http.post('/users', payload);
    return res.data.data;
  },
  async updateUser(id, payload) {
    const res = await http.patch(`/users/${id}`, payload);
    return res.data.data;
  },
  async uploadAvatar(file) {
    const formData = new FormData();
    formData.append('avatar', file);
    const res = await http.post('/users/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },
  async deactivateUser(id) {
    const res = await http.post(`/users/${id}/deactivate`);
    return res.data.data;
  },
  async reactivateUser(id) {
    const res = await http.post(`/users/${id}/reactivate`);
    return res.data.data;
  },
  async unlockUser(id) {
    const res = await http.post(`/users/${id}/unlock`);
    return res.data.data;
  },
  async resetUserPassword(id) {
    const res = await http.post(`/users/${id}/reset-password`);
    return res.data.data;
  },
  async getUserActivity(id) {
    const res = await http.get(`/users/${id}/activity`);
    return res.data.data;
  },
  async importCsv(payload) {
    const res = await http.post('/users/import-csv', payload);
    return res.data.data;
  },

  async listRoles() {
    const res = await http.get('/roles');
    return res.data.data;
  },
  async createRole(payload) {
    const res = await http.post('/roles', payload);
    return res.data.data;
  },
  async updateRole(id, payload) {
    const res = await http.patch(`/roles/${id}`, payload);
    return res.data.data;
  },
  async deleteRole(id) {
    const res = await http.delete(`/roles/${id}`);
    return res.data.data;
  },

  async listGuests(params = {}) {
    const res = await http.get('/guests', { params });
    return res.data.data;
  },
  async getGuest(id) {
    const res = await http.get(`/guests/${id}`);
    return res.data.data;
  },
  async createGuest(payload) {
    const res = await http.post('/guests', payload);
    return res.data.data;
  },
  async updateGuest(id, payload) {
    const res = await http.patch(`/guests/${id}`, payload);
    return res.data.data;
  },
  async addGuestNote(id, note) {
    const res = await http.post(`/guests/${id}/notes`, { note });
    return res.data.data;
  },
  async revealGuestId(id, reason) {
    const res = await http.post(`/guests/${id}/reveal-id`, { reason });
    return res.data.data;
  },
  async findDuplicates(guestId) {
    const res = await http.get('/guests/duplicates', {
      params: guestId ? { guestId } : {},
    });
    return res.data.data;
  },
  async mergeGuests(payload) {
    const res = await http.post('/guests/merge', payload);
    return res.data.data;
  },
  async exportGuest(id) {
    const res = await http.get(`/guests/${id}/export`);
    return res.data.data;
  },
};
