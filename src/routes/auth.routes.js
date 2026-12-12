import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

const passwordRule = { type: 'string', required: true, min: 8, max: 100 };

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Реєстрація нового користувача
 *     description: Створює користувача з роллю USER і одразу повертає пару токенів.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, username, password]
 *             properties:
 *               email: { type: string, format: email, example: ivan@example.com }
 *               username: { type: string, minLength: 3, example: ivan }
 *               password: { type: string, minLength: 8, example: secret123 }
 *     responses:
 *       201:
 *         description: Користувача успішно зареєстровано
 *         content: { application/json: { schema: { $ref: '#/components/schemas/AuthResponse' } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post(
  '/register',
  validateBody({
    email: { type: 'string', required: true, email: true, max: 255 },
    username: { type: 'string', required: true, min: 3, max: 50 },
    password: passwordRule,
  }),
  controller.register
);

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Вхід користувача
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email, example: admin@blog.local }
 *               password: { type: string, example: admin12345 }
 *     responses:
 *       200:
 *         description: Успішний вхід
 *         content: { application/json: { schema: { $ref: '#/components/schemas/AuthResponse' } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401:
 *         description: Невірний email або пароль
 *         content: { application/json: { example: { error: Невірний email або пароль } } }
 */
router.post(
  '/login',
  validateBody({
    email: { type: 'string', required: true, max: 255 },
    password: { type: 'string', required: true, max: 100 },
  }),
  controller.login
);

/**
 * @swagger
 * /api/auth/refresh:
 *   post:
 *     summary: Оновлення пари токенів (ротація refresh токена)
 *     description: Старий refresh токен відкликається. Повторне використання відкликаного токена скасовує всі сесії користувача.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken: { type: string }
 *     responses:
 *       200:
 *         description: Токени успішно оновлено
 *         content: { application/json: { schema: { type: object, properties: { tokens: { $ref: '#/components/schemas/Tokens' } } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401:
 *         description: Недійсний або відкликаний refresh токен
 *         content: { application/json: { example: { error: Недійсний refresh токен } } }
 */
router.post('/refresh', validateBody({ refreshToken: { type: 'string', required: true } }), controller.refresh);

/**
 * @swagger
 * /api/auth/logout:
 *   post:
 *     summary: Вихід (відкликання refresh токена)
 *     tags: [Authentication]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               refreshToken: { type: string }
 *     responses:
 *       204: { description: Токен відкликано }
 */
router.post('/logout', controller.logout);

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Профіль поточного користувача
 *     tags: [Authentication]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Дані користувача
 *         content: { application/json: { schema: { $ref: '#/components/schemas/User' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/me', authenticate, controller.me);

/**
 * @swagger
 * /api/auth/password:
 *   put:
 *     summary: Зміна пароля
 *     description: Перевіряє поточний пароль, зберігає новий і відкликає всі refresh токени (вихід на інших пристроях). Повертає нову пару токенів.
 *     tags: [Authentication]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword]
 *             properties:
 *               currentPassword: { type: string, example: secret123 }
 *               newPassword: { type: string, minLength: 8, example: newSecret456 }
 *     responses:
 *       200:
 *         description: Пароль успішно змінено
 *         content: { application/json: { schema: { type: object, properties: { message: { type: string }, tokens: { $ref: '#/components/schemas/Tokens' } } } } }
 *       400:
 *         description: Помилка валідації або невірний поточний пароль
 *         content: { application/json: { example: { error: Поточний пароль введено невірно } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.put(
  '/password',
  authenticate,
  validateBody({ currentPassword: { type: 'string', required: true, max: 100 }, newPassword: passwordRule }),
  controller.changePassword
);

export default router;
