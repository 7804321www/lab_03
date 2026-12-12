import * as Tag from '../models/tag.model.js';
import { notFound } from '../utils/errors.js';
import { getPagination, buildMeta } from '../utils/pagination.js';
import { cached } from '../utils/cache.js';
import * as events from '../services/domain-events.js';

const CACHE_TTL = 5 * 60 * 1000;

// GET /api/tags?search=node&page=1&limit=10 (результат кешується, заголовок X-Cache: HIT/MISS)
export async function getAll(req, res) {
  const pagination = getPagination(req.query);
  const search = req.query.search?.trim() ?? '';
  const key = `tags:${search}:${pagination.page}:${pagination.limit}`;

  const { value, hit } = await cached(key, CACHE_TTL, async () => {
    const where = search ? { name: { contains: search, mode: 'insensitive' } } : {};
    const [data, total] = await Tag.findAll({ where, skip: pagination.skip, take: pagination.take });
    return { data, meta: buildMeta(pagination, total) };
  });

  res.set('X-Cache', hit ? 'HIT' : 'MISS').json(value);
}

export async function getOne(req, res) {
  const tag = await Tag.findById(req.params.id);
  if (!tag) throw notFound('Тег');
  res.json(tag);
}

export async function create(req, res) {
  const tag = await Tag.create({ name: req.body.name.trim() });
  await events.catalogChanged('tags', 'created', tag);
  res.status(201).json(tag);
}

export async function update(req, res) {
  const tag = await Tag.update(req.params.id, { name: req.body.name.trim() });
  await events.catalogChanged('tags', 'updated', tag);
  res.json(tag);
}

export async function remove(req, res) {
  const tag = await Tag.remove(req.params.id);
  await events.catalogChanged('tags', 'deleted', { id: tag.id });
  res.status(204).send();
}
