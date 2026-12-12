// Аналіз планів виконання найчастіших запитів через EXPLAIN ANALYZE.
// Запуск: npm run db:explain
// Порівняйте результат до і після міграції з індексами: Seq Scan -> Index Scan.
import { prisma } from '../src/db.js';

const [{ id: postId } = { id: 1 }] = await prisma.$queryRawUnsafe(
  'SELECT "postId" AS id FROM "Comment" GROUP BY "postId" ORDER BY COUNT(*) DESC LIMIT 1'
);
const [{ id: userId } = { id: 1 }] = await prisma.$queryRawUnsafe('SELECT id FROM "User" ORDER BY id LIMIT 1');

const queries = [
  {
    name: 'Стрічка опублікованих статей (GET /api/posts)',
    sql: `SELECT id, title, "createdAt" FROM "Post" WHERE published = true ORDER BY "createdAt" DESC LIMIT 10`,
  },
  {
    name: 'Статті автора (GET /api/posts?authorId=...)',
    sql: `SELECT id, title FROM "Post" WHERE "authorId" = ${userId} ORDER BY "createdAt" DESC LIMIT 10`,
  },
  {
    name: 'Коментарі статті (GET /api/comments?postId=...)',
    sql: `SELECT id, content FROM "Comment" WHERE "postId" = ${postId} ORDER BY "createdAt" ASC LIMIT 10`,
  },
  {
    name: 'Непрочитані сповіщення (GET /api/notifications?unread=true)',
    sql: `SELECT id, title FROM "Notification" WHERE "userId" = ${userId} AND "readAt" IS NULL ORDER BY "createdAt" DESC LIMIT 20`,
  },
];

for (const { name, sql } of queries) {
  console.log(`\n=== ${name}\n${sql}\n`);
  try {
    const rows = await prisma.$queryRawUnsafe(`EXPLAIN ANALYZE ${sql}`);
    for (const row of rows) console.log(row['QUERY PLAN']);
  } catch (error) {
    console.log(`(пропущено: ${error.meta?.driverAdapterError?.cause?.originalMessage ?? error.message.split('\n').at(-1)})`);
  }
}

await prisma.$disconnect();
