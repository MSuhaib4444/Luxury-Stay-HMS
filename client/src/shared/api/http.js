import axios from 'axios';
import { useAuthStore } from '../../app/providers/authStore.js';

export const http = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Share a single in-flight refresh request so parallel 401s don't trigger a refresh storm
let refreshPromise = null;

const SKIP_REFRESH_PATHS = ['/auth/login', '/auth/refresh', '/auth/2fa/verify', '/auth/register'];

http.interceptors.request.use((config) => {
  const { accessToken, selectedBranchId, role } = useAuthStore.getState();

  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }

  if (role === 'Super Admin' && selectedBranchId && !config.headers['x-branch-id']) {
    config.headers['x-branch-id'] = selectedBranchId;
  }

  return config;
});

http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config;
    const status = error?.response?.status;
    const url = original?.url || '';

    if (
      status !== 401 ||
      !original ||
      original._retry ||
      SKIP_REFRESH_PATHS.some((path) => url.includes(path))
    ) {
      return Promise.reject(error);
    }

    original._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = http
          .post('/auth/refresh')
          .then((res) => {
            const { accessToken, user } = res.data.data;
            useAuthStore.getState().setSession({ user, accessToken });
            return accessToken;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      const newToken = await refreshPromise;
      original.headers.Authorization = `Bearer ${newToken}`;
      return http(original);
    } catch (refreshError) {
      console.warn('[http] session refresh failed, clearing local auth state');
      useAuthStore.getState().clearSession({ broadcast: true });
      return Promise.reject(refreshError);
    }
  }
);

export function resetRefreshFlight() {
  refreshPromise = null;
}
