import * as User from '../models/user.model.js';
import { AppError } from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { verifyRefreshToken } from '../utils/jwt.js';
import {
  issueTokens,
  findRefreshToken,
  revokeToken,
  revokeByValue,
  revokeAllForUser,
} from '../services/token.service.js';
import * as events from '../services/domain-events.js';

// Прибирає хеш пароля з об'єкта користувача перед відправкою клієнту
const toPublic = ({ passwordHash: _hash, ...user }) => user;

// POST /api/auth/register — роль завжди USER (призначити іншу може лише адміністратор)
export async function register(req, res) {
  const { email, username, password } = req.body;

  const user = await User.create({
    email: email.trim().toLowerCase(),
    username: username.trim(),
    passwordHash: await hashPassword(password),
  });

  await events.userChanged('created', user);

  res.status(201).json({
    message: 'Користувача успішно зареєстровано',
    user,
    tokens: await issueTokens(user),
  });
}

// POST /api/auth/login
export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findByEmailWithPassword(email.trim().toLowerCase());

  // Однакова відповідь для неіснуючого email і хибного пароля — не розкриваємо, які email зареєстровані
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new AppError(401, 'Невірний email або пароль');
  }

  res.json({ message: 'Успішний вхід', user: toPublic(user), tokens: await issueTokens(user) });
}

// POST /api/auth/refresh — ротація: старий refresh токен відкликається, видається нова пара
export async function refresh(req, res) {
  const { refreshToken } = req.body;

  try {
    verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError(401, 'Недійсний refresh токен');
  }

  const stored = await findRefreshToken(refreshToken);

  if (!stored || stored.revokedAt) {
    // Повторне пред'явлення відкликаного токена = ознака викрадення: скасовуємо всі токени користувача
    if (stored) await revokeAllForUser(stored.userId);
    throw new AppError(401, 'Недійсний refresh токен');
  }

  await revokeToken(stored.id);
  res.json({ tokens: await issueTokens(stored.user) });
}

// POST /api/auth/logout — відкликає переданий refresh токен
export async function logout(req, res) {
  const { refreshToken } = req.body ?? {};
  if (typeof refreshToken === 'string') await revokeByValue(refreshToken);
  res.status(204).end();
}

// GET /api/auth/me — профіль поточного користувача
export async function me(req, res) {
  res.json(await User.findById(req.user.id));
}

// PUT /api/auth/password — зміна пароля з перевіркою поточного
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findByIdWithPassword(req.user.id);

  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new AppError(400, 'Поточний пароль введено невірно');
  }
  if (currentPassword === newPassword) {
    throw new AppError(400, 'Новий пароль має відрізнятися від поточного');
  }

  await User.update(user.id, { passwordHash: await hashPassword(newPassword) });

  // Після зміни пароля всі сесії (refresh токени) на інших пристроях стають недійсними
  await revokeAllForUser(user.id);
  await events.passwordChanged(user.id);

  res.json({ message: 'Пароль успішно змінено', tokens: await issueTokens(user) });
}
