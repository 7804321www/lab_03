// Доменні події: що розсилається в реальному часі та які сповіщення створюються
// при змінах даних. Контролери викликають ці функції після успішної операції з БД.
import { prisma } from '../db.js';
import { publishSafe } from '../socket/realtime.js';
import { ROOMS, postRooms } from '../socket/rooms.js';
import { notifySafe } from './notification.service.js';
import { invalidate } from '../utils/cache.js';

const shortPost = (post) => ({ id: post.id, title: post.title });

// Зміна статей і коментарів впливає на лічильники в категоріях, тегах і статистиці
const invalidateContent = () => {
  invalidate('stats');
  invalidate('categories:');
  invalidate('tags:');
};

// ---------- Статті ----------

// Нову опубліковану статтю отримують усі; сповіщення (LOW) — усі інші користувачі одним batch
async function announcePost(post, actor) {
  const recipients = await prisma.user.findMany({ where: { id: { not: actor.id } }, select: { id: true } });
  await notifySafe(
    recipients.map((u) => u.id),
    {
      type: 'POST',
      priority: 'LOW',
      title: 'Нова публікація',
      message: `${actor.username} опублікував(ла) статтю «${post.title}»`,
      data: { postId: post.id },
    }
  );
}

export async function postCreated(post, actor) {
  invalidateContent();
  await publishSafe(postRooms(post), 'post:created', post);
  if (post.published) await announcePost(post, actor);
}

export async function postUpdated(before, post, actor) {
  invalidateContent();
  await publishSafe(postRooms(post), 'post:updated', post);

  // Статтю зняли з публікації: прибрати її зі стрічок усіх, хто її бачив
  if (before.published && !post.published) {
    await publishSafe(ROOMS.all, 'post:unpublished', { id: post.id });
  }
  if (!before.published && post.published) await announcePost(post, actor);

  if (actor.id !== post.authorId) {
    await notifySafe(post.authorId, {
      type: 'MODERATION',
      priority: 'HIGH',
      title: 'Вашу статтю змінено',
      message: `${actor.username} (${actor.role}) змінив(ла) вашу статтю «${post.title}»`,
      data: { postId: post.id },
    });
  }
}

export async function postDeleted(post, actor) {
  invalidateContent();
  await publishSafe(postRooms(post), 'post:deleted', shortPost(post));
  if (actor.id !== post.authorId) {
    await notifySafe(post.authorId, {
      type: 'MODERATION',
      priority: 'HIGH',
      title: 'Вашу статтю видалено',
      message: `${actor.username} (${actor.role}) видалив(ла) вашу статтю «${post.title}»`,
      data: { postId: post.id },
    });
  }
}

// ---------- Коментарі ----------

export async function commentCreated(comment, post, actor) {
  invalidate('stats');
  await publishSafe(ROOMS.post(comment.postId), 'comment:created', comment);
  if (actor.id !== post.authorId) {
    await notifySafe(post.authorId, {
      type: 'COMMENT',
      priority: 'NORMAL',
      title: 'Новий коментар',
      message: `${actor.username} прокоментував(ла) вашу статтю «${post.title}»`,
      data: { postId: post.id, commentId: comment.id },
    });
  }
}

export const commentUpdated = (comment) =>
  publishSafe(ROOMS.post(comment.postId), 'comment:updated', comment);

export async function commentDeleted(comment, actor) {
  invalidate('stats');
  await publishSafe(ROOMS.post(comment.postId), 'comment:deleted', { id: comment.id, postId: comment.postId });
  if (actor.id !== comment.authorId) {
    await notifySafe(comment.authorId, {
      type: 'MODERATION',
      priority: 'HIGH',
      title: 'Ваш коментар видалено',
      message: `${actor.username} (${actor.role}) видалив(ла) ваш коментар`,
      data: { postId: comment.postId, commentId: comment.id },
    });
  }
}

// ---------- Категорії та теги (бачать усі) ----------

export function catalogChanged(entity, action, data) {
  invalidate(`${entity}:`);
  invalidate('stats');
  const name = entity === 'categories' ? 'category' : 'tag';
  return publishSafe(ROOMS.all, `${name}:${action}`, data);
}

// ---------- Користувачі (бачать адміністратори) ----------

export const userChanged = (action, user) => publishSafe(ROOMS.admin, `user:${action}`, user);

export async function roleChanged(user, actor) {
  await notifySafe(user.id, {
    type: 'ACCOUNT',
    priority: 'HIGH',
    title: 'Вашу роль змінено',
    message: `${actor.username} змінив(ла) вашу роль на ${user.role}. Нові права діють одразу.`,
    data: { role: user.role },
  });
}

export const passwordChanged = (userId) =>
  notifySafe(userId, {
    type: 'ACCOUNT',
    priority: 'HIGH',
    title: 'Пароль змінено',
    message: 'Пароль вашого облікового запису змінено, усі інші сесії завершено. Якщо це були не ви — зверніться до адміністратора.',
  });

// ---------- Файли (власник і читачі статті) ----------

export function fileChanged(action, file) {
  const rooms = [ROOMS.user(file.uploadedBy)];
  if (file.postId) rooms.push(ROOMS.post(file.postId));
  const { path: _path, ...data } = file;
  return publishSafe(rooms, `file:${action}`, data);
}
