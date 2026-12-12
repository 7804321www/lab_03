import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { app, prisma, request, cleanupUsers, createUserWithToken } from './helpers.js';

// Мінімальні «файли» з правильними сигнатурами
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const pdf = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('Files API', () => {
  let owner;
  let stranger;
  let admin;

  before(async () => {
    await cleanupUsers();
    owner = await createUserWithToken('files_owner');
    stranger = await createUserWithToken('files_stranger');
    admin = await createUserWithToken('files_admin', 'ADMIN');
  });

  after(async () => {
    const files = await prisma.file.findMany({ where: { user: { email: { startsWith: 'test-' } } } });
    files.forEach((f) => fs.rmSync(f.path, { force: true }));
    await cleanupUsers();
    await prisma.$disconnect();
  });

  test('без токена — 401', async () => {
    assert.equal((await request(app).post('/api/files/upload')).status, 401);
  });

  test('без файлу — 400', async () => {
    const res = await request(app).post('/api/files/upload').set(owner.auth);
    assert.equal(res.status, 400);
  });

  test('завантажує PNG, відхиляє .exe, підробку розширення та завеликий файл', async () => {
    const ok = await request(app)
      .post('/api/files/upload')
      .set(owner.auth)
      .attach('file', png, { filename: 'a.png', contentType: 'image/png' });
    assert.equal(ok.status, 201);
    assert.ok(fs.existsSync(ok.body.file.path));

    const exe = await request(app)
      .post('/api/files/upload')
      .set(owner.auth)
      .attach('file', png, { filename: 'a.exe', contentType: 'application/x-msdownload' });
    assert.equal(exe.status, 400);

    // MIME image/png, але розширення .php — відхиляється
    const spoofed = await request(app)
      .post('/api/files/upload')
      .set(owner.auth)
      .attach('file', png, { filename: 'shell.php', contentType: 'image/png' });
    assert.equal(spoofed.status, 400);

    const big = await request(app)
      .post('/api/files/upload')
      .set(owner.auth)
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), { filename: 'b.png', contentType: 'image/png' });
    assert.equal(big.status, 400);
    assert.equal(big.body.error, 'Файл занадто великий');
  });

  test('отримання, метадані, список із фільтром, оновлення та видалення', async () => {
    const up = await request(app)
      .post('/api/files/upload')
      .set(owner.auth)
      .attach('file', png, { filename: 'cover.png', contentType: 'image/png' });
    const { id, path: oldPath } = up.body.file;

    const get = await request(app).get(`/api/files/${id}`);
    assert.equal(get.status, 200);
    assert.equal(get.headers['content-type'], 'image/png');

    const info = await request(app).get(`/api/files/${id}/info`);
    assert.equal(info.body.originalName, 'cover.png');

    const list = await request(app).get('/api/files?type=image&search=cover').set(owner.auth);
    assert.equal(list.status, 200);
    assert.ok(list.body.data.every((f) => f.uploadedBy === owner.user.id));
    assert.ok(list.body.meta.total >= 1);

    // Чужий користувач не бачить файл у своєму списку і не може його змінити чи видалити
    const strangerList = await request(app).get('/api/files').set(stranger.auth);
    assert.equal(strangerList.body.meta.total, 0);
    const strangerPut = await request(app)
      .put(`/api/files/${id}`)
      .set(stranger.auth)
      .attach('file', pdf, { filename: 'x.pdf', contentType: 'application/pdf' });
    assert.equal(strangerPut.status, 403);
    assert.equal((await request(app).delete(`/api/files/${id}`).set(stranger.auth)).status, 403);

    // Власник замінює PNG на PDF: старий файл зникає з диска
    const put = await request(app)
      .put(`/api/files/${id}`)
      .set(owner.auth)
      .attach('file', pdf, { filename: 'звіт.pdf', contentType: 'application/pdf' });
    assert.equal(put.status, 200);
    assert.equal(put.body.file.mimetype, 'application/pdf');
    assert.equal(put.body.file.originalName, 'звіт.pdf');
    assert.equal(fs.existsSync(oldPath), false);

    const del = await request(app).delete(`/api/files/${id}`).set(owner.auth);
    assert.equal(del.status, 200);
    assert.equal(fs.existsSync(put.body.file.path), false);
    assert.equal((await request(app).get(`/api/files/${id}`)).status, 404);
  });

  test('прикріплення до статті: лише до власної; адміністратор видаляє чужий файл', async () => {
    const post = await request(app)
      .post('/api/posts')
      .set(owner.auth)
      .send({ title: 'Стаття з файлом', content: 'Текст' });

    const foreign = await request(app)
      .post('/api/files/upload')
      .set(stranger.auth)
      .field('postId', String(post.body.id))
      .attach('file', png, { filename: 'c.png', contentType: 'image/png' });
    assert.equal(foreign.status, 403);

    const attached = await request(app)
      .post('/api/files/upload')
      .set(owner.auth)
      .field('postId', String(post.body.id))
      .attach('file', png, { filename: 'c.png', contentType: 'image/png' });
    assert.equal(attached.status, 201);
    assert.equal(attached.body.file.postId, post.body.id);

    const byAdmin = await request(app).delete(`/api/files/${attached.body.file.id}`).set(admin.auth);
    assert.equal(byAdmin.status, 200);
  });
});
