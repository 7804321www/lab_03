import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { initSocket } from '../src/socket/index.js';
import { app, prisma, request, cleanupUsers, createUserWithToken } from './helpers.js';

// Сервер із Socket.io на випадковому порту
const httpServer = createServer(app);
const io = initSocket(httpServer);
app.set('io', io);
httpServer.listen(0);
await once(httpServer, 'listening');
const url = `http://localhost:${httpServer.address().port}`;
const clients = [];

const client = (token, options = {}) => {
  const socket = connect(url, { auth: { token }, reconnection: false, ...options });
  clients.push(socket);
  return socket;
};

// Підключення + отримання події session
async function connected(token) {
  const socket = client(token);
  const [session] = await once(socket, 'session');
  return { socket, session };
}

// Очікування події з таймаутом
const waitFor = (socket, event, ms = 2000) =>
  Promise.race([
    once(socket, event).then(([payload]) => payload),
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Подія ${event} не надійшла`)), ms)),
  ]);

// Перевірка, що подія НЕ надійшла протягом ms
const notReceived = (socket, event, ms = 300) =>
  new Promise((resolve) => {
    let got = false;
    const handler = () => (got = true);
    socket.on(event, handler);
    setTimeout(() => {
      socket.off(event, handler);
      resolve(!got);
    }, ms);
  });

describe('WebSocket (Socket.io)', () => {
  let author;
  let reader;
  let moder;
  let postId;

  before(async () => {
    await cleanupUsers();
    author = await createUserWithToken('ws_author');
    reader = await createUserWithToken('ws_reader');
    moder = await createUserWithToken('ws_moder', 'MODERATOR');
    const post = await request(app)
      .post('/api/posts')
      .set(author.auth)
      .send({ title: 'WS стаття', content: 'Текст', published: true });
    postId = post.body.id;
  });

  after(async () => {
    clients.forEach((c) => c.close());
    io.close();
    await prisma.category.deleteMany({ where: { name: { startsWith: 'test-ws' } } });
    await cleanupUsers();
    await prisma.$disconnect();
  });

  test('підключення без токена, з підробленим і простроченим токеном відхиляється', async () => {
    const [noToken] = await once(client(undefined), 'connect_error');
    assert.equal(noToken.message, 'unauthorized');

    const [fake] = await once(client('abc.def.ghi'), 'connect_error');
    assert.equal(fake.message, 'unauthorized');

    const expired = jwt.sign(
      { userId: author.user.id, role: 'USER', exp: Math.floor(Date.now() / 1000) - 10 },
      process.env.JWT_SECRET
    );
    const [expiredError] = await once(client(expired), 'connect_error');
    assert.equal(expiredError.message, 'token_expired');
  });

  test('після підключення сокет автоматично в кімнатах all, user:<id>, а модератор — ще й staff', async () => {
    const { session } = await connected(author.token);
    assert.deepEqual(session.rooms.sort(), ['all', `user:${author.user.id}`].sort());
    assert.equal(session.user.id, author.user.id);
    assert.ok(Number.isInteger(session.lastSeq));

    const moderSession = await connected(moder.token);
    assert.ok(moderSession.session.rooms.includes('staff'));
  });

  test('room:join: стаття — так, чужа чернетка і невідома кімната — помилка з app:error', async () => {
    const draft = await request(app).post('/api/posts').set(author.auth).send({ title: 'Чернетка WS', content: 'x' });
    const { socket } = await connected(reader.token);

    assert.deepEqual(await socket.emitWithAck('room:join', `post:${postId}`), { ok: true, room: `post:${postId}` });

    const denied = await socket.emitWithAck('room:join', `post:${draft.body.id}`);
    assert.equal(denied.ok, false);

    const appError = waitFor(socket, 'app:error');
    const unknown = await socket.emitWithAck('room:join', 'secret');
    assert.equal(unknown.ok, false);
    assert.equal((await appError).event, 'room:join');

    assert.equal((await socket.emitWithAck('room:join', 'staff')).ok, false);
  });

  test('новий коментар отримують лише учасники кімнати статті, автор отримує сповіщення', async () => {
    const { socket: authorSocket } = await connected(author.token);
    const { socket: readerSocket } = await connected(reader.token);
    const { socket: outsider } = await connected(moder.token);
    await readerSocket.emitWithAck('room:join', `post:${postId}`);

    const commentEvent = waitFor(readerSocket, 'comment:created');
    const notification = waitFor(authorSocket, 'notification:new');
    const outsiderSilent = notReceived(outsider, 'comment:created');

    await request(app).post('/api/comments').set(reader.auth).send({ content: 'Live!', postId });

    const envelope = await commentEvent;
    assert.equal(envelope.type, 'comment:created');
    assert.equal(envelope.data.content, 'Live!');
    assert.ok(envelope.seq > 0);

    const note = await notification;
    assert.equal(note.data.type, 'COMMENT');
    assert.equal(note.data.userId, author.user.id);
    assert.equal(await outsiderSilent, true);
  });

  test('чернетку бачать автор і модератори, але не інші користувачі', async () => {
    const { socket: moderSocket } = await connected(moder.token);
    const { socket: readerSocket } = await connected(reader.token);
    const { socket: authorSocket } = await connected(author.token);

    const toModer = waitFor(moderSocket, 'post:created');
    const toAuthor = waitFor(authorSocket, 'post:created');
    const readerSilent = notReceived(readerSocket, 'post:created');

    await request(app).post('/api/posts').set(author.auth).send({ title: 'Ще чернетка', content: 'x' });

    assert.equal((await toModer).data.published, false);
    assert.equal((await toAuthor).data.title, 'Ще чернетка');
    assert.equal(await readerSilent, true);
  });

  test('зміни категорій отримують усі підключені користувачі', async () => {
    const { socket } = await connected(reader.token);
    const event = waitFor(socket, 'category:created');
    await request(app).post('/api/categories').set(moder.auth).send({ name: 'test-ws-категорія' });
    assert.equal((await event).data.name, 'test-ws-категорія');
  });

  test('онлайн-статус: presence:online / presence:offline, список онлайн і lastSeenAt', async () => {
    // Закриваємо всі попередні з'єднання, щоб стан онлайн був передбачуваним
    clients.forEach((c) => c.close());
    await new Promise((r) => setTimeout(r, 200));

    const { socket: watcher } = await connected(author.token);
    const online = waitFor(watcher, 'presence:online');
    const { socket: readerSocket } = await connected(reader.token);
    assert.equal((await online).data.userId, reader.user.id);

    const list = await watcher.emitWithAck('presence:list');
    assert.ok(list.users.some((u) => u.id === reader.user.id));
    const rest = await request(app).get('/api/users/online').set(author.auth);
    assert.ok(rest.body.data.some((u) => u.id === reader.user.id));
    const profile = await request(app).get(`/api/users/${reader.user.id}`).set(author.auth);
    assert.equal(profile.body.online, true);

    const offline = waitFor(watcher, 'presence:offline');
    readerSocket.close();
    assert.equal((await offline).data.userId, reader.user.id);

    const stored = await prisma.user.findUnique({ where: { id: reader.user.id } });
    assert.ok(stored.lastSeenAt instanceof Date);
  });

  test('після перепідключення events:sync повертає пропущені події', async () => {
    const { socket, session } = await connected(reader.token);
    await socket.emitWithAck('room:join', `post:${postId}`);

    // Запам'ятовуємо останній seq і «втрачаємо» з'єднання
    const lastSeq = session.lastSeq;
    socket.close();

    // Поки клієнт офлайн, з'являються два коментарі
    await request(app).post('/api/comments').set(author.auth).send({ content: 'Пропущений 1', postId });
    await request(app).post('/api/comments').set(author.auth).send({ content: 'Пропущений 2', postId });

    const { socket: again } = await connected(reader.token);
    const sync = await again.emitWithAck('events:sync', { lastSeq, rooms: [`post:${postId}`] });

    assert.equal(sync.ok, true);
    assert.ok(sync.rooms.includes(`post:${postId}`));
    const missed = sync.events.filter((e) => e.type === 'comment:created').map((e) => e.data.content);
    assert.deepEqual(missed, ['Пропущений 1', 'Пропущений 2']);
    assert.ok(sync.events.every((e, i, arr) => i === 0 || arr[i - 1].seq < e.seq));
    assert.ok(sync.lastSeq >= sync.events.at(-1).seq);

    // Після sync клієнт знову в кімнаті і отримує нові події
    const live = waitFor(again, 'comment:created');
    await request(app).post('/api/comments').set(author.auth).send({ content: 'Наживо', postId });
    assert.equal((await live).data.content, 'Наживо');
  });

  test('коли токен спливає, сервер надсилає auth:expired і розриває з\'єднання', async () => {
    const shortToken = jwt.sign(
      { userId: reader.user.id, role: 'USER', exp: Math.floor(Date.now() / 1000) + 1 },
      process.env.JWT_SECRET
    );
    const socket = client(shortToken);
    await once(socket, 'connect');
    const expired = waitFor(socket, 'auth:expired', 3000);
    const disconnected = waitFor(socket, 'disconnect', 3000);
    assert.ok((await expired).message);
    assert.equal(await disconnected, 'io server disconnect');
  });
});
