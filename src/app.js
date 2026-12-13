import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpecs } from './config/swagger.js';
import routes from './routes/index.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { prisma, queryStats } from './db.js';
import { cacheStats, cacheSize } from './utils/cache.js';
import { onlineCount } from './socket/presence.js';
import { getIo } from './socket/realtime.js';

// app.js лише збирає застосунок і не запускає сервер — це дозволяє імпортувати його в тестах
const app = express();

// На хостингу (Render) запити проходять через проксі: IP клієнта береться з X-Forwarded-For.
// Без цього rate limiting рахував би всі запити як один IP проксі.
app.set('trust proxy', 1);

// Безпечні HTTP-заголовки
app.use(helmet());

// Дозволяємо запити лише з адреси фронтенду
app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
  })
);

// Обмеження частоти запитів до API з однієї IP-адреси
app.use(
  '/api/',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.RATE_LIMIT) || 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Забагато запитів з цієї IP-адреси, спробуйте пізніше' },
  })
);

app.use(express.json({ limit: '100kb' }));

// Журнал запитів: метод, шлях, статус і тривалість (у тестах вимкнено)
if (process.env.NODE_ENV !== 'test') {
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const line = `${new Date().toISOString()} ${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`;
      (res.statusCode >= 500 ? console.error : console.log)(line);
    });
    next();
  });
}

// Перевірка стану для хостингу та моніторингу: БД, сокети, кеш, пам'ять
app.get('/health', async (req, res) => {
  let database = 'ok';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = 'error';
  }

  const memory = process.memoryUsage();
  res.status(database === 'ok' ? 200 : 503).json({
    status: database === 'ok' ? 'ok' : 'degraded',
    uptime: Math.round(process.uptime()),
    database,
    websocket: { connections: getIo()?.engine.clientsCount ?? 0, onlineUsers: onlineCount() },
    cache: { ...cacheStats, keys: cacheSize() },
    queries: queryStats,
    memoryMb: { rss: Math.round(memory.rss / 1048576), heapUsed: Math.round(memory.heapUsed / 1048576) },
  });
});

// Головна сторінка: коротка інформація про API та посилання
app.get('/', (req, res) => {
  res.json({
    name: 'Blog API',
    version: '3.0.0',
    docs: '/api-docs',
    demo: '/demo',
    health: '/health',
    websocket: 'Socket.io на цій самій адресі, auth: { token: accessToken }',
  });
});
// Демо-клієнт WebSocket для ручної перевірки (кілька вкладок = кілька клієнтів)
app.use('/demo', express.static(fileURLToPath(new URL('../public', import.meta.url))));

// Документація API
app.get('/api-docs.json', (req, res) => res.json(swaggerSpecs));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpecs, { explorer: true }));

// API
app.use('/api', routes);

// Обробка помилок (підключається після маршрутів)
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
