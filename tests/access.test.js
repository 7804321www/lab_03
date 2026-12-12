import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app, prisma, request, cleanupUsers, createUserWithToken } from './helpers.js';

// Перевірка авторизації (ролі, власність ресурсів) та пошуку/фільтрації/пагінації
describe('Авторизація та RBAC', () => {
  let user;
  let other;
  let moder;
  let admin;
  let draftId;

  before(async () => {
    await cleanupUsers();
    await prisma.category.deleteMany({ where: { name: { startsWith: 'test-' } } });
    user = await createUserWithToken('rbac_user');
    other = await createUserWithToken('rbac_other');
    moder = await createUserWithToken('rbac_moder', 'MODERATOR');
    admin = await createUserWithToken('rbac_admin', 'ADMIN');
  });

  after(async () => {
    await cleanupUsers();
    await prisma.category.deleteMany({ where: { name: { startsWith: 'test-' } } });
    await prisma.tag.deleteMany({ where: { name: { startsWith: 'test-' } } });
    await prisma.$disconnect();
  });

  test('категорії: USER — 403, MODERATOR створює, видаляє лише ADMIN', async () => {
    const body = { name: 'test-категорія' };
    assert.equal((await request(app).post('/api/categories').send(body)).status, 401);
    assert.equal((await request(app).post('/api/categories').set(user.auth).send(body)).status, 403);

    const created = await request(app).post('/api/categories').set(moder.auth).send(body);
    assert.equal(created.status, 201);

    assert.equal((await request(app).delete(`/api/categories/${created.body.id}`).set(moder.auth)).status, 403);
    assert.equal((await request(app).delete(`/api/categories/${created.body.id}`).set(admin.auth)).status, 204);
  });

  test('статті: гість не створює, автор береться з токена', async () => {
    assert.equal((await request(app).post('/api/posts').send({ title: 'Гість', content: 'x' })).status, 401);

    const res = await request(app)
      .post('/api/posts')
      .set(user.auth)
      .send({ title: 'Чернетка RBAC', content: 'секретний текст', authorId: admin.user.id, tags: ['test-rbac'] });
    assert.equal(res.status, 201);
    assert.equal(res.body.authorId, user.user.id);
    assert.equal(res.body.published, false);
    draftId = res.body.id;
  });

  test('чернетку бачать лише автор і модератор', async () => {
    assert.equal((await request(app).get(`/api/posts/${draftId}`)).status, 404);
    assert.equal((await request(app).get(`/api/posts/${draftId}`).set(other.auth)).status, 404);
    assert.equal((await request(app).get(`/api/posts/${draftId}`).set(user.auth)).status, 200);
    assert.equal((await request(app).get(`/api/posts/${draftId}`).set(moder.auth)).status, 200);

    const guestSearch = await request(app).get('/api/posts?search=секретний');
    assert.equal(guestSearch.body.meta.total, 0);
    const ownSearch = await request(app).get('/api/posts?search=секретний').set(user.auth);
    assert.equal(ownSearch.body.meta.total, 1);
  });

  test('редагування: чужий USER — 403, модератор — 200; видалення модератором — 403', async () => {
    const publish = { published: true };
    assert.equal((await request(app).put(`/api/posts/${draftId}`).set(other.auth).send(publish)).status, 404);
    assert.equal((await request(app).put(`/api/posts/${draftId}`).set(moder.auth).send(publish)).status, 200);

    // Тепер стаття опублікована — чужий користувач її бачить, але не може змінити
    assert.equal((await request(app).put(`/api/posts/${draftId}`).set(other.auth).send({ title: 'Хак' })).status, 403);
    assert.equal((await request(app).delete(`/api/posts/${draftId}`).set(moder.auth)).status, 403);
  });

  test('коментарі: автор з токена, редагує лише автор, видаляє модератор', async () => {
    const created = await request(app).post('/api/comments').set(other.auth).send({ content: 'Гарна стаття', postId: draftId });
    assert.equal(created.status, 201);
    assert.equal(created.body.authorId, other.user.id);

    const id = created.body.id;
    assert.equal((await request(app).put(`/api/comments/${id}`).set(user.auth).send({ content: 'Змінено' })).status, 403);
    assert.equal((await request(app).put(`/api/comments/${id}`).set(other.auth).send({ content: 'Змінено' })).status, 200);
    assert.equal((await request(app).delete(`/api/comments/${id}`).set(moder.auth)).status, 204);
  });

  test('користувачі: список лише для ADMIN, роль змінює лише ADMIN', async () => {
    assert.equal((await request(app).get('/api/users').set(user.auth)).status, 403);

    const list = await request(app).get('/api/users?search=test_rbac&role=MODERATOR').set(admin.auth);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0].username, 'test_rbac_moder');

    const selfPromote = await request(app).put(`/api/users/${user.user.id}`).set(user.auth).send({ role: 'ADMIN' });
    assert.equal(selfPromote.status, 403);
    const editOther = await request(app).put(`/api/users/${other.user.id}`).set(user.auth).send({ username: 'test_hacked' });
    assert.equal(editOther.status, 403);

    const promote = await request(app).put(`/api/users/${user.user.id}`).set(admin.auth).send({ role: 'MODERATOR' });
    assert.equal(promote.status, 200);
    assert.equal(promote.body.role, 'MODERATOR');

    // Нова роль діє одразу, без повторного входу
    assert.equal((await request(app).post('/api/categories').set(user.auth).send({ name: 'test-після-підвищення' })).status, 201);
  });

  test('пагінація, фільтрація та сортування статей', async () => {
    for (let i = 1; i <= 3; i += 1) {
      await request(app)
        .post('/api/posts')
        .set(other.auth)
        .send({ title: `RBAC-пагінація ${i}`, content: 'x', published: true, tags: ['test-page'] });
    }

    const page1 = await request(app).get('/api/posts?tag=test-page&limit=2&page=1&sortBy=title&order=asc');
    assert.equal(page1.status, 200);
    assert.deepEqual(page1.body.data.map((p) => p.title), ['RBAC-пагінація 1', 'RBAC-пагінація 2']);
    assert.deepEqual(page1.body.meta, { page: 1, limit: 2, total: 3, totalPages: 2, hasMore: true });

    const page2 = await request(app).get('/api/posts?tag=test-page&limit=2&page=2&sortBy=title&order=asc');
    assert.equal(page2.body.data.length, 1);
    assert.equal(page2.body.meta.hasMore, false);

    const byAuthor = await request(app).get(`/api/posts?authorId=${other.user.id}`);
    assert.equal(byAuthor.body.meta.total, 3);

    const today = new Date().toISOString().slice(0, 10);
    const byDate = await request(app).get(`/api/posts?tag=test-page&dateFrom=${today}&dateTo=${today}`);
    assert.equal(byDate.body.meta.total, 3);

    assert.equal((await request(app).get('/api/posts?limit=1000')).body.meta.limit, 100);
    assert.equal((await request(app).get('/api/posts?authorId=abc')).status, 400);
    assert.equal((await request(app).get('/api/posts?dateFrom=вчора')).status, 400);
  });
});
