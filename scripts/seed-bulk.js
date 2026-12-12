// Масові тестові дані для аналізу продуктивності (EXPLAIN ANALYZE).
// Запуск: npm run db:seed:bulk [-- кількість_статей]   (за замовчуванням 20 000 статей і 60 000 коментарів)
// Використовує лише createMany, тому працює і до, і після міграції лабораторної 3.
import { prisma } from '../src/db.js';

const POSTS = Number(process.argv[2]) || 20_000;
const COMMENTS = POSTS * 3;
const BATCH = 5_000;

const users = await prisma.user.findMany({ select: { id: true } });
const categories = await prisma.category.findMany({ select: { id: true } });
if (!users.length) {
  console.error('Спочатку виконайте npm run db:seed');
  process.exit(1);
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const daysAgo = () => new Date(Date.now() - Math.random() * 365 * 24 * 3600 * 1000);

console.log(`Створюю ${POSTS} статей...`);
for (let i = 0; i < POSTS; i += BATCH) {
  const data = Array.from({ length: Math.min(BATCH, POSTS - i) }, (_, j) => {
    const createdAt = daysAgo();
    return {
      title: `Тестова стаття №${i + j + 1}`,
      content: `Автоматично згенерований текст статті ${i + j + 1} для перевірки індексів.`,
      published: Math.random() < 0.8,
      authorId: pick(users).id,
      categoryId: categories.length ? pick(categories).id : null,
      createdAt,
      updatedAt: createdAt,
    };
  });
  await prisma.post.createMany({ data });
}

const { _min, _max } = await prisma.post.aggregate({ _min: { id: true }, _max: { id: true } });
console.log(`Створюю ${COMMENTS} коментарів...`);
for (let i = 0; i < COMMENTS; i += BATCH) {
  const data = Array.from({ length: Math.min(BATCH, COMMENTS - i) }, () => {
    const createdAt = daysAgo();
    return {
      content: 'Тестовий коментар',
      postId: _min.id + Math.floor(Math.random() * (_max.id - _min.id + 1)),
      authorId: pick(users).id,
      createdAt,
      updatedAt: createdAt,
    };
  });
  await prisma.comment.createMany({ data });
}

// Оновлюємо статистику планувальника PostgreSQL після масової вставки
await prisma.$executeRawUnsafe('ANALYZE "Post", "Comment"');
console.log('Готово.');
await prisma.$disconnect();
