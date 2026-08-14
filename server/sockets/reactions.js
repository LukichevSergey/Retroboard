const repo = require('../db/repo');
const { roomOf } = require('../rooms');
const { assert, checkId } = require('../validate');

module.exports = function registerReactions(io, socket, handle) {

  handle('reaction:toggle', async ({ boardId, cardId, emoji, add, userId }) => {
    checkId(boardId, 'boardId');
    checkId(cardId, 'cardId');
    checkId(userId, 'userId');
    assert(typeof emoji === 'string' && emoji.length > 0 && emoji.length <= 16,
      'Некорректная реакция');
    assert(await repo.cardBelongsToBoard(cardId, boardId), 'Карточка не из этой доски');

    await repo.toggleReaction(cardId, emoji, userId, !!add);

    const card = await repo.getCard(cardId);
    io.to(roomOf(boardId)).emit('cards:changed', {
      changes: [{ type: 'modified', card }],
    });
    return card;
  });
};
