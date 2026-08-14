const { db } = require('./connection');

// ============================================================
//  ПРЕОБРАЗОВАНИЕ строк базы -> объекты, которые ждёт фронтенд.
//  Форматы специально совпадают со старыми объектами Firestore.
// ============================================================

function rowToBoard(boardRow, columnRows) {
  return {
    id: boardRow.id,
    name: boardRow.name,
    createdAt: boardRow.created_at,
    cols: columnRows.map(c => ({ id: c.id, label: c.label, s: c.scheme })),
  };
}

function rowToCard(row, reactions, commentCount) {
  return {
    id: row.id,
    text: row.text,
    columnId: row.column_id,
    color: row.color,
    ownerId: row.owner_id,
    createdAt: row.created_at,
    modifiedAt: row.modified_at,
    commentCount: commentCount,
    reactions: reactions,
  };
}

function rowToComment(row) {
  return {
    id: row.id,
    text: row.text,
    ownerId: row.owner_id,
    createdAt: row.created_at,
    modifiedAt: row.modified_at,
  };
}

// ============================================================
//  ЗАРАНЕЕ ПОДГОТОВЛЕННЫЕ ЗАПРОСЫ (так быстрее и безопаснее)
// ============================================================

const S = {
  boardsAll:    db.prepare('SELECT * FROM boards ORDER BY created_at DESC'),
  boardsLimit:  db.prepare('SELECT * FROM boards ORDER BY created_at DESC LIMIT ?'),
  boardById:    db.prepare('SELECT * FROM boards WHERE id = ?'),
  colsOfBoard:  db.prepare('SELECT * FROM columns WHERE board_id = ? ORDER BY position'),
  colById:      db.prepare('SELECT * FROM columns WHERE id = ?'),

  insBoard:     db.prepare('INSERT INTO boards (id, name, created_at) VALUES (?, ?, ?)'),
  updBoardName: db.prepare('UPDATE boards SET name = ? WHERE id = ?'),
  delBoard:     db.prepare('DELETE FROM boards WHERE id = ?'),

  upsertCol:    db.prepare(`
    INSERT INTO columns (id, board_id, label, scheme, position)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      label = excluded.label, scheme = excluded.scheme, position = excluded.position
  `),
  delAllColsOfBoard: db.prepare('DELETE FROM columns WHERE board_id = ?'),

  cardsOfBoard: db.prepare('SELECT * FROM cards WHERE board_id = ? ORDER BY created_at'),
  cardById:     db.prepare('SELECT * FROM cards WHERE id = ?'),
  insCard:      db.prepare(`
    INSERT INTO cards (id, board_id, column_id, text, color, owner_id, created_at, modified_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `),
  delCard:      db.prepare('DELETE FROM cards WHERE id = ?'),

  reactionsOfBoard: db.prepare(`
    SELECT r.card_id, r.emoji, r.user_id
    FROM reactions r JOIN cards c ON c.id = r.card_id
    WHERE c.board_id = ?
  `),
  reactionsOfCard: db.prepare('SELECT emoji, user_id FROM reactions WHERE card_id = ?'),
  addReaction: db.prepare(`
    INSERT INTO reactions (card_id, emoji, user_id) VALUES (?, ?, ?)
    ON CONFLICT DO NOTHING
  `),
  removeReaction: db.prepare('DELETE FROM reactions WHERE card_id = ? AND emoji = ? AND user_id = ?'),

  commentCountsOfBoard: db.prepare(`
    SELECT cm.card_id AS card_id, COUNT(*) AS n
    FROM comments cm JOIN cards c ON c.id = cm.card_id
    WHERE c.board_id = ? GROUP BY cm.card_id
  `),
  commentCountOfCard: db.prepare('SELECT COUNT(*) AS n FROM comments WHERE card_id = ?'),
  commentsOfCard: db.prepare('SELECT * FROM comments WHERE card_id = ? ORDER BY created_at'),
  commentById:    db.prepare('SELECT * FROM comments WHERE id = ?'),
  insComment:     db.prepare(`
    INSERT INTO comments (id, card_id, text, owner_id, created_at, modified_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
  delComment:     db.prepare('DELETE FROM comments WHERE id = ?'),

  getGlobal: db.prepare('SELECT value FROM globals WHERE key = ?'),
  setGlobal: db.prepare(`
    INSERT INTO globals (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `),
};

// ============================================================
//  ДОСКИ
// ============================================================

async function listBoards(all) {
  const rows = all ? S.boardsAll.all() : S.boardsLimit.all(5);
  return rows.map(row => rowToBoard(row, S.colsOfBoard.all(row.id)));
}

async function getBoard(boardId) {
  const row = S.boardById.get(boardId);
  if (!row) return null;
  return rowToBoard(row, S.colsOfBoard.all(boardId));
}

// db.transaction — либо выполнится всё, либо ничего.
const txCreateBoard = db.transaction(board => {
  S.insBoard.run(board.id, board.name, board.createdAt);
  board.cols.forEach((col, index) => {
    S.upsertCol.run(col.id, board.id, col.label, Number(col.s) || 0, index);
  });
});

async function createBoard(board) {
  txCreateBoard(board);
  return getBoard(board.id);
}

const txUpdateBoard = db.transaction((boardId, fields) => {
  if (typeof fields.name === 'string') {
    S.updBoardName.run(fields.name, boardId);
  }
  if (Array.isArray(fields.cols)) {
    // Клиент всегда присылает ПОЛНЫЙ массив колонок.
    // Значит: обновляем присланные, удаляем те, которых в массиве нет.
    fields.cols.forEach((col, index) => {
      S.upsertCol.run(col.id, boardId, col.label, Number(col.s) || 0, index);
    });
    if (fields.cols.length === 0) {
      S.delAllColsOfBoard.run(boardId);
    } else {
      // Список id переменной длины, поэтому запрос собирается на месте.
      // Подставляются только "?", значения идут параметрами — инъекция невозможна.
      const marks = fields.cols.map(() => '?').join(',');
      db.prepare('DELETE FROM columns WHERE board_id = ? AND id NOT IN (' + marks + ')')
        .run(boardId, ...fields.cols.map(c => c.id));
    }
  }
});

async function updateBoard(boardId, fields) {
  txUpdateBoard(boardId, fields);
  return getBoard(boardId);
}

async function deleteBoard(boardId) {
  // Колонки, карточки, комментарии и реакции удалятся сами (ON DELETE CASCADE).
  S.delBoard.run(boardId);
}

// ============================================================
//  КАРТОЧКИ
// ============================================================

// Собираем реакции в старый формат: { "👍": { users: [...] } }
function groupReactions(rows) {
  const result = {};
  rows.forEach(r => {
    if (!result[r.emoji]) result[r.emoji] = { users: [] };
    result[r.emoji].users.push(r.user_id);
  });
  return result;
}

async function listCards(boardId) {
  const cardRows = S.cardsOfBoard.all(boardId);

  // Три запроса на всю доску вместо трёх запросов на каждую карточку.
  const reactionRows = S.reactionsOfBoard.all(boardId);
  const countRows = S.commentCountsOfBoard.all(boardId);

  const reactionsByCard = {};
  reactionRows.forEach(r => {
    if (!reactionsByCard[r.card_id]) reactionsByCard[r.card_id] = [];
    reactionsByCard[r.card_id].push(r);
  });

  const countByCard = {};
  countRows.forEach(r => { countByCard[r.card_id] = r.n; });

  return cardRows.map(row => rowToCard(
    row,
    groupReactions(reactionsByCard[row.id] || []),
    countByCard[row.id] || 0
  ));
}

async function getCard(cardId) {
  const row = S.cardById.get(cardId);
  if (!row) return null;
  const reactions = groupReactions(S.reactionsOfCard.all(cardId));
  const count = S.commentCountOfCard.get(cardId).n;
  return rowToCard(row, reactions, count);
}

async function createCard(boardId, card) {
  S.insCard.run(
    card.id, boardId, card.columnId, card.text,
    card.color || null, card.ownerId || null,
    card.createdAt, card.modifiedAt
  );
  return getCard(card.id);
}

// Какие поля карточки клиенту разрешено менять и как они называются в базе.
// Список закрытый: что не перечислено — молча игнорируется.
const CARD_FIELDS = {
  text: 'text',
  color: 'color',
  columnId: 'column_id',
  createdAt: 'created_at',
  modifiedAt: 'modified_at',
};

async function updateCard(cardId, fields) {
  const parts = [];
  const values = [];
  Object.keys(CARD_FIELDS).forEach(key => {
    if (Object.prototype.hasOwnProperty.call(fields, key)) {
      parts.push(CARD_FIELDS[key] + ' = ?');
      values.push(fields[key]);
    }
  });
  if (parts.length === 0) return getCard(cardId);
  // Имена столбцов берутся из нашего списка выше, не из данных клиента.
  db.prepare('UPDATE cards SET ' + parts.join(', ') + ' WHERE id = ?').run(...values, cardId);
  return getCard(cardId);
}

async function deleteCard(cardId) {
  S.delCard.run(cardId);
}

// Проверка: принадлежит ли колонка этой доске (чтобы карточку нельзя было
// закинуть в чужую доску, подделав запрос).
async function columnBelongsToBoard(columnId, boardId) {
  const col = S.colById.get(columnId);
  return !!col && col.board_id === boardId;
}

async function cardBelongsToBoard(cardId, boardId) {
  const card = S.cardById.get(cardId);
  return !!card && card.board_id === boardId;
}

// ============================================================
//  КОММЕНТАРИИ
// ============================================================

async function listComments(cardId) {
  return S.commentsOfCard.all(cardId).map(rowToComment);
}

async function getComment(commentId) {
  const row = S.commentById.get(commentId);
  return row ? rowToComment(row) : null;
}

async function createComment(cardId, comment) {
  S.insComment.run(
    comment.id, cardId, comment.text,
    comment.ownerId || null, comment.createdAt, comment.modifiedAt
  );
  return getComment(comment.id);
}

async function updateComment(commentId, fields) {
  const parts = [];
  const values = [];
  if (typeof fields.text === 'string') { parts.push('text = ?'); values.push(fields.text); }
  if (fields.modifiedAt) { parts.push('modified_at = ?'); values.push(fields.modifiedAt); }
  if (parts.length === 0) return getComment(commentId);
  db.prepare('UPDATE comments SET ' + parts.join(', ') + ' WHERE id = ?').run(...values, commentId);
  return getComment(commentId);
}

async function deleteComment(commentId) {
  S.delComment.run(commentId);
}

// ============================================================
//  РЕАКЦИИ
// ============================================================

async function toggleReaction(cardId, emoji, userId, add) {
  if (add) S.addReaction.run(cardId, emoji, userId);
  else S.removeReaction.run(cardId, emoji, userId);
}

// ============================================================
//  ГЛОБАЛЬНЫЕ ЗНАЧЕНИЯ (таймер, баг-ноут)
// ============================================================

async function getGlobal(key) {
  const row = S.getGlobal.get(key);
  if (!row) return null;
  try { return JSON.parse(row.value); } catch (e) { return null; }
}

async function setGlobal(key, value) {
  S.setGlobal.run(key, JSON.stringify(value));
  return value;
}

module.exports = {
  listBoards, getBoard, createBoard, updateBoard, deleteBoard,
  listCards, getCard, createCard, updateCard, deleteCard,
  columnBelongsToBoard, cardBelongsToBoard,
  listComments, getComment, createComment, updateComment, deleteComment,
  toggleReaction,
  getGlobal, setGlobal,
};
