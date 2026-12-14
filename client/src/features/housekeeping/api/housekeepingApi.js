import { http } from '../../../shared/api/http.js';

export const housekeepingApi = {
  async getBoard(params = {}) {
    const res = await http.get('/housekeeping/board', { params });
    return res.data.data;
  },

  async listTasks(params = {}) {
    const res = await http.get('/housekeeping/tasks', { params });
    return res.data.data;
  },

  async getTask(taskId) {
    const res = await http.get(`/housekeeping/tasks/${taskId}`);
    return res.data.data;
  },

  async createTask(payload) {
    const res = await http.post('/housekeeping/tasks', payload);
    return res.data.data;
  },

  async assignTasks(payload) {
    const res = await http.post('/housekeeping/tasks/assign', payload);
    return res.data.data;
  },

  async autoBalance(payload = {}) {
    const res = await http.post('/housekeeping/tasks/auto-balance', payload);
    return res.data.data;
  },

  async markAttendance(payload) {
    const res = await http.post('/housekeeping/staff/attendance', payload);
    return res.data.data;
  },

  async startTask(taskId, payload = {}) {
    const res = await http.post(`/housekeeping/tasks/${taskId}/start`, payload);
    return res.data.data;
  },

  async updateProgress(taskId, payload) {
    const res = await http.patch(`/housekeeping/tasks/${taskId}/progress`, payload);
    return res.data.data;
  },

  async uploadPhotos(taskId, files, caption = '') {
    const formData = new FormData();
    for (const file of files) {
      formData.append('photos', file);
    }
    if (caption) formData.append('caption', caption);
    const res = await http.post(`/housekeeping/tasks/${taskId}/photos`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async finishTask(taskId, payload = {}) {
    const res = await http.post(`/housekeeping/tasks/${taskId}/finish`, payload);
    return res.data.data;
  },

  async skipDnd(taskId, payload = {}) {
    const res = await http.post(`/housekeeping/tasks/${taskId}/skip-dnd`, payload);
    return res.data.data;
  },

  async inspectTask(taskId, payload) {
    const res = await http.post(`/housekeeping/tasks/${taskId}/inspect`, payload);
    return res.data.data;
  },

  async reportIssue(
    taskId,
    { title, description, category, severity, roomOutOfOrder, files = [] }
  ) {
    const formData = new FormData();
    formData.append('title', title);
    formData.append('description', description);
    formData.append('category', category || 'General');
    formData.append('severity', severity || 'Moderate');
    formData.append('roomOutOfOrder', String(Boolean(roomOutOfOrder)));
    for (const file of files) {
      formData.append('photos', file);
    }
    const res = await http.post(`/housekeeping/tasks/${taskId}/report-issue`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async toggleRoomDnd(roomId, doNotDisturb) {
    const res = await http.patch(`/housekeeping/rooms/${roomId}/dnd`, { doNotDisturb });
    return res.data.data;
  },

  async makeUpRoom(payload) {
    const res = await http.post('/housekeeping/make-up-room', payload);
    return res.data.data;
  },

  async listChecklists(params = {}) {
    const res = await http.get('/housekeeping/checklists', { params });
    return res.data.data;
  },

  async upsertChecklist(payload) {
    const res = await http.post('/housekeeping/checklists', payload);
    return res.data.data;
  },

  async listSchedules(params = {}) {
    const res = await http.get('/housekeeping/schedules', { params });
    return res.data.data;
  },

  async createSchedule(payload) {
    const res = await http.post('/housekeeping/schedules', payload);
    return res.data.data;
  },

  async runDueSchedules(payload = {}) {
    const res = await http.post('/housekeeping/schedules/run-due', payload);
    return res.data.data;
  },

  async runStayoverGeneration(payload = {}) {
    const res = await http.post('/housekeeping/jobs/stayover', payload);
    return res.data.data;
  },

  async listSupplies(params = {}) {
    const res = await http.get('/housekeeping/supplies', { params });
    return res.data.data;
  },

  async upsertSupply(payload) {
    const res = await http.post('/housekeeping/supplies', payload);
    return res.data.data;
  },

  async adjustSupply(supplyId, payload) {
    const res = await http.patch(`/housekeeping/supplies/${supplyId}/adjust`, payload);
    return res.data.data;
  },

  async listLostFound(params = {}) {
    const res = await http.get('/housekeeping/lost-found', { params });
    return res.data.data;
  },

  async createLostFound({
    branchId,
    roomId,
    taskId,
    location,
    itemName,
    description,
    category,
    files = [],
  }) {
    const formData = new FormData();
    if (branchId) formData.append('branchId', branchId);
    if (roomId) formData.append('roomId', roomId);
    if (taskId) formData.append('taskId', taskId);
    if (location) formData.append('location', location);
    formData.append('itemName', itemName);
    if (description) formData.append('description', description);
    if (category) formData.append('category', category);
    for (const file of files) {
      formData.append('photos', file);
    }
    const res = await http.post('/housekeeping/lost-found', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async updateLostFoundStatus(itemId, payload) {
    const res = await http.patch(`/housekeeping/lost-found/${itemId}/status`, payload);
    return res.data.data;
  },

  async getMetrics(params = {}) {
    const res = await http.get('/housekeeping/metrics', { params });
    return res.data.data;
  },
};
