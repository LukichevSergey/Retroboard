const repo = require('../db/repo');
const { roomOf } = require('../rooms');
const { assert, checkText, checkId, checkOwner } = require('../validate');

// После любого изменения комментариев отправляем:
//   1) полный список комментариев карточки,
//   2) саму карточку — у неё изменился commentCount.
async function broadcastComments(io, boardId, cardId) {
  const comments = await repo.listComments(cardId);
  io.to(roomOf(boardId)).emit('comments:changed', { cardId, comments });

  const card = await repo.getCard(cardId);
  if (card) {
    io.to(roomOf(boardId)).emit('cards:changed', {
      changes: [{ type: 'modified', card }],
    });
  }
  return comments;
}

module.exports = function registerComments(io, socket, handle) {

  handle('comment:list', async ({ cardId }) => {
    checkId(cardId, 'cardId');
    return repo.listComments(cardId);
  });

  handle('comment:create', async ({ boardId, cardId, comment }) => {
    checkId(boardId, 'boardId');
    checkId(cardId, 'cardId');
    assert(comment && typeof comment === 'object', 'Не передан комментарий');
    checkId(comment.id, 'comment.id');
    checkText(comment.text, 'текст комментария');
    assert(await repo.cardBelongsToBoard(cardId, boardId), 'Карточка не из этой доски');

    const now = Date.now();
    await repo.createComment(cardId, {
      id: comment.id,
      text: comment.text,
      ownerId: comment.ownerId || null,
      createdAt: Number(comment.createdAt) || now,
      modifiedAt: Number(comment.modifiedAt) || now,
    });

    return broadcastComments(io, boardId, cardId);
  });

  handle('comment:update', async ({ boardId, cardId, commentId, fields, userId }) => {
    checkId(commentId, 'commentId');
    const existing = await repo.getComment(commentId);
    assert(existing, 'Комментарий не найден');
    if (typeof fields.text === 'string') checkText(fields.text, 'текст комментария');
    checkOwner(existing.ownerId, userId, null, 'редактировать');

    await repo.updateComment(commentId, fields);
    return broadcastComments(io, boardId, cardId);
  });

  handle('comment:delete', async ({ boardId, cardId, commentId, userId, adminToken }) => {
    checkId(commentId, 'commentId');
    const existing = await repo.getComment(commentId);
    if (!existing) return [];
    checkOwner(existing.ownerId, userId, adminToken, 'удалить');

    await repo.deleteComment(commentId);
    return broadcastComments(io, boardId, cardId);
  });
};
