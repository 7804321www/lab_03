// Клас для помилок, які ми кидаємо самі (з HTTP-статусом)
export class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (entity) => new AppError(404, `${entity} не знайдено`);

export const forbidden = (message = 'Недостатньо прав для виконання цієї операції') =>
  new AppError(403, message);
