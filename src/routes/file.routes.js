import { Router } from 'express';
import * as controller from '../controllers/file.controller.js';
import { authenticate } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import { validateId } from '../middleware/validate.js';

const router = Router();

/**
 * @swagger
 * /api/files/upload:
 *   post:
 *     summary: Завантаження файлу
 *     description: |
 *       Дозволені типи — JPEG, PNG, GIF, WEBP, PDF (MIME-тип і розширення мають збігатися).
 *       Максимальний розмір — 5 МБ. Файл можна прикріпити до власної статті через `postId`.
 *     tags: [Files]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [file]
 *             properties:
 *               file: { type: string, format: binary }
 *               postId: { type: integer, description: Необов'язково — id статті }
 *     responses:
 *       201:
 *         description: Файл успішно завантажено
 *         content: { application/json: { schema: { type: object, properties: { message: { type: string }, file: { $ref: '#/components/schemas/File' } } } } }
 *       400:
 *         description: Файл не надано, непідтримуваний тип або файл занадто великий
 *         content: { application/json: { example: { error: Файл занадто великий } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
router.post('/upload', authenticate, upload.single('file'), controller.uploadFile);

/**
 * @swagger
 * /api/files:
 *   get:
 *     summary: Список файлів (свої; адміністратор — усі)
 *     tags: [Files]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: type, schema: { type: string, enum: [image, pdf] } }
 *       - { in: query, name: postId, schema: { type: integer } }
 *       - { in: query, name: uploadedBy, schema: { type: integer }, description: Лише для ADMIN }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [createdAt, size, originalName] } }
 *       - $ref: '#/components/parameters/search'
 *       - $ref: '#/components/parameters/order'
 *       - $ref: '#/components/parameters/page'
 *       - $ref: '#/components/parameters/limit'
 *     responses:
 *       200:
 *         description: Список файлів
 *         content: { application/json: { schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/File' } }, meta: { $ref: '#/components/schemas/Meta' } } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/', authenticate, controller.getFiles);

/**
 * @swagger
 * /api/files/{id}/info:
 *   get:
 *     summary: Метадані файлу
 *     tags: [Files]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200:
 *         description: Метадані
 *         content: { application/json: { schema: { $ref: '#/components/schemas/File' } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id/info', validateId(), controller.getFileInfo);

/**
 * @swagger
 * /api/files/{id}:
 *   get:
 *     summary: Отримання (перегляд) файлу за ID
 *     tags: [Files]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200:
 *         description: Вміст файлу
 *         content:
 *           image/*: { schema: { type: string, format: binary } }
 *           application/pdf: { schema: { type: string, format: binary } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   put:
 *     summary: Оновлення файлу (заміна вмісту та/або статті)
 *     description: Власник або адміністратор. Старий файл видаляється з диска.
 *     tags: [Files]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file: { type: string, format: binary }
 *               postId: { type: integer }
 *     responses:
 *       200:
 *         description: Файл успішно оновлено
 *         content: { application/json: { schema: { type: object, properties: { message: { type: string }, file: { $ref: '#/components/schemas/File' } } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     summary: Видалення файлу
 *     description: Власник або адміністратор.
 *     tags: [Files]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/id' }]
 *     responses:
 *       200:
 *         description: Файл успішно видалено
 *         content: { application/json: { example: { message: Файл успішно видалено } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', validateId(), controller.getFile);
router.put('/:id', authenticate, validateId(), upload.single('file'), controller.updateFile);
router.delete('/:id', authenticate, validateId(), controller.deleteFile);

export default router;
