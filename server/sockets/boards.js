const repo = require('../db/repo');
const { roomOf } = require('../rooms');
const { assert, checkText, checkId, isAdmin } = require('../validate');

module.exports = function registerBoards(io, socket, handle) {

  handle('board:list', async ({ all }) => {
    return repo.listBoards(!!all);
  });

  handle('board:join', async ({ boardId }) => {
    checkId(boardId, 'boardId');
    const board = await repo.getBoard(boardId);
    assert(board, 'Доска не найдена');

    // Выходим из комнаты прошлой доски, чтобы не получать чужие события.
    socket.rooms.forEach(room => {
      if (room.indexOf('board:') === 0) socket.leave(room);
    });
    socket.join(roomOf(boardId));

    const cards = await repo.listCards(boardId);
    return { board, cards };
  });

  handle('board:leave', async ({ boardId }) => {
    if (boardId) socket.leave(roomOf(boardId));
    return { left: true };
  });

  handle('board:create', async ({ board }) => {
    assert(board && typeof board === 'object', 'Не передана доска');
    checkId(board.id, 'board.id');
    checkText(board.name, 'название доски', 200);
    assert(Array.isArray(board.cols), 'board.cols должен быть массивом');

    const created = await repo.createBoard({
      id: board.id,
      name: board.name.trim(),
      createdAt: Number(board.createdAt) || Date.now(),
      cols: board.cols.map(c => ({ id: c.id, label: String(c.label || ''), s: c.s })),
    });

    io.emit('board:changed', { board: created });
    return created;
  });

  handle('board:update', async ({ boardId, fields }) => {
    checkId(boardId, 'boardId');
    assert(fields && typeof fields === 'object', 'Нет полей для обновления');
    assert(await repo.getBoard(boardId), 'Доска не найдена');

    if (typeof fields.name === 'string') checkText(fields.name, 'название доски', 200);
    if (fields.cols) {
      assert(Array.isArray(fields.cols), 'cols должен быть массивом');
      assert(fields.cols.length <= 30, 'Слишком много колонок');
      fields.cols.forEach(c => checkId(c.id, 'col.id'));
    }

    const updated = await repo.updateBoard(boardId, fields);
    io.emit('board:changed', { board: updated });
    return updated;
  });

  handle('board:delete', async ({ boardId, adminToken }) => {
    checkId(boardId, 'boardId');
    assert(isAdmin(adminToken), 'Удалять доски может только админ');
    await repo.deleteBoard(boardId);
    io.emit('board:deleted', { boardId });
    return { boardId };
  });
};
