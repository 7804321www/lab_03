import { prisma } from '../db.js';

// passwordHash ніколи не повертається клієнту
export const publicSelect = {
  id: true,
  email: true,
  username: true,
  role: true,
  lastSeenAt: true,
  createdAt: true,
  updatedAt: true,
};

export const findAll = ({ where, skip, take, orderBy }) =>
  Promise.all([
    prisma.user.findMany({ where, select: publicSelect, skip, take, orderBy }),
    prisma.user.count({ where }),
  ]);

export const findById = (id) =>
  prisma.user.findUnique({
    where: { id },
    select: { ...publicSelect, _count: { select: { posts: true, comments: true, files: true } } },
  });

// Повний запис (з хешем пароля) — лише для внутрішнього використання в аутентифікації
export const findByEmailWithPassword = (email) => prisma.user.findUnique({ where: { email } });
export const findByIdWithPassword = (id) => prisma.user.findUnique({ where: { id } });

export const create = (data) => prisma.user.create({ data, select: publicSelect });

export const update = (id, data) => prisma.user.update({ where: { id }, data, select: publicSelect });

export const remove = (id) => prisma.user.delete({ where: { id }, select: publicSelect });
