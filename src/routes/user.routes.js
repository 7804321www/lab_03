import { Router } from 'express';
import * as controller from '../controllers/user.controller.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { validateBody, validateId } from '../middleware/validate.js';

const router = Router();

const roleRule = { type: 'string', oneOf: ['USER', 'MODERATOR', 'ADMIN'] };

const createSchema = {
  email: { type: 'string', required: true, email: true, max: 255 },
  username: { type: 'string', required: true, min: 3, max: 50 },
  password: { type: 'string', required: true, min: 8, max: 100 },
  role: roleRule,
};

// Пароль змінюється лише через PUT /api/auth/password (з перевіркою поточного)
const updateSchema = {
  email: { type: 'string', email: true, max: 255 },
  username: { type: 'string', min: 3, max: 50 },
  role: roleRule,
};

// Усі маршрути користувачів вимагають аутентифікації
router.use(authenticate);

/**
 * @swagger
 * /api/users:
 *   get:
 *     summary: Список користувачів (лише ADMIN)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/search'
 *       - { in: query, name: role, schema: { type: string, enum: [USER, MODERATOR, ADMIN] } }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [id, username, email, createdAt] } }
 *       - $ref: '#/components/parameters/order'
 *       - $ref: '#/components/parameters/page'
 *       - $ref: '#/components/parameters/limit'
 *     responses:
 *       200:
 *         description: Сторінка з користувачами
 *         content: { application/json: { schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/User' } }, meta: { $ref: '#/components/schemas/Meta' } } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *   post:
 *     summary: Створення користувача з довільною роллю (лише ADMIN)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, username, password]
 *             properties:
 *               email: { type: string, example: moder@blog.local }
 *               username: { type: string, example: moder }
 *               password: { type: string, example: moder12345 }
 *               role: { type: string, enum: [USER, MODERATOR, ADMIN] }
 *     responses:
 *       201: { description: Користувача створено, content: { application/json: { schema: { $ref: '#/components/schemas/User' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.get('/', authorize('ADMIN'), controller.getAll);

/**
 * @swagger
 * /api/users/online:
 *   get:
 *     summary: Користувачі онлайн (підключені через WebSocket)
 *     description: Зміни онлайн-статусу надходять у реальному часі подіями `presence:online` / `presence:offline`.
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Список
 *         content: { application/json: { example: { data: [{ id: 3, username: vlad, since: '2026-12-13T10:00:00.000Z' }], meta: { total: 1 } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/online', controller.getOnline);
router.post('/', authorize('ADMIN'), validateBody(createSchema), controller.create);

/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Користувач за id
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200: { description: Користувач, content: { application/json: { schema: { $ref: '#/components/schemas/User' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   put:
 *     summary: Оновлення профілю (власний або ADMIN; роль змінює лише ADMIN)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               email: { type: string }
 *               username: { type: string }
 *               role: { type: string, enum: [USER, MODERATOR, ADMIN] }
 *     responses:
 *       200: { description: Користувача оновлено, content: { application/json: { schema: { $ref: '#/components/schemas/User' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     summary: Видалення користувача (лише ADMIN)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       204: { description: Користувача видалено }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', validateId(), controller.getOne);
router.put('/:id', validateId(), validateBody(updateSchema, { partial: true }), controller.update);
router.delete('/:id', authorize('ADMIN'), validateId(), controller.remove);

export default router;
