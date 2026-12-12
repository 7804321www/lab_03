import { prisma } from '../db.js';

// Сервіс подій реального часу: зберігає подію в журналі (RealtimeEvent) і розсилає її в кімнати.
// Екземпляр io встановлюється під час запуску сервера; у тестах REST API без сокетів він відсутній,
// тоді подія лише записується в журнал.
let io = null;

export const setIo = (instance) => {
  io = instance;
};
export const getIo = () => io;

// Скільки годин зберігаються події для відновлення після перепідключення
export const RETENTION_HOURS = Number(process.env.EVENT_RETENTION_HOURS) || 24;

// Конверт події, який отримує клієнт: { seq, type, data, at }.
// seq — наскрізний номер події, клієнт запам'ятовує найбільший отриманий.
export async function publish(rooms, type, data, { persist = true } = {}) {
  const targets = [...new Set([rooms].flat())];
  let envelope = { seq: null, type, data, at: new Date().toISOString() };

  if (persist) {
    const event = await prisma.realtimeEvent.create({ data: { rooms: targets, type, payload: data } });
    envelope = { seq: event.id, type, data, at: event.createdAt.toISOString() };
  }

  // io.to([...]) надсилає подію один раз, навіть якщо сокет є в кількох кімнатах
  io?.to(targets).emit(type, envelope);
  return envelope;
}

// Безпечна публікація з контролера: помилка розсилки не повинна ламати HTTP-відповідь
export const publishSafe = (...args) =>
  publish(...args).catch((error) => console.error('[realtime] publish failed:', error));

// Пропущені події для кімнат сокета після lastSeq
export async function eventsSince(lastSeq, rooms, limit = 200) {
  const since = new Date(Date.now() - RETENTION_HOURS * 3600 * 1000);
  const events = await prisma.realtimeEvent.findMany({
    where: { id: { gt: lastSeq }, rooms: { hasSome: rooms }, createdAt: { gte: since } },
    orderBy: { id: 'asc' },
    take: limit + 1,
  });

  // Якщо найстаріша подія після lastSeq уже видалена з журналу, клієнт має перезавантажити дані через REST
  const oldest = await prisma.realtimeEvent.findFirst({
    where: { createdAt: { gte: since } },
    orderBy: { id: 'asc' },
    select: { id: true },
  });

  return {
    events: events.slice(0, limit).map((e) => ({
      seq: e.id,
      type: e.type,
      data: e.payload,
      at: e.createdAt.toISOString(),
    })),
    hasMore: events.length > limit,
    reset: lastSeq > 0 && oldest !== null && oldest.id > lastSeq + 1,
  };
}

export const latestSeq = async () =>
  (await prisma.realtimeEvent.aggregate({ _max: { id: true } }))._max.id ?? 0;

// Періодичне очищення журналу подій
export function startEventCleanup() {
  const timer = setInterval(async () => {
    const before = new Date(Date.now() - RETENTION_HOURS * 3600 * 1000);
    try {
      await prisma.realtimeEvent.deleteMany({ where: { createdAt: { lt: before } } });
    } catch (error) {
      console.error('[realtime] cleanup failed:', error);
    }
  }, 60 * 60 * 1000);
  timer.unref();
  return timer;
}
