import { Router } from 'express';
import * as controller from '../controllers/comment.controller.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { validateBody, validateId } from '../middleware/validate.js';

const router = Router();

const createSchema = {
  content: { type: 'string', required: true, min: 1, max: 2000 },
  postId: { type: 'int', required: true },
};

const updateSchema = {
  content: { type: 'string', required: true, min: 1, max: 2000 },
};

/**
 * @swagger
 * /api/comments:
 *   get:
 *     summary: Список коментарів з фільтрацією та пагінацією
 *     tags: [Comments]
 *     security: [{}, { bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: postId, schema: { type: integer } }
 *       - { in: query, name: authorId, schema: { type: integer } }
 *       - $ref: '#/components/parameters/search'
 *       - { in: query, name: sortBy, schema: { type: string, enum: [createdAt, updatedAt] } }
 *       - $ref: '#/components/parameters/order'
 *       - $ref: '#/components/parameters/page'
 *       - $ref: '#/components/parameters/limit'
 *     responses:
 *       200:
 *         description: Сторінка з коментарями
 *         content: { application/json: { schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/Comment' } }, meta: { $ref: '#/components/schemas/Meta' } } } } }
 *   post:
 *     summary: Створення коментаря (авторизований користувач)
 *     tags: [Comments]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [content, postId]
 *             properties:
 *               content: { type: string, example: Дякую за статтю! }
 *               postId: { type: integer, example: 1 }
 *     responses:
 *       201:
 *         description: Коментар створено
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Comment' } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/', optionalAuth, controller.getAll);
router.post('/', authenticate, validateBody(createSchema), controller.create);

/**
 * @swagger
 * /api/comments/{id}:
 *   get:
 *     summary: Коментар за id
 *     tags: [Comments]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200: { description: Коментар, content: { application/json: { schema: { $ref: '#/components/schemas/Comment' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   put:
 *     summary: Редагування коментаря (лише автор)
 *     tags: [Comments]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { type: object, required: [content], properties: { content: { type: string } } } } }
 *     responses:
 *       200: { description: Коментар оновлено }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     summary: Видалення коментаря (автор, MODERATOR або ADMIN)
 *     tags: [Comments]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       204: { description: Коментар видалено }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', optionalAuth, validateId(), controller.getOne);
router.put('/:id', authenticate, validateId(), validateBody(updateSchema), controller.update);
router.delete('/:id', authenticate, validateId(), controller.remove);

export default router;
