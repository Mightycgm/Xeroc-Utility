import { marked } from 'marked';
import TurndownService from 'turndown';

// ---------------------------------------------------------------------------
// Document Conversion Engine
// ---------------------------------------------------------------------------

export type DocFormat = 'markdown' | 'html' | 'text' | 'csv' | 'json';

let turndownInstance: TurndownService | null = null;

function getTurndown(): TurndownService {
  if (!turndownInstance) {
    turndownInstance = new TurndownService({
      headingStyle: 'atx',
      hr: '---',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      emDelimiter: '*',
      strongDelimiter: '**',
    });
    // Basic GFM strikethrough & table cell support
    turndownInstance.addRule('strikethrough', {
      filter: ['del', 's'],
      replacement: (content) => `~~${content}~~`,
    });
    turndownInstance.addRule('table', {
      filter: 'table',
      replacement: (_content, node) => {
        const el = node as HTMLTableElement;
        const rows = Array.from(el.querySelectorAll('tr'));
        if (rows.length === 0) return '';
        const matrix = rows.map((tr) =>
          Array.from(tr.querySelectorAll('th, td')).map((cell) =>
            (cell.textContent || '').replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|')
          )
        );
        const colCount = Math.max(...matrix.map((r) => r.length), 1);
        const normalized = matrix.map((r) => {
          const copy = [...r];
          while (copy.length < colCount) copy.push('');
          return copy;
        });
        const header = `| ${normalized[0].join(' | ')} |`;
        const sep = `| ${normalized[0].map(() => '---').join(' | ')} |`;
        const body = normalized.slice(1).map((r) => `| ${r.join(' | ')} |`);
        return `\n\n${[header, sep, ...body].join('\n')}\n\n`;
      },
    });
  }
  return turndownInstance;
}

export function markdownToHtml(md: string): string {
  if (!md.trim()) return '';
  return marked(md, { async: false, gfm: true, breaks: false });
}

export function htmlToMarkdown(html: string): string {
  if (!html.trim()) return '';
  return getTurndown().turndown(html);
}

export function htmlToPlainText(html: string): string {
  if (!html.trim()) return '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const text = doc.body.textContent || '';
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function markdownToPlainText(md: string): string {
  if (!md.trim()) return '';
  const html = markdownToHtml(md);
  return htmlToPlainText(html);
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToHtml(text: string): string {
  if (!text.trim()) return '';
  const blocks = text.trim().split(/\n\s*\n/);
  return blocks
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br />\n')}</p>`)
    .join('\n\n');
}

// RFC-4180 CSV parser
export function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const input = csv.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

export function toCsv(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const val = String(cell ?? '');
          if (/[",\n\r]/.test(val)) {
            return `"${val.replace(/"/g, '""')}"`;
          }
          return val;
        })
        .join(',')
    )
    .join('\n');
}

export function rowsToMarkdownTable(rows: string[][]): string {
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length), 1);
  const pad = (r: string[]) => {
    const copy = r.map((c) => String(c ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim());
    while (copy.length < colCount) copy.push('');
    return copy;
  };
  const header = pad(rows[0]);
  const sep = header.map(() => '---');
  const body = rows.slice(1).map(pad);
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ];
  return lines.join('\n');
}

export function markdownTableToRows(md: string): string[][] {
  const lines = md
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes('|'));
  if (lines.length === 0) {
    throw new Error('No Markdown table found in input.');
  }
  const parsed: string[][] = [];
  for (const line of lines) {
    const stripped = line.replace(/^\|/, '').replace(/\|$/, '');
    const cells = stripped.split('|').map((c) => c.trim().replace(/\\\|/g, '|'));
    const isSeparator = cells.every((c) => /^:?-{2,}:?$/.test(c));
    if (!isSeparator) {
      parsed.push(cells);
    }
  }
  if (parsed.length === 0) {
    throw new Error('Markdown table contains no data rows.');
  }
  return parsed;
}

export function rowsToJson(rows: string[][]): string {
  if (rows.length === 0) return '[]';
  const headers = rows[0].map((h, i) => h.trim() || `col_${i + 1}`);
  if (rows.length === 1) {
    return JSON.stringify(
      [Object.fromEntries(headers.map((h) => [h, '']))],
      null,
      2
    );
  }
  const records = rows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = row[idx] ?? '';
    });
    return obj;
  });
  return JSON.stringify(records, null, 2);
}

export function jsonToRows(jsonStr: string): string[][] {
  const parsed = JSON.parse(jsonStr);
  if (!Array.isArray(parsed)) {
    throw new Error('JSON input must be an array of objects or arrays.');
  }
  if (parsed.length === 0) return [];

  if (Array.isArray(parsed[0])) {
    return parsed.map((row) =>
      Array.isArray(row) ? row.map((v) => (v == null ? '' : String(v))) : [String(row)]
    );
  }

  if (typeof parsed[0] === 'object' && parsed[0] !== null) {
    const keys: string[] = [];
    for (const item of parsed) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        for (const k of Object.keys(item)) {
          if (!keys.includes(k)) keys.push(k);
        }
      }
    }
    const rows = [keys];
    for (const item of parsed) {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      rows.push(
        keys.map((k) => {
          const val = rec[k];
          if (val === null || val === undefined) return '';
          if (typeof val === 'object') return JSON.stringify(val);
          return String(val);
        })
      );
    }
    return rows;
  }

  return [['value'], ...parsed.map((v) => [v == null ? '' : String(v)])];
}

export function convertDocument(input: string, from: DocFormat, to: DocFormat): string {
  if (!input.trim()) return '';
  if (from === to) {
    if (from === 'json') {
      return JSON.stringify(JSON.parse(input), null, 2);
    }
    return input;
  }

  // Table/structured paths
  if (from === 'csv' && to === 'markdown') {
    return rowsToMarkdownTable(parseCsv(input));
  }
  if (from === 'csv' && to === 'json') {
    return rowsToJson(parseCsv(input));
  }
  if (from === 'csv' && to === 'html') {
    return markdownToHtml(rowsToMarkdownTable(parseCsv(input)));
  }
  if (from === 'csv' && to === 'text') {
    return parseCsv(input)
      .map((r) => r.join('\t'))
      .join('\n');
  }

  if (from === 'json' && to === 'csv') {
    return toCsv(jsonToRows(input));
  }
  if (from === 'json' && to === 'markdown') {
    return rowsToMarkdownTable(jsonToRows(input));
  }
  if (from === 'json' && to === 'html') {
    return markdownToHtml(rowsToMarkdownTable(jsonToRows(input)));
  }
  if (from === 'json' && to === 'text') {
    return jsonToRows(input)
      .map((r) => r.join('\t'))
      .join('\n');
  }

  if (from === 'markdown' && to === 'csv') {
    return toCsv(markdownTableToRows(input));
  }
  if (from === 'markdown' && to === 'json') {
    return rowsToJson(markdownTableToRows(input));
  }

  if (from === 'html' && to === 'csv') {
    const md = htmlToMarkdown(input);
    return toCsv(markdownTableToRows(md));
  }
  if (from === 'html' && to === 'json') {
    const md = htmlToMarkdown(input);
    return rowsToJson(markdownTableToRows(md));
  }

  // Document prose paths
  if (from === 'markdown' && to === 'html') {
    return markdownToHtml(input);
  }
  if (from === 'markdown' && to === 'text') {
    return markdownToPlainText(input);
  }
  if (from === 'html' && to === 'markdown') {
    return htmlToMarkdown(input);
  }
  if (from === 'html' && to === 'text') {
    return htmlToPlainText(input);
  }
  if (from === 'text' && to === 'html') {
    return plainTextToHtml(input);
  }
  if (from === 'text' && to === 'markdown') {
    return input;
  }
  if (from === 'text' && to === 'csv') {
    const rows = input
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => l.split(/\t|,\s*/));
    return toCsv(rows);
  }
  if (from === 'text' && to === 'json') {
    const lines = input
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return JSON.stringify(lines, null, 2);
  }

  return input;
}

// ---------------------------------------------------------------------------
// Word Counter & Thai/English Segmentation Engine
// ---------------------------------------------------------------------------

export interface WordFrequencyItem {
  word: string;
  count: number;
}

export interface TextAnalysis {
  words: number;
  thaiWords: number;
  latinWords: number;
  characters: number;
  charactersNoSpaces: number;
  lines: number;
  paragraphs: number;
  sentences: number;
  readingTimeMinutes: number;
  speakingTimeMinutes: number;
  topWords: WordFrequencyItem[];
}

const THAI_CHAR_RE = /[\u0E00-\u0E7F]/;
const LATIN_OR_DIGIT_RE = /[A-Za-z0-9]/;

export function segmentWords(text: string): string[] {
  if (!text.trim()) return [];

  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    try {
      const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
      const words: string[] = [];
      for (const part of segmenter.segment(text)) {
        if (part.isWordLike) {
          const w = part.segment.trim();
          if (w) words.push(w);
        }
      }
      return words;
    } catch {
      // Fallback below
    }
  }

  return text
    .trim()
    .split(/[\s.,!?;:"'()\[\]{}<>/\\|@#$%^&*_+=~`—–…]+/)
    .filter(Boolean);
}

export function analyzeText(text: string): TextAnalysis {
  const characters = text.length;
  const charactersNoSpaces = text.replace(/\s/g, '').length;
  const lines = text.length === 0 ? 0 : text.split(/\r?\n/).length;
  const paragraphs = text.trim()
    ? text
        .trim()
        .split(/\n\s*\n/)
        .filter((p) => p.trim().length > 0).length
    : 0;

  const sentences = text.trim()
    ? text
        .split(/[.!?…ฯ]+(?:\s|$)|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0).length
    : 0;

  const wordsList = segmentWords(text);
  const words = wordsList.length;

  let thaiWords = 0;
  let latinWords = 0;
  const freqMap = new Map<string, number>();

  for (const w of wordsList) {
    if (THAI_CHAR_RE.test(w)) {
      thaiWords++;
    } else if (LATIN_OR_DIGIT_RE.test(w)) {
      latinWords++;
    }

    const normalized = w.toLowerCase();
    // Skip single punctuation-like or single-letter English tokens in frequency list
    const isThai = THAI_CHAR_RE.test(normalized);
    if (isThai ? normalized.length >= 2 : normalized.length >= 2) {
      freqMap.set(normalized, (freqMap.get(normalized) || 0) + 1);
    }
  }

  const topWords: WordFrequencyItem[] = Array.from(freqMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([word, count]) => ({ word, count }));

  const readingTimeMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));
  const speakingTimeMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 130));

  return {
    words,
    thaiWords,
    latinWords,
    characters,
    charactersNoSpaces,
    lines,
    paragraphs,
    sentences,
    readingTimeMinutes,
    speakingTimeMinutes,
    topWords,
  };
}

// ---------------------------------------------------------------------------
// Typography & PX/REM Engine
// ---------------------------------------------------------------------------

export type TypoUnit = 'px' | 'rem' | 'em' | 'pt' | 'pc' | 'mm' | 'in';

export interface ModularScalePreset {
  id: string;
  name: string;
  ratio: number;
}

export const MODULAR_SCALES: ModularScalePreset[] = [
  { id: 'minor-second', name: 'Minor Second', ratio: 1.067 },
  { id: 'major-second', name: 'Major Second', ratio: 1.125 },
  { id: 'minor-third', name: 'Minor Third', ratio: 1.2 },
  { id: 'major-third', name: 'Major Third', ratio: 1.25 },
  { id: 'perfect-fourth', name: 'Perfect Fourth', ratio: 1.333 },
  { id: 'augmented-fourth', name: 'Augmented Fourth', ratio: 1.414 },
  { id: 'perfect-fifth', name: 'Perfect Fifth', ratio: 1.5 },
  { id: 'golden-ratio', name: 'Golden Ratio', ratio: 1.618 },
];

export function convertTypoUnit(
  value: number,
  from: TypoUnit,
  to: TypoUnit,
  rootPx = 16,
  dpi = 96
): number {
  if (!Number.isFinite(value)) return 0;
  const safeRoot = rootPx > 0 ? rootPx : 16;
  const safeDpi = dpi > 0 ? dpi : 96;

  // Convert input to px first
  let px = value;
  switch (from) {
    case 'px':
      px = value;
      break;
    case 'rem':
    case 'em':
      px = value * safeRoot;
      break;
    case 'in':
      px = value * safeDpi;
      break;
    case 'pt':
      px = value * (safeDpi / 72);
      break;
    case 'pc':
      px = value * ((safeDpi / 72) * 12);
      break;
    case 'mm':
      px = value * (safeDpi / 25.4);
      break;
  }

  switch (to) {
    case 'px':
      return px;
    case 'rem':
    case 'em':
      return px / safeRoot;
    case 'in':
      return px / safeDpi;
    case 'pt':
      return px / (safeDpi / 72);
    case 'pc':
      return px / ((safeDpi / 72) * 12);
    case 'mm':
      return px / (safeDpi / 25.4);
  }
}

export function formatNumberClean(n: number, maxDecimals = 4): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Number(n.toFixed(maxDecimals));
  return String(rounded);
}

export function getTailwindSpacingEquivalent(px: number): string {
  if (!Number.isFinite(px) || px < 0) return '-';
  if (px === 0) return '0';
  if (px === 1) return 'px';
  const remQuarter = px / 4;
  // Standard Tailwind scale supports 0.5 increments up to 4, integers up to 96
  const exactMap: Record<number, string> = {
    2: '0.5',
    4: '1',
    6: '1.5',
    8: '2',
    10: '2.5',
    12: '3',
    14: '3.5',
    16: '4',
    20: '5',
    24: '6',
    28: '7',
    32: '8',
    36: '9',
    40: '10',
    44: '11',
    48: '12',
    56: '14',
    64: '16',
    80: '20',
    96: '24',
    112: '28',
    128: '32',
    144: '36',
    160: '40',
    176: '44',
    192: '48',
    208: '52',
    224: '56',
    240: '60',
    256: '64',
    288: '72',
    320: '80',
    384: '96',
  };
  const roundedPx = Math.round(px * 100) / 100;
  if (exactMap[roundedPx]) {
    return exactMap[roundedPx];
  }
  if (Number.isInteger(remQuarter) && remQuarter >= 0 && remQuarter <= 96) {
    return String(remQuarter);
  }
  return `[${formatNumberClean(px, 2)}px]`;
}

export interface TypeScaleStep {
  step: number;
  token: string;
  px: number;
  rem: number;
  pt: number;
}

const SCALE_TOKEN_NAMES: Record<number, string> = {
  '-2': '2xs',
  '-1': 'xs',
  '0': 'base',
  '1': 'lg',
  '2': 'xl',
  '3': '2xl',
  '4': '3xl',
  '5': '4xl',
  '6': '5xl',
  '7': '6xl',
};

export function generateTypeScale(
  basePx: number,
  ratio: number,
  stepsDown = 2,
  stepsUp = 6,
  rootPx = 16
): TypeScaleStep[] {
  const safeBase = basePx > 0 ? basePx : 16;
  const safeRatio = ratio > 1 ? ratio : 1.25;
  const safeRoot = rootPx > 0 ? rootPx : 16;
  const steps: TypeScaleStep[] = [];
  for (let s = stepsUp; s >= -stepsDown; s--) {
    const px = safeBase * Math.pow(safeRatio, s);
    const rem = px / safeRoot;
    const pt = px * 0.75;
    steps.push({
      step: s,
      token: SCALE_TOKEN_NAMES[s] || (s > 0 ? `up-${s}` : `down-${Math.abs(s)}`),
      px,
      rem,
      pt,
    });
  }
  return steps;
}

// ---------------------------------------------------------------------------
// Unicode Glyph Browser Catalog (330+ glyphs, zero emojis)
// ---------------------------------------------------------------------------

export type GlyphCategory =
  | 'Arrows'
  | 'Math'
  | 'Currency'
  | 'Box Drawing'
  | 'Punctuation'
  | 'Greek'
  | 'Checkmarks'
  | 'Symbols';

export const GLYPH_CATEGORIES: GlyphCategory[] = [
  'Arrows',
  'Math',
  'Currency',
  'Box Drawing',
  'Punctuation',
  'Greek',
  'Checkmarks',
  'Symbols',
];

export interface GlyphEntry {
  char: string;
  name: string;
  category: GlyphCategory;
  htmlEntity?: string;
}

export function formatCodepoint(char: string): string {
  const cp = char.codePointAt(0);
  if (cp === undefined) return '';
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

export function formatHtmlEntity(entry: GlyphEntry): string {
  if (entry.htmlEntity) return entry.htmlEntity;
  const cp = entry.char.codePointAt(0);
  if (cp === undefined) return '';
  return `&#x${cp.toString(16).toUpperCase()};`;
}

export function formatCssEscape(char: string): string {
  const cp = char.codePointAt(0);
  if (cp === undefined) return '';
  return `\\${cp.toString(16).toUpperCase()}`;
}

export function formatJsEscape(char: string): string {
  const cp = char.codePointAt(0);
  if (cp === undefined) return '';
  if (cp <= 0xffff) {
    return `\\u${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return `\\u{${cp.toString(16).toUpperCase()}}`;
}

export const GLYPH_CATALOG: GlyphEntry[] = [
  // Arrows (50)
  { char: '←', name: 'Leftwards Arrow', category: 'Arrows', htmlEntity: '&larr;' },
  { char: '↑', name: 'Upwards Arrow', category: 'Arrows', htmlEntity: '&uarr;' },
  { char: '→', name: 'Rightwards Arrow', category: 'Arrows', htmlEntity: '&rarr;' },
  { char: '↓', name: 'Downwards Arrow', category: 'Arrows', htmlEntity: '&darr;' },
  { char: '↔', name: 'Left Right Arrow', category: 'Arrows', htmlEntity: '&harr;' },
  { char: '↕', name: 'Up Down Arrow', category: 'Arrows', htmlEntity: '&varr;' },
  { char: '↖', name: 'North West Arrow', category: 'Arrows', htmlEntity: '&nwarr;' },
  { char: '↗', name: 'North East Arrow', category: 'Arrows', htmlEntity: '&nearr;' },
  { char: '↘', name: 'South East Arrow', category: 'Arrows', htmlEntity: '&searr;' },
  { char: '↙', name: 'South West Arrow', category: 'Arrows', htmlEntity: '&swarr;' },
  { char: '↚', name: 'Leftwards Arrow with Stroke', category: 'Arrows' },
  { char: '↛', name: 'Rightwards Arrow with Stroke', category: 'Arrows' },
  { char: '↞', name: 'Leftwards Two Headed Arrow', category: 'Arrows' },
  { char: '↟', name: 'Upwards Two Headed Arrow', category: 'Arrows' },
  { char: '↠', name: 'Rightwards Two Headed Arrow', category: 'Arrows' },
  { char: '↡', name: 'Downwards Two Headed Arrow', category: 'Arrows' },
  { char: '↢', name: 'Leftwards Arrow with Tail', category: 'Arrows' },
  { char: '↣', name: 'Rightwards Arrow with Tail', category: 'Arrows' },
  { char: '↤', name: 'Leftwards Arrow from Bar', category: 'Arrows' },
  { char: '↥', name: 'Upwards Arrow from Bar', category: 'Arrows' },
  { char: '↦', name: 'Rightwards Arrow from Bar', category: 'Arrows' },
  { char: '↧', name: 'Downwards Arrow from Bar', category: 'Arrows' },
  { char: '↩', name: 'Leftwards Arrow with Hook', category: 'Arrows' },
  { char: '↪', name: 'Rightwards Arrow with Hook', category: 'Arrows' },
  { char: '↫', name: 'Leftwards Arrow with Loop', category: 'Arrows' },
  { char: '↬', name: 'Rightwards Arrow with Loop', category: 'Arrows' },
  { char: '↭', name: 'Left Right Wave Arrow', category: 'Arrows' },
  { char: '↮', name: 'Left Right Arrow with Stroke', category: 'Arrows' },
  { char: '↰', name: 'Upwards Arrow with Tip Leftwards', category: 'Arrows' },
  { char: '↱', name: 'Upwards Arrow with Tip Rightwards', category: 'Arrows' },
  { char: '↲', name: 'Downwards Arrow with Tip Leftwards', category: 'Arrows' },
  { char: '↳', name: 'Downwards Arrow with Tip Rightwards', category: 'Arrows' },
  { char: '↴', name: 'Rightwards Arrow with Corner Downwards', category: 'Arrows' },
  { char: '↵', name: 'Downwards Arrow with Corner Leftwards', category: 'Arrows', htmlEntity: '&crarr;' },
  { char: '↶', name: 'Anticlockwise Top Semicircle Arrow', category: 'Arrows' },
  { char: '↷', name: 'Clockwise Top Semicircle Arrow', category: 'Arrows' },
  { char: '↺', name: 'Anticlockwise Open Circle Arrow', category: 'Arrows' },
  { char: '↻', name: 'Clockwise Open Circle Arrow', category: 'Arrows' },
  { char: '⇐', name: 'Leftwards Double Arrow', category: 'Arrows', htmlEntity: '&lArr;' },
  { char: '⇑', name: 'Upwards Double Arrow', category: 'Arrows', htmlEntity: '&uArr;' },
  { char: '⇒', name: 'Rightwards Double Arrow', category: 'Arrows', htmlEntity: '&rArr;' },
  { char: '⇓', name: 'Downwards Double Arrow', category: 'Arrows', htmlEntity: '&dArr;' },
  { char: '⇔', name: 'Left Right Double Arrow', category: 'Arrows', htmlEntity: '&hArr;' },
  { char: '⇕', name: 'Up Down Double Arrow', category: 'Arrows', htmlEntity: '&vArr;' },
  { char: '⇄', name: 'Rightwards Arrow Over Leftwards Arrow', category: 'Arrows' },
  { char: '⇅', name: 'Upwards Arrow Leftwards of Downwards Arrow', category: 'Arrows' },
  { char: '⇆', name: 'Leftwards Arrow Over Rightwards Arrow', category: 'Arrows' },
  { char: '➔', name: 'Heavy Wide-Headed Rightwards Arrow', category: 'Arrows' },
  { char: '➜', name: 'Heavy Round-Tipped Rightwards Arrow', category: 'Arrows' },
  { char: '➞', name: 'Heavy Triangle-Headed Rightwards Arrow', category: 'Arrows' },

  // Math (60)
  { char: '−', name: 'Minus Sign', category: 'Math', htmlEntity: '&minus;' },
  { char: '×', name: 'Multiplication Sign', category: 'Math', htmlEntity: '&times;' },
  { char: '÷', name: 'Division Sign', category: 'Math', htmlEntity: '&divide;' },
  { char: '±', name: 'Plus-Minus Sign', category: 'Math', htmlEntity: '&plusmn;' },
  { char: '∓', name: 'Minus-or-Plus Sign', category: 'Math' },
  { char: '≠', name: 'Not Equal To', category: 'Math', htmlEntity: '&ne;' },
  { char: '≈', name: 'Almost Equal To', category: 'Math', htmlEntity: '&asymp;' },
  { char: '≡', name: 'Identical To', category: 'Math', htmlEntity: '&equiv;' },
  { char: '≢', name: 'Not Identical To', category: 'Math' },
  { char: '≤', name: 'Less-Than or Equal To', category: 'Math', htmlEntity: '&le;' },
  { char: '≥', name: 'Greater-Than or Equal To', category: 'Math', htmlEntity: '&ge;' },
  { char: '≪', name: 'Much Less-Than', category: 'Math' },
  { char: '≫', name: 'Much Greater-Than', category: 'Math' },
  { char: '∝', name: 'Proportional To', category: 'Math', htmlEntity: '&prop;' },
  { char: '∞', name: 'Infinity', category: 'Math', htmlEntity: '&infin;' },
  { char: '√', name: 'Square Root', category: 'Math', htmlEntity: '&radic;' },
  { char: '∛', name: 'Cube Root', category: 'Math' },
  { char: '∜', name: 'Fourth Root', category: 'Math' },
  { char: '∑', name: 'N-Ary Summation', category: 'Math', htmlEntity: '&sum;' },
  { char: '∏', name: 'N-Ary Product', category: 'Math', htmlEntity: '&prod;' },
  { char: '∐', name: 'N-Ary Coproduct', category: 'Math' },
  { char: '∫', name: 'Integral', category: 'Math', htmlEntity: '&int;' },
  { char: '∬', name: 'Double Integral', category: 'Math' },
  { char: '∭', name: 'Triple Integral', category: 'Math' },
  { char: '∮', name: 'Contour Integral', category: 'Math' },
  { char: '∂', name: 'Partial Differential', category: 'Math', htmlEntity: '&part;' },
  { char: '∇', name: 'Nabla', category: 'Math', htmlEntity: '&nabla;' },
  { char: '∆', name: 'Increment / Delta', category: 'Math' },
  { char: '∈', name: 'Element Of', category: 'Math', htmlEntity: '&isin;' },
  { char: '∉', name: 'Not an Element Of', category: 'Math', htmlEntity: '&notin;' },
  { char: '∋', name: 'Contains as Member', category: 'Math', htmlEntity: '&ni;' },
  { char: '∌', name: 'Does Not Contain as Member', category: 'Math' },
  { char: '∅', name: 'Empty Set', category: 'Math', htmlEntity: '&empty;' },
  { char: '∩', name: 'Intersection', category: 'Math', htmlEntity: '&cap;' },
  { char: '∪', name: 'Union', category: 'Math', htmlEntity: '&cup;' },
  { char: '⊂', name: 'Subset Of', category: 'Math', htmlEntity: '&sub;' },
  { char: '⊃', name: 'Superset Of', category: 'Math', htmlEntity: '&sup;' },
  { char: '⊄', name: 'Not a Subset Of', category: 'Math', htmlEntity: '&nsub;' },
  { char: '⊆', name: 'Subset of or Equal To', category: 'Math', htmlEntity: '&sube;' },
  { char: '⊇', name: 'Superset of or Equal To', category: 'Math', htmlEntity: '&supe;' },
  { char: '∀', name: 'For All', category: 'Math', htmlEntity: '&forall;' },
  { char: '∃', name: 'There Exists', category: 'Math', htmlEntity: '&exist;' },
  { char: '∄', name: 'There Does Not Exist', category: 'Math' },
  { char: '¬', name: 'Not Sign', category: 'Math', htmlEntity: '&not;' },
  { char: '∧', name: 'Logical And', category: 'Math', htmlEntity: '&and;' },
  { char: '∨', name: 'Logical Or', category: 'Math', htmlEntity: '&or;' },
  { char: '⊕', name: 'Circled Plus / XOR', category: 'Math', htmlEntity: '&oplus;' },
  { char: '⊗', name: 'Circled Times', category: 'Math', htmlEntity: '&otimes;' },
  { char: '⊥', name: 'Up Tack / Perpendicular', category: 'Math', htmlEntity: '&perp;' },
  { char: '∥', name: 'Parallel To', category: 'Math' },
  { char: '∠', name: 'Angle', category: 'Math', htmlEntity: '&ang;' },
  { char: '°', name: 'Degree Sign', category: 'Math', htmlEntity: '&deg;' },
  { char: '‰', name: 'Per Mille Sign', category: 'Math', htmlEntity: '&permil;' },
  { char: '‱', name: 'Per Ten Thousand Sign', category: 'Math' },
  { char: '∴', name: 'Therefore', category: 'Math', htmlEntity: '&there4;' },
  { char: '∵', name: 'Because', category: 'Math' },
  { char: '≅', name: 'Approximately Equal To', category: 'Math', htmlEntity: '&cong;' },
  { char: '⋅', name: 'Dot Operator', category: 'Math', htmlEntity: '&sdot;' },
  { char: '½', name: 'Vulgar Fraction One Half', category: 'Math', htmlEntity: '&frac12;' },
  { char: '¼', name: 'Vulgar Fraction One Quarter', category: 'Math', htmlEntity: '&frac14;' },

  // Currency (34)
  { char: '$', name: 'Dollar Sign', category: 'Currency' },
  { char: '¢', name: 'Cent Sign', category: 'Currency', htmlEntity: '&cent;' },
  { char: '£', name: 'Pound Sign', category: 'Currency', htmlEntity: '&pound;' },
  { char: '€', name: 'Euro Sign', category: 'Currency', htmlEntity: '&euro;' },
  { char: '¥', name: 'Yen / Yuan Sign', category: 'Currency', htmlEntity: '&yen;' },
  { char: '฿', name: 'Thai Baht Sign', category: 'Currency' },
  { char: '₩', name: 'Korean Won Sign', category: 'Currency' },
  { char: '₹', name: 'Indian Rupee Sign', category: 'Currency' },
  { char: '₽', name: 'Russian Ruble Sign', category: 'Currency' },
  { char: '₺', name: 'Turkish Lira Sign', category: 'Currency' },
  { char: '₴', name: 'Ukrainian Hryvnia Sign', category: 'Currency' },
  { char: '₫', name: 'Vietnamese Dong Sign', category: 'Currency' },
  { char: '₱', name: 'Philippine Peso Sign', category: 'Currency' },
  { char: '₦', name: 'Nigerian Naira Sign', category: 'Currency' },
  { char: '₲', name: 'Paraguayan Guarani Sign', category: 'Currency' },
  { char: '₵', name: 'Ghanaian Cedi Sign', category: 'Currency' },
  { char: '₸', name: 'Kazakhstani Tenge Sign', category: 'Currency' },
  { char: '₼', name: 'Azerbaijani Manat Sign', category: 'Currency' },
  { char: '₾', name: 'Georgian Lari Sign', category: 'Currency' },
  { char: '₿', name: 'Bitcoin Sign', category: 'Currency' },
  { char: '¤', name: 'Generic Currency Sign', category: 'Currency', htmlEntity: '&curren;' },
  { char: 'ƒ', name: 'Latin Small Letter F with Hook (Florin)', category: 'Currency', htmlEntity: '&fnof;' },
  { char: '₡', name: 'Costa Rican Colon Sign', category: 'Currency' },
  { char: '₣', name: 'French Franc Sign', category: 'Currency' },
  { char: '₤', name: 'Lira Sign', category: 'Currency' },
  { char: '₥', name: 'Mill Sign', category: 'Currency' },
  { char: '₧', name: 'Peseta Sign', category: 'Currency' },
  { char: '₨', name: 'Rupee Sign', category: 'Currency' },
  { char: '₪', name: 'Israeli New Sheqel Sign', category: 'Currency' },
  { char: '₭', name: 'Lao Kip Sign', category: 'Currency' },
  { char: '₮', name: 'Mongolian Tugrik Sign', category: 'Currency' },
  { char: '₰', name: 'German Penny Sign', category: 'Currency' },
  { char: '₳', name: 'Argentine Austral Sign', category: 'Currency' },
  { char: '₷', name: 'Spesmilo Sign', category: 'Currency' },

  // Box Drawing (58)
  { char: '─', name: 'Box Drawings Light Horizontal', category: 'Box Drawing' },
  { char: '━', name: 'Box Drawings Heavy Horizontal', category: 'Box Drawing' },
  { char: '│', name: 'Box Drawings Light Vertical', category: 'Box Drawing' },
  { char: '┃', name: 'Box Drawings Heavy Vertical', category: 'Box Drawing' },
  { char: '┄', name: 'Box Drawings Light Triple Dash Horizontal', category: 'Box Drawing' },
  { char: '┅', name: 'Box Drawings Heavy Triple Dash Horizontal', category: 'Box Drawing' },
  { char: '┆', name: 'Box Drawings Light Triple Dash Vertical', category: 'Box Drawing' },
  { char: '┇', name: 'Box Drawings Heavy Triple Dash Vertical', category: 'Box Drawing' },
  { char: '┌', name: 'Box Drawings Light Down and Right', category: 'Box Drawing' },
  { char: '┍', name: 'Box Drawings Down Light and Right Heavy', category: 'Box Drawing' },
  { char: '┎', name: 'Box Drawings Down Heavy and Right Light', category: 'Box Drawing' },
  { char: '┏', name: 'Box Drawings Heavy Down and Right', category: 'Box Drawing' },
  { char: '┐', name: 'Box Drawings Light Down and Left', category: 'Box Drawing' },
  { char: '┑', name: 'Box Drawings Down Light and Left Heavy', category: 'Box Drawing' },
  { char: '┒', name: 'Box Drawings Down Heavy and Left Light', category: 'Box Drawing' },
  { char: '┓', name: 'Box Drawings Heavy Down and Left', category: 'Box Drawing' },
  { char: '└', name: 'Box Drawings Light Up and Right', category: 'Box Drawing' },
  { char: '┕', name: 'Box Drawings Up Light and Right Heavy', category: 'Box Drawing' },
  { char: '┖', name: 'Box Drawings Up Heavy and Right Light', category: 'Box Drawing' },
  { char: '┗', name: 'Box Drawings Heavy Up and Right', category: 'Box Drawing' },
  { char: '┘', name: 'Box Drawings Light Up and Left', category: 'Box Drawing' },
  { char: '┙', name: 'Box Drawings Up Light and Left Heavy', category: 'Box Drawing' },
  { char: '┚', name: 'Box Drawings Up Heavy and Left Light', category: 'Box Drawing' },
  { char: '┛', name: 'Box Drawings Heavy Up and Left', category: 'Box Drawing' },
  { char: '├', name: 'Box Drawings Light Vertical and Right', category: 'Box Drawing' },
  { char: '┝', name: 'Box Drawings Vertical Light and Right Heavy', category: 'Box Drawing' },
  { char: '┠', name: 'Box Drawings Vertical Heavy and Right Light', category: 'Box Drawing' },
  { char: '┣', name: 'Box Drawings Heavy Vertical and Right', category: 'Box Drawing' },
  { char: '┤', name: 'Box Drawings Light Vertical and Left', category: 'Box Drawing' },
  { char: '┥', name: 'Box Drawings Vertical Light and Left Heavy', category: 'Box Drawing' },
  { char: '┨', name: 'Box Drawings Vertical Heavy and Left Light', category: 'Box Drawing' },
  { char: '┫', name: 'Box Drawings Heavy Vertical and Left', category: 'Box Drawing' },
  { char: '┬', name: 'Box Drawings Light Down and Horizontal', category: 'Box Drawing' },
  { char: '┯', name: 'Box Drawings Down Light and Horizontal Heavy', category: 'Box Drawing' },
  { char: '┳', name: 'Box Drawings Heavy Down and Horizontal', category: 'Box Drawing' },
  { char: '┴', name: 'Box Drawings Light Up and Horizontal', category: 'Box Drawing' },
  { char: '┷', name: 'Box Drawings Up Light and Horizontal Heavy', category: 'Box Drawing' },
  { char: '┻', name: 'Box Drawings Heavy Up and Horizontal', category: 'Box Drawing' },
  { char: '┼', name: 'Box Drawings Light Vertical and Horizontal', category: 'Box Drawing' },
  { char: '╋', name: 'Box Drawings Heavy Vertical and Horizontal', category: 'Box Drawing' },
  { char: '═', name: 'Box Drawings Double Horizontal', category: 'Box Drawing' },
  { char: '║', name: 'Box Drawings Double Vertical', category: 'Box Drawing' },
  { char: '╔', name: 'Box Drawings Double Down and Right', category: 'Box Drawing' },
  { char: '╗', name: 'Box Drawings Double Down and Left', category: 'Box Drawing' },
  { char: '╚', name: 'Box Drawings Double Up and Right', category: 'Box Drawing' },
  { char: '╝', name: 'Box Drawings Double Up and Left', category: 'Box Drawing' },
  { char: '╠', name: 'Box Drawings Double Vertical and Right', category: 'Box Drawing' },
  { char: '╣', name: 'Box Drawings Double Vertical and Left', category: 'Box Drawing' },
  { char: '╦', name: 'Box Drawings Double Down and Horizontal', category: 'Box Drawing' },
  { char: '╩', name: 'Box Drawings Double Up and Horizontal', category: 'Box Drawing' },
  { char: '╬', name: 'Box Drawings Double Vertical and Horizontal', category: 'Box Drawing' },
  { char: '▀', name: 'Upper Half Block', category: 'Box Drawing' },
  { char: '▄', name: 'Lower Half Block', category: 'Box Drawing' },
  { char: '█', name: 'Full Block', category: 'Box Drawing' },
  { char: '▌', name: 'Left Half Block', category: 'Box Drawing' },
  { char: '▐', name: 'Right Half Block', category: 'Box Drawing' },
  { char: '░', name: 'Light Shade', category: 'Box Drawing' },
  { char: '▒', name: 'Medium Shade', category: 'Box Drawing' },
  { char: '▓', name: 'Dark Shade', category: 'Box Drawing' },

  // Punctuation (42)
  { char: '—', name: 'Em Dash', category: 'Punctuation', htmlEntity: '&mdash;' },
  { char: '–', name: 'En Dash', category: 'Punctuation', htmlEntity: '&ndash;' },
  { char: '―', name: 'Horizontal Bar', category: 'Punctuation' },
  { char: '‐', name: 'Hyphen', category: 'Punctuation' },
  { char: '‑', name: 'Non-Breaking Hyphen', category: 'Punctuation' },
  { char: '…', name: 'Horizontal Ellipsis', category: 'Punctuation', htmlEntity: '&hellip;' },
  { char: '·', name: 'Middle Dot', category: 'Punctuation', htmlEntity: '&middot;' },
  { char: '•', name: 'Bullet', category: 'Punctuation', htmlEntity: '&bull;' },
  { char: '‣', name: 'Triangular Bullet', category: 'Punctuation' },
  { char: '⁃', name: 'Hyphen Bullet', category: 'Punctuation' },
  { char: '‹', name: 'Single Left-Pointing Angle Quotation Mark', category: 'Punctuation', htmlEntity: '&lsaquo;' },
  { char: '›', name: 'Single Right-Pointing Angle Quotation Mark', category: 'Punctuation', htmlEntity: '&rsaquo;' },
  { char: '«', name: 'Left-Pointing Double Angle Quotation Mark', category: 'Punctuation', htmlEntity: '&laquo;' },
  { char: '»', name: 'Right-Pointing Double Angle Quotation Mark', category: 'Punctuation', htmlEntity: '&raquo;' },
  { char: '‘', name: 'Left Single Quotation Mark', category: 'Punctuation', htmlEntity: '&lsquo;' },
  { char: '’', name: 'Right Single Quotation Mark', category: 'Punctuation', htmlEntity: '&rsquo;' },
  { char: '‚', name: 'Single Low-9 Quotation Mark', category: 'Punctuation', htmlEntity: '&sbquo;' },
  { char: '“', name: 'Left Double Quotation Mark', category: 'Punctuation', htmlEntity: '&ldquo;' },
  { char: '”', name: 'Right Double Quotation Mark', category: 'Punctuation', htmlEntity: '&rdquo;' },
  { char: '„', name: 'Double Low-9 Quotation Mark', category: 'Punctuation', htmlEntity: '&bdquo;' },
  { char: '′', name: 'Prime (Feet / Minutes)', category: 'Punctuation', htmlEntity: '&prime;' },
  { char: '″', name: 'Double Prime (Inches / Seconds)', category: 'Punctuation', htmlEntity: '&Prime;' },
  { char: '‴', name: 'Triple Prime', category: 'Punctuation' },
  { char: '§', name: 'Section Sign', category: 'Punctuation', htmlEntity: '&sect;' },
  { char: '¶', name: 'Pilcrow / Paragraph Sign', category: 'Punctuation', htmlEntity: '&para;' },
  { char: '†', name: 'Dagger', category: 'Punctuation', htmlEntity: '&dagger;' },
  { char: '‡', name: 'Double Dagger', category: 'Punctuation', htmlEntity: '&Dagger;' },
  { char: '※', name: 'Reference Mark', category: 'Punctuation' },
  { char: '‽', name: 'Interrobang', category: 'Punctuation' },
  { char: '¡', name: 'Inverted Exclamation Mark', category: 'Punctuation', htmlEntity: '&iexcl;' },
  { char: '¿', name: 'Inverted Question Mark', category: 'Punctuation', htmlEntity: '&iquest;' },
  { char: '¦', name: 'Broken Bar', category: 'Punctuation', htmlEntity: '&brvbar;' },
  { char: '‾', name: 'Overline', category: 'Punctuation', htmlEntity: '&oline;' },
  { char: 'ª', name: 'Feminine Ordinal Indicator', category: 'Punctuation', htmlEntity: '&ordf;' },
  { char: 'º', name: 'Masculine Ordinal Indicator', category: 'Punctuation', htmlEntity: '&ordm;' },
  { char: 'ฯ', name: 'Thai Character Paiyannoi', category: 'Punctuation' },
  { char: 'ๆ', name: 'Thai Character Maiyamok', category: 'Punctuation' },
  { char: '๏', name: 'Thai Character Fongman', category: 'Punctuation' },
  { char: '๚', name: 'Thai Character Angkhankhu', category: 'Punctuation' },
  { char: '๛', name: 'Thai Character Khomut', category: 'Punctuation' },
  { char: '⁑', name: 'Two Asterisks Aligned Vertically', category: 'Punctuation' },
  { char: '⁂', name: 'Asterism', category: 'Punctuation' },

  // Greek (49)
  { char: 'Α', name: 'Greek Capital Letter Alpha', category: 'Greek', htmlEntity: '&Alpha;' },
  { char: 'Β', name: 'Greek Capital Letter Beta', category: 'Greek', htmlEntity: '&Beta;' },
  { char: 'Γ', name: 'Greek Capital Letter Gamma', category: 'Greek', htmlEntity: '&Gamma;' },
  { char: 'Δ', name: 'Greek Capital Letter Delta', category: 'Greek', htmlEntity: '&Delta;' },
  { char: 'Ε', name: 'Greek Capital Letter Epsilon', category: 'Greek', htmlEntity: '&Epsilon;' },
  { char: 'Ζ', name: 'Greek Capital Letter Zeta', category: 'Greek', htmlEntity: '&Zeta;' },
  { char: 'Η', name: 'Greek Capital Letter Eta', category: 'Greek', htmlEntity: '&Eta;' },
  { char: 'Θ', name: 'Greek Capital Letter Theta', category: 'Greek', htmlEntity: '&Theta;' },
  { char: 'Ι', name: 'Greek Capital Letter Iota', category: 'Greek', htmlEntity: '&Iota;' },
  { char: 'Κ', name: 'Greek Capital Letter Kappa', category: 'Greek', htmlEntity: '&Kappa;' },
  { char: 'Λ', name: 'Greek Capital Letter Lambda', category: 'Greek', htmlEntity: '&Lambda;' },
  { char: 'Μ', name: 'Greek Capital Letter Mu', category: 'Greek', htmlEntity: '&Mu;' },
  { char: 'Ν', name: 'Greek Capital Letter Nu', category: 'Greek', htmlEntity: '&Nu;' },
  { char: 'Ξ', name: 'Greek Capital Letter Xi', category: 'Greek', htmlEntity: '&Xi;' },
  { char: 'Ο', name: 'Greek Capital Letter Omicron', category: 'Greek', htmlEntity: '&Omicron;' },
  { char: 'Π', name: 'Greek Capital Letter Pi', category: 'Greek', htmlEntity: '&Pi;' },
  { char: 'Ρ', name: 'Greek Capital Letter Rho', category: 'Greek', htmlEntity: '&Rho;' },
  { char: 'Σ', name: 'Greek Capital Letter Sigma', category: 'Greek', htmlEntity: '&Sigma;' },
  { char: 'Τ', name: 'Greek Capital Letter Tau', category: 'Greek', htmlEntity: '&Tau;' },
  { char: 'Υ', name: 'Greek Capital Letter Upsilon', category: 'Greek', htmlEntity: '&Upsilon;' },
  { char: 'Φ', name: 'Greek Capital Letter Phi', category: 'Greek', htmlEntity: '&Phi;' },
  { char: 'Χ', name: 'Greek Capital Letter Chi', category: 'Greek', htmlEntity: '&Chi;' },
  { char: 'Ψ', name: 'Greek Capital Letter Psi', category: 'Greek', htmlEntity: '&Psi;' },
  { char: 'Ω', name: 'Greek Capital Letter Omega', category: 'Greek', htmlEntity: '&Omega;' },
  { char: 'α', name: 'Greek Small Letter Alpha', category: 'Greek', htmlEntity: '&alpha;' },
  { char: 'β', name: 'Greek Small Letter Beta', category: 'Greek', htmlEntity: '&beta;' },
  { char: 'γ', name: 'Greek Small Letter Gamma', category: 'Greek', htmlEntity: '&gamma;' },
  { char: 'δ', name: 'Greek Small Letter Delta', category: 'Greek', htmlEntity: '&delta;' },
  { char: 'ε', name: 'Greek Small Letter Epsilon', category: 'Greek', htmlEntity: '&epsilon;' },
  { char: 'ζ', name: 'Greek Small Letter Zeta', category: 'Greek', htmlEntity: '&zeta;' },
  { char: 'η', name: 'Greek Small Letter Eta', category: 'Greek', htmlEntity: '&eta;' },
  { char: 'θ', name: 'Greek Small Letter Theta', category: 'Greek', htmlEntity: '&theta;' },
  { char: 'ι', name: 'Greek Small Letter Iota', category: 'Greek', htmlEntity: '&iota;' },
  { char: 'κ', name: 'Greek Small Letter Kappa', category: 'Greek', htmlEntity: '&kappa;' },
  { char: 'λ', name: 'Greek Small Letter Lambda', category: 'Greek', htmlEntity: '&lambda;' },
  { char: 'μ', name: 'Greek Small Letter Mu', category: 'Greek', htmlEntity: '&mu;' },
  { char: 'ν', name: 'Greek Small Letter Nu', category: 'Greek', htmlEntity: '&nu;' },
  { char: 'ξ', name: 'Greek Small Letter Xi', category: 'Greek', htmlEntity: '&xi;' },
  { char: 'ο', name: 'Greek Small Letter Omicron', category: 'Greek', htmlEntity: '&omicron;' },
  { char: 'π', name: 'Greek Small Letter Pi', category: 'Greek', htmlEntity: '&pi;' },
  { char: 'ρ', name: 'Greek Small Letter Rho', category: 'Greek', htmlEntity: '&rho;' },
  { char: 'σ', name: 'Greek Small Letter Sigma', category: 'Greek', htmlEntity: '&sigma;' },
  { char: 'ς', name: 'Greek Small Letter Final Sigma', category: 'Greek', htmlEntity: '&sigmaf;' },
  { char: 'τ', name: 'Greek Small Letter Tau', category: 'Greek', htmlEntity: '&tau;' },
  { char: 'υ', name: 'Greek Small Letter Upsilon', category: 'Greek', htmlEntity: '&upsilon;' },
  { char: 'φ', name: 'Greek Small Letter Phi', category: 'Greek', htmlEntity: '&phi;' },
  { char: 'χ', name: 'Greek Small Letter Chi', category: 'Greek', htmlEntity: '&chi;' },
  { char: 'ψ', name: 'Greek Small Letter Psi', category: 'Greek', htmlEntity: '&psi;' },
  { char: 'ω', name: 'Greek Small Letter Omega', category: 'Greek', htmlEntity: '&omega;' },

  // Checkmarks (22)
  { char: '✓', name: 'Check Mark', category: 'Checkmarks' },
  { char: '✔', name: 'Heavy Check Mark', category: 'Checkmarks' },
  { char: '✕', name: 'Multiplication X', category: 'Checkmarks' },
  { char: '✖', name: 'Heavy Multiplication X', category: 'Checkmarks' },
  { char: '✗', name: 'Ballot X', category: 'Checkmarks' },
  { char: '✘', name: 'Heavy Ballot X', category: 'Checkmarks' },
  { char: '☐', name: 'Ballot Box', category: 'Checkmarks' },
  { char: '☑', name: 'Ballot Box with Check', category: 'Checkmarks' },
  { char: '☒', name: 'Ballot Box with X', category: 'Checkmarks' },
  { char: '○', name: 'White Circle', category: 'Checkmarks' },
  { char: '◎', name: 'Bullseye', category: 'Checkmarks' },
  { char: '●', name: 'Black Circle', category: 'Checkmarks' },
  { char: '◉', name: 'Fisheye', category: 'Checkmarks' },
  { char: '◌', name: 'Dotted Circle', category: 'Checkmarks' },
  { char: '◯', name: 'Large Circle', category: 'Checkmarks' },
  { char: '□', name: 'White Square', category: 'Checkmarks' },
  { char: '■', name: 'Black Square', category: 'Checkmarks' },
  { char: '▢', name: 'White Square with Rounded Corners', category: 'Checkmarks' },
  { char: '▣', name: 'White Square Containing Black Small Square', category: 'Checkmarks' },
  { char: '▪', name: 'Black Small Square', category: 'Checkmarks' },
  { char: '▫', name: 'White Small Square', category: 'Checkmarks' },
  { char: '❖', name: 'Black Diamond Minus White X', category: 'Checkmarks' },

  // Symbols (42)
  { char: '©', name: 'Copyright Sign', category: 'Symbols', htmlEntity: '&copy;' },
  { char: '®', name: 'Registered Sign', category: 'Symbols', htmlEntity: '&reg;' },
  { char: '™', name: 'Trade Mark Sign', category: 'Symbols', htmlEntity: '&trade;' },
  { char: '℠', name: 'Service Mark', category: 'Symbols' },
  { char: '℗', name: 'Sound Recording Copyright', category: 'Symbols' },
  { char: '№', name: 'Numero Sign', category: 'Symbols' },
  { char: '℃', name: 'Degree Celsius', category: 'Symbols' },
  { char: '℉', name: 'Degree Fahrenheit', category: 'Symbols' },
  { char: '⌘', name: 'Place of Interest / Command Key', category: 'Symbols' },
  { char: '⌥', name: 'Option Key', category: 'Symbols' },
  { char: '⇧', name: 'Upwards White Arrow / Shift Key', category: 'Symbols' },
  { char: '⌃', name: 'Up Arrowhead / Control Key', category: 'Symbols' },
  { char: '⏎', name: 'Return Symbol', category: 'Symbols' },
  { char: '⌫', name: 'Erase to the Left / Backspace', category: 'Symbols' },
  { char: '⌦', name: 'Erase to the Right / Delete', category: 'Symbols' },
  { char: '⎋', name: 'Broken Circle with Northwest Arrow / Esc', category: 'Symbols' },
  { char: '⇥', name: 'Rightwards Arrow to Bar / Tab', category: 'Symbols' },
  { char: '⇤', name: 'Leftwards Arrow to Bar / Backtab', category: 'Symbols' },
  { char: '★', name: 'Black Star', category: 'Symbols' },
  { char: '☆', name: 'White Star', category: 'Symbols' },
  { char: '✦', name: 'Black Four Pointed Star', category: 'Symbols' },
  { char: '✧', name: 'White Four Pointed Star', category: 'Symbols' },
  { char: '♠', name: 'Black Spade Suit', category: 'Symbols', htmlEntity: '&spades;' },
  { char: '♡', name: 'White Heart Suit', category: 'Symbols' },
  { char: '♢', name: 'White Diamond Suit', category: 'Symbols' },
  { char: '♣', name: 'Black Club Suit', category: 'Symbols', htmlEntity: '&clubs;' },
  { char: '♤', name: 'White Spade Suit', category: 'Symbols' },
  { char: '♥', name: 'Black Heart Suit', category: 'Symbols', htmlEntity: '&hearts;' },
  { char: '♦', name: 'Black Diamond Suit', category: 'Symbols', htmlEntity: '&diams;' },
  { char: '♧', name: 'White Club Suit', category: 'Symbols' },
  { char: '♩', name: 'Quarter Note', category: 'Symbols' },
  { char: '♪', name: 'Eighth Note', category: 'Symbols' },
  { char: '♫', name: 'Beamed Eighth Notes', category: 'Symbols' },
  { char: '♬', name: 'Beamed Sixteenth Notes', category: 'Symbols' },
  { char: '♭', name: 'Music Flat Sign', category: 'Symbols' },
  { char: '♮', name: 'Music Natural Sign', category: 'Symbols' },
  { char: '♯', name: 'Music Sharp Sign', category: 'Symbols' },
  { char: '▲', name: 'Black Up-Pointing Triangle', category: 'Symbols' },
  { char: '△', name: 'White Up-Pointing Triangle', category: 'Symbols' },
  { char: '▼', name: 'Black Down-Pointing Triangle', category: 'Symbols' },
  { char: '◆', name: 'Black Diamond', category: 'Symbols' },
  { char: '◇', name: 'White Diamond', category: 'Symbols' },
];
