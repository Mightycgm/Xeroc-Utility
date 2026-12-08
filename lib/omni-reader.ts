import { ALL_TOOLS, type ToolItem } from './tools-registry';
import {
  detectMagicBytes,
  inspectFileMagicBytes,
  type MagicByteResult,
} from './engines/magic-bytes';

export { detectMagicBytes, inspectFileMagicBytes, type MagicByteResult };

export interface OmniAnswer {
  label: string;
  value: string;
  toolId: string;
  swatchHex?: string;
  carryType?: 'colour' | 'text';
  carryValue?: string;
}

function clamp255(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function parseColorString(raw: string): { hex: string; rgb: string } | null {
  const s = raw.trim();
  const hexMatch = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    let h = hexMatch[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const hex = `#${h.toUpperCase()}`;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return { hex, rgb: `rgb(${r}, ${g}, ${b})` };
  }
  const rgbMatch = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgbMatch) {
    const r = clamp255(Number(rgbMatch[1]));
    const g = clamp255(Number(rgbMatch[2]));
    const b = clamp255(Number(rgbMatch[3]));
    return { hex: rgbToHex(r, g, b), rgb: `rgb(${r}, ${g}, ${b})` };
  }
  const hslMatch = s.match(/^hsla?\(\s*(\d{1,3})\s*,\s*(\d{1,3})%?\s*,\s*(\d{1,3})%?/i);
  if (hslMatch) {
    const [r, g, b] = hslToRgb(Number(hslMatch[1]) % 360, Number(hslMatch[2]), Number(hslMatch[3]));
    return { hex: rgbToHex(r, g, b), rgb: `rgb(${r}, ${g}, ${b})` };
  }
  return null;
}

export function analyzeOmniInput(raw: string): OmniAnswer[] {
  const text = raw.trim();
  if (!text) return [];
  const answers: OmniAnswer[] = [];

  // 0. URL detection -> offer "Is This Link Safe?"
  if (/^https?:\/\/\S+$/i.test(text)) {
    answers.push({
      label: 'Check Link Safety',
      value: `Inspect ${text.slice(0, 64)}${text.length > 64 ? '...' : ''} (redirects, threat DNS & preview)`,
      toolId: 'link-checker',
      carryType: 'text',
      carryValue: text,
    });
  }

  // 1. Color detection
  const color = parseColorString(text);
  if (color) {
    answers.push({
      label: 'Colour Detected',
      value: `${color.hex} · ${color.rgb}`,
      toolId: 'colour-atlas',
      swatchHex: color.hex,
      carryType: 'colour',
      carryValue: color.hex,
    });
    answers.push({
      label: 'Check Contrast',
      value: `Test ${color.hex} WCAG AA / AAA`,
      toolId: 'contrast-checker',
      swatchHex: color.hex,
      carryType: 'colour',
      carryValue: color.hex,
    });
    answers.push({
      label: 'Tailwind Scale',
      value: `Generate 50–950 shades for ${color.hex}`,
      toolId: 'tailwind-shades',
      swatchHex: color.hex,
      carryType: 'colour',
      carryValue: color.hex,
    });
  }

  // 2. Unix Timestamp (10 or 13 digits)
  if (/^\d{10}$/.test(text) || /^\d{13}$/.test(text)) {
    const ms = text.length === 10 ? Number(text) * 1000 : Number(text);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      answers.push({
        label: 'Unix Timestamp',
        value: `${d.toISOString()} (${d.toLocaleString()})`,
        toolId: 'time-calc',
        carryType: 'text',
        carryValue: text,
      });
    }
  }

  // 3. JSON detection
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      const parsed = JSON.parse(text);
      const summary = Array.isArray(parsed)
        ? `Valid JSON Array (${parsed.length} items)`
        : `Valid JSON Object (${Object.keys(parsed).length} keys)`;
      answers.push({
        label: 'JSON Valid',
        value: summary,
        toolId: 'json-formatter',
        carryType: 'text',
        carryValue: text,
      });
    } catch {
      // ignore invalid JSON
    }
  }

  // 4. Base64 decode preview (at least 8 chars, valid b64, printable UTF-8)
  if (text.length >= 8 && text.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
    try {
      const decoded = decodeURIComponent(escape(atob(text)));
      if (/^[\x20-\x7E\u0E00-\u0E7F\r\n\t]+$/.test(decoded) && decoded !== text) {
        answers.push({
          label: 'Base64 Decoded',
          value: decoded.slice(0, 80) + (decoded.length > 80 ? '...' : ''),
          toolId: 'encoder',
          carryType: 'text',
          carryValue: text,
        });
      }
    } catch {
      // not valid utf-8 base64
    }
  }

  // 5. Simple arithmetic expression
  if (/^[\d\s+\-*/().%^]+$/.test(text) && /[+\-*/%^]/.test(text)) {
    try {
      const clean = text.replace(/\^/g, '**');
      // Safe arithmetic-only evaluation (only digits/operators matched above)
      const val = Function(`"use strict"; return (${clean});`)();
      if (typeof val === 'number' && Number.isFinite(val)) {
        answers.push({
          label: 'Expression Result',
          value: `= ${val}`,
          toolId: 'algebra-calc',
          carryType: 'text',
          carryValue: text,
        });
      }
    } catch {
      // ignore incomplete math
    }
  }

  return answers;
}

export function matchToolsForQuery(query: string): ToolItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return ALL_TOOLS.filter((tool) => {
    const hay = [
      tool.name,
      tool.id,
      tool.description,
      tool.categoryId,
      ...(tool.keywords || []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

export function matchToolsForFile(file: File, magic?: MagicByteResult): ToolItem[] {
  const name = file.name.toLowerCase();
  const declaredType = file.type.toLowerCase();
  const detectedType = magic?.detected ? magic.mime.toLowerCase() : '';
  const detectedExts = magic?.detected ? magic.extensions.map((ext) => `.${ext.toLowerCase()}`) : [];

  return ALL_TOOLS.filter((tool) => {
    if (!tool.accepts || tool.accepts.length === 0) return false;
    return tool.accepts.some((rule) => {
      const r = rule.toLowerCase();
      if (r === '*/*' || r === '*') return true;
      if (r.endsWith('/*')) {
        const prefix = r.slice(0, -1);
        return declaredType.startsWith(prefix) || (detectedType !== '' && detectedType.startsWith(prefix));
      }
      if (r.startsWith('.')) {
        return name.endsWith(r) || detectedExts.includes(r);
      }
      return declaredType === r || (detectedType !== '' && detectedType === r);
    });
  });
}

export async function matchToolsForFileAsync(
  file: File
): Promise<{ tools: ToolItem[]; magic: MagicByteResult }> {
  const magic = await inspectFileMagicBytes(file);
  const tools = matchToolsForFile(file, magic);
  return { tools, magic };
}
