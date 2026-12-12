import { prisma } from '../db.js';

export const findAll = ({ where = {}, skip, take } = {}) =>
  Promise.all([
    prisma.tag.findMany({
      where,
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: true } } },
      skip,
      take,
    }),
    prisma.tag.count({ where }),
  ]);

export const findById = (id) =>
  prisma.tag.findUnique({
    where: { id },
    include: { _count: { select: { posts: true } } },
  });

export const create = (data) => prisma.tag.create({ data });

export const update = (id, data) => prisma.tag.update({ where: { id }, data });

export const remove = (id) => prisma.tag.delete({ where: { id } });

