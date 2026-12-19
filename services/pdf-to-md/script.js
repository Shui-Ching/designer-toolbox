// ============================================================
// 52 PDF 轉 Markdown — pdf.js 抽出文字，convert.js 推測標題與段落
// ============================================================
import { downloadBlob, copyText, bindDropzone, track } from '../../shared/scripts/shared.js?v=202612191130';
import { toMarkdown } from './convert.js?v=202612191130';

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const status = document.getElementById('load-status');
const results = document.getElementById('results');
const summary = document.getElementById('results-summary');
const output = document.getElementById('output-area');
const copyBtn = document.getElementById('copy-btn');
const downloadBtn = document.getElementById('download-btn');

let outName = 'document.md';
let latestJob = 0; // 連續丟檔時只採用最後一份的結果
let pdfjsPromise;

bindDropzone(dropzone, (files) => handleFile(files[0]));
dropzone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  if (fileInput.files.length) handleFile(fileInput.files[0]);
  fileInput.value = '';
});

copyBtn.addEventListener('click', async () => {
  const ok = await copyText(output.value);
  status.textContent = ok ? '已複製到剪貼簿' : '複製失敗，請手動選取文字';
  if (ok) track('use');
});

downloadBtn.addEventListener('click', () => {
  downloadBlob(new Blob([output.value], { type: 'text/markdown;charset=utf-8' }), outName);
  track('use');
});

// 第一次用到才載入 pdf.js
function loadPdfjs() {
  pdfjsPromise ??= import('./vendor/pdf.min.mjs').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
    return pdfjs;
  });
  return pdfjsPromise;
}

async function handleFile(file) {
  if (!file) return;
  const job = ++latestJob;
  results.hidden = true;

  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    status.textContent = `${file.name} 不是 PDF 檔`;
    return;
  }

  let task;
  try {
    status.textContent = `讀取中：${file.name}`;
    const pdfjs = await loadPdfjs();
    task = pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      cMapUrl: new URL('./vendor/cmaps/', import.meta.url).href,
      cMapPacked: true,
      standardFontDataUrl: new URL('./vendor/standard_fonts/', import.meta.url).href,
    });
    const doc = await task.promise;

    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      if (job !== latestJob) return;
      status.textContent = `轉換中：第 ${n} / ${doc.numPages} 頁`;
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(content.items
        .filter((item) => typeof item.str === 'string')
        .map(({ str, transform, width }) => ({
          str,
          x: transform[4],
          y: transform[5],
          size: Math.hypot(transform[2], transform[3]),
          width,
        })));
    }
    if (job !== latestJob) return;

    const markdown = toMarkdown(pages);
    if (!markdown) {
      status.textContent = '這份 PDF 抽不到文字，可能是掃描檔或純圖片；本工具不做文字辨識（OCR）';
      return;
    }

    const empty = pages.filter((items) => !items.some((item) => item.str.trim())).length;
    outName = file.name.replace(/\.pdf$/i, '') + '.md';
    output.value = markdown;
    summary.textContent = `${file.name} · ${pages.length} 頁 · ${markdown.length} 字元`
      + (empty ? ` · ${empty} 頁沒有文字（可能是圖片頁）` : '');
    status.textContent = '';
    results.hidden = false;
  } catch (error) {
    if (job !== latestJob) return;
    status.textContent = error?.name === 'PasswordException'
      ? '這份 PDF 有密碼保護，請先解除密碼'
      : '讀取失敗，檔案可能已損壞';
  } finally {
    task?.destroy();
  }
}
