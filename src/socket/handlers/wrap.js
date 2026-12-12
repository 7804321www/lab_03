// Обгортка обробника події: перехоплює помилки, відповідає через acknowledgement
// і надсилає клієнту подію 'app:error', щоб помилка не «зникала» мовчки.
export function on(socket, event, handler) {
  socket.on(event, async (...args) => {
    const ack = typeof args.at(-1) === 'function' ? args.pop() : null;
    try {
      const result = await handler(...args);
      ack?.({ ok: true, ...result });
    } catch (error) {
      const message = error.status && error.status < 500 ? error.message : 'Внутрішня помилка сервера';
      if (!error.status || error.status >= 500) console.error(`[socket] ${event}:`, error);
      ack?.({ ok: false, error: message });
      socket.emit('app:error', { event, error: message });
    }
  });
}
