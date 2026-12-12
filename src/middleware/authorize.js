import { forbidden } from '../utils/errors.js';

// Дозволяє доступ лише вказаним ролям: authorize('ADMIN', 'MODERATOR')
export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Необхідна аутентифікація' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Недостатньо прав для виконання цієї операції' });
    }
    next();
  };
}

// Перевірка «власник ресурсу або одна з ролей» — для статей, коментарів, файлів, профілю
export function ensureOwnerOrRole(user, ownerId, roles = [], message) {
  if (user.id !== ownerId && !roles.includes(user.role)) {
    throw forbidden(message);
  }
}

// Модератори й адміністратори бачать і редагують чужий контент
export const STAFF_ROLES = ['ADMIN', 'MODERATOR'];
