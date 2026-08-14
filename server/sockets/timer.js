const repo = require('../db/repo');

const DEFAULT_TIMER = { running: false, durationSec: 300, startTimestamp: 0, updatedAt: 0 };

async function getTimer() {
  return (await repo.getGlobal('timer')) || DEFAULT_TIMER;
}

module.exports = function registerTimer(io, socket, handle) {

  handle('timer:start', async ({ durationSec }) => {
    // Ограничиваем: от 1 секунды до 24 часов.
    let seconds = Number(durationSec) || 300;
    if (seconds < 1) seconds = 1;
    if (seconds > 24 * 60 * 60) seconds = 24 * 60 * 60;

    const now = Date.now(); // время сервера — замена serverTimestamp()
    const value = { running: true, durationSec: seconds, startTimestamp: now, updatedAt: now };
    await repo.setGlobal('timer', value);
    io.emit('timer:state', value);
    return value;
  });

  handle('timer:stop', async () => {
    const prev = await getTimer();
    const value = Object.assign({}, prev, { running: false, updatedAt: Date.now() });
    await repo.setGlobal('timer', value);
    io.emit('timer:state', value);
    return value;
  });
};

module.exports.getTimer = getTimer;
