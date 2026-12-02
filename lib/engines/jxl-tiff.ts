'use client';

// Uncompressed RGBA TIFF encoder (ported from Utilitytools/app/lib/tiff.ts)
export function canvasToTiffBlob(canvas: HTMLCanvasElement): Blob {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context');
  const { data: rgba, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const SHORT = 3;
  const LONG = 4;
  const IFD_OFFSET = 8;
  const ENTRY_COUNT = 11;
  const IFD_SIZE = 2 + ENTRY_COUNT * 12 + 4;
  const BITS_OFFSET = IFD_OFFSET + IFD_SIZE;
  const PIXEL_OFFSET = BITS_OFFSET + 8;

  const pixelBytes = width * height * 4;
  const buffer = new ArrayBuffer(PIXEL_OFFSET + pixelBytes);
  const view = new DataView(buffer);

  view.setUint8(0, 0x49);
  view.setUint8(1, 0x49);
  view.setUint16(2, 42, true);
  view.setUint32(4, IFD_OFFSET, true);
  view.setUint16(IFD_OFFSET, ENTRY_COUNT, true);

  let entry = IFD_OFFSET + 2;
  const tag = (id: number, type: number, count: number, value: number) => {
    view.setUint16(entry, id, true);
    view.setUint16(entry + 2, type, true);
    view.setUint32(entry + 4, count, true);
    if (type === SHORT && count === 1) view.setUint16(entry + 8, value, true);
    else view.setUint32(entry + 8, value, true);
    entry += 12;
  };

  tag(256, LONG, 1, width);
  tag(257, LONG, 1, height);
  tag(258, SHORT, 4, BITS_OFFSET);
  tag(259, SHORT, 1, 1);
  tag(262, SHORT, 1, 2);
  tag(273, LONG, 1, PIXEL_OFFSET);
  tag(277, SHORT, 1, 4);
  tag(278, LONG, 1, height);
  tag(279, LONG, 1, pixelBytes);
  tag(284, SHORT, 1, 1);
  tag(338, SHORT, 1, 2);

  view.setUint32(entry, 0, true);
  for (let i = 0; i < 4; i++) {
    view.setUint16(BITS_OFFSET + i * 2, 8, true);
  }
  new Uint8Array(buffer, PIXEL_OFFSET, pixelBytes).set(rgba);
  return new Blob([buffer], { type: 'image/tiff' });
}

// macOS ICNS container builder (PNG-backed icon types)
const ICNS_TYPES: Record<number, string> = {
  16: 'icp4',
  32: 'icp5',
  64: 'icp6',
  128: 'ic07',
  256: 'ic08',
  512: 'ic09',
  1024: 'ic10',
};

export async function canvasToIcnsBlob(source: HTMLCanvasElement): Promise<Blob> {
  const sizes = [16, 32, 64, 128, 256, 512];
  const entries: { tag: string; bytes: Uint8Array }[] = [];

  for (const size of sizes) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, size, size);
    const pngBlob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
    );
    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    entries.push({ tag: ICNS_TYPES[size], bytes });
  }

  let total = 8;
  for (const e of entries) total += 8 + e.bytes.length;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  const enc = new TextEncoder();
  out.set(enc.encode('icns'), 0);
  view.setUint32(4, total, false);

  let offset = 8;
  for (const e of entries) {
    out.set(enc.encode(e.tag), offset);
    view.setUint32(offset + 4, 8 + e.bytes.length, false);
    out.set(e.bytes, offset + 8);
    offset += 8 + e.bytes.length;
  }
  return new Blob([out], { type: 'image/icns' });
}

// JPEG XL (JXL) WASM encoder loaded from public/jxl/
interface JxlEncoderModule {
  encode(
    data: Uint8ClampedArray,
    width: number,
    height: number,
    options: Record<string, unknown>
  ): Uint8Array | null;
}

let cachedJxl: Promise<JxlEncoderModule> | null = null;

function getBasePath(): string {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/Xeroc-Utility')) {
    return '/Xeroc-Utility';
  }
  return '';
}

async function getJxlModule(): Promise<JxlEncoderModule> {
  if (!cachedJxl) {
    const base = getBasePath();
    const url = `${base}/jxl/jxl_enc.js`;
    cachedJxl = (async () => {
      const mod = (await import(/* webpackIgnore: true */ url)) as {
        default: (opts: unknown) => Promise<JxlEncoderModule>;
      };
      return mod.default({
        noInitialRun: true,
        locateFile: (p: string) => `${base}/jxl/${p}`,
      });
    })();
  }
  return cachedJxl;
}

export async function canvasToJxlBlob(canvas: HTMLCanvasElement, quality = 85): Promise<Blob> {
  const mod = await getJxlModule();
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context');
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = mod.encode(imageData.data, imageData.width, imageData.height, {
    effort: 5,
    quality: Math.round(quality),
    progressive: false,
    epf: -1,
    lossyPalette: false,
    decodingSpeedTier: 0,
    photonNoiseIso: 0,
    lossyModular: false,
    lossless: quality >= 100,
  });
  if (!result) throw new Error('JXL encoding failed');
  return new Blob([new Uint8Array(result)], { type: 'image/jxl' });
}

// Squoosh WASM Worker encoders (AVIF, MozJPEG, WebP, OxiPNG)
export type SquooshFormat = 'avif' | 'mozjpeg' | 'webp' | 'oxipng';

let compressWorker: Worker | null = null;
let compressSeq = 0;
const compressPending = new Map<
  number,
  { resolve: (b: Blob) => void; reject: (e: Error) => void }
>();

function getCompressWorker(): Worker {
  if (!compressWorker) {
    const base = getBasePath();
    compressWorker = new Worker(`${base}/compress/compress-worker.js`, { type: 'module' });
    compressWorker.onmessage = (event: MessageEvent) => {
      const { id, ok, bytes, mime, error } = event.data as {
        id: number;
        ok: boolean;
        bytes?: Uint8Array<ArrayBuffer>;
        mime?: string;
        error?: string;
      };
      const p = compressPending.get(id);
      if (!p) return;
      compressPending.delete(id);
      if (ok && bytes && mime) p.resolve(new Blob([bytes], { type: mime }));
      else p.reject(new Error(error ?? 'WASM compression failed'));
    };
    compressWorker.onerror = (ev) => {
      for (const p of compressPending.values()) {
        p.reject(new Error(ev.message || 'Compression worker error'));
      }
      compressPending.clear();
      compressWorker?.terminate();
      compressWorker = null;
    };
  }
  return compressWorker;
}

export function canvasToSquooshBlob(
  canvas: HTMLCanvasElement,
  format: SquooshFormat,
  quality = 80
): Promise<Blob> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Could not acquire 2D canvas context'));
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const w = getCompressWorker();
  const id = ++compressSeq;
  return new Promise<Blob>((resolve, reject) => {
    compressPending.set(id, { resolve, reject });
    const copy = new Uint8ClampedArray(imageData.data);
    w.postMessage(
      {
        id,
        format,
        data: copy,
        width: imageData.width,
        height: imageData.height,
        quality: Math.max(1, Math.min(100, Math.round(quality))),
        level: 2,
      },
      [copy.buffer]
    );
  });
}
