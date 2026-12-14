import { http } from '../../../shared/api/http.js';

export const roomsApi = {
  async listRoomTypes(params = {}) {
    const res = await http.get('/room-types', { params });
    return res.data.data;
  },
  async getRoomTypeById(id) {
    const res = await http.get(`/room-types/${id}`);
    return res.data.data;
  },
  async createRoomType(payload) {
    const res = await http.post('/room-types', payload);
    return res.data.data;
  },
  async updateRoomType(id, payload) {
    const res = await http.patch(`/room-types/${id}`, payload);
    return res.data.data;
  },
  async deleteOrArchiveRoomType(id) {
    const res = await http.delete(`/room-types/${id}`);
    return res.data.data;
  },
  async uploadRoomTypeImage(file) {
    const formData = new FormData();
    formData.append('image', file);
    const res = await http.post('/room-types/gallery', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async getRoomRack(params = {}) {
    const res = await http.get('/rooms/rack', { params });
    return res.data.data;
  },
  async listRooms(params = {}) {
    const res = await http.get('/rooms', { params });
    return res.data.data;
  },
  async getRoomById(id) {
    const res = await http.get(`/rooms/${id}`);
    return res.data.data;
  },
  async createRoom(payload) {
    const res = await http.post('/rooms', payload);
    return res.data.data;
  },
  async bulkCreateRooms(payload) {
    const res = await http.post('/rooms/bulk', payload);
    return res.data.data;
  },
  async cloneRoom(id, payload) {
    const res = await http.post(`/rooms/${id}/clone`, payload);
    return res.data.data;
  },
  async updateRoom(id, payload) {
    const res = await http.patch(`/rooms/${id}`, payload);
    return res.data.data;
  },
  async archiveRoom(id) {
    const res = await http.post(`/rooms/${id}/archive`);
    return res.data.data;
  },
  async changeRoomStatus(id, payload) {
    const res = await http.patch(`/rooms/${id}/status`, payload);
    return res.data.data;
  },
  async getRoomHistory(id) {
    const res = await http.get(`/rooms/${id}/history`);
    return res.data.data;
  },

  async createOooBlock(roomId, payload) {
    const res = await http.post(`/rooms/${roomId}/out-of-order`, payload);
    return res.data.data;
  },
  async updateOooBlock(roomId, blockId, payload) {
    const res = await http.patch(`/rooms/${roomId}/out-of-order/${blockId}`, payload);
    return res.data.data;
  },
  async cancelOooBlock(roomId, blockId) {
    const res = await http.delete(`/rooms/${roomId}/out-of-order/${blockId}`);
    return res.data.data;
  },

  async searchAvailability(params) {
    const res = await http.get('/availability', { params });
    return res.data.data;
  },
  async listAssignableRooms(params) {
    const res = await http.get('/availability/rooms', { params });
    return res.data.data;
  },
};
