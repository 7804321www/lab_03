// Початкові дані: користувачі з різними ролями, категорії, статті.
// Запуск: npm run db:seed (або npx prisma db seed)
import { prisma } from '../src/db.js';
import { hashPassword } from '../src/utils/password.js';

const users = [
  { email: 'admin@blog.local', username: 'admin', password: 'admin12345', role: 'ADMIN' },
  { email: 'moder@blog.local', username: 'moder', password: 'moder12345', role: 'MODERATOR' },
  { email: 'user@blog.local', username: 'vlad', password: 'user12345', role: 'USER' },
];

const categories = [
  { name: 'Технології', description: 'Статті про IT' },
  { name: 'Навчання', description: 'Поради для студентів' },
];

async function main() {
  const created = {};
  for (const { password, ...data } of users) {
    created[data.role] = await prisma.user.upsert({
      where: { email: data.email },
      update: {},
      create: { ...data, passwordHash: await hashPassword(password) },
    });
  }

  for (const category of categories) {
    await prisma.category.upsert({ where: { name: category.name }, update: {}, create: category });
  }
  const tech = await prisma.category.findUnique({ where: { name: 'Технології' } });
  const study = await prisma.category.findUnique({ where: { name: 'Навчання' } });

  if ((await prisma.post.count()) === 0) {
    const posts = [
      { title: 'Вступ до Express.js', content: 'Express — мінімалістичний вебфреймворк для Node.js.', published: true, categoryId: tech.id, authorId: created.USER.id, tags: ['nodejs', 'express'] },
      { title: 'JWT простими словами', content: 'JSON Web Token складається з трьох частин: header, payload і signature.', published: true, categoryId: tech.id, authorId: created.ADMIN.id, tags: ['jwt', 'security'] },
      { title: 'Чому Argon2id, а не SHA-256', content: 'Хешування паролів має бути повільним і вимогливим до пам\'яті.', published: true, categoryId: tech.id, authorId: created.MODERATOR.id, tags: ['security'] },
      { title: 'Як готуватися до захисту лабораторної', content: 'Перечитайте контрольні запитання і перевірте всі ендпоінти.', published: true, categoryId: study.id, authorId: created.USER.id, tags: ['навчання'] },
      { title: 'Чернетка: Prisma 7', content: 'Prisma 7 використовує адаптери драйверів.', published: false, categoryId: tech.id, authorId: created.USER.id, tags: ['prisma'] },
    ];
    for (const { tags, ...data } of posts) {
      await prisma.post.create({
        data: { ...data, tags: { connectOrCreate: tags.map((name) => ({ where: { name }, create: { name } })) } },
      });
    }
  }

  console.log('Початкові дані додано. Облікові записи:');
  for (const u of users) console.log(`  ${u.role.padEnd(9)} ${u.email} / ${u.password}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
