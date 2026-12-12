import { Router } from 'express';
import * as controller from '../controllers/post.controller.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { validateBody, validateId } from '../middleware/validate.js';

const router = Router();

// authorId не передається клієнтом — автором стає поточний користувач
const schema = {
  title: { type: 'string', required: true, min: 3, max: 200 },
  content: { type: 'string', required: true, min: 1 },
  published: { type: 'boolean' },
  categoryId: { type: 'int' },
  tags: { type: 'stringArray' },
};

/**
 * @swagger
 * /api/posts:
 *   get:
 *     summary: Список статей з пошуком, фільтрацією, сортуванням і пагінацією
 *     description: |
 *       Гість бачить лише опубліковані статті, автор — ще й власні чернетки, MODERATOR/ADMIN — усі.
 *       Приклад: `/api/posts?search=express&tag=nodejs&dateFrom=2026-01-01&sortBy=title&order=asc&page=1&limit=5`
 *     tags: [Posts]
 *     security: [{}, { bearerAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/search'
 *       - { in: query, name: published, schema: { type: boolean } }
 *       - { in: query, name: categoryId, schema: { type: integer } }
 *       - { in: query, name: authorId, schema: { type: integer } }
 *       - { in: query, name: tag, schema: { type: string }, description: Назва тегу }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date }, example: '2026-01-01' }
 *       - { in: query, name: dateTo, schema: { type: string, format: date }, example: '2026-12-31' }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [createdAt, updatedAt, title], default: createdAt } }
 *       - $ref: '#/components/parameters/order'
 *       - $ref: '#/components/parameters/page'
 *       - $ref: '#/components/parameters/limit'
 *     responses:
 *       200:
 *         description: Сторінка зі статтями
 *         content: { application/json: { schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/Post' } }, meta: { $ref: '#/components/schemas/Meta' } } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *   post:
 *     summary: Створення статті (будь-який авторизований користувач)
 *     tags: [Posts]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { allOf: [{ $ref: '#/components/schemas/PostInput' }], required: [title, content] } } }
 *     responses:
 *       201:
 *         description: Статтю створено
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Post' } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/', optionalAuth, controller.getAll);
router.post('/', authenticate, validateBody(schema), controller.create);

/**
 * @swagger
 * /api/posts/{id}:
 *   get:
 *     summary: Стаття за id
 *     tags: [Posts]
 *     security: [{}, { bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200:
 *         description: Стаття
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Post' } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   put:
 *     summary: Оновлення статті (автор, MODERATOR або ADMIN)
 *     tags: [Posts]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/PostInput' } } }
 *     responses:
 *       200:
 *         description: Статтю оновлено
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Post' } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     summary: Видалення статті (автор або ADMIN)
 *     tags: [Posts]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       204: { description: Статтю видалено }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', optionalAuth, validateId(), controller.getOne);
router.put('/:id', authenticate, validateId(), validateBody(schema, { partial: true }), controller.update);
router.delete('/:id', authenticate, validateId(), controller.remove);

export default router;
