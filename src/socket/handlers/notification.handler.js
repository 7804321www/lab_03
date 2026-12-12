import { prisma } from '../../db.js';
import { AppError } from '../../utils/errors.js';
import { on } from './wrap.js';

export function registerNotificationHandlers(socket) {
  // notification:read — позначити сповіщення прочитаним без HTTP-запиту
  on(socket, 'notification:read', async (id) => {
    const { count } = await prisma.notification.updateMany({
      where: { id: Number(id), userId: socket.user.id, readAt: null },
      data: { readAt: new Date() },
    });
    if (!count) throw new AppError(404, 'Сповіщення не знайдено або вже прочитане');
    return { id: Number(id) };
  });

  on(socket, 'notification:unread-count', async () => ({
    count: await prisma.notification.count({ where: { userId: socket.user.id, readAt: null } }),
  }));
}
