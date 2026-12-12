import * as Post from '../models/post.model.js';
import { notFound, AppError } from '../utils/errors.js';
import {
  getPagination,
  buildMeta,
  getSorting,
  parseIdParam,
  parseDateParam,
} from '../utils/pagination.js';
import { ensureOwnerOrRole, STAFF_ROLES } from '../middleware/authorize.js';
import * as events from '../services/domain-events.js';

const SORTABLE_FIELDS = ['createdAt', 'updatedAt', 'title'];

// Які статті бачить користувач: гість — лише опубліковані,
// автор — опубліковані + власні чернетки, модератор/адмін — усі
export const visibilityFilter = (user) => {
  if (!user) return { published: true };
  if (STAFF_ROLES.includes(user.role)) return {};
  return { OR: [{ published: true }, { authorId: user.id }] };
};

// Пошук статті з урахуванням видимості (чужа чернетка для звичайного користувача — 404)
export async function findVisiblePost(id, user) {
  const post = await Post.findById(id);
  if (!post) throw notFound('Статтю');
  const visible = post.published || (user && (user.id === post.authorId || STAFF_ROLES.includes(user.role)));
  if (!visible) throw notFound('Статтю');
  return post;
}

// GET /api/posts?search=express&categoryId=1&authorId=2&tag=node&published=true
//               &dateFrom=2026-01-01&dateTo=2026-12-31&sortBy=title&order=asc&page=1&limit=10
export async function getAll(req, res) {
  const pagination = getPagination(req.query);
  const { published, categoryId, authorId, tag, search, dateFrom, dateTo } = req.query;

  const filters = [visibilityFilter(req.user)];

  if (published !== undefined) {
    if (!['true', 'false'].includes(published)) {
      throw new AppError(400, 'Параметр "published" має бути true або false');
    }
    filters.push({ published: published === 'true' });
  }
  if (categoryId !== undefined) filters.push({ categoryId: parseIdParam(categoryId, 'categoryId') });
  if (authorId !== undefined) filters.push({ authorId: parseIdParam(authorId, 'authorId') });
  if (tag) filters.push({ tags: { some: { name: { equals: tag, mode: 'insensitive' } } } });

  // Пошук і в заголовку, і в тексті статті
  if (search) {
    filters.push({
      OR: [
        { title: { contains: search, mode: 'insensitive' } },
        { content: { contains: search, mode: 'insensitive' } },
      ],
    });
  }

  // Фільтрація за діапазоном дат створення (dateTo включно до кінця дня)
  if (dateFrom || dateTo) {
    const createdAt = {};
    if (dateFrom) createdAt.gte = parseDateParam(dateFrom, 'dateFrom');
    if (dateTo) {
      const end = parseDateParam(dateTo, 'dateTo');
      end.setUTCHours(23, 59, 59, 999);
      createdAt.lte = end;
    }
    filters.push({ createdAt });
  }

  const [posts, total] = await Post.findAll({
    where: { AND: filters },
    orderBy: getSorting(req.query, SORTABLE_FIELDS),
    skip: pagination.skip,
    take: pagination.take,
  });

  res.json({ data: posts, meta: buildMeta(pagination, total) });
}

export async function getOne(req, res) {
  res.json(await findVisiblePost(req.params.id, req.user));
}

// POST /api/posts — автором стає поточний користувач (authorId береться з токена)
export async function create(req, res) {
  const { title, content, published, categoryId, tags } = req.body;
  const post = await Post.create({
    title: title.trim(),
    content,
    authorId: req.user.id,
    ...(published !== undefined ? { published } : {}),
    ...(categoryId !== undefined ? { categoryId } : {}),
    ...(tags ? { tags } : {}),
  });
  await events.postCreated(post, req.user);
  res.status(201).json(post);
}

// PUT /api/posts/:id — автор, модератор або адміністратор
export async function update(req, res) {
  const existing = await findVisiblePost(req.params.id, req.user);
  ensureOwnerOrRole(req.user, existing.authorId, STAFF_ROLES, 'Можна редагувати лише власні статті');

  const { title, content, published, categoryId, tags } = req.body;
  const data = {};
  if (title !== undefined) data.title = title.trim();
  if (content !== undefined) data.content = content;
  if (published !== undefined) data.published = published;
  if (categoryId !== undefined) data.categoryId = categoryId;
  if (tags !== undefined) data.tags = tags;

  const post = await Post.update(req.params.id, data);
  await events.postUpdated(existing, post, req.user);
  res.json(post);
}

// DELETE /api/posts/:id — автор або адміністратор
export async function remove(req, res) {
  const existing = await findVisiblePost(req.params.id, req.user);
  ensureOwnerOrRole(req.user, existing.authorId, ['ADMIN'], 'Можна видаляти лише власні статті');
  await Post.remove(req.params.id);
  await events.postDeleted(existing, req.user);
  res.status(204).send();
}
