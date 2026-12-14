import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../../app/providers/authStore.js';

export function useReservationSocket({ branchId, socketFactory = null } = {}) {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const [connectionState, setConnectionState] = useState('connected');

  useEffect(() => {
    if (!accessToken) return undefined;

    const createSocket =
      socketFactory ||
      (() =>
        io('/staff', {
          auth: { token: accessToken },
          reconnection: true,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 4000,
        }));

    const socket = createSocket();
    if (!socket) return undefined;

    const handleRefresh = (payload) => {
      if (payload?.branchId && branchId && String(payload.branchId) !== String(branchId)) {
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['reservation-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['reservation-day-lists'] });
      queryClient.invalidateQueries({ queryKey: ['reservations-list'] });
      queryClient.invalidateQueries({ queryKey: ['front-desk-dashboard'] });
      if (payload?.bookingId) {
        queryClient.invalidateQueries({ queryKey: ['booking-detail', String(payload.bookingId)] });
      }
    };

    const onConnect = () => {
      setConnectionState('connected');
      console.log('[socket:reservations] connected', branchId ? `branch=${branchId}` : '');
      if (branchId) {
        socket.emit('room:join', `branch:${branchId}`);
      }
    };

    const onDisconnect = (reason) => {
      console.warn('[socket:reservations] disconnected:', reason);
      setConnectionState('reconnecting');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('reservation:updated', handleRefresh);
    socket.on('room:status', handleRefresh);

    if (socket.connected && branchId) {
      socket.emit('room:join', `branch:${branchId}`);
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('reservation:updated', handleRefresh);
      socket.off('room:status', handleRefresh);
      socket.disconnect?.();
    };
  }, [accessToken, branchId, queryClient, socketFactory]);

  return { connectionState };
}
