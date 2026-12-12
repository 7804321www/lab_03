import { prisma } from '../db.js';
import { verifyAccessToken } from '../utils/jwt.js';

const userSelect = { id: true, email: true, username: true, role: true };

// Перевіряє JWT і завантажує користувача з БД.
// Завдяки цьому видалений користувач або змінена роль діють одразу, а не після закінчення токена.
async function resolveUser(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return { error: 'Токен аутентифікації відсутній' };

  let payload;
  try {
    payload = verifyAccessToken(authHeader.slice(7));
  } catch {
    return { error: 'Недійсний або прострочений токен' };
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId }, select: userSelect });
  return user ? { user } : { error: 'Користувача не знайдено' };
}

// Обов'язкова аутентифікація: без валідного токена — 401
export async function authenticate(req, res, next) {
  const { user, error } = await resolveUser(req);
  if (!user) return res.status(401).json({ error });
  req.user = user;
  next();
}

// Необов'язкова аутентифікація: гість проходить далі без req.user
// (використовується там, де авторизований користувач бачить більше, напр. свої чернетки)
export async function optionalAuth(req, res, next) {
  if (req.headers.authorization) {
    const { user, error } = await resolveUser(req);
    if (!user) return res.status(401).json({ error });
    req.user = user;
  }
  next();
}
