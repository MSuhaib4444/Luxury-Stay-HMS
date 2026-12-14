import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { getAllowedClientTransitions, ROOM_STATUSES } from '../utils/roomTransitions.js';

const FLASH_DURATION_MS = 1400;

export function useRoomRackSocket({ branchId, socketFactory = null } = {}) {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);

  const [connectionState, setConnectionState] = useState('connected');
  const [flashedRooms, setFlashedRooms] = useState({});
  const timersRef = useRef(new Map());
  const hadConnectedOnceRef = useRef(false);

  const applyRoomStatusEvent = useCallback(
    (payload) => {
      if (!payload?.roomId || !payload?.toStatus) return;

      const roomId = String(payload.roomId);

      queryClient.setQueriesData({ queryKey: ['room-rack'] }, (oldData) => {
        if (!oldData?.rooms) return oldData;
        if (
          payload.branchId &&
          oldData.branchId &&
          String(payload.branchId) !== String(oldData.branchId)
        ) {
          return oldData;
        }

        const nextRooms = oldData.rooms.map((room) => {
          if (String(room._id) !== roomId) return room;
          const toStatus = payload.toStatus;
          return {
            ...room,
            status: toStatus,
            occupantSurname: toStatus === 'Occupied' ? room.occupantSurname : null,
            flags: {
              ...(room.flags || {}),
              cleaningInProgress: toStatus === 'Cleaning',
              maintenance: toStatus === 'Maintenance' || toStatus === 'Out of Order',
            },
            allowedTransitions: getAllowedClientTransitions(toStatus, role, permissions),
          };
        });

        const summaryCounts = Object.fromEntries(ROOM_STATUSES.map((s) => [s, 0]));
        for (const r of nextRooms) {
          summaryCounts[r.status] = (summaryCounts[r.status] || 0) + 1;
        }

        return {
          ...oldData,
          rooms: nextRooms,
          summaryCounts,
        };
      });

      queryClient.invalidateQueries({ queryKey: ['room-detail', roomId] });
      queryClient.invalidateQueries({ queryKey: ['room-history', roomId] });
      queryClient.invalidateQueries({ queryKey: ['rooms-list'] });

      setFlashedRooms((prev) => ({ ...prev, [roomId]: true }));

      const existingTimer = timersRef.current.get(roomId);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        setFlashedRooms((prev) => {
          const next = { ...prev };
          delete next[roomId];
          return next;
        });
        timersRef.current.delete(roomId);
      }, FLASH_DURATION_MS);

      timersRef.current.set(roomId, timer);
    },
    [permissions, queryClient, role]
  );

  useEffect(() => {
    const timersMap = timersRef.current;
    return () => {
      for (const timer of timersMap.values()) {
        clearTimeout(timer);
      }
      timersMap.clear();
    };
  }, []);

  useEffect(() => {
    if (!accessToken) return undefined;

    const createSocket =
      socketFactory ||
      (() =>
        io('/staff', {
          auth: { token: accessToken },
          reconnection: true,
          reconnectionDelay: 800,
          reconnectionDelayMax: 4000,
        }));

    const socket = createSocket();
    if (!socket) return undefined;

    const onConnect = () => {
      const isRecovery = hadConnectedOnceRef.current;
      hadConnectedOnceRef.current = true;
      setConnectionState('connected');
      if (branchId) {
        socket.emit('room:join', `branch:${branchId}`);
      }
      // Refetch full rack after a reconnect so we don't miss status flips during the drop
      if (isRecovery) {
        console.log('[socket:room-rack] reconnected, refreshing room rack');
        queryClient.invalidateQueries({ queryKey: ['room-rack'] });
      }
    };

    const onDisconnect = (reason) => {
      if (hadConnectedOnceRef.current) {
        console.warn('[socket:room-rack] disconnected:', reason);
        setConnectionState('reconnecting');
      }
    };

    const onConnectError = () => {
      if (hadConnectedOnceRef.current) {
        setConnectionState('reconnecting');
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('room:status', applyRoomStatusEvent);

    if (socket.connected && branchId) {
      socket.emit('room:join', `branch:${branchId}`);
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('room:status', applyRoomStatusEvent);
      socket.disconnect?.();
    };
  }, [accessToken, applyRoomStatusEvent, branchId, queryClient, socketFactory]);

  return {
    connectionState,
    flashedRooms,
    applyRoomStatusEvent,
  };
}
