import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app, prisma, request, cleanupUsers, createUserWithToken } from './helpers.js';

describe('Сповіщення, кеш і статистика', () => {
  let author;
  let reader;
  let moder;
  let admin;
  let postId;

  before(async () => {
    await cleanupUsers();
    await prisma.category.deleteMany({ where: { name: { startsWith: 'test-cache' } } });
    author = await createUserWithToken('n_author');
    reader = await createUserWithToken('n_reader');
    moder = await createUserWithToken('n_moder', 'MODERATOR');
    admin = await createUserWithToken('n_admin', 'ADMIN');
    const post = await request(app).post('/api/posts').set(author.auth).send({ title: 'Стаття для сповіщень', content: 'x', published: true });
    postId = post.body.id;
  });

  after(async () => {
    await prisma.category.deleteMany({ where: { name: { startsWith: 'test-cache' } } });
    await cleanupUsers();
    await prisma.$disconnect();
  });

  test('нова опублікована стаття: сповіщення POST (LOW) усім іншим користувачам, автору — ні', async () => {
    const forReader = await prisma.notification.findFirst({ where: { userId: reader.user.id, type: 'POST', data: { path: ['postId'], equals: postId } } });
    assert.equal(forReader.priority, 'LOW');
    const forAuthor = await prisma.notification.count({ where: { userId: author.user.id, type: 'POST', data: { path: ['postId'], equals: postId } } });
    assert.equal(forAuthor, 0);
  });

  test('коментар до статті створює сповіщення COMMENT автору; власний коментар — ні', async () => {
    await request(app).post('/api/comments').set(reader.auth).send({ content: 'Чудово', postId });
    await request(app).post('/api/comments').set(author.auth).send({ content: 'Дякую', postId });

    const res = await request(app).get('/api/notifications?type=COMMENT').set(author.auth);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].priority, 'NORMAL');
    assert.equal(res.body.data[0].data.postId, postId);
  });

  test('модератор змінює статтю — автор отримує HIGH сповіщення MODERATION', async () => {
    await request(app).put(`/api/posts/${postId}`).set(moder.auth).send({ title: 'Змінено модератором' });
    const res = await request(app).get('/api/notifications?priority=HIGH').set(author.auth);
    assert.equal(res.body.data[0].type, 'MODERATION');
  });

  test('зміна ролі адміністратором — сповіщення ACCOUNT', async () => {
    await request(app).put(`/api/users/${reader.user.id}`).set(admin.auth).send({ role: 'MODERATOR' });
    const res = await request(app).get('/api/notifications?type=ACCOUNT').set(reader.auth);
    assert.match(res.body.data[0].message, /MODERATOR/);
  });

  test('лічильник, позначення прочитаним, усі прочитані, видалення', async () => {
    const count = await request(app).get('/api/notifications/unread-count').set(author.auth);
    assert.equal(count.body.total, 2);
    assert.equal(count.body.byPriority.HIGH, 1);

    const list = await request(app).get('/api/notifications?unread=true').set(author.auth);
    assert.equal(list.body.meta.unread, 2);
    const [first] = list.body.data;

    const read = await request(app).patch(`/api/notifications/${first.id}/read`).set(author.auth);
    assert.ok(read.body.readAt);

    // Чуже сповіщення недоступне
    assert.equal((await request(app).patch(`/api/notifications/${first.id}/read`).set(reader.auth)).status, 404);

    const all = await request(app).patch('/api/notifications/read-all').set(author.auth);
    assert.equal(all.body.count, 1);
    assert.equal((await request(app).get('/api/notifications/unread-count').set(author.auth)).body.total, 0);

    assert.equal((await request(app).delete(`/api/notifications/${first.id}`).set(author.auth)).status, 204);
    const cleared = await request(app).delete('/api/notifications/read').set(author.auth);
    assert.equal(cleared.body.count, 1);

    assert.equal((await request(app).get('/api/notifications?type=WRONG').set(author.auth)).status, 400);
    assert.equal((await request(app).get('/api/notifications')).status, 401);
  });

  test('системне оголошення: USER — 403, ADMIN розсилає всім одним batch', async () => {
    const body = { title: 'Оголошення', message: 'Технічні роботи', priority: 'HIGH' };
    assert.equal((await request(app).post('/api/notifications/broadcast').set(author.auth).send(body)).status, 403);

    const usersCount = await prisma.user.count();
    const res = await request(app).post('/api/notifications/broadcast').set(admin.auth).send(body);
    assert.equal(res.status, 201);
    assert.equal(res.body.recipients, usersCount);

    const got = await request(app).get('/api/notifications?type=SYSTEM').set(reader.auth);
    assert.equal(got.body.data[0].title, 'Оголошення');
  });

  test('кеш категорій: MISS → HIT, після створення категорії — знову MISS', async () => {
    await request(app).get('/api/categories?search=test-cache');
    const hit = await request(app).get('/api/categories?search=test-cache');
    assert.equal(hit.headers['x-cache'], 'HIT');
    assert.equal(hit.body.meta.total, 0);

    await request(app).post('/api/categories').set(moder.auth).send({ name: 'test-cache-категорія' });

    const miss = await request(app).get('/api/categories?search=test-cache');
    assert.equal(miss.headers['x-cache'], 'MISS');
    assert.equal(miss.body.meta.total, 1);
  });

  test('статистика (raw SQL) і перевірка стану /health', async () => {
    const stats = await request(app).get('/api/stats');
    assert.equal(stats.status, 200);
    assert.ok(stats.body.totals.publishedPosts >= 1);
    assert.ok(Array.isArray(stats.body.topAuthors));
    assert.equal((await request(app).get('/api/stats')).headers['x-cache'], 'HIT');

    const health = await request(app).get('/health');
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.database, 'ok');
    assert.ok(health.body.cache.hits >= 1);
  });

  test('кожна зміна записується в журнал подій для відновлення', async () => {
    const events = await prisma.realtimeEvent.findMany({ where: { type: 'comment:created', rooms: { has: `post:${postId}` } } });
    assert.equal(events.length, 2);
  });
});
