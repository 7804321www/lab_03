import { AppError } from '../../utils/errors.js';
import { eventsSince, latestSeq } from '../realtime.js';
import { assertCanJoin } from './rooms.handler.js';
import { on } from './wrap.js';

// events:sync — відновлення після перепідключення.
// Клієнт передає номер останньої отриманої події та кімнати, у яких був до розриву.
// Сервер повертає його в ці кімнати і надсилає пропущені події по порядку.
export function registerSyncHandlers(socket) {
  on(socket, 'events:sync', async ({ lastSeq = 0, rooms = [] } = {}) => {
    if (!Number.isInteger(lastSeq) || lastSeq < 0) throw new AppError(400, 'lastSeq має бути невід\'ємним цілим числом');
    if (!Array.isArray(rooms)) throw new AppError(400, 'rooms має бути масивом');

    const rejected = [];
    for (const room of rooms.slice(0, 50)) {
      if (socket.rooms.has(room)) continue;
      try {
        await assertCanJoin(socket.user, room);
        await socket.join(room);
      } catch (error) {
        rejected.push({ room, error: error.message });
      }
    }

    const myRooms = [...socket.rooms].filter((r) => r !== socket.id);
    const result = await eventsSince(lastSeq, myRooms);
    return { ...result, rooms: myRooms, rejected, lastSeq: await latestSeq() };
  });
}
