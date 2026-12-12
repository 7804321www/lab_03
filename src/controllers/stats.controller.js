import { prisma } from '../db.js';
import { cached } from '../utils/cache.js';
import { onlineCount } from '../socket/presence.js';

const TTL = 60 * 1000;

// GET /api/stats — агрегована статистика блогу.
// Складні агрегації виконуються одним «сирим» SQL-запитом на боці БД,
// а не завантаженням усіх записів у застосунок; результат кешується на 60 с.
export async function getStats(req, res) {
  const { value, hit } = await cached('stats', TTL, async () => {
    const [totals] = await prisma.$queryRaw`
      SELECT
        (SELECT COUNT(*)::int FROM "User") AS users,
        (SELECT COUNT(*)::int FROM "Post" WHERE published) AS "publishedPosts",
        (SELECT COUNT(*)::int FROM "Post" WHERE NOT published) AS drafts,
        (SELECT COUNT(*)::int FROM "Comment") AS comments,
        (SELECT COUNT(*)::int FROM "Comment" WHERE "createdAt" > NOW() - INTERVAL '7 days') AS "commentsLastWeek"`;

    const postsByCategory = await prisma.$queryRaw`
      SELECT c.id, c.name, COUNT(p.id)::int AS posts
      FROM "Category" c
      LEFT JOIN "Post" p ON p."categoryId" = c.id AND p.published
      GROUP BY c.id
      ORDER BY posts DESC, c.name`;

    const topAuthors = await prisma.$queryRaw`
      SELECT u.id, u.username, COUNT(p.id)::int AS posts, COALESCE(SUM(cc.comments), 0)::int AS comments
      FROM "User" u
      JOIN "Post" p ON p."authorId" = u.id AND p.published
      LEFT JOIN (SELECT "postId", COUNT(*) AS comments FROM "Comment" GROUP BY "postId") cc ON cc."postId" = p.id
      GROUP BY u.id
      ORDER BY posts DESC, comments DESC
      LIMIT 5`;

    return { totals, postsByCategory, topAuthors, generatedAt: new Date().toISOString() };
  });

  res.set('X-Cache', hit ? 'HIT' : 'MISS').json({ ...value, onlineUsers: onlineCount() });
}
