import { Router } from 'express';
import * as controller from '../controllers/notification.controller.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /api/notifications:
 *   get:
 *     summary: Мої сповіщення (з фільтрами та пагінацією)
 *     description: Нові сповіщення також надходять у реальному часі подією `notification:new` (див. docs/websocket.md).
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: unread, schema: { type: boolean }, description: 'true — лише непрочитані, false — лише прочитані' }
 *       - { in: query, name: type, schema: { type: string, enum: [COMMENT, POST, MODERATION, ACCOUNT, SYSTEM] } }
 *       - { in: query, name: priority, schema: { type: string, enum: [LOW, NORMAL, HIGH] } }
 *       - $ref: '#/components/parameters/page'
 *       - $ref: '#/components/parameters/limit'
 *     responses:
 *       200:
 *         description: Сторінка сповіщень; meta.unread — кількість непрочитаних
 *         content: { application/json: { schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/Notification' } }, meta: { $ref: '#/components/schemas/Meta' } } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/', controller.getAll);

/**
 * @swagger
 * /api/notifications/unread-count:
 *   get:
 *     summary: Кількість непрочитаних сповіщень за пріоритетами
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Лічильник
 *         content: { application/json: { example: { total: 3, byPriority: { LOW: 1, NORMAL: 1, HIGH: 1 } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/unread-count', controller.unreadCount);

/**
 * @swagger
 * /api/notifications/read-all:
 *   patch:
 *     summary: Позначити всі сповіщення прочитаними
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Кількість оновлених, content: { application/json: { example: { message: Усі сповіщення позначено прочитаними, count: 4 } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.patch('/read-all', controller.markAllRead);

/**
 * @swagger
 * /api/notifications/read:
 *   delete:
 *     summary: Видалити всі прочитані сповіщення
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Кількість видалених }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.delete('/read', controller.removeRead);

/**
 * @swagger
 * /api/notifications/broadcast:
 *   post:
 *     summary: Системне оголошення (лише ADMIN, групова розсилка)
 *     description: Створює сповіщення типу SYSTEM для всіх користувачів (або лише для ролі) пачками через createManyAndReturn і доставляє їх через WebSocket.
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, message]
 *             properties:
 *               title: { type: string, example: Технічні роботи }
 *               message: { type: string, example: Сьогодні о 22:00 сервер буде недоступний 10 хвилин }
 *               priority: { type: string, enum: [LOW, NORMAL, HIGH], default: NORMAL }
 *               role: { type: string, enum: [USER, MODERATOR, ADMIN], description: Необов'язково — лише для однієї ролі }
 *     responses:
 *       201: { description: Розіслано, content: { application/json: { example: { message: Оголошення надіслано, recipients: 3 } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
router.post(
  '/broadcast',
  authorize('ADMIN'),
  validateBody({
    title: { type: 'string', required: true, min: 1, max: 200 },
    message: { type: 'string', required: true, min: 1, max: 2000 },
    priority: { type: 'string', oneOf: ['LOW', 'NORMAL', 'HIGH'] },
    role: { type: 'string', oneOf: ['USER', 'MODERATOR', 'ADMIN'] },
  }),
  controller.broadcast
);

/**
 * @swagger
 * /api/notifications/{id}/read:
 *   patch:
 *     summary: Позначити сповіщення прочитаним
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200: { description: Сповіщення, content: { application/json: { schema: { $ref: '#/components/schemas/Notification' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 * /api/notifications/{id}:
 *   delete:
 *     summary: Видалити сповіщення
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       204: { description: Видалено }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.patch('/:id/read', controller.parseNotificationId, controller.markRead);
router.delete('/:id', controller.parseNotificationId, controller.remove);

export default router;
