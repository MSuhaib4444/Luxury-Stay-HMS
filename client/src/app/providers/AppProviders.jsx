import { Suspense, lazy, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { authApi } from '../../shared/api/authApi.js';
import { STORAGE_EVENT_KEY, hasSessionHint, useAuthStore } from './authStore.js';

const IdleTimeoutGuard = lazy(() =>
  import('./IdleTimeoutGuard.jsx').then((m) => ({ default: m.IdleTimeoutGuard }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function AppProviders({ children }) {
  const hasUser = useAuthStore((s) => Boolean(s.user));
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);
  const setBootstrapping = useAuthStore((s) => s.setBootstrapping);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    const isProtectedRoute =
      path.startsWith('/console') ||
      path.startsWith('/portal') ||
      path.startsWith('/force-change-password');

    // Skip the refresh round-trip on public pages when there's no session hint in localStorage
    if (!hasSessionHint() && !isProtectedRoute) {
      setBootstrapping(false);
    } else {
      authApi
        .refresh(controller.signal)
        .then((data) => {
          if (active && data?.accessToken && data?.user) {
            setSession({ user: data.user, accessToken: data.accessToken });
          } else if (active) {
            setBootstrapping(false);
          }
        })
        .catch(() => {
          if (active) {
            clearSession({ broadcast: false });
          }
        });
    }

    // Sync logouts across open browser tabs via localStorage events
    const onStorage = (event) => {
      if (event.key !== STORAGE_EVENT_KEY || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue);
        if (parsed.type === 'logout') {
          clearSession({ broadcast: false });
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener('storage', onStorage);
    };
  }, [setSession, clearSession, setBootstrapping]);

  return (
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        {children}
        {hasUser && (
          <Suspense fallback={null}>
            <IdleTimeoutGuard />
          </Suspense>
        )}
      </QueryClientProvider>
    </HelmetProvider>
  );
}
