# Розгортання: Render (сервер) + Neon (PostgreSQL)

## Чому так

| Що | Де | Безкоштовний тариф |
|----|----|--------------------|
| Node.js + Socket.io | Render, Free web service | засинає після 15 хв без запитів (перший запит після цього — до ~1 хв); 750 год/міс; файлова система тимчасова |
| PostgreSQL | Neon, Free | без обмеження терміну; 1 ГБ на проєкт; 100 CU-годин/міс; база «засинає» після 5 хв простою (перший запит трохи довший) |

Безкоштовна база самого Render діє лише 30 днів (потім 14 днів пільгового періоду і видалення), тому для семестру обрано Neon.

## 1. Підготовка (локально)

1. Згенеруйте міграцію лабораторної 3 і закомітьте її — на сервері міграції лише застосовуються (`migrate deploy`), а не створюються:
   ```bash
   npx prisma migrate dev --name realtime-notifications
   git add prisma/migrations && git commit -m "feat: міграція лабораторної 3" && git push
   ```
2. Переконайтеся, що тести проходять: `npm test`.

## 2. База даних Neon

1. Зареєструйтеся на https://neon.com (можна через GitHub) → **Create project**: назва `blog-api`, Postgres 17, регіон **AWS Europe Central (Frankfurt)**.
2. На сторінці проєкту натисніть **Connect**, вимкніть перемикач **Connection pooling** (потрібен прямий рядок — з ним коректно працюють міграції) і скопіюйте рядок:
   ```
   postgresql://neondb_owner:ПАРОЛЬ@ep-xxx-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```
   Якщо в кінці є `&channel_binding=require`, його можна прибрати.
3. Заповніть базу початковими даними з вашого ПК (PowerShell):
   ```powershell
   $env:DATABASE_URL="рядок_з_Neon"; npx prisma migrate deploy; npm run db:seed; Remove-Item Env:DATABASE_URL
   ```
   (`node --env-file=.env` не перезаписує змінну, задану в середовищі, тож seed піде в Neon.)

## 3. Вебсервіс Render

1. Зареєструйтеся на https://render.com через GitHub.
2. **New → Web Service** → підключіть репозиторій `Lab_03`.
3. Налаштування:

   | Поле | Значення |
   |------|----------|
   | Name | `blog-api-<ваше-прізвище>` (стане частиною адреси) |
   | Region | Frankfurt (поруч з Neon) |
   | Branch | `main` |
   | Runtime | Node |
   | Build Command | `npm ci && npx prisma generate` |
   | Start Command | `npx prisma migrate deploy && node src/server.js` |
   | Instance Type | **Free** |

4. **Environment Variables** (Add from .env або по одній):

   | Ключ | Значення |
   |------|----------|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | рядок з Neon |
   | `JWT_SECRET` | новий секрет (`node -p "require('node:crypto').randomBytes(32).toString('hex')"`) |
   | `REFRESH_TOKEN_SECRET` | інший новий секрет |
   | `JWT_EXPIRES_IN` | `15m` |
   | `REFRESH_TOKEN_EXPIRES_IN` | `7d` |
   | `FRONTEND_URL` | `http://localhost:5173` (адреса майбутнього фронтенду) |
   | `RATE_LIMIT` | `300` |
   | `DB_POOL_MAX` | `5` |

   Не використовуйте локальні секрети з `.env` — для продакшену генеруються окремі.

5. **Advanced → Health Check Path**: `/health`.
6. **Create Web Service**. Перше розгортання триває кілька хвилин; у вкладці **Logs** мають з'явитися `No pending migrations to apply` (або `applied`) і `Сервер запущено на порту 10000`.

Альтернатива: у репозиторії є `render.yaml` — **New → Blueprint** створить сервіс із цими налаштуваннями (секрети JWT згенеруються автоматично, `DATABASE_URL` Render попросить ввести).

## 4. Перевірка

- `https://<сервіс>.onrender.com/health` → `"status": "ok"`, `"database": "ok"`;
- `https://<сервіс>.onrender.com/api-docs` → Swagger, вхід `admin@blog.local / admin12345`;
- `https://<сервіс>.onrender.com/demo` → демо WebSocket у двох вікнах;
- поведінка після «засинання»: залиште сервіс на 15+ хвилин, відкрийте `/health` — перший запит довгий; відкрита сторінка `/demo` перепідключиться і виконає `events:sync`.

## Обмеження, які треба врахувати

- **Засинання**: після 15 хв без запитів сервіс зупиняється, WebSocket-з'єднання розриваються. Повідомлення в активному WebSocket-з'єднанні вважаються активністю.
- **Тимчасова файлова система**: файли з `POST /api/files/upload` зникають після перезапуску, повторного розгортання або засинання. Для постійного зберігання потрібне S3-сумісне сховище (Cloudflare R2, Neon Object Storage тощо) — у цій лабораторній не реалізовано.
- **Один екземпляр**: онлайн-статус і кеш живуть у пам'яті процесу; при кількох екземплярах потрібен Redis (рівень 3).
- **Neon**: 1 ГБ на проєкт і 100 CU-годин на місяць; при перевищенні обчислення зупиняються до наступного місяця.
- **Міграції**: на сервері лише `prisma migrate deploy` (застосовує готові файли міграцій і не скидає дані). `prisma migrate dev` використовується тільки локально: він створює нові міграції й може запропонувати скинути базу.
