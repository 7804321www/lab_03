import { onlineUsers } from '../presence.js';
import { on } from './wrap.js';

export function registerPresenceHandlers(socket) {
  // presence:list — хто зараз онлайн
  on(socket, 'presence:list', async () => ({ users: onlineUsers() }));
}
