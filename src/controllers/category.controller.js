import * as Category from '../models/category.model.js';
import { notFound } from '../utils/errors.js';
import { getPagination, buildMeta } from '../utils/pagination.js';
import { cached } from '../utils/cache.js';
import * as events from '../services/domain-events.js';

const CACHE_TTL = 5 * 60 * 1000; // категорії змінюються рідко — кеш на 5 хвилин

// GET /api/categories?search=тех&page=1&limit=10 (результат кешується, заголовок X-Cache: HIT/MISS)
export async function getAll(req, res) {
  const pagination = getPagination(req.query);
  const search = req.query.search?.trim() ?? '';
  const key = `categories:${search}:${pagination.page}:${pagination.limit}`;

  const { value, hit } = await cached(key, CACHE_TTL, async () => {
    const where = search ? { name: { contains: search, mode: 'insensitive' } } : {};
    const [data, total] = await Category.findAll({ where, skip: pagination.skip, take: pagination.take });
    return { data, meta: buildMeta(pagination, total) };
  });

  res.set('X-Cache', hit ? 'HIT' : 'MISS').json(value);
}

export async function getOne(req, res) {
  const category = await Category.findById(req.params.id);
  if (!category) throw notFound('Категорію');
  res.json(category);
}

export async function create(req, res) {
  const { name, description } = req.body;
  const category = await Category.create({ name: name.trim(), description });
  await events.catalogChanged('categories', 'created', category);
  res.status(201).json(category);
}

export async function update(req, res) {
  const { name, description } = req.body;
  const data = {};
  if (name !== undefined) data.name = name.trim();
  if (description !== undefined) data.description = description;
  const category = await Category.update(req.params.id, data);
  await events.catalogChanged('categories', 'updated', category);
  res.json(category);
}

export async function remove(req, res) {
  const category = await Category.remove(req.params.id);
  await events.catalogChanged('categories', 'deleted', { id: category.id });
  res.status(204).send();
}
