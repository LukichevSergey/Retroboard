/**
 * Вычисляет оставшееся время таймера на основе данных из Firebase.
 * Если таймер не запущен (running === false) или нет данных —
 * возвращает durationSec (номинальную длительность).
 * Если таймер запущен — вычисляет разницу между текущим временем
 * и стартовым временем, вычитает из общей длительности.
 * @param {Object} data — данные документа таймера из Firestore
 *   (running, durationSec, startTimestamp)
 * @returns {number} — оставшееся время в секундах (не меньше 0)
 */
function computeRemainingSeconds(data) {
  if (!data || !data.running) return data?.durationSec || 300;
  if (!data.startTimestamp) return data.durationSec;
  const now = Date.now();
  const startTime = data.startTimestamp;
  const elapsed = (now - startTime) / 1000;
  const remaining = data.durationSec - elapsed;
  return remaining > 0 ? remaining : 0;
}

/**
 * Обновляет отображение таймера на странице.
 * Форматирует время в MM:SS и обновляет текст #timerDisplay.
 * Меняет CSS-класс таймер-пилюли (#timerPill):
 *   - 'expired' — время вышло (<=0 и таймер запущен),
 *   - 'running' — таймер запущен и идёт,
 *   - по умолчанию — таймер остановлен.
 * @param {number} seconds — оставшееся время в секундах
 */
function updateGlobalTimerUI(seconds) {
  const rounded = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = String(rounded % 60).padStart(2, '0');
  const display = document.getElementById('timerDisplay');
  if (display) display.textContent = `${mins}:${secs}`;
  const pill = document.getElementById('timerPill');
  if (!pill) return;
  if (rounded <= 0 && state.timerRunning) {
    pill.className = 'timer-pill expired';
  } else if (state.timerRunning) {
    pill.className = 'timer-pill running';
  } else {
    pill.className = 'timer-pill';
  }
}

/**
 * Сервер прислал состояние таймера. Логика та же, что была раньше:
 * тикаем локально, а точку отсчёта берём с сервера.
 */
function handleTimerState(data) {
  if (!data || !data.running) {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    state.timerRunning = false;
    state.localTimerSeconds = (data && data.durationSec) || 300;
    updateGlobalTimerUI(state.localTimerSeconds);
    return;
  }

  const remaining = computeRemainingSeconds(data);
  state.localTimerSeconds = remaining;
  updateGlobalTimerUI(state.localTimerSeconds);

  if (remaining <= 0) {
    if (state.timerRunning) stopGlobalTimer();
    return;
  }

  if (!state.timerRunning) {
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerRunning = true;
    state.timerInterval = setInterval(() => {
      if (!state.timerRunning) return;
      if (state.localTimerSeconds > 0) {
        state.localTimerSeconds = Math.max(0, state.localTimerSeconds - 1);
        updateGlobalTimerUI(state.localTimerSeconds);
        if (state.localTimerSeconds <= 0) stopGlobalTimer();
      }
    }, 1000);
  }
}

async function startGlobalTimer(durationSec) {
  if (!serverOk) {
    showToast('Нет связи с сервером, таймер не запущен');
    return;
  }
  try {
    await apiStartTimer(durationSec);
    showToast('Таймер запущен на ' + Math.floor(durationSec / 60) + ' мин');
  } catch (e) {
    showToast('Не удалось запустить таймер');
  }
}

async function stopGlobalTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
  state.timerRunning = false;
  if (!serverOk) return;
  try {
    await apiStopTimer();
    showToast('Таймер остановлен');
  } catch (e) {
    showToast('Не удалось остановить таймер');
  }
}

/**
 * Открывает модальное окно настройки таймера.
 * Устанавливает значение input'а (в минутах) равным текущему времени,
 * меняет текст кнопки на «Остановить» если таймер запущен, иначе «Запустить».
 * Показывает оверлей #timerOverlay.
 */
function openTimerModal() {
  const minutes = Math.max(1, Math.ceil(state.localTimerSeconds / 60));
  const input = document.getElementById('timerMinInput');
  if (input) input.value = minutes;
  const actionBtn = document.getElementById('timerActionBtn');
  if (actionBtn) actionBtn.textContent = state.timerRunning ? 'Остановить' : 'Запустить';
  document.getElementById('timerOverlay').classList.add('open');
}

/**
 * Обрабатывает нажатие кнопки «Запустить» / «Остановить» в модальном окне таймера.
 * Если таймер запущен — останавливает его, иначе — запускает на указанное количество минут.
 * Закрывает модальное окно после действия.
 */
function handleTimerAction() {
  const minutes = parseInt(document.getElementById('timerMinInput').value) || 5;
  const seconds = minutes * 60;
  if (state.timerRunning) {
    stopGlobalTimer();
  } else {
    startGlobalTimer(seconds);
  }
  closeOverlay('timerOverlay');
}

function initGlobalTimer() {
  // Состояние таймера сервер присылает сам сразу после подключения.
  // Здесь только показываем значение по умолчанию, пока оно не пришло.
  if (!serverOk) {
    state.localTimerSeconds = 300;
    state.timerRunning = false;
    updateGlobalTimerUI(state.localTimerSeconds);
  }
}

/**
 * Экспорт функций таймера в глобальную область window,
 * чтобы они были доступны из HTML-атрибутов (onclick).
 */
window.openTimerModal = openTimerModal;
window.handleTimerAction = handleTimerAction;
