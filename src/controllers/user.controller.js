import * as User from '../models/user.model.js';
import { notFound, forbidden } from '../utils/errors.js';
import { hashPassword } from '../utils/password.js';
import { getPagination, buildMeta, getSorting } from '../utils/pagination.js';
import { ensureOwnerOrRole } from '../middleware/authorize.js';
import * as events from '../services/domain-events.js';
import { onlineUsers, isOnline } from '../socket/presence.js';

const ROLES = ['USER', 'MODERATOR', 'ADMIN'];

// GET /api/users?search=ivan&role=ADMIN&sortBy=username&order=asc&page=1&limit=10 (лише ADMIN)
export async function getAll(req, res) {
  const pagination = getPagination(req.query);
  const { search, role } = req.query;

  const where = {};
  if (search) {
    where.OR = [
      { username: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ];
  }
  if (role && ROLES.includes(role)) where.role = role;

  const orderBy = getSorting(req.query, ['id', 'username', 'email', 'createdAt'], 'id');
  const [users, total] = await User.findAll({ where, orderBy, skip: pagination.skip, take: pagination.take });
  res.json({ data: users, meta: buildMeta(pagination, total) });
}

export async function getOne(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('Користувача');
  res.json({ ...user, online: isOnline(user.id) });
}

// GET /api/users/online — користувачі, підключені через WebSocket зараз
export async function getOnline(req, res) {
  const users = onlineUsers();
  res.json({ data: users, meta: { total: users.length } });
}

// POST /api/users — адміністратор створює користувача з будь-якою роллю
export async function create(req, res) {
  const { email, username, password, role } = req.body;
  const user = await User.create({
    email: email.trim().toLowerCase(),
    username: username.trim(),
    passwordHash: await hashPassword(password),
    ...(role ? { role } : {}),
  });
  await events.userChanged('created', user);
  res.status(201).json(user);
}

// PUT /api/users/:id — власний профіль або ADMIN; змінювати роль може лише ADMIN
export async function update(req, res) {
  ensureOwnerOrRole(req.user, req.params.id, ['ADMIN'], 'Можна редагувати лише власний профіль');

  const { email, username, role } = req.body;
  if (role !== undefined && req.user.role !== 'ADMIN') {
    throw forbidden('Змінювати роль може лише адміністратор');
  }

  const data = {};
  if (email !== undefined) data.email = email.trim().toLowerCase();
  if (username !== undefined) data.username = username.trim();
  if (role !== undefined) data.role = role;

  const before = await User.findById(req.params.id);
  if (!before) throw notFound('Користувача');
  const user = await User.update(req.params.id, data);

  await events.userChanged('updated', user);
  if (before.role !== user.role) await events.roleChanged(user, req.user);
  res.json(user);
}

// DELETE /api/users/:id — лише ADMIN
export async function remove(req, res) {
  const user = await User.remove(req.params.id);
  await events.userChanged('deleted', { id: user.id, username: user.username });
  res.status(204).send();
}
