import { useCallback } from 'react';
import { useAuthStore } from '../../app/providers/authStore.js';

export function usePermission() {
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);

  const can = useCallback(
    (required) => {
      if (!required) return true;
      if (role === 'Super Admin') return true;
      const list = Array.isArray(required) ? required : [required];
      return list.every((perm) => permissions.includes(perm));
    },
    [role, permissions]
  );

  const canAny = useCallback(
    (required = []) => {
      if (role === 'Super Admin') return true;
      return required.some((perm) => permissions.includes(perm));
    },
    [role, permissions]
  );

  return { role, permissions, can, canAny };
}
