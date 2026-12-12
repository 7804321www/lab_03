import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/db.js';
import { hashPassword } from '../src/utils/password.js';

export const PASSWORD = 'testpassword123';

// Тестові користувачі мають email з префіксом, щоб їх можна було прибрати після тестів
export const testEmail = (name) => `test-${name}@example.com`;

// Створює користувача з потрібною роллю напряму в БД і повертає його access токен
export async function createUserWithToken(name, role = 'USER') {
  const user = await prisma.user.create({
    data: { email: testEmail(name), username: `test_${name}`, role, passwordHash: await hashPassword(PASSWORD) },
  });
  const res = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
  return { user, token: res.body.tokens.accessToken, auth: { Authorization: `Bearer ${res.body.tokens.accessToken}` } };
}

export const cleanupUsers = () => prisma.user.deleteMany({ where: { email: { startsWith: 'test-' } } });

export { app, prisma, request };
