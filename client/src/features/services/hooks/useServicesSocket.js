import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { toast } from '../../../shared/components/index.js';

function playSoftChime() {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // ignore
  }
}

export function useServicesSocket({
  branchId,
  soundEnabled = true,
  onNewOrder,
  socketFactory = null,
} = {}) {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const userId = useAuthStore((s) => s.user?._id || s.user?.id || null);
  const hadConnectedRef = useRef(false);

  useEffect(() => {
    if (!accessToken) return undefined;

    const socket = socketFactory
      ? socketFactory()
      : io('/staff', {
          auth: { token: accessToken },
          reconnection: true,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 4000,
        });

    if (!socket) return undefined;

    const invalidate = () => {
      queryClient.invalidateQueries({ queryKey: ['service-requests'] });
      queryClient.invalidateQueries({ queryKey: ['wake-up-calls'] });
      queryClient.invalidateQueries({ queryKey: ['front-desk-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['folio-detail'] });
    };

    const onConnect = () => {
      if (branchId) socket.emit('room:join', `branch:${branchId}`);
      if (userId) socket.emit('room:join', `user:${userId}`);
      if (hadConnectedRef.current) invalidate();
      hadConnectedRef.current = true;
    };

    const onRequestEvent = (payload) => {
      invalidate();
      if (payload?.event === 'request:created') {
        if (soundEnabled) playSoftChime();
        onNewOrder?.(payload);
        toast.info(`New ${payload.department || 'Guest'} order: ${payload.requestNumber}`);
      }
    };

    const onWakeUpDue = (payload) => {
      invalidate();
      if (soundEnabled) playSoftChime();
      toast.warning(`Wake-up call due: Room ${payload?.roomNumber || ''}`);
    };

    const onNotification = (payload) => {
      if (payload?.title) toast.info(payload.title, { description: payload.body });
      invalidate();
    };

    socket.on('connect', onConnect);
    socket.on('services:request', onRequestEvent);
    socket.on('services:wakeup', invalidate);
    socket.on('services:wakeup-due', onWakeUpDue);
    socket.on('services:notification', onNotification);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('services:request', onRequestEvent);
      socket.off('services:wakeup', invalidate);
      socket.off('services:wakeup-due', onWakeUpDue);
      socket.off('services:notification', onNotification);
      socket.disconnect?.();
    };
  }, [accessToken, branchId, onNewOrder, queryClient, socketFactory, soundEnabled, userId]);
}
