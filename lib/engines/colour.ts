import { colornames as COLOR_NAME_LIST } from 'color-name-list';

export type Triple = [number, number, number];
export type Quad = [number, number, number, number];

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function normaliseHex(input: string): string | null {
  const s = input.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) {
    return (
      '#' +
      s
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  if (/^[0-9a-f]{6}$/i.test(s)) {
    return '#' + s.toUpperCase();
  }
  return null;
}

export function hexToRgb(hex: string): Triple | null {
  const norm = normaliseHex(hex);
  if (!norm) return null;
  const n = norm.slice(1);
  return [
    parseInt(n.slice(0, 2), 16),
    parseInt(n.slice(2, 4), 16),
    parseInt(n.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((c) =>
        Math.round(clamp(c, 0, 255))
          .toString(16)
          .padStart(2, '0')
          .toUpperCase()
      )
      .join('')
  );
}

export function hexToRgbaCss(hex: string, alpha = 1): string {
  const rgb = hexToRgb(hex) ?? [0, 0, 0];
  const a = clamp(alpha, 0, 1);
  if (a >= 0.999) return normaliseHex(hex) ?? '#000000';
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(a.toFixed(2))})`;
}

export function srgbToLinear(c: number): number {
  const v = clamp(c, 0, 255) / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  const v =
    c <= 0.0031308
      ? 12.92 * c
      : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
  return Math.round(clamp(v * 255, 0, 255));
}

export function rgbToHsl(r: number, g: number, b: number): Triple {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
        break;
      case gn:
        h = ((bn - rn) / d + 2) / 6;
        break;
      case bn:
        h = ((rn - gn) / d + 4) / 6;
        break;
    }
  }
  return [h * 360, s * 100, l * 100];
}

export function hslToRgb(h: number, s: number, l: number): Triple {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

export function rgbToHsv(r: number, g: number, b: number): Triple {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;

  if (max !== min) {
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
        break;
      case gn:
        h = ((bn - rn) / d + 2) / 6;
        break;
      case bn:
        h = ((rn - gn) / d + 4) / 6;
        break;
    }
  }
  return [h * 360, s * 100, max * 100];
}

export function hsvToRgb(h: number, s: number, v: number): Triple {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) [rp, gp, bp] = [c, x, 0];
  else if (hn < 120) [rp, gp, bp] = [x, c, 0];
  else if (hn < 180) [rp, gp, bp] = [0, c, x];
  else if (hn < 240) [rp, gp, bp] = [0, x, c];
  else if (hn < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];

  return [
    Math.round((rp + m) * 255),
    Math.round((gp + m) * 255),
    Math.round((bp + m) * 255),
  ];
}

export function rgbToCmyk(r: number, g: number, b: number): Quad {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 0.9999) return [0, 0, 0, 100];
  return [
    Math.round(((1 - rn - k) / (1 - k)) * 100),
    Math.round(((1 - gn - k) / (1 - k)) * 100),
    Math.round(((1 - bn - k) / (1 - k)) * 100),
    Math.round(k * 100),
  ];
}

export function cmykToRgb(c: number, m: number, y: number, k: number): Triple {
  const cn = clamp(c, 0, 100) / 100;
  const mn = clamp(m, 0, 100) / 100;
  const yn = clamp(y, 0, 100) / 100;
  const kn = clamp(k, 0, 100) / 100;
  return [
    Math.round(255 * (1 - cn) * (1 - kn)),
    Math.round(255 * (1 - mn) * (1 - kn)),
    Math.round(255 * (1 - yn) * (1 - kn)),
  ];
}

export function rgbToOklab(r: number, g: number, b: number): Triple {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToLinearRgb(L: number, a: number, b: number): Triple {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function oklabToRgb(L: number, a: number, b: number): Triple {
  return oklabToLinearRgb(L, a, b).map(linearToSrgb) as Triple;
}

export function labToLch(l: number, a: number, b: number): Triple {
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return [l, Math.sqrt(a * a + b * b), h];
}

export function lchToLab(l: number, c: number, h: number): Triple {
  const rad = (h * Math.PI) / 180;
  return [l, c * Math.cos(rad), c * Math.sin(rad)];
}

export function rgbToOklch(r: number, g: number, b: number): Triple {
  return labToLch(...rgbToOklab(r, g, b));
}

export function oklchToRgb(l: number, c: number, h: number): Triple {
  return oklabToRgb(...lchToLab(l, c, h));
}

export function oklchToHex(l: number, c: number, h: number): string {
  const cL = clamp(l, 0, 1);
  const cC = clamp(c, 0, 0.4);
  const cH = ((h % 360) + 360) % 360;
  return rgbToHex(...oklchToRgb(cL, cC, cH));
}

export function maxOklchChroma(l: number, h: number): number {
  let lo = 0;
  let hi = 0.5;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const inGamut = oklabToLinearRgb(...lchToLab(l, mid, h)).every(
      (v) => v >= -1e-5 && v <= 1 + 1e-5
    );
    if (inGamut) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function detectColourHex(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const hex = normaliseHex(trimmed);
  if (hex) return hex;

  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i.exec(trimmed);
  if (rgbMatch) {
    return rgbToHex(Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]));
  }

  const hslMatch = /^hsla?\(\s*(-?[\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%?\s*[,\s]\s*([\d.]+)%?/i.exec(trimmed);
  if (hslMatch) {
    return rgbToHex(...hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3])));
  }

  const hsvMatch = /^hsva?\(\s*(-?[\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%?\s*[,\s]\s*([\d.]+)%?/i.exec(trimmed);
  if (hsvMatch) {
    return rgbToHex(...hsvToRgb(Number(hsvMatch[1]), Number(hsvMatch[2]), Number(hsvMatch[3])));
  }

  const oklchMatch = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+(-?[\d.]+)/i.exec(trimmed);
  if (oklchMatch) {
    const lRaw = Number(oklchMatch[1]);
    const l = oklchMatch[2] === '%' ? lRaw / 100 : lRaw;
    return oklchToHex(l, Number(oklchMatch[3]), Number(oklchMatch[4]));
  }

  const cmykMatch = /^cmyk\(\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*\)$/i.exec(trimmed);
  if (cmykMatch) {
    return rgbToHex(
      ...cmykToRgb(
        Number(cmykMatch[1]),
        Number(cmykMatch[2]),
        Number(cmykMatch[3]),
        Number(cmykMatch[4])
      )
    );
  }

  const named = NAMED_COLOURS.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
  if (named) return named.hex;

  return null;
}

export function randomHex(): string {
  return (
    '#' +
    Math.floor(Math.random() * 0xffffff)
      .toString(16)
      .padStart(6, '0')
      .toUpperCase()
  );
}

// WCAG 2.1 relative luminance & contrast
export function luminance(r: number, g: number, b: number): number {
  const [lr, lg, lb] = [r, g, b].map((c) => {
    const v = clamp(c, 0, 255) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }) as Triple;
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return 1;
  const lumA = luminance(...rgbA);
  const lumB = luminance(...rgbB);
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

export interface WcagReport {
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
  uiComponents: boolean;
  rating: 'AAA' | 'AA' | 'AA Large' | 'Fail';
}

export function evaluateWcag(fgHex: string, bgHex: string): WcagReport {
  const ratio = contrastRatio(fgHex, bgHex);
  const aaNormal = ratio >= 4.5;
  const aaLarge = ratio >= 3.0;
  const aaaNormal = ratio >= 7.0;
  const aaaLarge = ratio >= 4.5;
  const uiComponents = ratio >= 3.0;
  const rating: WcagReport['rating'] = aaaNormal
    ? 'AAA'
    : aaNormal
      ? 'AA'
      : aaLarge
        ? 'AA Large'
        : 'Fail';
  return { ratio, aaNormal, aaLarge, aaaNormal, aaaLarge, uiComponents, rating };
}

export function contrastText(hex: string): '#000000' | '#FFFFFF' {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#000000';
  return luminance(...rgb) > 0.32 ? '#000000' : '#FFFFFF';
}

// Tints & Shades 10-step scale
export function generateTintsAndShades(hex: string, steps = 10): { tints: string[]; shades: string[] } {
  const rgb = hexToRgb(hex) ?? [59, 130, 246];
  const mix = (target: number, t: number) =>
    rgbToHex(
      rgb[0] + (target - rgb[0]) * t,
      rgb[1] + (target - rgb[1]) * t,
      rgb[2] + (target - rgb[2]) * t
    );
  const tints: string[] = [];
  const shades: string[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1);
    tints.push(mix(255, t));
    shades.push(mix(0, t));
  }
  return { tints, shades };
}

// Tailwind 50-950 scale
export type TailwindMode = 'classic' | 'hue-shift' | 'luminance-anchored' | 'vivid' | 'muted';

export interface TailwindShade {
  level: number;
  hex: string;
  oklch: Triple;
}

const TAILWIND_TARGETS: [number, number][] = [
  [50, 0.97],
  [100, 0.93],
  [200, 0.87],
  [300, 0.78],
  [400, 0.66],
  [500, 0.55],
  [600, 0.47],
  [700, 0.4],
  [800, 0.33],
  [900, 0.27],
  [950, 0.2],
];

const TAILWIND_RAMPS: Record<TailwindMode, [number, number, number]> = {
  classic: [0.75, 1, 0.85],
  'hue-shift': [0.75, 1, 0.85],
  'luminance-anchored': [0.5, 1, 0.6],
  vivid: [1, 1.35, 1.15],
  muted: [0.3, 0.5, 0.4],
};

function rampScale(index: number, mode: TailwindMode): number {
  const [light, mid, dark] = TAILWIND_RAMPS[mode];
  const fromEnd = TAILWIND_TARGETS.length - 1 - index;
  if (index < 2) return light + (mid - light) * (index / 2);
  if (fromEnd < 2) return dark + (mid - dark) * (fromEnd / 2);
  return mid;
}

export function generateTailwindShades(baseHex: string, mode: TailwindMode = 'classic'): TailwindShade[] {
  const rgb = hexToRgb(baseHex);
  if (!rgb) return [];
  const [baseL, baseC, baseH] = rgbToOklch(...rgb);
  const baseMax = maxOklchChroma(baseL, baseH);
  const baseSat = baseMax > 0 ? Math.min(1, baseC / baseMax) : 0;

  return TAILWIND_TARGETS.map(([level, targetL], index) => {
    const fromEnd = TAILWIND_TARGETS.length - 1 - index;
    const l =
      mode !== 'luminance-anchored'
        ? targetL
        : index < 2
          ? targetL + (1 - targetL) * 0.3
          : fromEnd < 2
            ? targetL * 0.8
            : targetL;
    const h =
      mode === 'hue-shift'
        ? (((baseH + (targetL - 0.5) * 2 * 15) % 360) + 360) % 360
        : baseH;
    const sat = Math.min(1, baseSat * rampScale(index, mode));
    const c = sat * maxOklchChroma(l, h);
    const oklch: Triple = [l, c, h];
    return {
      level,
      hex: rgbToHex(...oklabToRgb(...lchToLab(...oklch))),
      oklch,
    };
  });
}

// Harmonies
export type HarmonyType =
  | 'complementary'
  | 'analogous'
  | 'triadic'
  | 'split-complementary'
  | 'tetradic'
  | 'monochromatic';

export interface HarmonyScheme {
  id: HarmonyType;
  label: string;
  description: string;
  angles: number[];
}

export const HARMONY_SCHEMES: HarmonyScheme[] = [
  { id: 'complementary', label: 'Complementary', description: 'Two opposite hues (180 deg) for maximum contrast', angles: [0, 180] },
  { id: 'analogous', label: 'Analogous', description: 'Adjacent hues (-30, 0, +30 deg) for cohesive balance', angles: [-30, 0, 30, 60] },
  { id: 'triadic', label: 'Triadic', description: 'Three evenly spaced hues (120 deg intervals)', angles: [0, 120, 240] },
  { id: 'split-complementary', label: 'Split-Comp', description: 'Base hue + two hues flanking its complement (150, 210 deg)', angles: [0, 150, 210] },
  { id: 'tetradic', label: 'Tetradic', description: 'Four evenly spaced hues forming a rectangle (90 deg intervals)', angles: [0, 90, 180, 270] },
  { id: 'monochromatic', label: 'Monochromatic', description: 'Single hue stepped across lightness & saturation', angles: [0] },
];

export function generateHarmonyColours(baseHex: string, type: HarmonyType): string[] {
  const rgb = hexToRgb(baseHex) ?? [59, 130, 246];
  const [h, s, l] = rgbToHsl(...rgb);
  const normBase = rgbToHex(...rgb);

  if (type === 'monochromatic') {
    const levels = [
      clamp(l + 32, 12, 95),
      clamp(l + 16, 12, 92),
      l,
      clamp(l - 16, 8, 88),
      clamp(l - 32, 6, 82),
    ];
    return levels.map((nl, idx) => (idx === 2 ? normBase : rgbToHex(...hslToRgb(h, s, nl))));
  }

  const scheme = HARMONY_SCHEMES.find((item) => item.id === type) ?? HARMONY_SCHEMES[0];
  return scheme.angles.map((offset) => {
    if (offset === 0) return normBase;
    const nh = (((h + offset) % 360) + 360) % 360;
    return rgbToHex(...hslToRgb(nh, s, l));
  });
}

// Palette Generator strategies
export type PaletteGenStrategy =
  | 'random-cohesive'
  | 'analogous'
  | 'complementary'
  | 'triadic'
  | 'split-complementary'
  | 'tetradic'
  | 'monochromatic'
  | 'industrial'
  | 'cyber'
  | 'editorial'
  | 'pastel'
  | 'earth'
  | 'true-random';

export const PALETTE_STRATEGIES: { id: PaletteGenStrategy; label: string }[] = [
  { id: 'random-cohesive', label: 'Smart Cohesive' },
  { id: 'analogous', label: 'Analogous' },
  { id: 'complementary', label: 'Complementary' },
  { id: 'triadic', label: 'Triadic' },
  { id: 'split-complementary', label: 'Split-Comp' },
  { id: 'tetradic', label: 'Tetradic' },
  { id: 'monochromatic', label: 'Monochromatic' },
  { id: 'industrial', label: 'Industrial' },
  { id: 'cyber', label: 'Cyber Neon' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'pastel', label: 'Soft Pastel' },
  { id: 'earth', label: 'Earth & Sand' },
  { id: 'true-random', label: 'Pure Random' },
];

function randRange(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

export function generatePaletteByStrategy(strategy: PaletteGenStrategy, count = 5, seedHex?: string): string[] {
  const seedRgb = seedHex ? hexToRgb(seedHex) : null;
  const seedOklch = seedRgb ? rgbToOklch(...seedRgb) : null;
  const baseL = seedOklch ? clamp(seedOklch[0], 0.35, 0.72) : randRange(0.45, 0.72);
  const baseC = seedOklch ? clamp(seedOklch[1], 0.08, 0.22) : randRange(0.1, 0.2);
  const baseH = seedOklch ? seedOklch[2] : randRange(0, 360);

  if (strategy === 'true-random') {
    return Array.from({ length: count }, () => randomHex());
  }

  if (strategy === 'random-cohesive') {
    const pool: PaletteGenStrategy[] = [
      'analogous',
      'complementary',
      'triadic',
      'split-complementary',
      'tetradic',
      'monochromatic',
    ];
    return generatePaletteByStrategy(pool[Math.floor(Math.random() * pool.length)], count, seedHex);
  }

  if (strategy === 'analogous') {
    const spread = 56;
    return Array.from({ length: count }, (_, i) => {
      const h = baseH - spread / 2 + (spread / Math.max(1, count - 1)) * i;
      return oklchToHex(baseL + randRange(-0.12, 0.14), baseC + randRange(-0.04, 0.04), h);
    });
  }

  if (strategy === 'complementary') {
    const compH = (baseH + 180) % 360;
    const half = Math.ceil(count / 2);
    return Array.from({ length: count }, (_, i) => {
      const hue = i < half ? baseH + randRange(-12, 12) : compH + randRange(-12, 12);
      const l = i % 2 === 0 ? baseL + randRange(-0.15, 0.1) : baseL + randRange(0.05, 0.22);
      return oklchToHex(l, baseC + randRange(-0.04, 0.05), hue);
    });
  }

  if (strategy === 'triadic') {
    const angles = [baseH, (baseH + 120) % 360, (baseH + 240) % 360];
    return Array.from({ length: count }, (_, i) =>
      oklchToHex(baseL + randRange(-0.16, 0.16), baseC + randRange(-0.04, 0.05), angles[i % 3] + randRange(-8, 8))
    );
  }

  if (strategy === 'split-complementary') {
    const angles = [baseH, (baseH + 150) % 360, (baseH + 210) % 360];
    return Array.from({ length: count }, (_, i) =>
      oklchToHex(baseL + randRange(-0.15, 0.15), baseC + randRange(-0.04, 0.04), angles[i % 3] + randRange(-8, 8))
    );
  }

  if (strategy === 'tetradic') {
    const angles = [baseH, (baseH + 90) % 360, (baseH + 180) % 360, (baseH + 270) % 360];
    return Array.from({ length: count }, (_, i) =>
      oklchToHex(baseL + randRange(-0.14, 0.14), baseC + randRange(-0.04, 0.04), angles[i % 4] + randRange(-8, 8))
    );
  }

  if (strategy === 'monochromatic') {
    return Array.from({ length: count }, (_, i) => {
      const l = 0.86 - (0.58 / Math.max(1, count - 1)) * i;
      const cMod = l < 0.38 || l > 0.78 ? 0.65 : 1;
      return oklchToHex(l, baseC * cMod, baseH);
    });
  }

  if (strategy === 'industrial') {
    const hues = [baseH, 25, 220];
    return Array.from({ length: count }, (_, i) => {
      if (i === 0) return oklchToHex(randRange(0.14, 0.22), 0.015, 250);
      if (i === count - 1) return oklchToHex(randRange(0.88, 0.95), 0.01, 80);
      if (i === 2) return oklchToHex(randRange(0.52, 0.62), randRange(0.18, 0.24), randRange(18, 34));
      return oklchToHex(randRange(0.32, 0.62), randRange(0.02, 0.06), hues[i % hues.length]);
    });
  }

  if (strategy === 'cyber') {
    const neonHues = [190, 325, 275, 145, 55];
    return Array.from({ length: count }, (_, i) => {
      if (i === 0) return oklchToHex(randRange(0.14, 0.2), 0.04, 275);
      return oklchToHex(randRange(0.65, 0.82), randRange(0.2, 0.3), neonHues[(i + Math.floor(baseH)) % neonHues.length] + randRange(-12, 12));
    });
  }

  if (strategy === 'editorial') {
    return Array.from({ length: count }, (_, i) => {
      if (i === 0) return oklchToHex(randRange(0.93, 0.97), 0.015, 85);
      if (i === 1) return oklchToHex(randRange(0.16, 0.24), 0.02, 30);
      return oklchToHex(randRange(0.42, 0.68), randRange(0.06, 0.14), (baseH + i * 42) % 360);
    });
  }

  if (strategy === 'pastel') {
    return Array.from({ length: count }, (_, i) =>
      oklchToHex(randRange(0.8, 0.92), randRange(0.04, 0.1), (baseH + i * 48 + randRange(-10, 10)) % 360)
    );
  }

  // earth
  return Array.from({ length: count }, (_, i) => {
    const h = [28, 45, 75, 125, 38][i % 5] + randRange(-10, 10);
    return oklchToHex(randRange(0.34, 0.78), randRange(0.04, 0.12), h);
  });
}

export function nudgeColourShade(hex: string, deltaL: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const [l, c, h] = rgbToOklch(...rgb);
  const nextL = clamp(l + deltaL, 0.08, 0.96);
  const maxC = maxOklchChroma(nextL, h);
  return oklchToHex(nextL, Math.min(c, maxC), h);
}

// Image palette quantization (OKLab K-Means++)
export type ExtractionStrategy =
  | 'dominant'
  | 'vibrant'
  | 'muted'
  | 'light'
  | 'dark'
  | 'warm'
  | 'cool'
  | 'accent';

export interface ExtractedCluster {
  centroid: Triple;
  hex: string;
  count: number;
  percentage: number;
}

export const EXTRACTION_STRATEGIES: { id: ExtractionStrategy; label: string; description: string }[] = [
  { id: 'dominant', label: 'Dominant', description: 'Most prominent colours by pixel coverage' },
  { id: 'vibrant', label: 'Vibrant', description: 'Highest OKLCH chroma and punchy saturation' },
  { id: 'muted', label: 'Muted', description: 'Low-chroma neutral and understated tones' },
  { id: 'light', label: 'Light', description: 'Brightest highlights and airy tones' },
  { id: 'dark', label: 'Dark', description: 'Deepest shadows and rich darks' },
  { id: 'warm', label: 'Warm', description: 'Reds, oranges, yellows and earthy hues' },
  { id: 'cool', label: 'Cool', description: 'Blues, teals, greens and violets' },
  { id: 'accent', label: 'Accent', description: 'Rare standout hues distant from the majority' },
];

function oklabDistSq(a: Triple, b: Triple): number {
  const dL = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return dL * dL + da * da + db * db;
}

export function sampleImagePixels(image: HTMLImageElement, maxEdge = 150): Triple[] {
  let w = image.naturalWidth || image.width;
  let h = image.naturalHeight || image.height;
  if (w <= 0 || h <= 0) return [];
  const scale = maxEdge / Math.max(w, h);
  if (scale < 1) {
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(image, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const pixels: Triple[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    pixels.push(rgbToOklab(data[i], data[i + 1], data[i + 2]));
  }
  return pixels;
}

export function clusterOklabPixels(pixels: Triple[], maxClusters = 28): ExtractedCluster[] {
  if (pixels.length === 0) return [];
  const k = Math.min(maxClusters, pixels.length);
  const centroids: Triple[] = [pixels[Math.floor(Math.random() * pixels.length)]];
  const nearest = new Float64Array(pixels.length).fill(Infinity);

  for (let c = 1; c < k; c++) {
    const last = centroids[c - 1];
    let total = 0;
    for (let i = 0; i < pixels.length; i++) {
      const d = oklabDistSq(pixels[i], last);
      if (d < nearest[i]) nearest[i] = d;
      total += nearest[i];
    }
    let r = Math.random() * total;
    let idx = 0;
    for (let i = 0; i < pixels.length; i++) {
      r -= nearest[i];
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    centroids.push(pixels[idx]);
  }

  const assignments = new Int32Array(pixels.length);
  const iterations = 16;
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < pixels.length; i++) {
      let best = 0;
      let bestDist = Infinity;
      const p = pixels[i];
      for (let c = 0; c < centroids.length; c++) {
        const d = oklabDistSq(p, centroids[c]);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      assignments[i] = best;
    }

    const sums: Triple[] = centroids.map(() => [0, 0, 0]);
    const counts = new Int32Array(centroids.length);
    for (let i = 0; i < pixels.length; i++) {
      const c = assignments[i];
      sums[c][0] += pixels[i][0];
      sums[c][1] += pixels[i][1];
      sums[c][2] += pixels[i][2];
      counts[c]++;
    }
    for (let c = 0; c < centroids.length; c++) {
      if (counts[c] > 0) {
        centroids[c] = [sums[c][0] / counts[c], sums[c][1] / counts[c], sums[c][2] / counts[c]];
      }
    }
  }

  const finalCounts = new Int32Array(centroids.length);
  for (let i = 0; i < pixels.length; i++) finalCounts[assignments[i]]++;

  const totalPixels = pixels.length;
  return centroids
    .map((centroid, i) => ({
      centroid,
      hex: rgbToHex(...oklabToRgb(...centroid)),
      count: finalCounts[i],
      percentage: totalPixels > 0 ? (finalCounts[i] / totalPixels) * 100 : 0,
    }))
    .filter((c) => c.count > 0);
}

export function rankExtractedClusters(
  clusters: ExtractedCluster[],
  strategy: ExtractionStrategy,
  count: number
): ExtractedCluster[] {
  if (clusters.length === 0) return [];
  const sortedDom = [...clusters].sort((a, b) => b.count - a.count);
  const domThresh = sortedDom[Math.floor(sortedDom.length / 3)]?.count ?? 0;
  const largeCentroids = sortedDom.filter((c) => c.count >= domThresh).map((c) => c.centroid);

  const scoreCluster = (c: ExtractedCluster): number => {
    const [L, a, b] = c.centroid;
    const [, chroma, hue] = labToLch(L, a, b);
    switch (strategy) {
      case 'dominant':
        return c.count;
      case 'vibrant':
        return chroma;
      case 'muted':
        return 1 / (chroma + 0.002);
      case 'light':
        return L;
      case 'dark':
        return 1 - L;
      case 'warm':
        return (hue >= 0 && hue <= 75) || hue >= 320 ? chroma + 0.5 : chroma * 0.1;
      case 'cool':
        return hue >= 150 && hue <= 300 ? chroma + 0.5 : chroma * 0.1;
      case 'accent': {
        let minD = Infinity;
        for (const lc of largeCentroids) {
          const d = oklabDistSq(c.centroid, lc);
          if (d < minD) minD = d;
        }
        return minD / Math.log(c.count + 2);
      }
    }
  };

  // Deduplicate very close hexes while ranking
  const ranked = [...clusters].sort((a, b) => scoreCluster(b) - scoreCluster(a));
  const picked: ExtractedCluster[] = [];
  for (const cand of ranked) {
    if (picked.length >= count) break;
    const tooClose = picked.some((p) => oklabDistSq(p.centroid, cand.centroid) < 0.0025);
    if (!tooClose || ranked.length - ranked.indexOf(cand) <= count - picked.length) {
      picked.push(cand);
    }
  }
  return picked;
}

// Curated Palette Collection (30 palettes across 6 tags)
export type CuratedTag = 'Industrial' | 'Editorial' | 'Cyber' | 'Pastel' | 'Nature' | 'Tailwind';

export interface CuratedPalette {
  id: string;
  name: string;
  tag: CuratedTag;
  description: string;
  colors: string[];
}

export const CURATED_TAGS: CuratedTag[] = [
  'Industrial',
  'Editorial',
  'Cyber',
  'Pastel',
  'Nature',
  'Tailwind',
];

export const CURATED_PALETTES: CuratedPalette[] = [
  { id: 'chassis-01', name: 'Carbon Chassis', tag: 'Industrial', description: 'Matte obsidian steel with signal crimson', colors: ['#09090B', '#18181B', '#27272A', '#E11D2E', '#F4F4F5'] },
  { id: 'braun-dieter', name: 'Kronberg Instrument', tag: 'Industrial', description: 'Warm stone hardware and orange indicator', colors: ['#1C1917', '#44403C', '#D6D3D1', '#F5F5F4', '#EA580C'] },
  { id: 'foundry-slate', name: 'Foundry Gauge', tag: 'Industrial', description: 'Brushed graphite with amber alert dial', colors: ['#0F172A', '#334155', '#64748B', '#F59E0B', '#F8FAFC'] },
  { id: 'cnc-cobalt', name: 'CNC Telemetry', tag: 'Industrial', description: 'Machined aluminium and cobalt blueprint', colors: ['#111827', '#374151', '#9CA3AF', '#2563EB', '#EFF6FF'] },
  { id: 'oslo-press', name: 'Oslo Specimen', tag: 'Industrial', description: 'Raw paper stock and safety vermilion', colors: ['#141414', '#57534E', '#D0CFCA', '#F2F2F0', '#990000'] },

  { id: 'mayfair-ink', name: 'Mayfair Broadsheet', tag: 'Editorial', description: 'Deep navy ink, oxblood, and linen cream', colors: ['#1A2634', '#2D4A3E', '#6B1C2A', '#C9B896', '#F5F0E6'] },
  { id: 'bond-gold', name: 'Bond Street Folio', tag: 'Editorial', description: 'Jet black, antique gold, and carmine accent', colors: ['#0A0A0A', '#D4AF37', '#F5E6D3', '#FFF8F0', '#CC0033'] },
  { id: 'monocle-print', name: 'Zurich Print', tag: 'Editorial', description: 'Swiss typographic stark black and ochre', colors: ['#111111', '#3A3A3A', '#E5E0D8', '#FAF8F5', '#C2410C'] },
  { id: 'milan-serif', name: 'Milan Monograph', tag: 'Editorial', description: 'Espresso brown, parchment, and olive', colors: ['#2C1810', '#6B4423', '#C9A86C', '#E8DCC8', '#3F4F3C'] },
  { id: 'vogue-noir', name: 'Noir Masthead', tag: 'Editorial', description: 'High-contrast alabaster, charcoal, and plum', colors: ['#0D0A1A', '#2E1A47', '#6B1C2A', '#D6C7D8', '#FAF9F6'] },

  { id: 'laser-grid', name: 'Laser Synth', tag: 'Cyber', description: 'Deep ultraviolet void with cyan and magenta', colors: ['#120824', '#241142', '#FF00A8', '#00F0FF', '#F5F0FA'] },
  { id: 'blade-terminal', name: 'Voight Terminal', tag: 'Cyber', description: 'Indigo phosphor CRT and acid lime', colors: ['#0B1021', '#1E2952', '#4F46E5', '#22D3EE', '#A3E635'] },
  { id: 'tokyo-rain', name: 'Shinjuku Rain', tag: 'Cyber', description: 'Wet asphalt, neon coral, and electric teal', colors: ['#090D16', '#1B2436', '#FF3366', '#00E5C3', '#E2E8F0'] },
  { id: 'vapor-chrome', name: 'Vapor Chrome', tag: 'Cyber', description: 'Retro plasma pink, mint, and lemon glow', colors: ['#1D1128', '#FF71CE', '#01CDFE', '#05FFA1', '#FFFB96'] },
  { id: 'dracula-pro', name: 'Night Daemon', tag: 'Cyber', description: 'Dark IDE slate with violet and emerald', colors: ['#282A36', '#44475A', '#BD93F9', '#FF79C6', '#50FA7B'] },

  { id: 'milkshake-soft', name: 'Gelato Soft', tag: 'Pastel', description: 'Whipped cream with strawberry, mint, and sky', colors: ['#FFFDF9', '#F2B5C4', '#A8E6CF', '#A0D2EB', '#C9B6E4'] },
  { id: 'scandi-linen', name: 'Nordic Chalk', tag: 'Pastel', description: 'Sunlit plaster, sage mist, and blush clay', colors: ['#F8F7F4', '#E6E4DD', '#C7D3C0', '#E5C6BC', '#9EB3C2'] },
  { id: 'peaches-cream', name: 'Apricot Mousse', tag: 'Pastel', description: 'Warm milk, peach sorbet, and terracotta dust', colors: ['#FBF5F0', '#F4D9C6', '#F0B69A', '#E29578', '#B86B52'] },
  { id: 'taro-latte', name: 'Taro Cloud', tag: 'Pastel', description: 'Oat cream with soft lilac and muted plum', colors: ['#F7F2FA', '#E6D6F2', '#CAAEE0', '#A480C4', '#6E4B91'] },
  { id: 'mizu-ice', name: 'Glacier Wash', tag: 'Pastel', description: 'Frosted porcelain and pale fjord blue', colors: ['#F4F9FC', '#D6EAF5', '#A2CEE6', '#6AAAD1', '#386C94'] },

  { id: 'sequoia-floor', name: 'Sequoia Canopy', tag: 'Nature', description: 'Redwood bark, moss fern, and dappled sage', colors: ['#1A0F0A', '#4A2C17', '#8B4513', '#2D5A3D', '#6B8E6B'] },
  { id: 'mojave-dusk', name: 'Mojave Sandstone', tag: 'Nature', description: 'Desert sand, canyon clay, and iron oxide', colors: ['#F5DEB3', '#D4A574', '#C77B4A', '#8B4513', '#4A2C17'] },
  { id: 'fjord-nord', name: 'Svalbard Fjord', tag: 'Nature', description: 'Sea foam, glacial slate, and basalt rock', colors: ['#E8F0F0', '#C9D4DC', '#8BA8B8', '#5A7080', '#2E3A42'] },
  { id: 'arashiyama-bamboo', name: 'Arashiyama Grove', tag: 'Nature', description: 'Fresh bamboo shoots, moss, and morning mist', colors: ['#283618', '#4F6D28', '#8AB04B', '#C9E28C', '#F2F7E4'] },
  { id: 'volcanic-ember', name: 'Stromboli Basalt', tag: 'Nature', description: 'Obsidian lava crust and glowing magma core', colors: ['#18181B', '#2F2F35', '#B91C1C', '#F97316', '#FACC15'] },

  { id: 'tw-sky-slate', name: 'Tailwind Sky & Slate', tag: 'Tailwind', description: 'Crisp SaaS UI surface with sky-500 primary', colors: ['#0F172A', '#1E293B', '#94A3B8', '#0EA5E9', '#F8FAFC'] },
  { id: 'tw-emerald-zinc', name: 'Tailwind Emerald', tag: 'Tailwind', description: 'Zinc dark mode with vibrant emerald-500', colors: ['#09090B', '#27272A', '#71717A', '#10B981', '#ECFDF5'] },
  { id: 'tw-indigo-violet', name: 'Tailwind Indigo', tag: 'Tailwind', description: 'Modern dashboard indigo-600 and violet-500', colors: ['#1E1B4B', '#312E81', '#6366F1', '#A855F7', '#EEF2FF'] },
  { id: 'tw-amber-stone', name: 'Tailwind Amber', tag: 'Tailwind', description: 'Warm stone neutral with amber-500 highlights', colors: ['#1C1917', '#44403C', '#A8A29E', '#F59E0B', '#FFFBEB'] },
  { id: 'tw-rose-neutral', name: 'Tailwind Rose', tag: 'Tailwind', description: 'Clean neutral-900 with rose-500 accent', colors: ['#171717', '#404040', '#A3A3A3', '#F43F5E', '#FFF1F2'] },
];

// Built-in named colours for nearest-name inspection
interface NamedColour {
  name: string;
  hex: string;
  rgb: Triple;
}

const RAW_NAMED_COLOURS: [string, string][] = [
  ['Black', '#000000'],
  ['Charcoal', '#18181B'],
  ['Graphite', '#27272A'],
  ['Slate Dark', '#0F172A'],
  ['Slate', '#64748B'],
  ['Silver', '#C0C0C0'],
  ['Ash', '#D4D4D8'],
  ['Off White', '#F4F4F5'],
  ['White', '#FFFFFF'],
  ['Crimson', '#DC143C'],
  ['Signal Red', '#E11D2E'],
  ['Scarlet', '#EF4444'],
  ['Ruby', '#990000'],
  ['Coral', '#FF6B6B'],
  ['Salmon', '#FA8072'],
  ['Rose', '#F43F5E'],
  ['Blush', '#FDA4AF'],
  ['Magenta', '#EC4899'],
  ['Hot Pink', '#FF1493'],
  ['Fuchsia', '#D946EF'],
  ['Plum', '#86198F'],
  ['Purple', '#9333EA'],
  ['Violet', '#8B5CF6'],
  ['Indigo', '#4F46E5'],
  ['Midnight Blue', '#1E1B4B'],
  ['Navy', '#1E3A8A'],
  ['Cobalt', '#2563EB'],
  ['Royal Blue', '#3B82F6'],
  ['Sky Blue', '#0EA5E9'],
  ['Cyan', '#06B6D4'],
  ['Turquoise', '#14B8A6'],
  ['Teal', '#0D9488'],
  ['Deep Teal', '#115E59'],
  ['Mint', '#6EE7B7'],
  ['Emerald', '#10B981'],
  ['Forest Green', '#15803D'],
  ['Pine', '#14532D'],
  ['Olive', '#65A30D'],
  ['Lime', '#84CC16'],
  ['Chartreuse', '#A3E635'],
  ['Yellow', '#EAB308'],
  ['Gold', '#F59E0B'],
  ['Amber', '#D97706'],
  ['Orange', '#F97316'],
  ['Tangerine', '#EA580C'],
  ['Rust', '#9A3412'],
  ['Terracotta', '#C2410C'],
  ['Sienna', '#A0522D'],
  ['Umber', '#5C4033'],
  ['Sand', '#E7D8C9'],
  ['Cream', '#FEF3C7'],
  ['Ivory', '#FAF8F5'],
  ['Lavender', '#C4B5FD'],
  ['Periwinkle', '#818CF8'],
  ['Aquamarine', '#2DD4BF'],
  ['Burgundy', '#7F1D1D'],
];

const NAMED_COLOURS: NamedColour[] = RAW_NAMED_COLOURS.map(([name, hex]) => ({
  name,
  hex,
  rgb: hexToRgb(hex) ?? [0, 0, 0],
}));

interface ParsedNamedColour {
  name: string;
  r: number;
  g: number;
  b: number;
}

let parsedColorListCache: ParsedNamedColour[] | null = null;

function getColorNameDatabase(): ParsedNamedColour[] {
  if (parsedColorListCache) return parsedColorListCache;
  parsedColorListCache = (COLOR_NAME_LIST as { name: string; hex: string }[]).map((entry) => {
    const h = entry.hex.startsWith('#') ? entry.hex.slice(1) : entry.hex;
    return {
      name: entry.name,
      r: parseInt(h.slice(0, 2), 16) || 0,
      g: parseInt(h.slice(2, 4), 16) || 0,
      b: parseInt(h.slice(4, 6), 16) || 0,
    };
  });
  return parsedColorListCache;
}

export function getNearestColourName(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return 'Unknown';
  const db = getColorNameDatabase();
  let bestName = 'Unknown';
  let bestDist = Infinity;
  for (let i = 0; i < db.length; i++) {
    const item = db[i];
    const dr = rgb[0] - item.r;
    const dg = rgb[1] - item.g;
    const dbv = rgb[2] - item.b;
    const d = dr * dr + dg * dg + dbv * dbv;
    if (d < bestDist) {
      bestDist = d;
      bestName = item.name;
    }
    if (d === 0) break;
  }
  return bestName;
}
