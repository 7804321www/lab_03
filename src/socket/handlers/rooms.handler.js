import { prisma } from '../../db.js';
import { AppError } from '../../utils/errors.js';
import { ROOMS } from '../rooms.js';
import { on } from './wrap.js';

const STAFF = ['ADMIN', 'MODERATOR'];

// Перевірка, чи може користувач приєднатися до кімнати
export async function assertCanJoin(user, room) {
  if (typeof room !== 'string') throw new AppError(400, 'Назва кімнати має бути рядком');

  const postMatch = /^post:(\d+)$/.exec(room);
  if (postMatch) {
    const post = await prisma.post.findUnique({
      where: { id: Number(postMatch[1]) },
      select: { published: true, authorId: true },
    });
    const visible = post && (post.published || post.authorId === user.id || STAFF.includes(user.role));
    if (!visible) throw new AppError(404, 'Статтю не знайдено');
    return;
  }

  if (room === ROOMS.staff && STAFF.includes(user.role)) return;
  if (room === ROOMS.admin && user.role === 'ADMIN') return;
  if (room === ROOMS.staff || room === ROOMS.admin) throw new AppError(403, 'Недостатньо прав для цієї кімнати');

  throw new AppError(400, `Невідома кімната "${room}". Доступні: post:<id>, staff, admin`);
}

export function registerRoomHandlers(socket) {
  // room:join — підписка на кімнату, напр. post:5 (нові коментарі статті)
  on(socket, 'room:join', async (room) => {
    await assertCanJoin(socket.user, room);
    await socket.join(room);
    return { room };
  });

  // room:leave — відписка (особисту кімнату й кімнату "all" покинути не можна)
  on(socket, 'room:leave', async (room) => {
    if (room === ROOMS.all || room === ROOMS.user(socket.user.id)) {
      throw new AppError(400, 'Цю кімнату покинути не можна');
    }
    await socket.leave(room);
    return { room };
  });

  on(socket, 'room:list', async () => ({ rooms: [...socket.rooms].filter((r) => r !== socket.id) }));
}
