// Демонстрація проблеми N+1 та її усунення через include (eager loading).
// Запуск: npm run db:n-plus-one
import { prisma } from '../src/db.js';

let queries = 0;
prisma.$on('query', () => (queries += 1));

async function measure(label, fn) {
  queries = 0;
  const start = performance.now();
  const result = await fn();
  console.log(`${label}: ${queries} запитів до БД, ${(performance.now() - start).toFixed(1)} мс, статей: ${result.length}`);
}

// Погано: 1 запит за статтями + по 2 запити (автор, кількість коментарів) на КОЖНУ статтю
await measure('N+1 (цикл із запитами)', async () => {
  const posts = await prisma.post.findMany({ where: { published: true }, orderBy: { createdAt: 'desc' }, take: 20 });
  for (const post of posts) {
    post.author = await prisma.user.findUnique({ where: { id: post.authorId }, select: { id: true, username: true } });
    post.commentsCount = await prisma.comment.count({ where: { postId: post.id } });
  }
  return posts;
});

// Добре: include/_count — кількість запитів не залежить від кількості статей
await measure('include + _count (eager loading)', () =>
  prisma.post.findMany({
    where: { published: true },
    orderBy: { createdAt: 'desc' },
    take: 20,
    include: { author: { select: { id: true, username: true } }, _count: { select: { comments: true } } },
  })
);

await prisma.$disconnect();
