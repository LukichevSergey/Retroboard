/**
 * Экспорт активной доски в PDF.
 * Делает "снимок" DOM-дерева доски (#boardInner) через html2canvas и вставляет
 * получившееся изображение на страницу PDF (jsPDF), размер страницы подгоняется
 * под размер снимка, чтобы при просмотре не было обрезки или лишних полей.
 */

/**
 * Готовит имя файла на основе названия доски и текущей даты.
 * @param {string} boardName
 * @returns {string}
 */
function buildPdfFileName(boardName) {
  const safeName = String(boardName || 'board')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_') || 'board';
  const date = new Date().toISOString().slice(0, 10);
  return `${safeName}-${date}.pdf`;
}

/**
 * Экспортирует текущую активную доску в PDF-файл (скриншот всей доски целиком,
 * включая колонки за пределами видимой области экрана).
 */
async function exportBoardToPDF() {
  const board = curBoard();
  const inner = document.getElementById('boardInner');
  if (!board || !inner) {
    showToast('Нет активной доски для экспорта');
    return;
  }
  if (typeof html2canvas !== 'function' || !window.jspdf) {
    showToast('Не удалось загрузить модуль экспорта в PDF');
    return;
  }

  const btn = document.getElementById('exportPdfBtn');
  btn?.classList.add('loading');
  if (btn) btn.disabled = true;
  inner.classList.add('pdf-exporting');

  try {
    const bgColor = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#ffffff';
    const naturalWidth = inner.scrollWidth;
    const scale = Math.max(1, Math.min(2, 4000 / naturalWidth));

    const canvas = await html2canvas(inner, {
      backgroundColor: bgColor,
      scale,
      useCORS: true,
      windowWidth: naturalWidth,
      windowHeight: inner.scrollHeight,
    });

    const imgData = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({
      orientation: canvas.width >= canvas.height ? 'landscape' : 'portrait',
      unit: 'px',
      format: [canvas.width, canvas.height],
      compress: true,
    });
    pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
    pdf.save(buildPdfFileName(board.name));
  } catch (error) {
    console.error('Export to PDF failed:', error);
    showToast('Не удалось экспортировать доску в PDF');
  } finally {
    inner.classList.remove('pdf-exporting');
    btn?.classList.remove('loading');
    if (btn) btn.disabled = false;
  }
}

window.exportBoardToPDF = exportBoardToPDF;
