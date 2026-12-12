import { createServer } from 'node:http';
import app from './app.js';
import { initSocket } from './socket/index.js';
import { prisma } from './db.js';

const PORT = process.env.PORT || 3000;

// Socket.io підключається до HTTP-сервера, а не до app, тому сервер створюється явно
const httpServer = createServer(app);

// Доступ до io з будь-якого місця: req.app.get('io') або сервіс socket/realtime.js
app.set('io', initSocket(httpServer));

httpServer.listen(PORT, () => {
  console.log(`Сервер запущено на порту ${PORT}`);
  console.log(`Документація API: http://localhost:${PORT}/api-docs`);
  console.log(`Демо-клієнт WebSocket: http://localhost:${PORT}/demo`);
});

// Коректне завершення: хостинг надсилає SIGTERM перед перезапуском або «засинанням»
const shutdown = (signal) => {
  console.log(`${signal}: завершення роботи...`);
  app.get('io').close(); // закриває всі WebSocket-з'єднання і HTTP-сервер
  prisma.$disconnect().finally(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
