const repo = require('../db/repo');
const { roomOf } = require('../rooms');
const { assert, checkText, checkId, checkOwner } = require('../validate');

module.exports = function registerCards(io, socket, handle) {

  handle('card:create', async ({ boardId, card }) => {
    checkId(boardId, 'boardId');
    assert(card && typeof card === 'object', 'Не передана карточка');
    checkId(card.id, 'card.id');
    checkText(card.text, 'текст карточки');
    assert(await repo.columnBelongsToBoard(card.columnId, boardId),
      'Колонка не принадлежит этой доске');

    const now = Date.now();
    const created = await repo.createCard(boardId, {
      id: card.id,
      columnId: card.columnId,
      text: card.text,
      color: card.color || null,
      ownerId: card.ownerId || null,
      createdAt: Number(card.createdAt) || now,
      modifiedAt: Number(card.modifiedAt) || now,
    });

    io.to(roomOf(boardId)).emit('cards:changed', {
      changes: [{ type: 'added', card: created }],
    });
    return created;
  });

  handle('card:update', async ({ boardId, cardId, fields, userId }) => {
    checkId(boardId, 'boardId');
    checkId(cardId, 'cardId');
    assert(fields && typeof fields === 'object', 'Нет полей для обновления');

    const existing = await repo.getCard(cardId);
    assert(existing, 'Карточка не найдена');
    assert(await repo.cardBelongsToBoard(cardId, boardId), 'Карточка не из этой доски');

    if (typeof fields.text === 'string') {
      checkText(fields.text, 'текст карточки');
      // Текст меняет только владелец. Перетаскивание (columnId) и цвет
      // разрешены всем — это общая работа над доской, так было и раньше.
      checkOwner(existing.ownerId, userId, null, 'редактировать');
    }
    if (fields.columnId) {
      assert(await repo.columnBelongsToBoard(fields.columnId, boardId),
        'Колонка не принадлежит этой доске');
    }

    const updated = await repo.updateCard(cardId, fields);
    io.to(roomOf(boardId)).emit('cards:changed', {
      changes: [{ type: 'modified', card: updated }],
    });
    return updated;
  });

  handle('card:delete', async ({ boardId, cardId, userId, adminToken }) => {
    checkId(boardId, 'boardId');
    checkId(cardId, 'cardId');
    const existing = await repo.getCard(cardId);
    if (!existing) return { cardId }; // уже удалена — это не ошибка
    assert(await repo.cardBelongsToBoard(cardId, boardId), 'Карточка не из этой доски');
    checkOwner(existing.ownerId, userId, adminToken, 'удалить');

    await repo.deleteCard(cardId);
    io.to(roomOf(boardId)).emit('cards:changed', {
      changes: [{ type: 'removed', cardId: cardId }],
    });
    return { cardId };
  });
};
