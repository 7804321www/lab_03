import { AppError } from './errors.js';

// Розбір параметрів ?page=1&limit=10 із безпечними значеннями за замовчуванням
export const getPagination = (query) => {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 10, 1), 100);
  return { page, limit, skip: (page - 1) * limit, take: limit };
};

// Метадані для відповіді зі списком
export const buildMeta = ({ page, limit }, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
  hasMore: page * limit < total,
});

// Сортування лише за полями з білого списку: ?sortBy=createdAt&order=desc
export const getSorting = (query, allowedFields, defaultField = 'createdAt') => {
  const field = allowedFields.includes(query.sortBy) ? query.sortBy : defaultField;
  const direction = query.order === 'asc' ? 'asc' : 'desc';
  return { [field]: direction };
};

// Ціле додатне число з query-параметра (або помилка 400)
export const parseIdParam = (value, name) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw new AppError(400, `Параметр "${name}" має бути додатним цілим числом`);
  }
  return number;
};

// Дата з query-параметра (або помилка 400)
export const parseDateParam = (value, name) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, `Параметр "${name}" має бути датою у форматі YYYY-MM-DD`);
  }
  return date;
};
