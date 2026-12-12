import * as Comment from '../models/comment.model.js';
import { notFound } from '../utils/errors.js';
import { getPagination, buildMeta, getSorting, parseIdParam } from '../utils/pagination.js';
import { ensureOwnerOrRole, STAFF_ROLES } from '../middleware/authorize.js';
import { visibilityFilter, findVisiblePost } from './post.controller.js';
import * as events from '../services/domain-events.js';

// GET /api/comments?postId=1&authorId=2&search=дякую&sortBy=createdAt&order=asc&page=1&limit=10
export async function getAll(req, res) {
  const pagination = getPagination(req.query);
  const { postId, authorId, search } = req.query;

  // Коментарі видно лише до тих статей, які бачить користувач
  const where = { post: visibilityFilter(req.user) };
  if (postId !== undefined) where.postId = parseIdParam(postId, 'postId');
  if (authorId !== undefined) where.authorId = parseIdParam(authorId, 'authorId');
  if (search) where.content = { contains: search, mode: 'insensitive' };

  const [comments, total] = await Comment.findAll({
    where,
    orderBy: getSorting(req.query, ['createdAt', 'updatedAt'], 'createdAt'),
    skip: pagination.skip,
    take: pagination.take,
  });
  res.json({ data: comments, meta: buildMeta(pagination, total) });
}

export async function getOne(req, res) {
  const comment = await Comment.findById(req.params.id);
  if (!comment) throw notFound('Коментар');
  await findVisiblePost(comment.postId, req.user);
  res.json(comment);
}

// POST /api/comments — автор береться з токена; коментувати можна лише видиму статтю
export async function create(req, res) {
  const { content, postId } = req.body;
  const post = await findVisiblePost(postId, req.user);
  const comment = await Comment.create({ content: content.trim(), postId, authorId: req.user.id });
  await events.commentCreated(comment, post, req.user);
  res.status(201).json(comment);
}

// PUT /api/comments/:id — лише автор коментаря
export async function update(req, res) {
  const comment = await Comment.findById(req.params.id);
  if (!comment) throw notFound('Коментар');
  ensureOwnerOrRole(req.user, comment.authorId, [], 'Можна редагувати лише власні коментарі');
  const updated = await Comment.update(req.params.id, { content: req.body.content.trim() });
  await events.commentUpdated(updated);
  res.json(updated);
}

// DELETE /api/comments/:id — автор, модератор або адміністратор
export async function remove(req, res) {
  const comment = await Comment.findById(req.params.id);
  if (!comment) throw notFound('Коментар');
  ensureOwnerOrRole(req.user, comment.authorId, STAFF_ROLES, 'Можна видаляти лише власні коментарі');
  await Comment.remove(req.params.id);
  await events.commentDeleted(comment, req.user);
  res.status(204).send();
}
