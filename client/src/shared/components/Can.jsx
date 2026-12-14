import { usePermission } from '../hooks/usePermission.js';

export function Can({ permission, anyOf, fallback = null, children }) {
  const { can, canAny } = usePermission();

  if (permission && !can(permission)) {
    return fallback;
  }

  if (anyOf && !canAny(anyOf)) {
    return fallback;
  }

  return children;
}
