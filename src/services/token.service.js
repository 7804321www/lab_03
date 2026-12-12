import { createHash } from 'node:crypto';
import { prisma } from '../db.js';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../utils/jwt.js';

// У БД зберігається лише SHA-256 хеш refresh токена: навіть витік таблиці не дасть самих токенів
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// Створює пару токенів і зберігає хеш refresh токена в БД, щоб його можна було відкликати
export async function issueTokens(user) {
  const accessToken = generateAccessToken(user.id, user.role);
  const refreshToken = generateRefreshToken(user.id);
  const { exp } = verifyRefreshToken(refreshToken);

  await prisma.refreshToken.create({
    data: { tokenHash: sha256(refreshToken), userId: user.id, expiresAt: new Date(exp * 1000) },
  });

  return { accessToken, refreshToken };
}

export const findRefreshToken = (token) =>
  prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });

export const revokeToken = (id) =>
  prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } });

export const revokeByValue = (token) =>
  prisma.refreshToken.updateMany({
    where: { tokenHash: sha256(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });

// Відкликання всіх активних токенів користувача (зміна пароля, виявлене викрадення токена)
export const revokeAllForUser = (userId) =>
  prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
