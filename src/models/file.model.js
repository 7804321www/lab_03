import { prisma } from '../db.js';

const include = { user: { select: { id: true, username: true } } };

export const findAll = ({ where, skip, take, orderBy }) =>
  Promise.all([
    prisma.file.findMany({ where, include, skip, take, orderBy }),
    prisma.file.count({ where }),
  ]);

export const findById = (id) => prisma.file.findUnique({ where: { id }, include });

export const create = (data) => prisma.file.create({ data, include });

export const update = (id, data) => prisma.file.update({ where: { id }, data, include });

export const remove = (id) => prisma.file.delete({ where: { id } });
