import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { resolveActiveUserFromToken } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';

let ioInstance = null;

export function joinRoom(socket, roomName) {
  if (!roomName || typeof roomName !== 'string') return;
  socket.join(roomName);
  logger.debug(`Socket ${socket.id} joined room ${roomName}`);
}

async function socketAuthMiddleware(socket, next) {
  try {
    const authHeader = socket.handshake.headers?.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const token = socket.handshake.auth?.token || bearerToken;

    if (!token) {
      return next(new Error('Authentication required'));
    }

    socket.user = await resolveActiveUserFromToken(token);
    return next();
  } catch (err) {
    return next(new Error(err.message || 'Unauthorized'));
  }
}

function attachUserRooms(socket) {
  if (!socket.user) return;
  joinRoom(socket, `user:${socket.user.id}`);
  if (socket.user.roleSlug) {
    joinRoom(socket, `role:${socket.user.roleSlug}`);
  }
  for (const branchId of socket.user.branches || []) {
    joinRoom(socket, `branch:${branchId}`);
  }
}

export function initSockets(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL.split(',').map((u) => u.trim()),
      credentials: true,
    },
  });

  const registerNamespace = (nsPath, { staffOnly = false } = {}) => {
    const ns = ioInstance.of(nsPath);
    ns.use(socketAuthMiddleware);

    if (staffOnly) {
      ns.use((socket, next) => {
        if (socket.user?.roleName === 'Guest') {
          return next(new Error('Staff access required'));
        }
        return next();
      });
    }

    ns.on('connection', (socket) => {
      attachUserRooms(socket);
      console.log(`[socket] connected ${nsPath} (${socket.id}) user=${socket.user?.id}`);
      logger.debug(`Socket connected on ${nsPath}: ${socket.id} (user ${socket.user?.id})`);

      socket.on('room:join', (roomName) => {
        if (typeof roomName !== 'string') return;
        // Prevent staff from subscribing to branches they aren't assigned to
        if (
          roomName.startsWith('branch:') &&
          socket.user?.roleName !== 'Super Admin' &&
          !socket.user?.branches?.includes(roomName.slice('branch:'.length))
        ) {
          console.warn(`[socket] denied room:join ${roomName} for user=${socket.user?.id}`);
          return;
        }
        joinRoom(socket, roomName);
      });

      socket.on('disconnect', (reason) => {
        console.log(`[socket] disconnected ${nsPath} (${socket.id}): ${reason}`);
        logger.debug(`Socket disconnected from ${nsPath}: ${socket.id} (${reason})`);
      });
    });
  };

  registerNamespace('/');
  registerNamespace('/staff', { staffOnly: true });
  registerNamespace('/guest');

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function emitToBranch(branchId, event, payload) {
  if (!ioInstance || !branchId) return;
  const room = `branch:${String(branchId)}`;
  ioInstance.of('/staff').to(room).emit(event, payload);
  ioInstance.of('/').to(room).emit(event, payload);
}

export function emitToUser(userId, event, payload) {
  if (!ioInstance || !userId) return;
  const room = `user:${String(userId)}`;
  ioInstance.of('/guest').to(room).emit(event, payload);
  ioInstance.of('/staff').to(room).emit(event, payload);
  ioInstance.of('/').to(room).emit(event, payload);
}
