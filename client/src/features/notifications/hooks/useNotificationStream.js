import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { toast } from '../../../shared/components/index.js';

export function useNotificationStream({ onArrival, onNavigate, socketFactory = null } = {}) {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const role = useAuthStore((s) => s.role);
  const userId = useAuthStore((s) => s.user?._id || s.user?.id || null);

  useEffect(() => {
    if (!accessToken) return undefined;

    const ns = role === 'Guest' ? '/guest' : '/staff';
    const socket = socketFactory
      ? socketFactory(ns)
      : io(ns, {
          auth: { token: accessToken },
          reconnection: true,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
        });

    if (!socket) return undefined;

    const invalidateAll = () => {
      queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    };

    const handleConnect = () => {
      if (userId) socket.emit('room:join', `user:${userId}`);
    };

    // TODO: consolidate the per-module socket hooks into a shared connection manager
    const handleNewNotification = (payload) => {
      const n = payload?.notification || payload;
      if (!n) return;
      invalidateAll();
      onArrival?.(n);

      const notifyFn = n.isCritical ? toast.warning : toast.info;
      notifyFn(n.title || 'New Notification', {
        description: n.body || '',
        action:
          n.link && onNavigate
            ? {
                label: 'View',
                onClick: () => onNavigate(n.link),
              }
            : undefined,
      });
    };

    const handleUnreadSync = (payload) => {
      if (typeof payload?.unreadCount === 'number') {
        queryClient.setQueryData(['notifications-unread'], { unreadCount: payload.unreadCount });
      }
      queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    };

    const handleAnnouncementChange = () => {
      queryClient.invalidateQueries({ queryKey: ['announcements-active'] });
      queryClient.invalidateQueries({ queryKey: ['announcements-all'] });
      invalidateAll();
    };

    socket.on('connect', handleConnect);
    socket.on('notification:new', handleNewNotification);
    socket.on('notification:unread_count', handleUnreadSync);
    socket.on('announcement:created', handleAnnouncementChange);
    socket.on('announcement:updated', handleAnnouncementChange);
    socket.on('announcement:deleted', handleAnnouncementChange);

    if (socket.connected) handleConnect();

    return () => {
      socket.off('connect', handleConnect);
      socket.off('notification:new', handleNewNotification);
      socket.off('notification:unread_count', handleUnreadSync);
      socket.off('announcement:created', handleAnnouncementChange);
      socket.off('announcement:updated', handleAnnouncementChange);
      socket.off('announcement:deleted', handleAnnouncementChange);
      socket.disconnect();
    };
  }, [accessToken, onArrival, onNavigate, queryClient, role, socketFactory, userId]);
}
