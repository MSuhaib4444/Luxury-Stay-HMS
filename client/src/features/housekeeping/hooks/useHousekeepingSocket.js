import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { toast } from '../../../shared/components/index.js';

export function useHousekeepingSocket({ branchId, socketFactory = null } = {}) {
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
      queryClient.invalidateQueries({ queryKey: ['housekeeping-board'] });
      queryClient.invalidateQueries({ queryKey: ['housekeeping-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['housekeeping-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['housekeeping-supplies'] });
      queryClient.invalidateQueries({ queryKey: ['room-rack'] });
      queryClient.invalidateQueries({ queryKey: ['rooms-list'] });
    };

    const onConnect = () => {
      if (branchId) socket.emit('room:join', `branch:${branchId}`);
      if (userId) socket.emit('room:join', `user:${userId}`);
      if (hadConnectedOnceRef.current) invalidateAll();
      hadConnectedOnceRef.current = true;
    };

    const onTaskEvent = (payload) => {
      invalidateAll();
      if (payload?.event === 'task:created') {
        toast.info(`New housekeeping task: Room ${payload.roomNumber || ''}`);
      } else if (payload?.event === 'task:rejected' && payload?.assignedTo === String(userId)) {
        toast.warning(`Rework requested for Room ${payload.roomNumber || ''}`);
      }
    };

    const onNotification = (payload) => {
      if (payload?.title) {
        toast.info(payload.title, { description: payload.body });
      }
      invalidateAll();
    };

    const onRoomOrDnd = () => {
      invalidateAll();
    };

    socket.on('connect', onConnect);
    socket.on('housekeeping:task', onTaskEvent);
    socket.on('housekeeping:notification', onNotification);
    socket.on('housekeeping:dnd', onRoomOrDnd);
    socket.on('room:status', onRoomOrDnd);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('housekeeping:task', onTaskEvent);
      socket.off('housekeeping:notification', onNotification);
      socket.off('housekeeping:dnd', onRoomOrDnd);
      socket.off('room:status', onRoomOrDnd);
      socket.disconnect?.();
    };
  }, [accessToken, branchId, queryClient, socketFactory, userId]);
}
