import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal, toast } from '../../shared/components/index.js';
import { authApi } from '../../shared/api/authApi.js';
import { useAuthStore } from './authStore.js';

const DEFAULT_IDLE_MS = 25 * 60 * 1000;
const WARNING_SECONDS = 60;

export function IdleTimeoutGuard({ idleMs = DEFAULT_IDLE_MS }) {
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const [warningOpen, setWarningOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(WARNING_SECONDS);
  const idleTimerRef = useRef(null);
  const countdownRef = useRef(null);

  const performLogout = useCallback(async () => {
    setWarningOpen(false);
    await authApi.logout().catch(() => {});
    clearSession({ broadcast: true });
    toast.info('Your session closed due to inactivity.');
  }, [clearSession]);

  const resetIdleTimer = useCallback(() => {
    if (!user) return;
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (countdownRef.current) clearInterval(countdownRef.current);
    setWarningOpen(false);
    setSecondsLeft(WARNING_SECONDS);

    idleTimerRef.current = setTimeout(() => {
      setWarningOpen(true);
      setSecondsLeft(WARNING_SECONDS);
      countdownRef.current = setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            clearInterval(countdownRef.current);
            performLogout();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }, idleMs);
  }, [user, idleMs, performLogout]);

  useEffect(() => {
    if (!user) {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
      setWarningOpen(false);
      return undefined;
    }

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    const onActivity = () => {
      if (!warningOpen) resetIdleTimer();
    };

    resetIdleTimer();
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [user, warningOpen, resetIdleTimer]);

  return (
    <Modal
      open={warningOpen}
      onClose={resetIdleTimer}
      title="Session Expiring Soon"
      subtitle="Inactivity safeguard"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={performLogout}>
            Sign Out Now
          </Button>
          <Button onClick={resetIdleTimer}>Stay Signed In</Button>
        </>
      }
    >
      <p className="text-sm text-slate">
        For your security, you will be signed out in{' '}
        <span className="tabular-nums font-semibold text-ink">{secondsLeft}s</span> due to
        inactivity.
      </p>
    </Modal>
  );
}
