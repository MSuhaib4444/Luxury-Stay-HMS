import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { toast } from '../../../shared/components/index.js';

export function useFeedbackSocket({ branchId, socketFactory = null } = {}) {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const userId = useAuthStore((s) => s.user?._id || s.user?.id || null);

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

    const refresh = () => {
      queryClient.invalidateQueries({ queryKey: ['feedback-list'] });
      queryClient.invalidateQueries({ queryKey: ['feedback-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['feedback-complaints'] });
    };

    const handleConnect = () => {
      if (userId) socket.emit('join', { room: `user:${userId}` });
      if (branchId) socket.emit('join', { room: `branch:${branchId}` });
    };

    const handleNew = () => {
      refresh();
      toast.info('New guest feedback received');
    };

    const handleComplaint = (payload) => {
      refresh();
      toast.warning(`Complaint follow-up ${payload?.taskNumber || ''} opened`);
    };

    socket.on('connect', handleConnect);
    socket.on('feedback:created', handleNew);
    socket.on('feedback:moderated', refresh);
    socket.on('feedback:replied', refresh);
    socket.on('feedback:complaint_updated', refresh);
    socket.on('feedback:complaint_created', handleComplaint);

    if (socket.connected) handleConnect();

    return () => {
      socket.off('connect', handleConnect);
      socket.off('feedback:created', handleNew);
      socket.off('feedback:moderated', refresh);
      socket.off('feedback:replied', refresh);
      socket.off('feedback:complaint_updated', refresh);
      socket.off('feedback:complaint_created', handleComplaint);
      socket.disconnect();
    };
  }, [accessToken, branchId, queryClient, socketFactory, userId]);
}
