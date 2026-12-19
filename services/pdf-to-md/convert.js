// ============================================================
// PDF 文字項目 → Markdown（純函式，不碰 DOM）
// 輸入 pages：[[{ str, x, y, size, width }]]，座標沿用 PDF（y 由下往上）
// PDF 沒有標題、段落的結構資訊，以下全部用字級與位置推測
// ============================================================

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const BULLET = /^[•●▪◦‣■□◆]\s*/;
const NUMBERED = /^\d{1,3}[.)、]\s*/;

// 兩段文字相接：中日韓文字之間不補空白
function join(a, b) {
  if (!a || /\s$/.test(a) || /^\s/.test(b)) return a + b;
  if (CJK.test(a.at(-1)) || CJK.test(b[0]) || a.endsWith('-')) return a + b;
  return `${a} ${b}`;
}

// 依內容串流順序分行（不整頁依 y 排序，避免雙欄版面左右交錯）
function toLines(items) {
  const lines = [];
  let line = null;
  for (const item of items) {
    if (!item.str.trim()) continue;
    if (line && Math.abs(item.y - line.y) <= Math.max(item.size, line.size) * 0.5) {
      line.items.push(item);
      line.size = Math.max(line.size, item.size);
    } else {
      line = { items: [item], y: item.y, size: item.size };
      lines.push(line);
    }
  }

  return lines.map(({ items: parts, y, size }) => {
    parts.sort((a, b) => a.x - b.x);
    let text = '';
    let end = null;
    for (const part of parts) {
      const gap = end === null ? 0 : part.x - end;
      // 間距超過約三分之一字寬視為有空白
      text = gap > part.size * 0.3 ? `${text.trimEnd()} ${part.str.trimStart()}` : text + part.str;
      end = part.x + part.width;
    }
    // 部分 PDF 會把漢字抽成外觀相同的「部首字元」（例如 ⽂ U+2F42），搜尋會找不到，轉回一般漢字
    text = text.replace(/[\u2f00-\u2fdf]/g, (c) => c.normalize('NFKC'));
    return { text: text.replace(/\s+/g, ' ').trim(), y, size };
  });
}

// 頁首、頁尾、頁碼：超過半數頁面的第一行或最後一行相同（數字視為相同）就移除
function dropRunningHeads(pages) {
  if (pages.length < 3) return pages;
  const key = (line) => line.text.replace(/\d+/g, '#');
  const repeated = (pick) => {
    const count = new Map();
    for (const lines of pages) {
      const line = pick(lines);
      if (line) count.set(key(line), (count.get(key(line)) || 0) + 1);
    }
    return new Set([...count].filter(([, n]) => n > pages.length / 2).map(([k]) => k));
  };
  const heads = repeated((lines) => lines[0]);
  const feet = repeated((lines) => lines.at(-1));

  return pages.map((lines) => lines.filter((line, i) =>
    !(i === 0 && heads.has(key(line))) && !(i === lines.length - 1 && feet.has(key(line)))
  ));
}

const round = (size) => Math.round(size * 2) / 2;

// 內文字級＝涵蓋字數最多的字級
function bodySize(lines) {
  const chars = new Map();
  for (const line of lines) {
    chars.set(round(line.size), (chars.get(round(line.size)) || 0) + line.text.length);
  }
  return [...chars].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

// 避免 PDF 裡的原文被當成 Markdown 標題或 HTML
const escapeMd = (text) => text.replace(/</g, '\\<').replace(/^([#>])/, '\\$1');

export function toMarkdown(pages) {
  const pageLines = dropRunningHeads(pages.map(toLines));
  const all = pageLines.flat();
  const body = bodySize(all);
  const isHeading = (line) => round(line.size) >= body * 1.15 && line.text.length <= 80;
  // 標題字級由大到小對應 #、##、###
  const levels = [...new Set(all.filter(isHeading).map((l) => round(l.size)))].sort((a, b) => b - a);

  const blocks = [];
  for (const lines of pageLines) {
    let prev = null;
    for (const line of lines) {
      const last = blocks.at(-1);
      const drop = prev ? prev.y - line.y : 0;
      // 行距正常（往下且不超過 1.8 倍字級）才算同一段
      const near = drop > 0 && drop <= line.size * 1.8;

      if (isHeading(line)) {
        const level = Math.min(levels.indexOf(round(line.size)) + 1, 3);
        if (last?.type === 'heading' && last.level === level && near) last.text = join(last.text, line.text);
        else blocks.push({ type: 'heading', level, text: line.text });
      } else if (BULLET.test(line.text)) {
        blocks.push({ type: 'item', marker: '- ', text: line.text.replace(BULLET, '') });
      } else if (NUMBERED.test(line.text)) {
        const [marker] = line.text.match(NUMBERED);
        blocks.push({ type: 'item', marker: `${parseInt(marker, 10)}. `, text: line.text.slice(marker.length) });
      } else if (near && last && last.type !== 'heading') {
        last.text = join(last.text, line.text);
      } else {
        blocks.push({ type: 'paragraph', text: line.text });
      }
      prev = line;
    }
  }

  return blocks.map((block, i) => {
    const prefix = block.type === 'heading' ? `${'#'.repeat(block.level)} ` : block.marker ?? '';
    // 連續的清單項目之間不空行
    const gap = i === 0 ? '' : block.type === 'item' && blocks[i - 1].type === 'item' ? '\n' : '\n\n';
    return gap + prefix + escapeMd(block.text);
  }).join('');
}
