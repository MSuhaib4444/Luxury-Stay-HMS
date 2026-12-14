import { create } from 'zustand';

const STORAGE_EVENT_KEY = 'ls_auth_event';
const BRANCH_STORAGE_KEY = 'ls_selected_branch';
const SESSION_HINT_KEY = 'ls_has_session';

export function hasSessionHint() {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function readPersistedBranch() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    return window.localStorage.getItem(BRANCH_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export const useAuthStore = create((set, get) => ({
  user: null,
  role: '',
  permissions: [],
  accessToken: null,
  mustChangePassword: false,
  selectedBranchId: readPersistedBranch(),
  isBootstrapping: true,

  setSession({ user, accessToken, mustChangePassword = false }) {
    const roleName = user?.role?.name || '';
    const permissions = user?.role?.permissions || [];
    const defaultBranch = user?.branches?.[0]?._id || user?.branches?.[0] || null;
    const currentSelected = get().selectedBranchId;

    set({
      user,
      role: roleName,
      permissions,
      accessToken,
      mustChangePassword: Boolean(mustChangePassword),
      selectedBranchId:
        roleName === 'Super Admin' ? currentSelected : currentSelected || defaultBranch,
      isBootstrapping: false,
    });

    console.log('[auth] session active:', user?.email, `(${roleName || 'guest'})`);

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(SESSION_HINT_KEY, '1');
      } catch {
        // Safari private mode / disabled storage
      }
    }
  },

  setAccessToken(accessToken) {
    set({ accessToken });
  },

  setSelectedBranch(branchId) {
    const value = branchId || null;
    console.log('[auth] switched branch:', value || 'all');
    set({ selectedBranchId: value });
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        if (value) {
          window.localStorage.setItem(BRANCH_STORAGE_KEY, value);
        } else {
          window.localStorage.removeItem(BRANCH_STORAGE_KEY);
        }
      } catch {
        // ignore
      }
    }
  },

  setBootstrapping(isBootstrapping) {
    set({ isBootstrapping });
  },

  clearMustChangePassword() {
    set({ mustChangePassword: false });
  },

  clearSession({ broadcast = true } = {}) {
    if (get().user) {
      console.log('[auth] session cleared');
    }
    set({
      user: null,
      role: '',
      permissions: [],
      accessToken: null,
      mustChangePassword: false,
      selectedBranchId: null,
      isBootstrapping: false,
    });

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem(BRANCH_STORAGE_KEY);
        window.localStorage.removeItem(SESSION_HINT_KEY);
        if (broadcast) {
          window.localStorage.setItem(
            STORAGE_EVENT_KEY,
            JSON.stringify({ type: 'logout', at: Date.now() })
          );
        }
      } catch {
        // ignore
      }
    }
  },
}));

export { STORAGE_EVENT_KEY };
