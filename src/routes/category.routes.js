import { Router } from 'express';
import * as controller from '../controllers/category.controller.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { validateBody, validateId } from '../middleware/validate.js';

const router = Router();

const schema = {
  name: { type: 'string', required: true, min: 2, max: 100 },
  description: { type: 'string', max: 500 },
};

/**
 * @swagger
 * /api/categories:
 *   get:
 *     summary: Список категорій, з пошуком за назвою
 *     tags: [Categories]
 *     parameters:
 *       - $ref: '#/components/parameters/search'
 *       - $ref: '#/components/parameters/page'
 *       - $ref: '#/components/parameters/limit'
 *     responses:
 *       200: { description: 'Сторінка записів (кешується 5 хв, заголовок X-Cache)', content: { application/json: { schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/Category' } }, meta: { $ref: '#/components/schemas/Meta' } } } } } }
 *   post:
 *     summary: Створення (MODERATOR або ADMIN)
 *     tags: [Categories]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Category' }, example: { name: 'Технології', description: 'Статті про IT' } } }
 *     responses:
 *       201: { description: Створено, content: { application/json: { schema: { $ref: '#/components/schemas/Category' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.get('/', controller.getAll);
router.post('/', authenticate, authorize('ADMIN', 'MODERATOR'), validateBody(schema), controller.create);

/**
 * @swagger
 * /api/categories/{id}:
 *   get:
 *     summary: Отримання за id
 *     tags: [Categories]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200: { description: Запис, content: { application/json: { schema: { $ref: '#/components/schemas/Category' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   put:
 *     summary: Оновлення (MODERATOR або ADMIN)
 *     tags: [Categories]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Category' } } }
 *     responses:
 *       200: { description: Оновлено }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     summary: Видалення (лише ADMIN)
 *     tags: [Categories]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       204: { description: Видалено }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', validateId(), controller.getOne);
router.put('/:id', authenticate, authorize('ADMIN', 'MODERATOR'), validateId(), validateBody(schema, { partial: true }), controller.update);
router.delete('/:id', authenticate, authorize('ADMIN'), validateId(), controller.remove);

export default router;
