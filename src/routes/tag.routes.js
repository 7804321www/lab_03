import { Router } from 'express';
import * as controller from '../controllers/tag.controller.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { validateBody, validateId } from '../middleware/validate.js';

const router = Router();

const schema = {
  name: { type: 'string', required: true, min: 1, max: 50 },
};

/**
 * @swagger
 * /api/tags:
 *   get:
 *     summary: Список тегів, з пошуком за назвою
 *     tags: [Tags]
 *     parameters:
 *       - $ref: '#/components/parameters/search'
 *       - $ref: '#/components/parameters/page'
 *       - $ref: '#/components/parameters/limit'
 *     responses:
 *       200: { description: 'Сторінка записів (кешується 5 хв, заголовок X-Cache)', content: { application/json: { schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/Tag' } }, meta: { $ref: '#/components/schemas/Meta' } } } } } }
 *   post:
 *     summary: Створення (MODERATOR або ADMIN)
 *     tags: [Tags]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Tag' }, example: { name: 'nodejs' } } }
 *     responses:
 *       201: { description: Створено, content: { application/json: { schema: { $ref: '#/components/schemas/Tag' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.get('/', controller.getAll);
router.post('/', authenticate, authorize('ADMIN', 'MODERATOR'), validateBody(schema), controller.create);

/**
 * @swagger
 * /api/tags/{id}:
 *   get:
 *     summary: Отримання за id
 *     tags: [Tags]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200: { description: Запис, content: { application/json: { schema: { $ref: '#/components/schemas/Tag' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   put:
 *     summary: Оновлення (MODERATOR або ADMIN)
 *     tags: [Tags]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Tag' } } }
 *     responses:
 *       200: { description: Оновлено }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     summary: Видалення (лише ADMIN)
 *     tags: [Tags]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       204: { description: Видалено }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', validateId(), controller.getOne);
router.put('/:id', authenticate, authorize('ADMIN', 'MODERATOR'), validateId(), validateBody(schema), controller.update);
router.delete('/:id', authenticate, authorize('ADMIN'), validateId(), controller.remove);

export default router;
