// Демо-клієнт Socket.io: вхід через REST, підключення з JWT, кімнати,
// сповіщення, онлайн-статус і відновлення пропущених подій після перепідключення.
const $ = (id) => document.getElementById(id);
const state = { accessToken: null, refreshToken: null, lastSeq: 0, joined: new Set(), socket: null, firstConnect: true };

function log(text, cls = '') {
  const li = document.createElement('li');
  li.className = cls;
  li.textContent = `${new Date().toLocaleTimeString()}  ${text}`;
  $('log').prepend(li);
}

function setStatus(text, on) {
  $('status').textContent = text;
  $('status').className = `badge ${on ? 'on' : 'off'}`;
}

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(state.accessToken ? { Authorization: `Bearer ${state.accessToken}` } : {}),
    },
  });
  const body = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(body?.error || res.statusText);
  return body;
}

// Оновлення пари токенів через refresh токен (лабораторна 2)
async function refreshTokens() {
  const { tokens } = await api('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: state.refreshToken }),
  });
  Object.assign(state, tokens);
  log('🔑 токени оновлено через /api/auth/refresh');
}

// ---------- Сповіщення ----------
function renderNotification(n, prepend = true) {
  const li = document.createElement('li');
  li.className = `prio-${n.priority}${n.readAt ? ' read' : ''}`;
  li.dataset.id = n.id;
  li.innerHTML = `<b></b> <small></small><br><span></span>`;
  li.querySelector('b').textContent = n.title;
  li.querySelector('small').textContent = `${n.type} · ${n.priority}`;
  li.querySelector('span').textContent = n.message;
  if (!n.readAt) {
    const btn = document.createElement('button');
    btn.textContent = 'прочитано';
    btn.onclick = () =>
      state.socket.emit('notification:read', n.id, (res) => {
        if (res.ok) { li.classList.add('read'); btn.remove(); updateUnread(); }
      });
    li.prepend(btn);
  }
  prepend ? $('notifications').prepend(li) : $('notifications').append(li);
}

function updateUnread() {
  state.socket?.emit('notification:unread-count', (res) => res.ok && ($('unread').textContent = res.count));
}

async function loadNotifications() {
  const { data } = await api('/notifications?limit=20');
  $('notifications').innerHTML = '';
  data.forEach((n) => renderNotification(n, false));
  updateUnread();
}

// ---------- Онлайн ----------
function renderOnline(users) {
  $('online').innerHTML = '';
  users.forEach((u) => {
    const li = document.createElement('li');
    li.dataset.id = u.id;
    li.textContent = `🟢 ${u.username}`;
    $('online').append(li);
  });
  $('online-count').textContent = users.length;
}

// ---------- Обробка подій ----------
function handleEvent(type, envelope, fromSync = false) {
  if (envelope?.seq) state.lastSeq = Math.max(state.lastSeq, envelope.seq);
  $('seq').textContent = state.lastSeq;
  const data = envelope?.data ?? envelope;
  const label = data?.title || data?.name || data?.username || data?.content || (data?.id ? `id=${data.id}` : '');
  log(`${fromSync ? '↺ ' : ''}${type}${envelope?.seq ? ` #${envelope.seq}` : ''}  ${label ?? ''}`, fromSync ? 'sync' : '');

  if (type === 'notification:new') { renderNotification(data); updateUnread(); }
  if (type === 'presence:online' || type === 'presence:offline') {
    state.socket.emit('presence:list', (res) => res.ok && renderOnline(res.users));
  }
}

function connect() {
  state.socket?.close();
  const socket = io({
    // auth як функція: при кожному (пере)підключенні береться актуальний токен
    auth: (cb) => cb({ token: state.accessToken }),
  });
  state.socket = socket;

  socket.on('connect', () => {
    setStatus(`підключено · ${socket.id}`, true);
    if (state.firstConnect) {
      state.firstConnect = false;
      return;
    }
    // Перепідключення: повертаємося в кімнати і забираємо пропущені події
    socket.emit('events:sync', { lastSeq: state.lastSeq, rooms: [...state.joined] }, (res) => {
      if (!res.ok) return log(`events:sync помилка: ${res.error}`, 'err');
      log(`events:sync: пропущено подій — ${res.events.length}${res.reset ? ' (журнал застарів, перезавантажте дані)' : ''}`, 'sync');
      res.events.forEach((e) => handleEvent(e.type, e, true));
      $('rooms').textContent = res.rooms.join(', ');
    });
  });

  socket.on('session', (s) => {
    if (!state.lastSeq) state.lastSeq = s.lastSeq;
    $('seq').textContent = state.lastSeq;
    $('rooms').textContent = s.rooms.join(', ');
    socket.emit('presence:list', (res) => res.ok && renderOnline(res.users));
  });

  socket.on('connect_error', async (err) => {
    setStatus(`помилка: ${err.message}`, false);
    log(`connect_error: ${err.message}`, 'err');
    if (err.message === 'token_expired') {
      await refreshTokens();
      socket.connect();
    }
  });

  socket.on('auth:expired', async () => {
    log('auth:expired — оновлюю токен і перепідключаюсь', 'err');
    await refreshTokens();
    socket.connect();
  });

  socket.on('disconnect', (reason) => {
    setStatus(`відключено (${reason})`, false);
    log(`disconnect: ${reason}`, 'err');
  });

  socket.on('app:error', (e) => log(`app:error [${e.event}]: ${e.error}`, 'err'));

  // Усі доменні події: post:*, comment:*, category:*, tag:*, file:*, user:*, notification:new, presence:*
  socket.onAny((type, payload) => {
    if (['session', 'app:error', 'auth:expired'].includes(type)) return;
    handleEvent(type, payload);
  });
}

// ---------- Інтерфейс ----------
const fillPreset = () => {
  const [email, password] = $('preset').value.split('|');
  $('email').value = email;
  $('password').value = password;
};
$('preset').onchange = fillPreset;
fillPreset();

$('login-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    state.accessToken = null;
    const { user, tokens } = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: $('email').value, password: $('password').value }),
    });
    Object.assign(state, tokens, { lastSeq: 0, firstConnect: true });
    state.joined.clear();
    $('whoami').textContent = `Ви: ${user.username} (${user.role})`;
    log(`вхід: ${user.username}`);
    connect();
    await loadNotifications();
  } catch (err) {
    log(`вхід не вдався: ${err.message}`, 'err');
  }
};

$('room-form').onsubmit = (e) => {
  e.preventDefault();
  const room = $('room').value.trim();
  state.socket?.emit('room:join', room, (res) => {
    if (!res.ok) return log(`room:join ${room}: ${res.error}`, 'err');
    state.joined.add(room);
    log(`room:join ${room} ✔`);
    state.socket.emit('room:list', (r) => r.ok && ($('rooms').textContent = r.rooms.join(', ')));
  });
};

$('leave').onclick = () => {
  const room = $('room').value.trim();
  state.socket?.emit('room:leave', room, (res) => {
    if (!res.ok) return log(`room:leave ${room}: ${res.error}`, 'err');
    state.joined.delete(room);
    log(`room:leave ${room} ✔`);
    state.socket.emit('room:list', (r) => r.ok && ($('rooms').textContent = r.rooms.join(', ')));
  });
};

$('drop').onclick = () => state.socket?.disconnect();
$('reconnect').onclick = () => state.socket?.connect();
