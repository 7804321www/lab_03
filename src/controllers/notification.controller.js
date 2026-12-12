import { prisma } from '../db.js';
import { AppError, notFound } from '../utils/errors.js';
import { getPagination, buildMeta, parseIdParam } from '../utils/pagination.js';
import { notify } from '../services/notification.service.js';

const TYPES = ['COMMENT', 'POST', 'MODERATION', 'ACCOUNT', 'SYSTEM'];
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH'];

// GET /api/notifications?unread=true&type=COMMENT&priority=HIGH&page=1&limit=20
// Сортування: спочатку непрочитані, далі за пріоритетом і датою
export async function getAll(req, res) {
  const pagination = getPagination(req.query);
  const { unread, type, priority } = req.query;

  const where = { userId: req.user.id };
  if (unread === 'true') where.readAt = null;
  if (unread === 'false') where.readAt = { not: null };
  if (type) {
    if (!TYPES.includes(type)) throw new AppError(400, `type має бути одним із: ${TYPES.join(', ')}`);
    where.type = type;
  }
  if (priority) {
    if (!PRIORITIES.includes(priority)) throw new AppError(400, `priority має бути одним із: ${PRIORITIES.join(', ')}`);
    where.priority = priority;
  }

  const [data, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: pagination.skip,
      take: pagination.take,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: req.user.id, readAt: null } }),
  ]);

  res.json({ data, meta: { ...buildMeta(pagination, total), unread: unreadCount } });
}

// GET /api/notifications/unread-count — кількість непрочитаних за пріоритетами
export async function unreadCount(req, res) {
  const groups = await prisma.notification.groupBy({
    by: ['priority'],
    where: { userId: req.user.id, readAt: null },
    _count: { _all: true },
  });
  const byPriority = Object.fromEntries(PRIORITIES.map((p) => [p, 0]));
  for (const g of groups) byPriority[g.priority] = g._count._all;
  res.json({ total: Object.values(byPriority).reduce((a, b) => a + b, 0), byPriority });
}

// PATCH /api/notifications/:id/read
export async function markRead(req, res) {
  const notification = await prisma.notification.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!notification) throw notFound('Сповіщення');
  const updated = notification.readAt
    ? notification
    : await prisma.notification.update({ where: { id: notification.id }, data: { readAt: new Date() } });
  res.json(updated);
}

// PATCH /api/notifications/read-all
export async function markAllRead(req, res) {
  const { count } = await prisma.notification.updateMany({
    where: { userId: req.user.id, readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ message: 'Усі сповіщення позначено прочитаними', count });
}

// DELETE /api/notifications/:id
export async function remove(req, res) {
  const { count } = await prisma.notification.deleteMany({ where: { id: req.params.id, userId: req.user.id } });
  if (!count) throw notFound('Сповіщення');
  res.status(204).send();
}

// DELETE /api/notifications/read — очистити всі прочитані
export async function removeRead(req, res) {
  const { count } = await prisma.notification.deleteMany({ where: { userId: req.user.id, readAt: { not: null } } });
  res.json({ message: 'Прочитані сповіщення видалено', count });
}

// POST /api/notifications/broadcast — системне оголошення адміністратора (batch-розсилка)
export async function broadcast(req, res) {
  const { title, message, priority = 'NORMAL', role } = req.body;
  if (!PRIORITIES.includes(priority)) throw new AppError(400, `priority має бути одним із: ${PRIORITIES.join(', ')}`);

  const users = await prisma.user.findMany({ where: role ? { role } : {}, select: { id: true } });
  const created = await notify(
    users.map((u) => u.id),
    { type: 'SYSTEM', priority, title: title.trim(), message: message.trim(), data: { from: req.user.username } }
  );
  res.status(201).json({ message: 'Оголошення надіслано', recipients: created.length });
}

// Для маршрутів з :id у шляху
export const parseNotificationId = (req, res, next) => {
  req.params.id = parseIdParam(req.params.id, 'id');
  next();
};
