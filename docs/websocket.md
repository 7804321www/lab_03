# WebSocket API (Socket.io 4)

Сервер Socket.io працює на тій самій адресі, що й REST API (`http://localhost:3000` локально, `https://<сервіс>.onrender.com` на Render). Клієнт — бібліотека `socket.io-client` 4.x (браузерний вбудований `WebSocket` не підійде: Socket.io має власний протокол поверх WebSocket).

Демо-клієнт: `GET /demo` — вхід, кімнати, сповіщення, онлайн-статус і відновлення після розриву. Відкрийте його у двох вікнах під різними користувачами.

## Підключення та автентифікація

```javascript
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  // функція викликається при кожному (пере)підключенні — так завжди передається актуальний токен
  auth: (cb) => cb({ token: accessToken }),
});
```

- Токен — access токен з `POST /api/auth/login` (живе 15 хвилин).
- Сервер перевіряє підпис і завантажує користувача з БД.
- Помилки підключення (`connect_error`):

| `err.message` | Причина | Що робити клієнту |
|---------------|---------|-------------------|
| `unauthorized` | токена немає, він підроблений або користувача видалено | увійти знову |
| `token_expired` | термін дії токена минув | `POST /api/auth/refresh`, потім `socket.connect()` |

- Якщо токен спливає **під час** з'єднання, сервер надсилає `auth:expired` і розриває з'єднання. Клієнт оновлює токен і перепідключається (`socket.connect()`), а потім виконує `events:sync`.

## Кімнати

| Кімната | Хто в ній | Що туди надходить |
|---------|-----------|-------------------|
| `all` | усі (автоматично) | опубліковані статті, категорії, теги, онлайн-статус |
| `user:<id>` | власник (автоматично) | особисті сповіщення, власні чернетки, власні файли |
| `staff` | MODERATOR, ADMIN (автоматично) | чернетки всіх авторів |
| `admin` | ADMIN (автоматично) | зміни користувачів |
| `post:<id>` | хто відкрив статтю (`room:join`) | нові/змінені/видалені коментарі та файли статті, зміни статті |

До `post:<id>` можна приєднатися лише до статті, яку користувач має право бачити (опублікована, власна чернетка або роль MODERATOR/ADMIN).

## Події клієнта → сервер

Усі події підтримують acknowledgement: відповідь `{ ok: true, ... }` або `{ ok: false, error }`. Додатково при помилці сервер надсилає подію `app:error`.

| Подія | Аргумент | Відповідь (ack) |
|-------|----------|-----------------|
| `room:join` | `'post:5'` | `{ ok, room }` |
| `room:leave` | `'post:5'` | `{ ok, room }` |
| `room:list` | — | `{ ok, rooms }` |
| `events:sync` | `{ lastSeq, rooms: ['post:5'] }` | `{ ok, events, hasMore, reset, rooms, rejected, lastSeq }` |
| `presence:list` | — | `{ ok, users: [{ id, username, since }] }` |
| `notification:read` | `id` | `{ ok, id }` |
| `notification:unread-count` | — | `{ ok, count }` |

```javascript
const res = await socket.emitWithAck('room:join', 'post:5');
if (!res.ok) console.error(res.error);
```

## Події сервер → клієнт

Доменні події приходять у «конверті»:

```json
{ "seq": 128, "type": "comment:created", "data": { "id": 7, "content": "...", "postId": 5 }, "at": "2026-12-13T10:00:00.000Z" }
```

`seq` — наскрізний номер події з журналу `RealtimeEvent`. Клієнт зберігає найбільший отриманий `seq`.

| Подія | Кімнати | `data` |
|-------|---------|--------|
| `post:created`, `post:updated` | `all` + `post:<id>` (опублікована) або `staff` + `user:<автор>` + `post:<id>` (чернетка) | стаття |
| `post:unpublished` | `all` | `{ id }` — статтю зняли з публікації |
| `post:deleted` | як у статті | `{ id, title }` |
| `comment:created`, `comment:updated` | `post:<postId>` | коментар |
| `comment:deleted` | `post:<postId>` | `{ id, postId }` |
| `category:created/updated/deleted` | `all` | категорія / `{ id }` |
| `tag:created/updated/deleted` | `all` | тег / `{ id }` |
| `file:uploaded/updated/deleted` | `user:<власник>` (+ `post:<postId>`) | метадані файлу |
| `user:created/updated/deleted` | `admin` | користувач |
| `notification:new` | `user:<отримувач>` | сповіщення |
| `presence:online` / `presence:offline` | `all` | `{ userId, username, lastSeenAt? }` (`seq: null`, не зберігається) |

Службові події: `session` (одразу після підключення: `{ user, rooms, lastSeq }`), `auth:expired`, `app:error` (`{ event, error }`).

## Відновлення після втрати з'єднання

1. Socket.io перепідключається автоматично (або після `auth:expired` / `token_expired` — вручну).
2. Новий сокет автоматично потрапляє лише в кімнати `all`, `user:<id>` (+ `staff`/`admin`). Кімнати `post:<id>` треба відновити.
3. Клієнт надсилає `events:sync` з останнім `seq` і списком кімнат:

```javascript
socket.on('connect', async () => {
  const res = await socket.emitWithAck('events:sync', { lastSeq, rooms: [...joinedRooms] });
  res.events.forEach(applyEvent); // пропущені події по порядку seq
  if (res.reset) reloadFromRest(); // журнал не містить усіх пропущених подій — перезавантажити дані
});
```

Сервер повертає в кімнати, повертає до 200 подій із `seq > lastSeq` для кімнат сокета (`hasMore: true`, якщо є ще). Журнал подій зберігається `EVENT_RETENTION_HOURS` годин (24 за замовчуванням); якщо клієнт був офлайн довше, приходить `reset: true`.

Не відновлюються: події `presence:*` (вони не зберігаються — актуальний список дає `presence:list`) та події кімнат, до яких клієнт не повернувся.

## Сповіщення

Модель `Notification`: `type` (`COMMENT`, `POST`, `MODERATION`, `ACCOUNT`, `SYSTEM`), `priority` (`LOW`, `NORMAL`, `HIGH`), `title`, `message`, `data`, `readAt`.

| Коли | Кому | Тип / пріоритет |
|------|------|-----------------|
| новий коментар до статті | автору статті | COMMENT / NORMAL |
| опубліковано нову статтю | усім іншим (batch) | POST / LOW |
| модератор змінив або видалив статтю / коментар | автору | MODERATION / HIGH |
| адміністратор змінив роль | користувачу | ACCOUNT / HIGH |
| змінено пароль | користувачу | ACCOUNT / HIGH |
| `POST /api/notifications/broadcast` | усім або ролі (batch) | SYSTEM / заданий |

Групова розсилка створює записи пачками по 500 одним запитом `createManyAndReturn`. REST: `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`, `DELETE /api/notifications/:id`, `DELETE /api/notifications/read`.

## Обмеження поточної реалізації

- Онлайн-статус і кеш зберігаються в пам'яті процесу: для кількох екземплярів сервера потрібні Redis-адаптер Socket.io і «липкі» сесії (рівень 3).
- На безкоштовному Render сервіс засинає після 15 хвилин без трафіку — з'єднання розриваються, клієнт перепідключається і синхронізується через `events:sync`.
