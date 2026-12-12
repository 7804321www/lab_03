import { prisma } from '../db.js';

export const findAll = ({ where = {}, skip, take } = {}) =>
  Promise.all([
    prisma.category.findMany({
      where,
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: true } } },
      skip,
      take,
    }),
    prisma.category.count({ where }),
  ]);

export const findById = (id) =>
  prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { posts: true } } },
  });

export const create = (data) => prisma.category.create({ data });

export const update = (id, data) => prisma.category.update({ where: { id }, data });

export const remove = (id) => prisma.category.delete({ where: { id } });

