import { Server } from 'socket.io';
import { prisma } from '../db.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { defaultRooms, ROOMS } from './rooms.js';
import { setIo, publish, latestSeq, startEventCleanup } from './realtime.js';
import { userConnected, userDisconnected } from './presence.js';
import { registerRoomHandlers } from './handlers/rooms.handler.js';
import { registerSyncHandlers } from './handlers/sync.handler.js';
import { registerPresenceHandlers } from './handlers/presence.handler.js';
import { registerNotificationHandlers } from './handlers/notification.handler.js';

export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:5173',
      credentials: true,
    },
  });

  // Автентифікація підключення: клієнт передає access токен у auth.token.
  // Користувач завантажується з БД, тож видалений користувач або змінена роль враховуються одразу.
  io.use(async (socket, next) => {
    let payload;
    try {
      payload = verifyAccessToken(socket.handshake.auth?.token);
    } catch (error) {
      // token_expired — клієнт має оновити токен через POST /api/auth/refresh і перепідключитися
      return next(new Error(error.name === 'TokenExpiredError' ? 'token_expired' : 'unauthorized'));
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, username: true, role: true },
      });
      if (!user) return next(new Error('unauthorized'));
      socket.user = { ...user, tokenExp: payload.exp };
      next();
    } catch (error) {
      next(error);
    }
  });

  io.on('connection', async (socket) => {
    const { user } = socket;
    socket.join(defaultRooms(user));

    // Коли access токен спливає, сервер розриває з'єднання;
    // клієнт оновлює токен і перепідключається з новим auth.token
    const msLeft = user.tokenExp * 1000 - Date.now();
    const expiryTimer = setTimeout(() => {
      socket.emit('auth:expired', { message: 'Термін дії токена минув, оновіть токен і перепідключіться' });
      socket.disconnect(true);
    }, Math.min(Math.max(msLeft, 0), 2 ** 31 - 1));

    registerRoomHandlers(socket);
    registerSyncHandlers(socket);
    registerPresenceHandlers(socket);
    registerNotificationHandlers(socket);

    // Онлайн-статус: подію отримують усі, лише коли користувач з'явився вперше (перша вкладка)
    if (userConnected(user)) {
      publish(ROOMS.all, 'presence:online', { userId: user.id, username: user.username }, { persist: false });
    }

    socket.on('disconnect', async () => {
      clearTimeout(expiryTimer);
      if (await userDisconnected(user)) {
        publish(
          ROOMS.all,
          'presence:offline',
          { userId: user.id, username: user.username, lastSeenAt: new Date().toISOString() },
          { persist: false }
        );
      }
    });

    // Вітальне повідомлення: кімнати та поточний номер події для подальшої синхронізації
    socket.emit('session', {
      user: { id: user.id, username: user.username, role: user.role },
      rooms: [...socket.rooms].filter((r) => r !== socket.id),
      lastSeq: await latestSeq().catch(() => 0),
    });
  });

  setIo(io);
  startEventCleanup();
  return io;
}
