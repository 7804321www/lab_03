import { Router } from 'express';
import { getStats } from '../controllers/stats.controller.js';

const router = Router();

/**
 * @swagger
 * /api/stats:
 *   get:
 *     summary: Статистика блогу (raw SQL + кеш 60 с)
 *     description: Агрегації виконуються в PostgreSQL одним набором «сирих» SQL-запитів. Заголовок `X-Cache` показує, чи відповідь узято з кешу.
 *     tags: [Stats]
 *     responses:
 *       200:
 *         description: Статистика
 *         headers:
 *           X-Cache: { schema: { type: string, enum: [HIT, MISS] } }
 *         content:
 *           application/json:
 *             example:
 *               totals: { users: 3, publishedPosts: 4, drafts: 1, comments: 2, commentsLastWeek: 2 }
 *               postsByCategory: [{ id: 1, name: Технології, posts: 3 }]
 *               topAuthors: [{ id: 3, username: vlad, posts: 2, comments: 1 }]
 *               onlineUsers: 1
 */
router.get('/', getStats);

export default router;
