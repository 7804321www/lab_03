import { prisma } from '../db.js';
import { publishSafe } from '../socket/realtime.js';
import { ROOMS } from '../socket/rooms.js';

const BATCH_SIZE = 500;

// Створює сповіщення для одного або багатьох користувачів і доставляє їх через WebSocket.
// Групове (batch) надсилання: записи створюються одним запитом createManyAndReturn
// пачками по BATCH_SIZE замість окремого INSERT для кожного отримувача.
export async function notify(userIds, { type, priority = 'NORMAL', title, message, data }) {
  const recipients = [...new Set([userIds].flat())].filter(Boolean);
  const created = [];

  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    const batch = recipients.slice(i, i + BATCH_SIZE);
    const rows = await prisma.notification.createManyAndReturn({
      data: batch.map((userId) => ({ userId, type, priority, title, message, data })),
    });
    created.push(...rows);
  }

  // Кожен отримувач отримує власний запис у свою особисту кімнату
  await Promise.all(created.map((n) => publishSafe(ROOMS.user(n.userId), 'notification:new', n)));
  return created;
}

// Варіант, що не перериває основну операцію у разі помилки
export const notifySafe = (...args) =>
  notify(...args).catch((error) => console.error('[notifications] failed:', error));
