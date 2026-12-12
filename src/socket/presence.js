import { prisma } from '../db.js';

// Онлайн-статус: userId -> { username, sockets }. Один користувач може мати кілька вкладок (сокетів).
// Для кількох екземплярів сервера цю мапу переносять у Redis (рівень 3).
const online = new Map();

// true, якщо це перше підключення користувача (він щойно з'явився онлайн)
export function userConnected(user) {
  const entry = online.get(user.id);
  if (entry) {
    entry.sockets += 1;
    return false;
  }
  online.set(user.id, { id: user.id, username: user.username, sockets: 1, since: new Date().toISOString() });
  return true;
}

// true, якщо закрито останнє підключення користувача (він став офлайн)
export async function userDisconnected(user) {
  const entry = online.get(user.id);
  if (!entry) return false;
  entry.sockets -= 1;
  if (entry.sockets > 0) return false;

  online.delete(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  return true;
}

export const onlineUsers = () =>
  [...online.values()].map(({ id, username, since }) => ({ id, username, since }));

export const isOnline = (userId) => online.has(userId);
export const onlineCount = () => online.size;
