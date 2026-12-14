import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { toast } from '../../../shared/components/index.js';

export function useMaintenanceSocket({ branchId, socketFactory = null } = {}) {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const userId = useAuthStore((s) => s.user?._id || s.user?.id || null);
  const hadConnectedOnceRef = useRef(false);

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

    const invalidateAll = () => {
      queryClient.invalidateQueries({ queryKey: ['maintenance-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['maintenance-ticket'] });
      queryClient.invalidateQueries({ queryKey: ['maintenance-reports'] });
      queryClient.invalidateQueries({ queryKey: ['room-rack'] });
      queryClient.invalidateQueries({ queryKey: ['rooms-list'] });
    };

    const onConnect = () => {
      if (branchId) socket.emit('room:join', `branch:${branchId}`);
      if (userId) socket.emit('room:join', `user:${userId}`);
      if (hadConnectedOnceRef.current) invalidateAll();
      hadConnectedOnceRef.current = true;
    };

    const onConflict = (payload) => {
      invalidateAll();
      toast.warning(
        `Booking conflict on Room ${payload?.roomNumber || ''} — guest relocation advised`
      );
    };

    const onEscalation = (payload) => {
      invalidateAll();
      toast.error(`SLA breached on ticket ${payload?.ticketNumber || ''}`);
    };

    const onNotification = (payload) => {
      if (payload?.title) toast.info(payload.title, { description: payload.body });
      invalidateAll();
    };

    socket.on('connect', onConnect);
    socket.on('maintenance:ticket', invalidateAll);
    socket.on('maintenance:conflict', onConflict);
    socket.on('maintenance:sla-escalated', onEscalation);
    socket.on('maintenance:notification', onNotification);
    socket.on('room:status', invalidateAll);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('maintenance:ticket', invalidateAll);
      socket.off('maintenance:conflict', onConflict);
      socket.off('maintenance:sla-escalated', onEscalation);
      socket.off('maintenance:notification', onNotification);
      socket.off('room:status', invalidateAll);
      socket.disconnect?.();
    };
  }, [accessToken, branchId, queryClient, socketFactory, userId]);
}
