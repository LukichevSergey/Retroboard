const repo = require('../db/repo');

async function getBug() {
  return (await repo.getGlobal('bugReport')) || { text: '', updatedAt: 0 };
}

module.exports = function registerBugs(io, socket, handle) {
  handle('bug:save', async ({ text }) => {
    const value = {
      text: String(text || '').slice(0, 20000),
      updatedAt: Date.now(),
    };
    await repo.setGlobal('bugReport', value);
    io.emit('bug:state', value);
    return value;
  });
};

module.exports.getBug = getBug;
