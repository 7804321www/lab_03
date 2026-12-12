import { AppError } from '../utils/errors.js';

// 404 для невідомих маршрутів
export const notFoundHandler = (req, res, next) => {
  next(new AppError(404, `Маршрут ${req.method} ${req.originalUrl} не існує`));
};

// Перетворення типових помилок Prisma на зрозумілі HTTP-відповіді
const mapPrismaError = (err) => {
  switch (err.code) {
    case 'P2002':
      return new AppError(409, 'Запис із таким значенням уже існує');
    case 'P2025':
      return new AppError(404, 'Запис не знайдено');
    case 'P2003':
      return new AppError(400, "Пов'язаний запис не існує (некоректний зовнішній ключ)");
    default:
      return null;
  }
};

// Помилки Multer (розмір, кількість файлів, неочікуване поле)
const MULTER_MESSAGES = {
  LIMIT_FILE_SIZE: 'Файл занадто великий',
  LIMIT_FILE_COUNT: 'Забагато файлів (дозволено один)',
  LIMIT_UNEXPECTED_FILE: 'Неочікуване поле файлу (очікується "file")',
};

// Глобальний обробник помилок. У Express 5 помилки з async-обробників потрапляють сюди автоматично.
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    err = new AppError(400, 'Некоректний JSON у тілі запиту');
  } else if (err.name === 'MulterError') {
    err = new AppError(400, MULTER_MESSAGES[err.code] || 'Помилка завантаження файлу');
  } else if (typeof err.code === 'string' && err.code.startsWith('P')) {
    err = mapPrismaError(err) || err;
  }

  const status = err.status || 500;
  if (status >= 500) console.error(err);

  res.status(status).json({
    error: status >= 500 ? 'Внутрішня помилка сервера' : err.message,
    ...(err.details ? { details: err.details } : {}),
  });
};
