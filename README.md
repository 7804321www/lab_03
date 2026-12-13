# Blog API — лабораторна робота №3

Backend блог-платформи (лабораторні роботи 1–3): REST API з аутентифікацією JWT і ролями, файловий сервіс, пошук і пагінація, а також **оновлення в реальному часі через Socket.io**, сповіщення з типами та пріоритетами, онлайн-статус, відновлення пропущених подій, оптимізація БД (індекси, eager loading, кеш, raw SQL) і розгортання на Render + Neon.

Стек: **Node.js 24**, **Express 5**, **Socket.io 4**, **PostgreSQL**, **Prisma 7**, JWT, Argon2id, Multer 2, Swagger, `node:test` + Supertest + socket.io-client.

**Розгорнутий застосунок:** <https://lab-03-blog-api-stukan.onrender.com> — Swagger: `/api-docs`, демо WebSocket: `/demo`, стан: `/health`.

## Що додано в лабораторній роботі №3

| Функціонал | Де реалізовано |
|------------|----------------|
| Socket.io на HTTP-сервері, CORS | `src/server.js`, `src/socket/index.js` |
| Автентифікація WebSocket за JWT (`unauthorized` / `token_expired`, `auth:expired` при спливанні токена) | `src/socket/index.js` |
| Кімнати `all`, `user:<id>`, `staff`, `admin`, `post:<id>` з перевіркою доступу | `src/socket/rooms.js`, `src/socket/handlers/rooms.handler.js` |
| Оновлення в реальному часі для статей, коментарів, категорій, тегів, файлів, користувачів | `src/services/domain-events.js` |
| Обробка помилок подій (`ack` + `app:error`) | `src/socket/handlers/wrap.js` |
| Онлайн-статус (`presence:online/offline`, `lastSeenAt`, `GET /api/users/online`) | `src/socket/presence.js` |
| Журнал подій з порядковим номером і `events:sync` після перепідключення | модель `RealtimeEvent`, `src/socket/realtime.js`, `handlers/sync.handler.js` |
| Сповіщення: модель, типи, пріоритети, REST API, доставка через WebSocket, batch-розсилка | модель `Notification`, `src/services/notification.service.js`, `/api/notifications` |
| Складені індекси під реальні запити (`EXPLAIN ANALYZE` до/після) | `prisma/schema.prisma`, `scripts/explain.js` |
| Усунення N+1 (`include`, `_count`) з вимірюванням | `scripts/n-plus-one.js` |
| Пагінація всіх списків (включно з категоріями й тегами) | контролери |
| Кеш у пам'яті з інвалідацією (`X-Cache: HIT/MISS`) | `src/utils/cache.js` |
| Raw SQL для агрегованої статистики | `GET /api/stats`, `src/controllers/stats.controller.js` |
| Журнал повільних запитів, пул з'єднань, метрики в `/health` | `src/db.js`, `src/app.js` |
| Готовність до продакшену: `trust proxy`, коректне завершення, `render.yaml` | `src/app.js`, `src/server.js` |
| Демо-клієнт WebSocket | `public/`, `GET /demo` |
| Документація WebSocket API та розгортання | `docs/websocket.md`, `docs/deploy.md` |
| Тести (41: REST + WebSocket + сповіщення + кеш) | `tests/*.test.js` |

<details>
<summary>Що було зроблено в лабораторній роботі №2</summary>

Реєстрація з валідацією, Argon2id, JWT access і refresh токени з ротацією, зміна пароля, ролі `USER` / `MODERATOR` / `ADMIN`, перевірка власника ресурсу, файловий сервіс на Multer, пошук і фільтрація, Swagger, helmet, CORS, rate limiting.
</details>

## Права доступу

| Дія | Гість | USER | MODERATOR | ADMIN |
|-----|:-----:|:----:|:---------:|:-----:|
| Перегляд опублікованих статей, категорій, тегів, коментарів | ✅ | ✅ | ✅ | ✅ |
| Перегляд чернеток | — | лише свої | усі | усі |
| Створення статті, коментаря, завантаження файлу | — | ✅ | ✅ | ✅ |
| Редагування статті | — | свою | будь-яку | будь-яку |
| Видалення статті | — | свою | свою | будь-яку |
| Редагування коментаря | — | свій | свій | свій |
| Видалення коментаря | — | свій | будь-який | будь-який |
| Створення / редагування категорій і тегів | — | — | ✅ | ✅ |
| Видалення категорій і тегів | — | — | — | ✅ |
| Список користувачів, створення, видалення, зміна ролі | — | — | — | ✅ |
| Зміна / видалення файлу | — | свій | свій | будь-який |

## Структура проєкту

```
├── prisma/
│   ├── schema.prisma          # + Notification, RealtimeEvent, складені індекси
│   ├── migrations/
│   └── seed.js
├── src/
│   ├── app.js                 # Express, /health з метриками, /demo
│   ├── server.js              # HTTP-сервер + Socket.io, коректне завершення
│   ├── db.js                  # Prisma Client, пул з'єднань, журнал повільних запитів
│   ├── socket/
│   │   ├── index.js           # ініціалізація, JWT-автентифікація, підключення/відключення
│   │   ├── rooms.js           # назви кімнат і правила
│   │   ├── realtime.js        # публікація подій + журнал для відновлення
│   │   ├── presence.js        # онлайн-статус
│   │   └── handlers/          # room:*, events:sync, presence:list, notification:*
│   ├── services/
│   │   ├── domain-events.js   # які події та сповіщення виникають при змінах даних
│   │   └── notification.service.js
│   ├── controllers/  routes/  models/  middleware/  utils/
│   └── generated/prisma/      # згенерований клієнт (не в репозиторії)
├── public/                    # демо-клієнт WebSocket (/demo)
├── scripts/                   # seed-bulk, explain, n-plus-one
├── docs/                      # websocket.md, deploy.md
├── tests/                     # node:test + supertest + socket.io-client
├── render.yaml                # Render Blueprint
└── reports/                   # звіт і скріншоти
```

## Запуск локально

1. Node.js 24 LTS і PostgreSQL. Створіть `.env` з `.env.example` (два секрети JWT, пароль до БД).
2. Встановіть залежності, застосуйте міграції, додайте дані:
   ```bash
   npm install
   npx prisma migrate dev
   npx prisma generate
   npm run db:seed
   npm run dev
   ```
3. Відкрийте:
   - <http://localhost:3000/api-docs> — Swagger;
   - <http://localhost:3000/demo> — демо WebSocket (у двох вікнах під різними користувачами);
   - <http://localhost:3000/health> — стан і метрики.

Облікові записи з `seed.js`:

| Роль | Email | Пароль |
|------|-------|--------|
| ADMIN | `admin@blog.local` | `admin12345` |
| MODERATOR | `moder@blog.local` | `moder12345` |
| USER | `user@blog.local` | `user12345` |

## Оптимізація БД: як відтворити

```bash
npm run db:seed:bulk      # 20 000 статей і 60 000 коментарів
npm run db:explain        # EXPLAIN ANALYZE основних запитів
npm run db:n-plus-one     # N+1 проти include: кількість запитів і час
```

Щоб побачити ефект індексів, запустіть `db:explain` на базі зі схемою лабораторної 2, потім застосуйте міграцію лабораторної 3 і запустіть ще раз. Журнал усіх SQL-запитів: `PRISMA_LOG_QUERIES=true` у `.env`; запити, довші за `SLOW_QUERY_MS`, логуються завжди.

## Розгортання

Покрокова інструкція (Render + Neon, змінні середовища, обмеження безкоштовних тарифів): [`docs/deploy.md`](docs/deploy.md).

Коротко: Build `npm ci && npx prisma generate`, Start `npx prisma migrate deploy && node src/server.js`, Health Check `/health`.

## Тести

Тести працюють з окремою базою даних, щоб не чіпати робочі дані:

```bash
# один раз: створити тестову БД і накотити на неї міграції
psql -U postgres -c "CREATE DATABASE blog_test;"
cp .env.test.example .env.test

# накотити міграції на тестову БД
# bash:
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/blog_test?schema=public" npx prisma migrate deploy
# PowerShell:
$env:DATABASE_URL="postgresql://postgres:postgres@localhost:5432/blog_test?schema=public"; npx prisma migrate deploy; Remove-Item Env:DATABASE_URL

npm test
```

`.env.test` перекриває значення з `.env` (`DATABASE_URL`, `UPLOAD_DIR`, `RATE_LIMIT`, `NODE_ENV=test`).

## Змінні середовища

| Змінна | Опис | Приклад |
|--------|------|---------|
| `PORT` | Порт сервера | `3000` |
| `DATABASE_URL` | Рядок підключення до PostgreSQL | `postgresql://postgres:postgres@localhost:5432/blog_db?schema=public` |
| `JWT_SECRET` | Секрет підпису access токенів | 64 hex-символи |
| `JWT_EXPIRES_IN` | Час життя access токена | `15m` |
| `REFRESH_TOKEN_SECRET` | Секрет підпису refresh токенів | 64 hex-символи |
| `REFRESH_TOKEN_EXPIRES_IN` | Час життя refresh токена | `7d` |
| `UPLOAD_DIR` | Папка для файлів | `uploads` |
| `MAX_FILE_SIZE` | Максимальний розмір файлу, байт | `5242880` |
| `FRONTEND_URL` | Дозволене джерело для CORS | `http://localhost:5173` |
| `RATE_LIMIT` | Запитів з однієї IP за 15 хв | `100` |
| `DB_POOL_MAX` | Розмір пулу з'єднань з БД | `10` |
| `PRISMA_LOG_QUERIES` | Логувати всі SQL-запити | `false` |
| `SLOW_QUERY_MS` | Поріг повільного запиту, мс | `200` |
| `EVENT_RETENTION_HOURS` | Скільки годин зберігати журнал подій | `24` |

## Основні маршрути

| Метод | URL | Доступ | Опис |
|-------|-----|--------|------|
| POST | `/api/auth/register` | усі | Реєстрація |
| POST | `/api/auth/login` | усі | Вхід, повертає `accessToken` і `refreshToken` |
| POST | `/api/auth/refresh` | усі | Нова пара токенів (ротація) |
| POST | `/api/auth/logout` | усі | Відкликання refresh токена |
| GET | `/api/auth/me` | авторизовані | Поточний користувач |
| PUT | `/api/auth/password` | авторизовані | Зміна пароля |
| GET | `/api/posts` | усі | `search`, `published`, `categoryId`, `authorId`, `tag`, `dateFrom`, `dateTo`, `sortBy`, `order`, `page`, `limit` |
| GET | `/api/comments` | усі | `postId`, `authorId`, `search`, `sortBy`, `order`, `page`, `limit` |
| GET | `/api/users` | ADMIN | `search`, `role`, `sortBy`, `order`, `page`, `limit` |
| GET | `/api/categories`, `/api/tags` | усі | `search`, `page`, `limit` (кеш 5 хв, `X-Cache`) |
| GET | `/api/notifications` | авторизовані | `unread`, `type`, `priority`, `page`, `limit` |
| GET | `/api/notifications/unread-count` | авторизовані | Непрочитані за пріоритетами |
| PATCH | `/api/notifications/:id/read`, `/api/notifications/read-all` | авторизовані | Позначити прочитаним |
| DELETE | `/api/notifications/:id`, `/api/notifications/read` | авторизовані | Видалити |
| POST | `/api/notifications/broadcast` | ADMIN | Системне оголошення (batch) |
| GET | `/api/users/online` | авторизовані | Хто онлайн |
| GET | `/api/stats` | усі | Статистика (raw SQL, кеш 60 с) |
| POST | `/api/files/upload` | авторизовані | `multipart/form-data`: `file`, `postId` |
| GET | `/api/files` | авторизовані | `type` (`image`/`pdf`), `postId`, `search`, `sortBy`, `page`, `limit` |
| GET | `/api/files/:id` | усі | Вміст файлу |
| GET | `/api/files/:id/info` | усі | Метадані |
| PUT | `/api/files/:id` | власник / ADMIN | Заміна файлу |
| DELETE | `/api/files/:id` | власник / ADMIN | Видалення |

Повний опис з прикладами — у Swagger. Події WebSocket — у [`docs/websocket.md`](docs/websocket.md).

Формат відповіді зі списком:

```json
{ "data": [ ... ], "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5, "hasMore": true } }
```

Формат помилки:

```json
{ "error": "Помилка валідації", "details": ["Поле \"email\" є обов'язковим"] }
```
