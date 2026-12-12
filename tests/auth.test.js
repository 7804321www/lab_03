import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app, prisma, request, cleanupUsers, testEmail } from './helpers.js';

const user = { email: testEmail('auth'), username: 'test_auth', password: 'testpassword123' };

describe('Authentication API', () => {
  before(cleanupUsers);
  after(async () => {
    await cleanupUsers();
    await prisma.$disconnect();
  });

  test('реєструє нового користувача з роллю USER, без пароля у відповіді', async () => {
    const res = await request(app).post('/api/auth/register').send({ ...user, role: 'ADMIN' });

    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, user.email);
    assert.equal(res.body.user.role, 'USER'); // роль з тіла запиту ігнорується
    assert.equal(res.body.user.passwordHash, undefined);
    assert.ok(res.body.tokens.accessToken);
    assert.ok(res.body.tokens.refreshToken);
  });

  test('пароль зберігається як хеш Argon2id', async () => {
    const stored = await prisma.user.findUnique({ where: { email: user.email } });
    assert.match(stored.passwordHash, /^\$argon2id\$/);
  });

  test('не реєструє користувача з існуючим email (409)', async () => {
    const res = await request(app).post('/api/auth/register').send({ ...user, username: 'test_other' });
    assert.equal(res.status, 409);
  });

  test('валідація: короткий пароль і некоректний email (400)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'not-an-email', username: 'test_x', password: 'short' });
    assert.equal(res.status, 400);
    assert.equal(res.body.details.length, 2);
  });

  test('входить із правильними даними', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: user.email, password: user.password });
    assert.equal(res.status, 200);
    assert.ok(res.body.tokens.accessToken);
  });

  test('не входить із хибним паролем або неіснуючим email (однакова відповідь 401)', async () => {
    const wrongPassword = await request(app).post('/api/auth/login').send({ email: user.email, password: 'wrongpassword' });
    const noUser = await request(app).post('/api/auth/login').send({ email: testEmail('nobody'), password: 'whatever123' });
    assert.equal(wrongPassword.status, 401);
    assert.equal(noUser.status, 401);
    assert.equal(wrongPassword.body.error, noUser.body.error);
  });

  test('GET /me: з токеном 200, без токена та з підробленим токеном 401', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: user.password });

    const ok = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.tokens.accessToken}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.email, user.email);

    assert.equal((await request(app).get('/api/auth/me')).status, 401);
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', 'Bearer abc.def.ghi')).status, 401);
  });

  test('refresh: ротація токена та відкликання старого', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: user.password });
    const { refreshToken } = login.body.tokens;

    const first = await request(app).post('/api/auth/refresh').send({ refreshToken });
    assert.equal(first.status, 200);
    assert.notEqual(first.body.tokens.refreshToken, refreshToken);

    // Старий токен уже відкликано
    const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken });
    assert.equal(reuse.status, 401);

    // Повторне використання відкликаного токена скасовує й нові токени користувача
    const afterReuse = await request(app).post('/api/auth/refresh').send({ refreshToken: first.body.tokens.refreshToken });
    assert.equal(afterReuse.status, 401);
  });

  test('refresh токен зберігається в БД лише як хеш', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: user.password });
    const raw = await prisma.refreshToken.findFirst({ where: { tokenHash: login.body.tokens.refreshToken } });
    assert.equal(raw, null);
  });

  test('logout відкликає refresh токен', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: user.password });
    const { refreshToken } = login.body.tokens;

    assert.equal((await request(app).post('/api/auth/logout').send({ refreshToken })).status, 204);
    assert.equal((await request(app).post('/api/auth/refresh').send({ refreshToken })).status, 401);
  });

  test('зміна пароля: невірний поточний 400, успіх відкликає старі сесії', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: user.password });
    const auth = { Authorization: `Bearer ${login.body.tokens.accessToken}` };
    const newPassword = 'brandNewPass456';

    const wrong = await request(app).put('/api/auth/password').set(auth).send({ currentPassword: 'nope12345', newPassword });
    assert.equal(wrong.status, 400);

    const ok = await request(app).put('/api/auth/password').set(auth).send({ currentPassword: user.password, newPassword });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.tokens.refreshToken);

    // Новий refresh токен працює, а старий (виданий до зміни пароля) — ні
    assert.equal((await request(app).post('/api/auth/refresh').send({ refreshToken: ok.body.tokens.refreshToken })).status, 200);
    assert.equal((await request(app).post('/api/auth/refresh').send({ refreshToken: login.body.tokens.refreshToken })).status, 401);

    // Вхід зі старим паролем неможливий, з новим — можливий
    assert.equal((await request(app).post('/api/auth/login').send({ email: user.email, password: user.password })).status, 401);
    assert.equal((await request(app).post('/api/auth/login').send({ email: user.email, password: newPassword })).status, 200);
  });
});
