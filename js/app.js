function getTheme() {
  return localStorage.getItem('rb_theme') || 'light';
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('rb_theme', theme); } catch (e) {}
  if (typeof renderBoard === 'function') renderBoard();
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

let _renderBoardRaf = null;
function scheduleRenderBoard() {
  if (_renderBoardRaf) return;
  _renderBoardRaf = requestAnimationFrame(() => {
    _renderBoardRaf = null;
    renderBoard();
  });
}

/** Сервер сообщил, что доска создана или изменена. */
function handleBoardChanged(board) {
  if (!board || !board.id) return;
  state.boards[board.id] = board;
  if (state.activeBoardId === board.id) renderBoard();
  renderSidebar();
}

/** Сервер сообщил, что доска удалена. */
function handleBoardDeleted(boardId) {
  delete state.boards[boardId];
  delete state.boardCardsCache[boardId];
  if (state.activeBoardId === boardId) {
    state.activeBoardId = null;
    state.cards = {};
    state.comments = {};
    showEmpty();
  }
  renderSidebar();
}

async function loadBoards(all) {
  if (!serverOk) return;
  state.boardsLoading = true;
  renderSidebar();
  try {
    const list = await apiListBoards(all);
    state.boards = {};
    list.forEach(board => { state.boards[board.id] = board; });
    state.boardsLoadedAll = !!all || list.length < 5;
  } catch (error) {
    console.error('Не удалось загрузить доски:', error);
  }
  state.boardsLoading = false;
  renderSidebar();
}

function loadAllBoards() {
  if (!serverOk || state.boardsLoading) return;
  loadBoards(true);
}

/**
 * Сервер прислал список изменений карточек.
 * changes: [{type:'added'|'modified', card} | {type:'removed', cardId}]
 */
function handleCardsChanged(changes) {
  changes.forEach(change => {
    if (change.type === 'added' || change.type === 'modified') {
      state.cards[change.card.id] = change.card;
    } else if (change.type === 'removed') {
      delete state.cards[change.cardId];
    }
  });

  if (state.activeBoardId) {
    const board = state.boards[state.activeBoardId];
    if (board && board.cols) {
      const colIds = new Set(board.cols.map(c => c.id));
      const filtered = {};
      Object.keys(state.cards).forEach(id => {
        if (colIds.has(state.cards[id].columnId)) filtered[id] = state.cards[id];
      });
      state.boardCardsCache[state.activeBoardId] = filtered;
    } else {
      state.boardCardsCache[state.activeBoardId] = Object.assign({}, state.cards);
    }
  }
  scheduleRenderBoard();
}

/** Сервер прислал новый список комментариев карточки. */
function handleCommentsChanged(cardId, comments) {
  state.comments[cardId] = comments;
  saveCommentsCache(cardId);
  scheduleRenderBoard();
}

/** Открывает доску: входит в её "комнату" на сервере и забирает карточки. */
async function loadBoardCards(boardId) {
  state.comments = {};

  const inner = document.getElementById('boardInner');
  if (inner) inner.classList.add('board-loading');

  if (!serverOk) {
    // Нет связи — показываем то, что осталось в памяти.
    state.cards = Object.assign({}, state.boardCardsCache[boardId] || {});
    if (inner) inner.classList.remove('board-loading');
    renderBoard();
    return;
  }

  try {
    const result = await joinBoard(boardId);
    if (result.board) state.boards[boardId] = result.board;
    state.cards = {};
    result.cards.forEach(card => { state.cards[card.id] = card; });
    state.boardCardsCache[boardId] = Object.assign({}, state.cards);
  } catch (error) {
    console.error('Не удалось открыть доску:', error);
    state.cards = Object.assign({}, state.boardCardsCache[boardId] || {});
  }

  if (inner) inner.classList.remove('board-loading');
  renderBoard();
}

/**
 * Главная функция запуска (boot) приложения.
 * 1) Инициализирует Firebase.
 * 2) Загружает голоса пользователя из localStorage.
 * 3) Если Firebase доступен:
 *    - Загружает все доски из Firestore (one-time get).
 *    - Подписывается на обновления в реальном времени.
 *    - Подписывается на баг-репорт (если функция доступна).
 * 4) Если Firebase недоступен:
 *    - Загружает данные из localStorage.
 *    - Загружает баг-репорт локально.
 * 5) Скрывает loading screen, показывает основной интерфейс.
 * 6) Инициализирует таймер, состояние сайдбара, рендерит сайдбар.
 * 7) Выбирает самую новую доску (или первую попавшуюся).
 */
async function boot() {
  applyTheme(getTheme());
  if (isAdmin()) {
    const b = document.getElementById('adminBadge');
    if (b) b.style.display = '';
  }
  initApi();
  lsLoadUserReactions();
  // Соединение устанавливается не мгновенно — подождём, но не вечно.
  await waitForConnect(3000);
  if (serverOk) {
    await loadBoards(false);
  } else {
    lsLoad();
    if (typeof loadBugReportLocal === 'function') loadBugReportLocal();
  }

  document.getElementById('loadingScreen')?.classList.add('hidden');
  document.getElementById('appShell').style.display = '';
  initGlobalTimer();
  initSidebarState();
  renderSidebar();

  const firstBoard = Object.values(state.boards).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  if (firstBoard) selectBoard(firstBoard.id);
}

/**
 * Инициализирует глобальные обработчики событий интерфейса:
 * 1) Клик по оверлею (вне содержимого) — закрывает его.
 * 2) Ctrl/Cmd + Enter — добавляет карточку во все открытые формы.
 * 3) Escape — закрывает все оверлеи, палитру цветов, формы добавления.
 * 4) Enter в поле «Название доски» — подтверждает создание.
 * 5) Enter в поле «Название колонки» — подтверждает создание.
 */
function initializeShellEvents() {
  document.querySelectorAll('.overlay').forEach(overlay => {
    overlay.addEventListener('click', event => {
      if (event.target === overlay) overlay.classList.remove('open');
    });
  });

  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      const board = curBoard();
      if (!board) return;
      board.cols.forEach(col => {
        const form = document.getElementById('af-' + col.id);
        if (form?.classList.contains('open')) addCard(col.id);
      });
    }

    if (event.key === 'Escape') {
      document.querySelectorAll('.overlay.open').forEach(overlay => overlay.classList.remove('open'));
      closeColorPopup();
      closeEmojiPicker();
      const board = curBoard();
      if (!board) return;
      board.cols.forEach(col => closeAdd(col.id));
    }
  });

  document.getElementById('newBoardName')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') window.confirmNewBoard();
  });

  document.getElementById('newColName')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') window.confirmNewCol();
  });

  const canvas = document.getElementById('boardCanvas');
  if (canvas) {
    let isPanning = false, startX, startY, scrollLeft, scrollTop;
    canvas.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      if (e.target.closest('.card, .column, .add-wrap, .add-col-btn, .empty-board')) return;
      isPanning = true;
      startX = e.pageX - canvas.offsetLeft;
      startY = e.pageY - canvas.offsetTop;
      scrollLeft = canvas.scrollLeft;
      scrollTop = canvas.scrollTop;
      canvas.style.cursor = 'grabbing';
      canvas.style.userSelect = 'none';
    });
    canvas.addEventListener('mousemove', e => {
      if (!isPanning) return;
      e.preventDefault();
      canvas.scrollLeft = scrollLeft - (e.pageX - canvas.offsetLeft - startX);
      canvas.scrollTop = scrollTop - (e.pageY - canvas.offsetTop - startY);
    });
    document.addEventListener('mouseup', () => {
      if (isPanning) {
        isPanning = false;
        canvas.style.cursor = '';
        canvas.style.userSelect = '';
      }
    });
  }
}

/**
 * Инициализирует обработчики событий при загрузке страницы
 * и запускает boot(). Если boot() падает — скрывает loading screen
 * и показывает основной интерфейс (чтобы приложение не осталось в состоянии загрузки).
 */
initializeShellEvents();
boot().catch(error => {
  console.error('Boot failed:', error);
  document.getElementById('loadingScreen')?.classList.add('hidden');
  document.getElementById('appShell').style.display = '';
});
