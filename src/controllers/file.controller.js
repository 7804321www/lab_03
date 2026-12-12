import fs from 'node:fs/promises';
import path from 'node:path';
import * as File from '../models/file.model.js';
import * as Post from '../models/post.model.js';
import { AppError, notFound } from '../utils/errors.js';
import { getPagination, buildMeta, getSorting, parseIdParam } from '../utils/pagination.js';
import { ensureOwnerOrRole, STAFF_ROLES } from '../middleware/authorize.js';
import * as events from '../services/domain-events.js';

// Видалення файлу з диска без падіння, якщо його вже немає
const removeFromDisk = (filePath) => fs.unlink(filePath).catch(() => {});

// Метадані з об'єкта Multer
const fileData = (file) => ({
  filename: file.filename,
  originalName: Buffer.from(file.originalname, 'latin1').toString('utf8'), // кирилиця в назві
  mimetype: file.mimetype,
  size: file.size,
  path: file.path,
});

// Необов'язкове поле postId: файл можна прикріпити лише до власної статті (або будь-якої для staff)
async function resolvePostId(rawPostId, user) {
  if (rawPostId === undefined || rawPostId === '') return undefined;
  const postId = parseIdParam(rawPostId, 'postId');
  const post = await Post.findById(postId);
  if (!post) throw notFound('Статтю');
  ensureOwnerOrRole(user, post.authorId, STAFF_ROLES, 'Можна прикріплювати файли лише до власних статей');
  return postId;
}

// Якщо після збереження на диск щось пішло не так — не залишаємо «осиротілий» файл
async function withCleanup(file, action) {
  try {
    return await action();
  } catch (error) {
    await removeFromDisk(file.path);
    throw error;
  }
}

// POST /api/files/upload (multipart/form-data: file, postId?)
export async function uploadFile(req, res) {
  if (!req.file) throw new AppError(400, 'Файл не надано (поле "file")');

  const file = await withCleanup(req.file, async () => {
    const postId = await resolvePostId(req.body?.postId, req.user);
    return File.create({ ...fileData(req.file), uploadedBy: req.user.id, ...(postId ? { postId } : {}) });
  });

  await events.fileChanged('uploaded', file);
  res.status(201).json({ message: 'Файл успішно завантажено', file });
}

// GET /api/files?type=image&postId=1&search=звіт&sortBy=size&order=desc&page=1&limit=10
// Звичайний користувач бачить лише свої файли, адміністратор — усі (можна фільтрувати за uploadedBy)
export async function getFiles(req, res) {
  const pagination = getPagination(req.query);
  const { type, postId, search, uploadedBy } = req.query;

  const where = {};
  if (req.user.role !== 'ADMIN') where.uploadedBy = req.user.id;
  else if (uploadedBy !== undefined) where.uploadedBy = parseIdParam(uploadedBy, 'uploadedBy');

  if (type === 'image') where.mimetype = { startsWith: 'image/' };
  else if (type === 'pdf') where.mimetype = 'application/pdf';
  if (postId !== undefined) where.postId = parseIdParam(postId, 'postId');
  if (search) where.originalName = { contains: search, mode: 'insensitive' };

  const [files, total] = await File.findAll({
    where,
    orderBy: getSorting(req.query, ['createdAt', 'size', 'originalName']),
    skip: pagination.skip,
    take: pagination.take,
  });
  res.json({ data: files, meta: buildMeta(pagination, total) });
}

// GET /api/files/:id/info — метадані файлу
export async function getFileInfo(req, res) {
  const file = await File.findById(req.params.id);
  if (!file) throw notFound('Файл');
  res.json(file);
}

// GET /api/files/:id — вміст файлу (публічне посилання, напр. для зображень у статтях)
export async function getFile(req, res) {
  const file = await File.findById(req.params.id);
  if (!file) throw notFound('Файл');

  const absolutePath = path.resolve(file.path);
  try {
    await fs.access(absolutePath);
  } catch {
    throw notFound('Файл на диску');
  }

  res.type(file.mimetype);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
  res.sendFile(absolutePath);
}

// PUT /api/files/:id — заміна вмісту файлу та/або зміна статті, до якої він прикріплений
export async function updateFile(req, res) {
  const existing = await File.findById(req.params.id);

  // Чужий файл може оновлювати лише адміністратор
  const denied = !existing ? notFound('Файл')
    : existing.uploadedBy !== req.user.id && req.user.role !== 'ADMIN'
      ? new AppError(403, 'Ви не маєте прав для зміни цього файлу')
      : null;
  if (denied) {
    if (req.file) await removeFromDisk(req.file.path);
    throw denied;
  }

  const run = async () => {
    const data = {};
    const postId = await resolvePostId(req.body?.postId, req.user);
    if (postId) data.postId = postId;
    if (req.file) Object.assign(data, fileData(req.file));
    if (!Object.keys(data).length) {
      throw new AppError(400, 'Передайте новий файл (поле "file") або postId');
    }
    return File.update(existing.id, data);
  };

  const file = req.file ? await withCleanup(req.file, run) : await run();

  // Старий файл видаляємо з диска лише після успішного оновлення запису
  if (req.file) await removeFromDisk(existing.path);

  await events.fileChanged('updated', file);
  res.json({ message: 'Файл успішно оновлено', file });
}

// DELETE /api/files/:id — власник або адміністратор
export async function deleteFile(req, res) {
  const file = await File.findById(req.params.id);
  if (!file) throw notFound('Файл');
  ensureOwnerOrRole(req.user, file.uploadedBy, ['ADMIN'], 'Ви не маєте прав для видалення цього файлу');

  await File.remove(file.id);
  await removeFromDisk(file.path);

  await events.fileChanged('deleted', file);
  res.json({ message: 'Файл успішно видалено' });
}
