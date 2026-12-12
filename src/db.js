import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.ts';

// Prisma 7: клієнт створюється разом з адаптером драйвера PostgreSQL.
// max — розмір пулу з'єднань (на безкоштовних тарифах кількість з'єднань обмежена).
const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX) || 10,
});

const logQueries = process.env.PRISMA_LOG_QUERIES === 'true';
const slowQueryMs = Number(process.env.SLOW_QUERY_MS) || 200;

export const prisma = new PrismaClient({
  adapter,
  log: [{ emit: 'event', level: 'query' }],
});

// Журнал запитів: усі (PRISMA_LOG_QUERIES=true) або лише повільні (довші за SLOW_QUERY_MS)
export const queryStats = { total: 0, slow: 0 };

prisma.$on('query', (event) => {
  queryStats.total += 1;
  const duration = Number(event.duration);
  if (duration >= slowQueryMs) {
    queryStats.slow += 1;
    console.warn(`[slow query] ${duration} ms: ${event.query}`);
  } else if (logQueries) {
    console.log(`[query] ${duration} ms: ${event.query}`);
  }
});
