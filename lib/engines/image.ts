// Image processing, binary encoders, perspective warp, metadata inspection & SVG optimisation engines.

export interface IcoFrame {
  /** Zero encodes 256 in the ICO directory entry. */
  size: number;
  data: Uint8Array;
}

const ICO_DIR_SIZE = 6;
const ICO_ENTRY_SIZE = 16;

export function buildIco(frames: IcoFrame[]): ArrayBuffer {
  const ordered = [...frames].sort((a, b) => a.size - b.size);
  const headerSize = ICO_DIR_SIZE + ordered.length * ICO_ENTRY_SIZE;
  const total = ordered.reduce((n, f) => n + f.data.length, headerSize);

  const buffer = new ArrayBuffer(total);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true); // 1 = icon
  view.setUint16(4, ordered.length, true);

  let offset = headerSize;

  ordered.forEach((frame, i) => {
    const entry = ICO_DIR_SIZE + i * ICO_ENTRY_SIZE;
    const dim = frame.size < 256 ? frame.size : 0;

    view.setUint8(entry, dim);
    view.setUint8(entry + 1, dim);
    view.setUint8(entry + 2, 0);
    view.setUint8(entry + 3, 0);
    view.setUint16(entry + 4, 1, true);
    view.setUint16(entry + 6, 32, true);
    view.setUint32(entry + 8, frame.data.length, true);
    view.setUint32(entry + 12, offset, true);

    bytes.set(frame.data, offset);
    offset += frame.data.length;
  });

  return buffer;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const binary = atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode image as ${mime}`));
      },
      mime,
      quality
    );
  });
}

export function canvasToBmpBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas 2D context unavailable'));
      return;
    }
    const { width, height } = canvas;
    const { data } = ctx.getImageData(0, 0, width, height);

    const rowSize = Math.floor((24 * width + 31) / 32) * 4;
    const pixelArraySize = rowSize * height;
    const fileHeaderSize = 14;
    const dibHeaderSize = 40;
    const fileSize = fileHeaderSize + dibHeaderSize + pixelArraySize;

    const buffer = new ArrayBuffer(fileSize);
    const view = new DataView(buffer);

    view.setUint16(0, 0x424d, false); // 'BM'
    view.setUint32(2, fileSize, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, 0, true);
    view.setUint32(10, fileHeaderSize + dibHeaderSize, true);

    view.setUint32(14, dibHeaderSize, true);
    view.setInt32(18, width, true);
    view.setInt32(22, height, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true);
    view.setUint32(30, 0, true);
    view.setUint32(34, pixelArraySize, true);
    view.setInt32(38, 2835, true);
    view.setInt32(42, 2835, true);
    view.setUint32(46, 0, true);
    view.setUint32(50, 0, true);

    let offset = fileHeaderSize + dibHeaderSize;
    for (let y = height - 1; y >= 0; y--) {
      for (let x = 0; x < width; x++) {
        const srcPos = (y * width + x) * 4;
        view.setUint8(offset++, data[srcPos + 2]); // B
        view.setUint8(offset++, data[srcPos + 1]); // G
        view.setUint8(offset++, data[srcPos]);     // R
      }
      for (let p = 0; p < rowSize - width * 3; p++) {
        view.setUint8(offset++, 0);
      }
    }

    resolve(new Blob([buffer], { type: 'image/bmp' }));
  });
}

export async function canvasToIcoBlob(
  canvas: HTMLCanvasElement,
  targetSize = 0
): Promise<Blob> {
  const size = targetSize > 0 ? Math.min(256, targetSize) : Math.min(256, Math.max(canvas.width, canvas.height));
  const resized = document.createElement('canvas');
  resized.width = size;
  resized.height = size;
  const rCtx = resized.getContext('2d');
  if (!rCtx) throw new Error('Canvas 2D context unavailable');
  rCtx.imageSmoothingEnabled = true;
  rCtx.imageSmoothingQuality = 'high';
  rCtx.drawImage(canvas, 0, 0, size, size);

  const pngBlob = await canvasToBlob(resized, 'image/png');
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  const icoBuffer = buildIco([{ size, data: pngBytes }]);
  return new Blob([icoBuffer], { type: 'image/x-icon' });
}

/**
 * Pure-JS GIF89a encoder using a 256-colour uniform 6x6x6 + grayscale + transparent palette
 * and standard variable-width LZW compression so GIF export works in every browser.
 */
export function canvasToGifBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas 2D context unavailable'));
      return;
    }
    const { width, height } = canvas;
    const rgba = ctx.getImageData(0, 0, width, height).data;

    // 256-entry colour table: 0..215 = 6x6x6 cube, 216..254 = grayscale ramp, 255 = transparent
    const palette = new Uint8Array(256 * 3);
    let p = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          palette[p++] = Math.round((r * 255) / 5);
          palette[p++] = Math.round((g * 255) / 5);
          palette[p++] = Math.round((b * 255) / 5);
        }
      }
    }
    for (let i = 0; i < 39; i++) {
      const v = Math.round((i * 255) / 38);
      palette[p++] = v;
      palette[p++] = v;
      palette[p++] = v;
    }
    palette[255 * 3] = 0;
    palette[255 * 3 + 1] = 0;
    palette[255 * 3 + 2] = 0;

    const pixelCount = width * height;
    const indices = new Uint8Array(pixelCount);
    let hasTransparency = false;

    for (let i = 0; i < pixelCount; i++) {
      const o = i * 4;
      const a = rgba[o + 3];
      if (a < 128) {
        indices[i] = 255;
        hasTransparency = true;
        continue;
      }
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      // Check near-gray pixels to use the smoother 39-step grayscale ramp
      const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
      if (maxDiff <= 8) {
        const lum = Math.round(((r + g + b) / 3 / 255) * 38);
        indices[i] = 216 + lum;
      } else {
        const ri = Math.round((r / 255) * 5);
        const gi = Math.round((g / 255) * 5);
        const bi = Math.round((b / 255) * 5);
        indices[i] = ri * 36 + gi * 6 + bi;
      }
    }

    const out: number[] = [];
    const pushStr = (s: string) => {
      for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    };
    const pushU16 = (v: number) => {
      out.push(v & 0xff, (v >> 8) & 0xff);
    };

    // Header + Logical Screen Descriptor
    pushStr('GIF89a');
    pushU16(width);
    pushU16(height);
    out.push(0xf7, 0, 0); // Global color table flag (1), 8-bit color res, 256 colors (7)

    // Global Color Table
    for (let i = 0; i < palette.length; i++) out.push(palette[i]);

    // Graphic Control Extension (supports transparency)
    if (hasTransparency) {
      out.push(0x21, 0xf9, 0x04, 0x01, 0, 0, 255, 0);
    }

    // Image Descriptor
    out.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    out.push(0); // No local color table

    // LZW Image Data
    const minCodeSize = 8;
    out.push(minCodeSize);

    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    let dict = new Map<number, number>();

    const subBlock: number[] = [];
    let bitBuf = 0;
    let bitCount = 0;

    const flushSubBlock = () => {
      if (subBlock.length === 0) return;
      out.push(subBlock.length);
      for (let i = 0; i < subBlock.length; i++) out.push(subBlock[i]);
      subBlock.length = 0;
    };

    const writeBits = (code: number, size: number) => {
      bitBuf |= code << bitCount;
      bitCount += size;
      while (bitCount >= 8) {
        subBlock.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
        if (subBlock.length === 255) flushSubBlock();
      }
    };

    const resetDict = () => {
      dict = new Map<number, number>();
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    };

    writeBits(clearCode, codeSize);
    if (pixelCount > 0) {
      let prefix = indices[0];
      for (let i = 1; i < pixelCount; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const hit = dict.get(key);
        if (hit !== undefined) {
          prefix = hit;
        } else {
          writeBits(prefix, codeSize);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > 1 << codeSize && codeSize < 12) {
              codeSize++;
            }
          } else {
            writeBits(clearCode, codeSize);
            resetDict();
          }
          prefix = k;
        }
      }
      writeBits(prefix, codeSize);
    }
    writeBits(eoiCode, codeSize);
    if (bitCount > 0) {
      subBlock.push(bitBuf & 0xff);
    }
    flushSubBlock();
    out.push(0); // Block terminator
    out.push(0x3b); // Trailer

    resolve(new Blob([new Uint8Array(out)], { type: 'image/gif' }));
  });
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image: ${file.name}`));
    };
    img.src = url;
  });
}

export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = url;
  });
}

// ============================================================================
// 4-Corner Perspective Homography & Bilinear Warp (ported from Utilitytools)
// ============================================================================

export interface Point {
  x: number;
  y: number;
}

/** Clockwise source corners: [topLeft, topRight, bottomRight, bottomLeft]. */
export type Quad = [Point, Point, Point, Point];

export interface Size {
  width: number;
  height: number;
}

export interface Aspect {
  label: string;
  /** Long-to-short ratio, or null for automatic estimation. */
  ratio: number | null;
}

export const DESKEW_ASPECTS: Aspect[] = [
  { label: 'Auto', ratio: null },
  { label: 'A4', ratio: Math.SQRT2 },
  { label: 'Letter', ratio: 11 / 8.5 },
  { label: '1:1', ratio: 1 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '3:2', ratio: 3 / 2 },
  { label: '16:9', ratio: 16 / 9 },
];

export function insetQuad(width: number, height: number, inset = 0.12): Quad {
  const dx = width * inset;
  const dy = height * inset;
  return [
    { x: dx, y: dy },
    { x: width - dx, y: dy },
    { x: width - dx, y: height - dy },
    { x: dx, y: height - dy },
  ];
}

const dist = (p: Point, q: Point) => Math.hypot(q.x - p.x, q.y - p.y);

export function outputSize(quad: Quad): Size {
  const [tl, tr, br, bl] = quad;
  return {
    width: Math.max(1, Math.round(Math.max(dist(tl, tr), dist(bl, br)))),
    height: Math.max(1, Math.round(Math.max(dist(tl, bl), dist(tr, br)))),
  };
}

export function fitAspect(size: Size, ratio: number | null): Size {
  if (ratio === null) return size;
  if (size.width >= size.height) {
    return {
      width: size.width,
      height: Math.max(1, Math.round(size.width / ratio)),
    };
  }
  return {
    width: Math.max(1, Math.round(size.height / ratio)),
    height: size.height,
  };
}

type Coefficients = [number, number, number, number, number, number, number, number];

function solveLinear(m: number[][]): number[] {
  const n = m.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) {
        pivot = r;
      }
    }
    const row = m[pivot];
    m[pivot] = m[col];
    m[col] = row;
    const head = row[col];
    if (head === 0) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const other = m[r];
      const factor = other[col] / head;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        other[c] -= factor * row[c];
      }
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

export function homography(quad: Quad, width: number, height: number): number[] | null {
  const rect: Point[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const rows: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = rect[i];
    const { x, y } = quad[i];
    rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    rows.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  const h = solveLinear(rows);
  if (!h.every(Number.isFinite)) return null;
  const [a, b, c, d, e, f, g, k] = h as Coefficients;
  const tolerance = 1e-6 * Math.max(width, height);
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = rect[i];
    const den = g * u + k * v + 1;
    if (den <= 0) return null;
    const { x, y } = quad[i];
    if (
      Math.abs((a * u + b * v + c) / den - x) > tolerance ||
      Math.abs((d * u + e * v + f) / den - y) > tolerance
    ) {
      return null;
    }
  }
  return h;
}

export function warpPerspective(
  source: ImageData,
  quad: Quad,
  width: number,
  height: number
): ImageData {
  const out = new ImageData(width, height);
  const coefficients = homography(quad, width, height);
  if (!coefficients) return out;
  const [a, b, c, d, e, f, g, h] = coefficients as Coefficients;

  const src = source.data;
  const dst = out.data;
  const sw = source.width;
  const sh = source.height;
  const maxX = sw - 1;
  const maxY = sh - 1;
  let o = 0;

  for (let v = 0; v < height; v++) {
    const vc = v + 0.5;
    let xn = a * 0.5 + b * vc + c;
    let yn = d * 0.5 + e * vc + f;
    let den = g * 0.5 + h * vc + 1;
    for (let u = 0; u < width; u++, o += 4) {
      const x = xn / den - 0.5;
      const y = yn / den - 0.5;
      xn += a;
      yn += d;
      den += g;

      let x0 = Math.floor(x);
      let y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      let x1 = x0 + 1;
      let y1 = y0 + 1;
      if (x0 < 0) x0 = 0;
      else if (x0 > maxX) x0 = maxX;
      if (x1 < 0) x1 = 0;
      else if (x1 > maxX) x1 = maxX;
      if (y0 < 0) y0 = 0;
      else if (y0 > maxY) y0 = maxY;
      if (y1 < 0) y1 = 0;
      else if (y1 > maxY) y1 = maxY;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      dst[o] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
      dst[o + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
      dst[o + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
      dst[o + 3] = src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11;
    }
  }
  return out;
}

// ============================================================================
// Image Metadata Parser (EXIF/TIFF/GPS, PNG tEXt/iTXt/zTXt/eXIf, WebP, GIF)
// ============================================================================

export type ImageContainer = 'jpeg' | 'png' | 'webp' | 'gif';

export interface MetadataEntry {
  label: string;
  detail: string;
  category: 'location' | 'device' | 'software' | 'text' | 'other';
}

export interface GpsFix {
  lat: number;
  lon: number;
  alt?: number;
}

export interface MetadataReport {
  format: ImageContainer | null;
  entries: MetadataEntry[];
  gps: GpsFix | null;
  c2pa: boolean;
}

const XMP_HEADER = 'http://ns.adobe.com/xap/1.0/';

function asciiSlice(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function bytesIndexOf(data: Uint8Array, needle: string): number {
  const last = data.length - needle.length;
  outer: for (let i = 0; i <= last; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (data[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return i;
  }
  return -1;
}

function latin1(view: DataView, start: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(view.getUint8(start + i));
  }
  return out;
}

export function detectImageContainer(data: Uint8Array): ImageContainer | null {
  if (data.length < 12) return null;
  if (data[0] === 0xff && data[1] === 0xd8) return 'jpeg';
  if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return 'png';
  if (asciiSlice(data.subarray(0, 4)) === 'RIFF' && asciiSlice(data.subarray(8, 12)) === 'WEBP') return 'webp';
  if (asciiSlice(data.subarray(0, 4)) === 'GIF8') return 'gif';
  return null;
}

const TIFF_TYPE_SIZE: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  9: 4,
  10: 8,
};

interface TiffFields {
  values: Map<number, string | number | number[]>;
  exifOffset?: number;
  gpsOffset?: number;
  nextIfdOffset?: number;
}

function readTiffValue(
  view: DataView,
  base: number,
  little: boolean,
  type: number,
  count: number,
  entryValueOffset: number
): string | number | number[] | undefined {
  const unit = TIFF_TYPE_SIZE[type];
  if (!unit) return undefined;
  const byteLength = unit * count;
  const at = byteLength <= 4 ? entryValueOffset : base + view.getUint32(entryValueOffset, little);
  if (at + byteLength > view.byteLength) return undefined;

  if (type === 2) {
    let end = at;
    while (end < at + byteLength && view.getUint8(end) !== 0) end++;
    return latin1(view, at, end - at);
  }
  if (type === 1 || type === 3 || type === 4 || type === 9) {
    const values: number[] = [];
    for (let i = 0; i < count; i++) {
      const o = at + i * unit;
      values.push(
        type === 1
          ? view.getUint8(o)
          : type === 3
            ? view.getUint16(o, little)
            : type === 4
              ? view.getUint32(o, little)
              : view.getInt32(o, little)
      );
    }
    return count === 1 ? values[0] : values;
  }
  if (type === 5 || type === 10) {
    const values: number[] = [];
    for (let i = 0; i < count; i++) {
      const o = at + i * 8;
      const num = type === 5 ? view.getUint32(o, little) : view.getInt32(o, little);
      const den = type === 5 ? view.getUint32(o + 4, little) : view.getInt32(o + 4, little);
      values.push(den === 0 ? 0 : num / den);
    }
    return count === 1 ? values[0] : values;
  }
  if (type === 7 && count <= 64) {
    return latin1(view, at, count);
  }
  return undefined;
}

function readIfd(view: DataView, base: number, offset: number, little: boolean): TiffFields | null {
  if (offset <= 0 || base + offset + 2 > view.byteLength) return null;
  const fields: TiffFields = { values: new Map() };
  const count = view.getUint16(base + offset, little);
  if (count > 512) return null;
  for (let i = 0; i < count; i++) {
    const entry = base + offset + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, little);
    const type = view.getUint16(entry + 2, little);
    const num = view.getUint32(entry + 4, little);
    if (num > 1_000_000) continue;
    const value = readTiffValue(view, base, little, type, num, entry + 8);
    if (value !== undefined) fields.values.set(tag, value);
    if (tag === 0x8769 && typeof value === 'number') fields.exifOffset = value;
    if (tag === 0x8825 && typeof value === 'number') fields.gpsOffset = value;
  }
  const nextAt = base + offset + 2 + count * 12;
  if (nextAt + 4 <= view.byteLength) {
    fields.nextIfdOffset = view.getUint32(nextAt, little);
  }
  return fields;
}

interface ParsedExif {
  fields: Partial<Record<string, string>>;
  gps: GpsFix | null;
  gpsTimestamp?: string;
  hasMakerNote: boolean;
  hasThumbnail: boolean;
}

function parseTiff(view: DataView, base: number): ParsedExif | null {
  if (base + 8 > view.byteLength) return null;
  const order = latin1(view, base, 2);
  const little = order === 'II';
  if (!little && order !== 'MM') return null;
  if (view.getUint16(base + 2, little) !== 42) return null;

  const out: ParsedExif = {
    fields: {},
    gps: null,
    hasMakerNote: false,
    hasThumbnail: false,
  };

  const str = (v: string | number | number[] | undefined): string | undefined =>
    typeof v === 'string' ? v.trim() || undefined : undefined;

  const ifd0 = readIfd(view, base, view.getUint32(base + 4, little), little);
  if (!ifd0) return null;
  out.fields.make = str(ifd0.values.get(0x010f));
  out.fields.model = str(ifd0.values.get(0x0110));
  out.fields.software = str(ifd0.values.get(0x0131));
  out.fields.modified = str(ifd0.values.get(0x0132));
  out.fields.artist = str(ifd0.values.get(0x013b));
  out.fields.description = str(ifd0.values.get(0x010e));
  out.fields.copyright = str(ifd0.values.get(0x8298));
  out.hasThumbnail = (ifd0.nextIfdOffset ?? 0) > 0;

  if (ifd0.exifOffset) {
    const exif = readIfd(view, base, ifd0.exifOffset, little);
    if (exif) {
      out.fields.taken = str(exif.values.get(0x9003));
      out.fields.digitised = str(exif.values.get(0x9004));
      out.fields.lens = str(exif.values.get(0xa434));
      out.fields.bodySerial = str(exif.values.get(0xa431));
      out.fields.lensSerial = str(exif.values.get(0xa435));
      out.fields.owner = str(exif.values.get(0xa430));
      out.hasMakerNote = exif.values.has(0x927c);
      const comment = exif.values.get(0x9286);
      if (typeof comment === 'string') {
        const trimmed = comment.replace(/^ASCII\0{3}/, '').replace(/\0+$/, '').trim();
        if (trimmed) out.fields.userComment = trimmed;
      }
    }
  }

  if (ifd0.gpsOffset) {
    const gps = readIfd(view, base, ifd0.gpsOffset, little);
    if (gps) {
      const ref = (tag: number) => str(gps.values.get(tag)) ?? '';
      const dms = (tag: number): number[] | undefined => {
        const v = gps.values.get(tag);
        return Array.isArray(v) ? v : undefined;
      };
      const toDecimal = (parts: number[] | undefined, sign: string) => {
        if (!parts || parts.length < 3) return null;
        const dec = parts[0] + parts[1] / 60 + parts[2] / 3600;
        if (!Number.isFinite(dec)) return null;
        return sign === 'S' || sign === 'W' ? -dec : dec;
      };
      const lat = toDecimal(dms(2), ref(1));
      const lon = toDecimal(dms(4), ref(3));
      if (lat !== null && lon !== null) {
        out.gps = { lat, lon };
        const alt = gps.values.get(6);
        if (typeof alt === 'number') {
          const belowSea = gps.values.get(5) === 1;
          out.gps.alt = belowSea ? -alt : alt;
        }
      }
      const date = str(gps.values.get(29));
      const time = gps.values.get(7);
      if (date) {
        const hms = Array.isArray(time)
          ? ` ${String(Math.floor(time[0] ?? 0)).padStart(2, '0')}:${String(Math.floor(time[1] ?? 0)).padStart(2, '0')}:${String(Math.floor(time[2] ?? 0)).padStart(2, '0')} UTC`
          : '';
        out.gpsTimestamp = date + hms;
      }
    }
  }

  return out;
}

function formatCoord(decimal: number, pos: string, neg: string): string {
  const hemi = decimal < 0 ? neg : pos;
  return `${Math.abs(decimal).toFixed(6)}° ${hemi}`;
}

function gpsDetail(gps: GpsFix): string {
  let out = `${formatCoord(gps.lat, 'N', 'S')}, ${formatCoord(gps.lon, 'E', 'W')}`;
  if (gps.alt !== undefined) out += ` · alt ${Math.round(gps.alt)} m`;
  return out;
}

function exifEntries(exif: ParsedExif, gps: GpsFix | null): MetadataEntry[] {
  const entries: MetadataEntry[] = [];
  const f = exif.fields;
  if (gps) entries.push({ label: 'GPS coordinates', detail: gpsDetail(gps), category: 'location' });
  if (exif.gpsTimestamp) entries.push({ label: 'GPS timestamp', detail: exif.gpsTimestamp, category: 'location' });
  const camera = [f.make, f.model].filter(Boolean).join(' ');
  if (camera) entries.push({ label: 'Camera', detail: camera, category: 'device' });
  if (f.lens) entries.push({ label: 'Lens', detail: f.lens, category: 'device' });
  if (f.bodySerial) entries.push({ label: 'Camera serial', detail: f.bodySerial, category: 'device' });
  if (f.lensSerial) entries.push({ label: 'Lens serial', detail: f.lensSerial, category: 'device' });
  if (f.owner) entries.push({ label: 'Owner name', detail: f.owner, category: 'device' });
  if (f.taken) entries.push({ label: 'Taken', detail: f.taken, category: 'other' });
  if (f.digitised) entries.push({ label: 'Digitised', detail: f.digitised, category: 'other' });
  if (f.modified) entries.push({ label: 'Modified', detail: f.modified, category: 'other' });
  if (f.software) entries.push({ label: 'Software', detail: f.software, category: 'software' });
  if (f.artist) entries.push({ label: 'Artist', detail: f.artist, category: 'text' });
  if (f.copyright) entries.push({ label: 'Copyright', detail: f.copyright, category: 'text' });
  if (f.description) entries.push({ label: 'Description', detail: f.description, category: 'text' });
  if (f.userComment) entries.push({ label: 'Comment', detail: f.userComment, category: 'text' });
  if (exif.hasMakerNote) entries.push({ label: 'MakerNote', detail: 'Vendor metadata present', category: 'device' });
  if (exif.hasThumbnail) entries.push({ label: 'Thumbnail', detail: 'Embedded EXIF preview', category: 'other' });
  return entries;
}

interface JpegSegment {
  marker: number;
  start: number;
  end: number;
  payloadStart: number;
}

function jpegSegments(data: Uint8Array): JpegSegment[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const segments: JpegSegment[] = [];
  let i = 2;
  while (i + 1 < data.length) {
    if (data[i] !== 0xff) break;
    let marker = data[i + 1];
    while (marker === 0xff && i + 2 < data.length) {
      i++;
      marker = data[i + 1];
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      segments.push({ marker, start: i, end: i + 2, payloadStart: -1 });
      i += 2;
      continue;
    }
    if (i + 4 > data.length) break;
    const length = view.getUint16(i + 2);
    if (length < 2) break;
    const end = i + 2 + length;
    if (end > data.length) break;
    segments.push({ marker, start: i, end, payloadStart: i + 4 });
    i = end;
    if (marker === 0xda) break;
  }
  return segments;
}

function parseJpeg(data: Uint8Array, report: MetadataReport): void {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let icc = false;
  for (const seg of jpegSegments(data)) {
    const app = seg.marker >= 0xe0 && seg.marker <= 0xef ? seg.marker - 0xe0 : -1;
    if (app === 1 && seg.payloadStart >= 0 && asciiSlice(data.subarray(seg.payloadStart, seg.payloadStart + 6)) === 'Exif\0\0') {
      const exif = parseTiff(view, seg.payloadStart + 6);
      if (exif) {
        report.entries.push(...exifEntries(exif, exif.gps));
        if (exif.gps) report.gps = exif.gps;
      }
    } else if (
      app === 1 &&
      seg.payloadStart >= 0 &&
      asciiSlice(data.subarray(seg.payloadStart, seg.payloadStart + XMP_HEADER.length)) === XMP_HEADER
    ) {
      report.entries.push({
        label: 'XMP packet',
        detail: `${seg.end - seg.payloadStart} bytes`,
        category: 'software',
      });
    } else if (app === 13) {
      report.entries.push({ label: 'IPTC', detail: 'Photoshop resource block', category: 'software' });
    } else if (app === 2) {
      icc = true;
    } else if (seg.marker === 0xfe && seg.payloadStart >= 0) {
      const text = latin1(view, seg.payloadStart, seg.end - seg.payloadStart).trim();
      report.entries.push({ label: 'Comment', detail: text || 'Present', category: 'text' });
    }
  }
  if (icc) {
    report.entries.push({ label: 'Colour profile', detail: 'Embedded ICC profile', category: 'other' });
  }
}

function parsePng(data: Uint8Array, report: MetadataReport): void {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let icc = false;
  let i = 8;
  while (i + 12 <= data.length) {
    const length = view.getUint32(i);
    const type = latin1(view, i + 4, 4);
    const end = i + 12 + length;
    if (end > data.length) break;
    const dataStart = i + 8;

    if (type === 'eXIf') {
      const exif = parseTiff(view, dataStart);
      if (exif) {
        report.entries.push(...exifEntries(exif, exif.gps));
        if (exif.gps) report.gps = exif.gps;
      }
    } else if (type === 'tEXt') {
      const raw = latin1(view, dataStart, length);
      const nul = raw.indexOf('\0');
      const keyword = nul < 0 ? raw : raw.slice(0, nul);
      const text = nul < 0 ? '' : raw.slice(nul + 1);
      report.entries.push({
        label: keyword ? `PNG tEXt: ${keyword}` : 'PNG tEXt',
        detail: text.slice(0, 180) || 'Present',
        category: 'text',
      });
    } else if (type === 'zTXt') {
      const raw = latin1(view, dataStart, Math.min(length, 80));
      const keyword = raw.split('\0')[0];
      report.entries.push({
        label: keyword ? `PNG zTXt: ${keyword}` : 'PNG zTXt',
        detail: `Compressed text (${length} bytes)`,
        category: 'text',
      });
    } else if (type === 'iTXt') {
      const raw = latin1(view, dataStart, Math.min(length, 240));
      const parts = raw.split('\0');
      const keyword = parts[0] || '';
      const previewText = parts.slice(4).join(' ').trim();
      report.entries.push({
        label: keyword ? `PNG iTXt: ${keyword}` : 'PNG iTXt',
        detail: previewText ? previewText.slice(0, 140) : `International text (${length} bytes)`,
        category: 'text',
      });
    } else if (type === 'tIME') {
      if (length >= 7) {
        const year = view.getUint16(dataStart);
        const month = String(view.getUint8(dataStart + 2)).padStart(2, '0');
        const day = String(view.getUint8(dataStart + 3)).padStart(2, '0');
        const hour = String(view.getUint8(dataStart + 4)).padStart(2, '0');
        const min = String(view.getUint8(dataStart + 5)).padStart(2, '0');
        const sec = String(view.getUint8(dataStart + 6)).padStart(2, '0');
        report.entries.push({
          label: 'PNG tIME',
          detail: `${year}-${month}-${day} ${hour}:${min}:${sec} UTC`,
          category: 'other',
        });
      }
    } else if (type === 'iCCP') {
      icc = true;
    }

    i = end;
    if (type === 'IEND') break;
  }
  if (icc) {
    report.entries.push({ label: 'Colour profile', detail: 'Embedded ICC profile (iCCP)', category: 'other' });
  }
}

function parseWebp(data: Uint8Array, report: MetadataReport): void {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let icc = false;
  let i = 12;
  while (i + 8 <= data.length) {
    const fourcc = latin1(view, i, 4);
    const length = view.getUint32(i + 4, true);
    const end = i + 8 + length + (length % 2);
    if (end > data.length) break;
    const dataStart = i + 8;

    if (fourcc === 'EXIF') {
      const skip = asciiSlice(data.subarray(dataStart, dataStart + 6)) === 'Exif\0\0' ? 6 : 0;
      const exif = parseTiff(view, dataStart + skip);
      if (exif) {
        report.entries.push(...exifEntries(exif, exif.gps));
        if (exif.gps) report.gps = exif.gps;
      }
    } else if (fourcc === 'XMP ') {
      report.entries.push({ label: 'XMP packet', detail: `${length} bytes`, category: 'software' });
    } else if (fourcc === 'ICCP') {
      icc = true;
    }
    i = end;
  }
  if (icc) {
    report.entries.push({ label: 'Colour profile', detail: 'Embedded ICC profile', category: 'other' });
  }
}

function subBlocksEnd(data: Uint8Array, at: number): number {
  let i = at;
  while (i < data.length) {
    const size = data[i];
    i += 1 + size;
    if (size === 0) break;
  }
  return Math.min(i, data.length);
}

function parseGif(data: Uint8Array, report: MetadataReport): void {
  if (data.length < 13) return;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const gctFlag = data[10] & 0x80;
  const gctSize = gctFlag ? 3 * 2 ** ((data[10] & 0x07) + 1) : 0;
  let i = 13 + gctSize;
  while (i < data.length) {
    const introducer = data[i];
    if (introducer === 0x3b) break;
    if (introducer === 0x21) {
      const label = data[i + 1];
      if (label === 0xfe) {
        const end = subBlocksEnd(data, i + 2);
        let text = '';
        let j = i + 2;
        while (j < end) {
          const size = data[j];
          if (size === 0) break;
          for (let k = 0; k < size; k++) text += String.fromCharCode(data[j + 1 + k]);
          j += 1 + size;
        }
        report.entries.push({ label: 'GIF Comment', detail: text.trim() || 'Present', category: 'text' });
        i = end;
      } else if (label === 0xff) {
        const blockSize = data[i + 2];
        const id = blockSize === 11 ? latin1(view, i + 3, 8) : '';
        const end = subBlocksEnd(data, i + 3 + blockSize);
        if (id === 'XMP Data') {
          report.entries.push({ label: 'XMP packet', detail: 'Present', category: 'software' });
        }
        i = end;
      } else {
        i = label === 0xf9 ? i + 7 : subBlocksEnd(data, i + 2);
      }
    } else if (introducer === 0x2c) {
      const lctFlag = data[i + 9] & 0x80;
      const lctSize = lctFlag ? 3 * 2 ** ((data[i + 9] & 0x07) + 1) : 0;
      i = subBlocksEnd(data, i + 10 + lctSize + 1);
    } else {
      break;
    }
  }
}

export function parseImageMetadata(data: Uint8Array): MetadataReport {
  const format = detectImageContainer(data);
  const c2pa = bytesIndexOf(data, 'jumb') !== -1 && bytesIndexOf(data, 'c2pa') !== -1;
  const report: MetadataReport = { format, entries: [], gps: null, c2pa };
  if (format === 'jpeg') parseJpeg(data, report);
  else if (format === 'png') parsePng(data, report);
  else if (format === 'webp') parseWebp(data, report);
  else if (format === 'gif') parseGif(data, report);
  return report;
}

// ============================================================================
// SVG Optimiser Engine (XML cleaner, precision rounding, Data URI & React JSX)
// ============================================================================

export interface SvgOptimiseOptions {
  stripComments: boolean;
  stripMetadata: boolean;
  removeEmptyGroups: boolean;
  collapseWhitespace: boolean;
  roundDecimals: boolean;
  precision: number;
  stripRootDimensions: boolean;
}

export const DEFAULT_SVG_OPTIONS: SvgOptimiseOptions = {
  stripComments: true,
  stripMetadata: true,
  removeEmptyGroups: true,
  collapseWhitespace: true,
  roundDecimals: true,
  precision: 2,
  stripRootDimensions: false,
};

const EDITOR_TAG_PREFIXES = ['sodipodi:', 'inkscape:', 'sketch:', 'serif:', 'i:', 'x:', 'rdf:', 'cc:', 'dc:'];
const EDITOR_TAG_NAMES = new Set(['metadata', 'namedview']);
const EDITOR_XMLNS_ATTRS = new Set([
  'xmlns:inkscape',
  'xmlns:sodipodi',
  'xmlns:dc',
  'xmlns:cc',
  'xmlns:rdf',
  'xmlns:svg',
  'xmlns:sketch',
  'xmlns:serif',
  'xmlns:i',
  'xmlns:x',
]);

const NUMERIC_ATTRS = new Set([
  'd',
  'points',
  'viewBox',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'dx',
  'dy',
  'width',
  'height',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'transform',
  'gradientTransform',
  'patternTransform',
]);

function roundNumbersInString(value: string, precision: number): string {
  const factor = 10 ** precision;
  return value.replace(/-?\d*\.\d+(?:e[+-]?\d+)?/gi, (match) => {
    const n = Number(match);
    if (!Number.isFinite(n)) return match;
    const rounded = Math.round(n * factor) / factor;
    const clean = Object.is(rounded, -0) ? 0 : rounded;
    return String(clean);
  });
}

function removeCommentsRecursive(node: Node): void {
  for (let i = node.childNodes.length - 1; i >= 0; i--) {
    const child = node.childNodes[i];
    if (child.nodeType === Node.COMMENT_NODE) {
      node.removeChild(child);
    } else {
      removeCommentsRecursive(child);
    }
  }
}

export function optimiseSvgMarkup(
  rawSvg: string,
  options: SvgOptimiseOptions = DEFAULT_SVG_OPTIONS
): { svg: string; error?: string } {
  const trimmed = rawSvg.trim();
  if (!trimmed) return { svg: '' };

  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'image/svg+xml');
  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    return { svg: '', error: 'Invalid SVG/XML syntax.' };
  }

  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') {
    return { svg: '', error: 'Root element must be <svg>.' };
  }

  if (options.stripComments) {
    removeCommentsRecursive(doc);
  }

  if (options.stripRootDimensions && root.hasAttribute('viewBox')) {
    root.removeAttribute('width');
    root.removeAttribute('height');
  }

  const processElement = (el: Element) => {
    // Strip editor metadata elements
    for (let i = el.children.length - 1; i >= 0; i--) {
      const child = el.children[i];
      const tag = child.tagName.toLowerCase();
      if (
        options.stripMetadata &&
        (EDITOR_TAG_NAMES.has(tag) || EDITOR_TAG_PREFIXES.some((p) => tag.startsWith(p)))
      ) {
        el.removeChild(child);
        continue;
      }
      processElement(child);
    }

    // Clean attributes
    const attrs = Array.from(el.attributes);
    for (const attr of attrs) {
      const name = attr.name;
      const lower = name.toLowerCase();

      if (options.stripMetadata) {
        if (
          EDITOR_XMLNS_ATTRS.has(lower) ||
          EDITOR_TAG_PREFIXES.some((p) => lower.startsWith(p)) ||
          lower.startsWith('data-') ||
          lower === 'xml:space' ||
          lower === 'enable-background' ||
          (el === root && lower === 'version')
        ) {
          el.removeAttribute(name);
          continue;
        }
      }

      let val = attr.value;
      if (options.roundDecimals && NUMERIC_ATTRS.has(name)) {
        val = roundNumbersInString(val, options.precision);
      }
      if (options.collapseWhitespace) {
        val = val.replace(/\s+/g, ' ').trim();
        if (name === 'd') {
          val = val
            .replace(/\s*([mlhvcsqtazMLHVCSQTAZ])\s*/g, '$1')
            .replace(/\s*,\s*/g, ',');
        }
      }
      el.setAttribute(name, val);
    }

    // Remove empty <g> or <defs> bottom-up
    if (options.removeEmptyGroups) {
      for (let i = el.children.length - 1; i >= 0; i--) {
        const child = el.children[i];
        const tag = child.tagName.toLowerCase();
        if (
          (tag === 'g' || tag === 'defs') &&
          child.children.length === 0 &&
          !child.textContent?.trim() &&
          !child.hasAttribute('id')
        ) {
          el.removeChild(child);
        }
      }
    }
  };

  processElement(root);

  let serialized = new XMLSerializer().serializeToString(root);
  serialized = serialized.replace(/^<\?xml[^>]*\?>\s*/i, '');

  if (options.collapseWhitespace) {
    serialized = serialized
      .replace(/>\s+</g, '><')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return { svg: serialized };
}

export function svgToDataUri(svg: string): string {
  if (!svg) return '';
  const encoded = encodeURIComponent(svg)
    .replace(/%20/g, ' ')
    .replace(/%3D/g, '=')
    .replace(/%3A/g, ':')
    .replace(/%2F/g, '/')
    .replace(/%22/g, "'");
  return `data:image/svg+xml,${encoded}`;
}

function toCamelCaseAttr(attr: string): string {
  if (attr === 'class') return 'className';
  if (attr === 'for') return 'htmlFor';
  if (attr.startsWith('data-') || attr.startsWith('aria-')) return attr;
  if (attr.includes(':')) {
    const [ns, rest] = attr.split(':');
    return `${ns}${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
  }
  return attr.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function cssStyleToJsxObject(styleStr: string): string {
  const entries = styleStr
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const idx = pair.indexOf(':');
      if (idx < 0) return null;
      const prop = toCamelCaseAttr(pair.slice(0, idx).trim());
      const val = pair.slice(idx + 1).trim().replace(/'/g, "\\'");
      return `${prop}: '${val}'`;
    })
    .filter(Boolean);
  return `{{ ${entries.join(', ')} }}`;
}

export function svgToReactJsx(svg: string, componentName = 'SvgIcon'): string {
  if (!svg) return '';
  let jsx = svg
    .replace(/<\?xml[^>]*\?>\s*/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // Convert inline style="..." to style={{ ... }}
  jsx = jsx.replace(/\sstyle=(["'])([\s\S]*?)\1/g, (_, _q, val: string) => {
    return ` style=${cssStyleToJsxObject(val)}`;
  });

  // Convert kebab/colon attribute names to React camelCase
  jsx = jsx.replace(/\s([a-zA-Z_:][\w:.-]*)=/g, (full, name: string) => {
    if (name === 'style') return full;
    return ` ${toCamelCaseAttr(name)}=`;
  });

  // Spread props on root <svg ...>
  jsx = jsx.replace(/<svg\b([^>]*)>/, '<svg$1 {...props}>');

  return `import type { SVGProps } from 'react';

export default function ${componentName}(props: SVGProps<SVGSVGElement>) {
  return (
    ${jsx}
  );
}
`;
}

// ============================================================================
// Background Removal Alpha Refiner (preserved from existing app)
// ============================================================================

export function refineCutoutAlpha(
  cutoutCanvas: HTMLCanvasElement,
  sourceImg: HTMLImageElement,
  tolerancePercent = 5
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve) => {
    const width = cutoutCanvas.width;
    const height = cutoutCanvas.height;

    const ctx = cutoutCanvas.getContext('2d', { willReadFrequently: true })!;
    const cutoutImgData = ctx.getImageData(0, 0, width, height);
    const cutoutData = cutoutImgData.data;

    const origCanvas = document.createElement('canvas');
    origCanvas.width = width;
    origCanvas.height = height;
    const origCtx = origCanvas.getContext('2d', { willReadFrequently: true })!;
    origCtx.drawImage(sourceImg, 0, 0, width, height);
    const origData = origCtx.getImageData(0, 0, width, height).data;

    const samplePoints = [
      0,
      (width - 1) * 4,
      (height - 1) * width * 4,
      ((height - 1) * width + width - 1) * 4,
      Math.floor(width / 2) * 4,
      ((height - 1) * width + Math.floor(width / 2)) * 4,
      Math.floor(height / 2) * width * 4,
      (Math.floor(height / 2) * width + width - 1) * 4,
    ];

    const bgColors: Array<[number, number, number]> = [];
    for (const idx of samplePoints) {
      if (idx >= 0 && idx < origData.length - 3) {
        bgColors.push([origData[idx], origData[idx + 1], origData[idx + 2]]);
      }
    }

    const maxDist = 441.67;
    const tolDist = (tolerancePercent / 100) * maxDist;

    for (let i = 0; i < origData.length; i += 4) {
      const origR = origData[i];
      const origG = origData[i + 1];
      const origB = origData[i + 2];
      const cutoutA = cutoutData[i + 3];

      let minBgDist = 999;
      for (const [bgR, bgG, bgB] of bgColors) {
        const dr = origR - bgR;
        const dg = origG - bgG;
        const db = origB - bgB;
        const distVal = Math.sqrt(dr * dr + dg * dg + db * db);
        if (distVal < minBgDist) minBgDist = distVal;
      }

      const isBgColor = minBgDist <= tolDist;
      if (!isBgColor) {
        if (cutoutA > 0 || minBgDist > tolDist * 1.5) {
          cutoutData[i] = origR;
          cutoutData[i + 1] = origG;
          cutoutData[i + 2] = origB;
          cutoutData[i + 3] = 255;
        }
      } else if (cutoutA < 220) {
        cutoutData[i + 3] = 0;
      }
    }

    ctx.putImageData(cutoutImgData, 0, 0);
    const dataUrl = cutoutCanvas.toDataURL('image/png');
    cutoutCanvas.toBlob((blob) => {
      resolve({ blob: blob!, dataUrl });
    }, 'image/png');
  });
}
