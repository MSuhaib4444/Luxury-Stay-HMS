import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '../providers/authStore.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { getRoleHome } from './roleConfig.js';
import { Skeleton } from '../../shared/components/Feedback.jsx';

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ivory p-6">
      <div className="w-64 space-y-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-full" />
      </div>
    </div>
  );
}

export function RequireAuth({ allowMustChange = false }) {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword);
  const isBootstrapping = useAuthStore((s) => s.isBootstrapping);

  if (isBootstrapping) return <AuthLoadingScreen />;

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (mustChangePassword && !allowMustChange) {
    return <Navigate to="/change-password" replace />;
  }

  return <Outlet />;
}

export function RequirePermission({ permission, anyOf }) {
  const { can, canAny } = usePermission();
  const user = useAuthStore((s) => s.user);

  if (!user) return <Navigate to="/401" replace />;
  if (permission && !can(permission)) return <Navigate to="/403" replace />;
  if (anyOf && !canAny(anyOf)) return <Navigate to="/403" replace />;

  return <Outlet />;
}

export function RequireGuest() {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const isBootstrapping = useAuthStore((s) => s.isBootstrapping);

  if (isBootstrapping) return <AuthLoadingScreen />;

  if (user) {
    return <Navigate to={getRoleHome(role)} replace />;
  }

  return <Outlet />;
}
