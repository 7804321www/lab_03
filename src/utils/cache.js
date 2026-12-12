// Простий кеш у пам'яті процесу з часом життя (TTL) для даних, що рідко змінюються.
// Для кількох екземплярів сервера його замінюють на Redis (рівень 3).
const store = new Map();
export const cacheStats = { hits: 0, misses: 0 };

// Повертає значення з кешу або обчислює його функцією loader і зберігає на ttlMs
export async function cached(key, ttlMs, loader) {
  const entry = store.get(key);
  if (entry && entry.expiresAt > Date.now()) {
    cacheStats.hits += 1;
    return { value: entry.value, hit: true };
  }
  cacheStats.misses += 1;
  const value = await loader();
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  return { value, hit: false };
}

// Інвалідація: видаляє всі ключі з указаним префіксом (напр. 'categories:')
export function invalidate(prefix) {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export const cacheSize = () => store.size;
