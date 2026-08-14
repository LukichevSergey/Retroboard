/**
 * Связь с сервером (раньше здесь был Firebase).
 * Имена функций сохранены специально: остальной код вызывает их как раньше.
 */

let socket = null;
let serverOk = false;

/** Админ-токен хранится в браузере. Задаётся один раз через консоль:
 *  localStorage.setItem('rb.adminToken', 'значение-из-настроек-сервера') */
function getAdminToken() {
  try { return localStorage.getItem('rb.adminToken') || ''; } catch (e) { return ''; }
}

/** Создаёт соединение и вешает обработчики сообщений от сервера. */
function initApi() {
  socket = io();

  socket.on('connect', () => {
    serverOk = true;
    setSyncBadge('ok', 'Подключено');
    // Если связь обрывалась и восстановилась — заново входим в комнату доски
    // и перезагружаем её, чтобы не пропустить изменения.
    if (state.activeBoardId) loadBoardCards(state.activeBoardId);
  });

  socket.on('disconnect', () => {
    serverOk = false;
    setSyncBadge('offline', 'Нет связи');
  });

  socket.on('connect_error', () => {
    serverOk = false;
    setSyncBadge('offline', 'Нет связи');
  });

  socket.on('board:changed', data => handleBoardChanged(data.board));
  socket.on('board:deleted', data => handleBoardDeleted(data.boardId));
  socket.on('cards:changed', data => handleCardsChanged(data.changes));
  socket.on('comments:changed', data => handleCommentsChanged(data.cardId, data.comments));
  socket.on('timer:state', data => handleTimerState(data));
  socket.on('bug:state', data => handleBugState(data));
}

/** Ждём соединения не дольше указанного времени (мс). */
function waitForConnect(timeoutMs) {
  return new Promise(resolve => {
    if (serverOk) { resolve(true); return; }
    const timer = setTimeout(() => resolve(false), timeoutMs);
    socket.once('connect', () => { clearTimeout(timer); resolve(true); });
  });
}

/** Отправить событие серверу и дождаться ответа. */
function emit(event, payload) {
  return new Promise((resolve, reject) => {
    if (!socket || !serverOk) { reject(new Error('Нет связи с сервером')); return; }
    socket.emit(event, payload || {}, response => {
      if (response && response.ok) resolve(response.data);
      else reject(new Error((response && response.error) || 'Ошибка сервера'));
    });
  });
}

// --- значок синхронизации в шапке ---

let _syncBadgeTimer = null;

function resetSyncBadge() {
  clearTimeout(_syncBadgeTimer);
  _syncBadgeTimer = setTimeout(() => {
    if (serverOk) setSyncBadge('ok', 'Подключено');
  }, 2000);
}

async function fbWithSyncBadge(asyncFn) {
  if (!serverOk) return;
  setSyncBadge('syncing', 'Сохранение…');
  try {
    const result = await asyncFn();
    setSyncBadge('ok', 'Сохранено');
    resetSyncBadge();
    return result;
  } catch (e) {
    console.error(e);
    setSyncBadge('offline', 'Ошибка');
    resetSyncBadge();
    showToast('Не сохранено: ' + e.message);
  }
}

// --- ЧТЕНИЕ ---

function apiListBoards(all) {
  return emit('board:list', { all: !!all });
}

function joinBoard(boardId) {
  return emit('board:join', { boardId: boardId });
}

function apiListComments(cardId) {
  return emit('comment:list', { cardId: cardId });
}

/** Карточки другой доски (нужно при копировании доски). */
async function apiListCards(boardId) {
  const result = await emit('board:join', { boardId: boardId });
  return result.cards;
}

// --- ЗАПИСЬ (имена как в старом firebase.js) ---

async function fbSave(board) {
  await fbWithSyncBadge(() => emit('board:create', { board: board }));
}

async function fbUpdateBoard(boardId, fields) {
  await fbWithSyncBadge(() => emit('board:update', { boardId: boardId, fields: fields }));
}

async function fbDel(boardId) {
  await fbWithSyncBadge(() => emit('board:delete', {
    boardId: boardId, adminToken: getAdminToken(),
  }));
}

async function fbSaveCard(boardId, card) {
  await fbWithSyncBadge(() => emit('card:create', { boardId: boardId, card: card }));
}

async function fbUpdateCard(boardId, cardId, fields) {
  await fbWithSyncBadge(() => emit('card:update', {
    boardId: boardId, cardId: cardId, fields: fields, userId: getClientId(),
  }));
}

async function fbDelCard(boardId, cardId) {
  await fbWithSyncBadge(() => emit('card:delete', {
    boardId: boardId, cardId: cardId, userId: getClientId(), adminToken: getAdminToken(),
  }));
}

async function fbSaveComment(boardId, cardId, comment) {
  await fbWithSyncBadge(() => emit('comment:create', {
    boardId: boardId, cardId: cardId, comment: comment,
  }));
}

async function fbUpdateComment(boardId, cardId, commentId, fields) {
  await fbWithSyncBadge(() => emit('comment:update', {
    boardId: boardId, cardId: cardId, commentId: commentId,
    fields: fields, userId: getClientId(),
  }));
}

async function fbDelComment(boardId, cardId, commentId) {
  await fbWithSyncBadge(() => emit('comment:delete', {
    boardId: boardId, cardId: cardId, commentId: commentId,
    userId: getClientId(), adminToken: getAdminToken(),
  }));
}

async function fbUpdateReaction(boardId, cardId, emoji, add, userId) {
  await fbWithSyncBadge(() => emit('reaction:toggle', {
    boardId: boardId, cardId: cardId, emoji: emoji, add: add, userId: userId,
  }));
}

/** Счётчик комментариев теперь считает сервер. Заглушка оставлена,
 *  чтобы не менять js/comments.js. */
async function fbUpdateCommentCount() {}

/** Выход из комнаты доски (вызывается при удалении активной доски). */
function unsubscribeBoardDoc() {
  if (socket && serverOk && state.activeBoardId) {
    socket.emit('board:leave', { boardId: state.activeBoardId });
  }
}

// --- ТАЙМЕР И БАГ-НОУТ ---

function apiStartTimer(durationSec) {
  return emit('timer:start', { durationSec: durationSec });
}

function apiStopTimer() {
  return emit('timer:stop', {});
}

function apiSaveBug(text) {
  return emit('bug:save', { text: text });
}
