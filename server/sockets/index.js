const registerBoards = require('./boards');
const registerCards = require('./cards');
const registerComments = require('./comments');
const registerReactions = require('./reactions');
const registerTimer = require('./timer');
const registerBugs = require('./bugs');

// Простая защита от потока запросов: не больше 60 действий за 10 секунд
// с одного подключения. Обычному человеку столько не нащёлкать.
function makeRateLimiter() {
  let windowStart = Date.now();
  let count = 0;
  return function allow() {
    const now = Date.now();
    if (now - windowStart > 10000) { windowStart = now; count = 0; }
    count += 1;
    return count <= 60;
  };
}

module.exports = function registerSockets(io) {
  io.on('connection', async socket => {
    console.log('подключился клиент', socket.id);
    const allow = makeRateLimiter();

    // Обёртка вокруг каждого обработчика: ловит ошибки и всегда отвечает клиенту.
    function handle(event, fn) {
      socket.on(event, async (payload, ack) => {
        try {
          if (!allow()) throw new Error('Слишком много запросов, подождите немного');
          const data = await fn(payload || {});
          if (typeof ack === 'function') ack({ ok: true, data: data });
        } catch (err) {
          console.error('[' + event + ']', err.message);
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });
    }

    registerBoards(io, socket, handle);
    registerCards(io, socket, handle);
    registerComments(io, socket, handle);
    registerReactions(io, socket, handle);
    registerTimer(io, socket, handle);
    registerBugs(io, socket, handle);

    // Сразу отдаём общее состояние: таймер и баг-ноут.
    socket.emit('timer:state', await registerTimer.getTimer());
    socket.emit('bug:state', await registerBugs.getBug());

    socket.on('disconnect', () => console.log('отключился клиент', socket.id));
  });
};
