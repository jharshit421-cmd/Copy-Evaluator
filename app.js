pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

let currentMode = 'tick';
let originalPdfBytes = null;
let originalFileName = 'graded_copy.pdf';
let annotations = [];
const SCALE = 1.5;

const modeButtons = {
  tick: document.getElementById('mode-tick'),
  cross: document.getElementById('mode-cross'),
  mark: document.getElementById('mode-mark')
};

function setMode(mode) {
  currentMode = mode;
  modeButtons.tick.className = 'btn' + (mode === 'tick' ? ' active-tick' : '');
  modeButtons.cross.className = 'btn' + (mode === 'cross' ? ' active-cross' : '');
  modeButtons.mark.className = 'btn' + (mode === 'mark' ? ' active-mark' : '');
}

Object.entries(modeButtons).forEach(([mode, btn]) => {
  btn.addEventListener('click', () => setMode(mode));
});

document.getElementById('undo-btn').addEventListener('click', undoLast);
document.getElementById('export-btn').addEventListener('click', exportGradedPDF);

window.addEventListener('keydown', (e) => {
  if (document.activeElement.tagName === 'INPUT') return;
  if (e.key === '1') setMode('tick');
  if (e.key === '2') setMode('cross');
  if (e.key === '3') setMode('mark');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undoLast();
  }
});

document.getElementById('pdf-upload').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  originalFileName = file.name.replace(/\.pdf$/i, '') + '_checked.pdf';
  const arrayBuffer = await file.arrayBuffer();
  originalPdfBytes = new Uint8Array(arrayBuffer);
  annotations = [];
  updateTotalScore();
  renderPDF(originalPdfBytes);
});

async function renderPDF(pdfBytes) {
  const container = document.getElementById('viewer-container');
  container.innerHTML = '';

  const pdf = await pdfjsLib.getDocument({ data: pdfBytes }).promise;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: SCALE });

    const wrapper = document.createElement('div');
    wrapper.className = 'page-wrapper';
    wrapper.style.width = `${viewport.width}px`;
    wrapper.style.height = `${viewport.height}px`;

    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    const annoLayer = document.createElement('div');
    annoLayer.className = 'annotation-layer';

    wrapper.appendChild(canvas);
    wrapper.appendChild(annoLayer);
    container.appendChild(wrapper);

    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;

    wrapper.addEventListener('click', (e) => {
      const rect = wrapper.getBoundingClientRect();
      const xRatio = (e.clientX - rect.left) / rect.width;
      const yRatio = (e.clientY - rect.top) / rect.height;
      addStamp(pageNum - 1, xRatio, yRatio, annoLayer);
    });
  }
}

function addStamp(pageIndex, xRatio, yRatio, layer) {
  const stampEl = document.createElement('div');
  stampEl.style.left = `${xRatio * 100}%`;
  stampEl.style.top = `${yRatio * 100}%`;

  let val = 0;
  if (currentMode === 'tick') {
    stampEl.className = 'stamp stamp-tick';
    stampEl.textContent = '✓';
  } else if (currentMode === 'cross') {
    stampEl.className = 'stamp stamp-cross';
    stampEl.textContent = '✗';
  } else if (currentMode === 'mark') {
    val = parseFloat(document.getElementById('mark-value').value) || 0;
    stampEl.className = 'stamp stamp-mark';
    stampEl.textContent = val;
  }

  layer.appendChild(stampEl);
  annotations.push({ pageIndex, xRatio, yRatio, type: currentMode, value: val, element: stampEl });
  updateTotalScore();
}

function undoLast() {
  const last = annotations.pop();
  if (last && last.element) {
    last.element.remove();
    updateTotalScore();
  }
}

function updateTotalScore() {
  const total = annotations
    .filter((a) => a.type === 'mark')
    .reduce((sum, a) => sum + a.value, 0);
  document.getElementById('total-score').textContent = total;
}

async function exportGradedPDF() {
  if (!originalPdfBytes) return alert('Please upload a PDF first.');

  const { PDFDocument, rgb, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.load(originalPdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();

  for (const anno of annotations) {
    const page = pages[anno.pageIndex];
    const { width, height } = page.getSize();
    const pdfX = anno.xRatio * width;
    const pdfY = height - anno.yRatio * height;

    if (anno.type === 'tick') {
      page.drawLine({ start: { x: pdfX - 8, y: pdfY }, end: { x: pdfX - 2, y: pdfY - 7 }, thickness: 2.5, color: rgb(0.08, 0.64, 0.29) });
      page.drawLine({ start: { x: pdfX - 2, y: pdfY - 7 }, end: { x: pdfX + 10, y: pdfY + 9 }, thickness: 2.5, color: rgb(0.08, 0.64, 0.29) });
    } else if (anno.type === 'cross') {
      page.drawLine({ start: { x: pdfX - 7, y: pdfY - 7 }, end: { x: pdfX + 7, y: pdfY + 7 }, thickness: 2.5, color: rgb(0.86, 0.15, 0.15) });
      page.drawLine({ start: { x: pdfX - 7, y: pdfY + 7 }, end: { x: pdfX + 7, y: pdfY - 7 }, thickness: 2.5, color: rgb(0.86, 0.15, 0.15) });
    } else if (anno.type === 'mark') {
      const text = String(anno.value);
      page.drawCircle({ x: pdfX, y: pdfY, size: 14, borderColor: rgb(0.86, 0.15, 0.15), borderWidth: 1.8, color: rgb(1, 1, 1) });
      page.drawText(text, { x: pdfX - text.length * 4, y: pdfY - 5, size: 13, font, color: rgb(0.86, 0.15, 0.15) });
    }
  }

  const total = document.getElementById('total-score').textContent;
  const firstPage = pages[0];
  const { width: p1W, height: p1H } = firstPage.getSize();
  firstPage.drawRectangle({ x: p1W - 155, y: p1H - 45, width: 135, height: 28, color: rgb(1, 1, 1), borderColor: rgb(0.86, 0.15, 0.15), borderWidth: 1.5 });
  firstPage.drawText(`Total: ${total}`, { x: p1W - 145, y: p1H - 36, size: 14, font, color: rgb(0.86, 0.15, 0.15) });

  const savedBytes = await pdfDoc.save();
  const blob = new Blob([savedBytes], { type: 'application/pdf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = originalFileName;
  link.click();
}
