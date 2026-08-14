/** Сервер прислал текст баг-ноута. */
function handleBugState(data) {
  state.bugReportText = (data && data.text) ? data.text : '';
  const textarea = document.getElementById('bugReportTextarea');
  const overlay = document.getElementById('bugOverlay');
  if (textarea && overlay && overlay.classList.contains('open')) {
    // Не затираем текст, который человек прямо сейчас печатает.
    if (document.activeElement !== textarea) textarea.value = state.bugReportText;
  }
}

/**
 * Загружает текст баг-репорта из localStorage (оффлайн-режим).
 * Читает ключ 'rb_bug_report', записывает в state.bugReportText.
 * Используется при старте приложения, если Firebase недоступен.
 */
function loadBugReportLocal() {
  try {
    const saved = localStorage.getItem('rb_bug_report') || '';
    state.bugReportText = saved;
  } catch (error) {
    console.warn('loadBugReportLocal:', error);
    state.bugReportText = '';
  }
}

/**
 * Сохраняет текст баг-репорта в localStorage (оффлайн-режим).
 * @param {string} text — текст баг-репорта
 */
function saveBugReportLocal(text) {
  try {
    localStorage.setItem('rb_bug_report', text || '');
  } catch (error) {
    console.warn('saveBugReportLocal:', error);
  }
}

/**
 * Открывает модальное окно баг-репорта.
 * Заполняет textarea текущим текстом из state.bugReportText,
 * показывает оверлей, фокусирует textarea через 100мс.
 */
function openBugReportModal() {
  const textarea = document.getElementById('bugReportTextarea');
  if (textarea) textarea.value = state.bugReportText || '';
  document.getElementById('bugOverlay')?.classList.add('open');
  setTimeout(() => textarea?.focus(), 100);
}

/**
 * Сохраняет баг-репорт.
 * Читает текст из textarea, обновляет state.bugReportText.
 * Если сервер доступен — сохраняет через apiSaveBug(),
 * иначе — через saveBugReportLocal() с toast «сохранен локально».
 * Закрывает модальное окно.
 */
function saveBugReport() {
  const textarea = document.getElementById('bugReportTextarea');
  const text = textarea?.value || '';
  state.bugReportText = text;
  if (serverOk) {
    apiSaveBug(text);
  } else {
    saveBugReportLocal(text);
    showToast('Баг-ноут сохранен локально');
  }
  closeOverlay('bugOverlay');
}

/**
 * Экспорт функций баг-репорта в глобальную область window.
 */
window.openBugReportModal = openBugReportModal;
window.saveBugReport = saveBugReport;
