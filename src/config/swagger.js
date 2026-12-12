import swaggerJsdoc from 'swagger-jsdoc';

const errorExample = (message) => ({
  description: message,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' }, example: { error: message } } },
});

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Blog API',
      version: '3.0.0',
      description:
        'REST API блог-платформи (лабораторні роботи 1–3): аутентифікація JWT, ролі USER / MODERATOR / ADMIN, ' +
        'статті, категорії, теги, коментарі, файловий сервіс, пошук, фільтрація, пагінація, ' +
        'сповіщення та оновлення в реальному часі через Socket.io.\n\n' +
        '**WebSocket (Socket.io 4)** працює на тій самій адресі. Підключення: ' +
        '`io(URL, { auth: { token: accessToken } })`. Події сервера: `post:*`, `comment:*`, `category:*`, `tag:*`, ' +
        '`file:*`, `user:*`, `notification:new`, `presence:online/offline`, `auth:expired`. ' +
        'Події клієнта: `room:join`, `room:leave`, `events:sync`, `presence:list`, `notification:read`. ' +
        'Повний опис — у файлі `docs/websocket.md`, демо-клієнт — `/demo`.\n\n' +
        'Щоб викликати захищені маршрути: виконайте `POST /api/auth/login`, скопіюйте `tokens.accessToken` ' +
        'і вставте його у вікні **Authorize**.',
    },
    // Відносна адреса: документація працює і локально, і на хостингу
    servers: [{ url: '/', description: 'Поточний сервер' }],
    tags: [
      { name: 'Authentication', description: 'Реєстрація, вхід, токени, зміна пароля' },
      { name: 'Users', description: 'Користувачі та ролі' },
      { name: 'Posts', description: 'Статті: пошук, фільтрація, пагінація' },
      { name: 'Comments', description: 'Коментарі до статей' },
      { name: 'Categories', description: 'Категорії статей' },
      { name: 'Tags', description: 'Теги статей' },
      { name: 'Files', description: 'Завантаження та керування файлами' },
      { name: 'Notifications', description: 'Сповіщення з типами та пріоритетами' },
      { name: 'Stats', description: 'Статистика (raw SQL, кеш)' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
      parameters: {
        id: { in: 'path', name: 'id', required: true, schema: { type: 'integer', minimum: 1 } },
        page: { in: 'query', name: 'page', schema: { type: 'integer', default: 1, minimum: 1 } },
        limit: { in: 'query', name: 'limit', schema: { type: 'integer', default: 10, minimum: 1, maximum: 100 } },
        order: { in: 'query', name: 'order', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } },
        search: { in: 'query', name: 'search', schema: { type: 'string' }, description: 'Пошук без урахування регістру' },
      },
      responses: {
        BadRequest: errorExample('Помилка валідації'),
        Unauthorized: errorExample('Токен аутентифікації відсутній'),
        Forbidden: errorExample('Недостатньо прав для виконання цієї операції'),
        NotFound: errorExample('Запис не знайдено'),
        Conflict: errorExample('Запис із таким значенням уже існує'),
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            details: { type: 'array', items: { type: 'string' } },
          },
          example: { error: 'Помилка валідації', details: ['Поле "email" є обов\'язковим'] },
        },
        Meta: {
          type: 'object',
          properties: {
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 10 },
            total: { type: 'integer', example: 42 },
            totalPages: { type: 'integer', example: 5 },
            hasMore: { type: 'boolean', example: true },
          },
        },
        User: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            email: { type: 'string', example: 'ivan@example.com' },
            username: { type: 'string', example: 'ivan' },
            role: { type: 'string', enum: ['USER', 'MODERATOR', 'ADMIN'] },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        Tokens: {
          type: 'object',
          properties: {
            accessToken: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
            refreshToken: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
          },
        },
        AuthResponse: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            user: { $ref: '#/components/schemas/User' },
            tokens: { $ref: '#/components/schemas/Tokens' },
          },
        },
        Category: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Технології' },
            description: { type: 'string', nullable: true, example: 'Статті про IT' },
          },
        },
        Tag: {
          type: 'object',
          properties: { id: { type: 'integer', example: 1 }, name: { type: 'string', example: 'nodejs' } },
        },
        Post: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            title: { type: 'string', example: 'Вступ до Express.js' },
            content: { type: 'string', example: 'Текст статті...' },
            published: { type: 'boolean', example: true },
            authorId: { type: 'integer', example: 1 },
            categoryId: { type: 'integer', nullable: true, example: 1 },
            author: { type: 'object', properties: { id: { type: 'integer' }, username: { type: 'string' } } },
            category: { $ref: '#/components/schemas/Category' },
            tags: { type: 'array', items: { $ref: '#/components/schemas/Tag' } },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        PostInput: {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 3, maxLength: 200, example: 'Вступ до Express.js' },
            content: { type: 'string', example: 'Текст статті...' },
            published: { type: 'boolean', example: true },
            categoryId: { type: 'integer', example: 1 },
            tags: { type: 'array', items: { type: 'string' }, example: ['nodejs', 'express'] },
          },
        },
        Comment: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            content: { type: 'string', example: 'Дякую за статтю!' },
            postId: { type: 'integer', example: 1 },
            authorId: { type: 'integer', example: 2 },
            author: { type: 'object', properties: { id: { type: 'integer' }, username: { type: 'string' } } },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Notification: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 12 },
            userId: { type: 'integer', example: 3 },
            type: { type: 'string', enum: ['COMMENT', 'POST', 'MODERATION', 'ACCOUNT', 'SYSTEM'] },
            priority: { type: 'string', enum: ['LOW', 'NORMAL', 'HIGH'] },
            title: { type: 'string', example: 'Новий коментар' },
            message: { type: 'string', example: 'admin прокоментував(ла) вашу статтю «Вступ до Express.js»' },
            data: { type: 'object', nullable: true, example: { postId: 1, commentId: 7 } },
            readAt: { type: 'string', format: 'date-time', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        File: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            filename: { type: 'string', example: 'file-1765550000000-123456789.png' },
            originalName: { type: 'string', example: 'обкладинка.png' },
            mimetype: { type: 'string', example: 'image/png' },
            size: { type: 'integer', example: 48213 },
            uploadedBy: { type: 'integer', example: 1 },
            postId: { type: 'integer', nullable: true, example: 1 },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  },
  apis: ['./src/routes/*.js'],
};

export const swaggerSpecs = swaggerJsdoc(options);
