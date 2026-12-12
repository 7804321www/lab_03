import { prisma } from '../db.js';

const include = { author: { select: { id: true, username: true } } };

export const findAll = ({ where, skip, take, orderBy }) =>
  Promise.all([
    prisma.comment.findMany({ where, include, skip, take, orderBy }),
    prisma.comment.count({ where }),
  ]);

export const findById = (id) => prisma.comment.findUnique({ where: { id }, include });

export const create = (data) => prisma.comment.create({ data, include });

export const update = (id, data) => prisma.comment.update({ where: { id }, data, include });

export const remove = (id) => prisma.comment.delete({ where: { id } });

