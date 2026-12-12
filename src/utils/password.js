import argon2 from 'argon2';

// Argon2id із параметрами за замовчуванням (рекомендація OWASP).
// Сіль генерується автоматично і зберігається всередині самого хешу.
export const hashPassword = (password) => argon2.hash(password, { type: argon2.argon2id });

// Порядок аргументів argon2.verify: спочатку хеш, потім пароль
export const verifyPassword = (password, hash) => argon2.verify(hash, password);
