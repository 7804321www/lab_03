// Назви кімнат Socket.io (логіка блог-платформи)
export const ROOMS = {
  all: 'all', // усі підключені користувачі: публічні статті, категорії, теги, онлайн-статус
  staff: 'staff', // модератори й адміністратори: чернетки, модерація
  admin: 'admin', // лише адміністратори: зміни користувачів
  user: (id) => `user:${id}`, // особиста кімната: сповіщення, власні файли й чернетки
  post: (id) => `post:${id}`, // читачі конкретної статті: нові коментарі, зміни статті
};

// Кімнати, до яких сокет приєднується автоматично
export function defaultRooms(user) {
  const rooms = [ROOMS.all, ROOMS.user(user.id)];
  if (user.role === 'ADMIN' || user.role === 'MODERATOR') rooms.push(ROOMS.staff);
  if (user.role === 'ADMIN') rooms.push(ROOMS.admin);
  return rooms;
}

// Кімнати статті: опубліковану бачать усі, чернетку — автор і модератори
export function postRooms(post) {
  const rooms = [ROOMS.post(post.id)];
  if (post.published) rooms.push(ROOMS.all);
  else rooms.push(ROOMS.staff, ROOMS.user(post.authorId));
  return rooms;
}
