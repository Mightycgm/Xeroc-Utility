'use client';

interface MupdfBuffer {
  asUint8Array(): Uint8Array;
  getLength(): number;
  destroy(): void;
}

interface MupdfPixmap {
  getWidth(): number;
  getHeight(): number;
  getNumberOfComponents(): number;
  warp(points: number[][], width: number, height: number): MupdfPixmap;
  asJPEG(quality: number, invertCmyk: boolean): Uint8Array;
  destroy(): void;
}

interface MupdfImage {
  toPixmap(): MupdfPixmap;
  destroy(): void;
}

interface MupdfObject {
  isStream(): boolean;
  isName(): boolean;
  isNull(): boolean;
  isBoolean(): boolean;
  asName(): string;
  asBoolean(): boolean;
  get(key: string): MupdfObject;
  put(key: string, value: unknown): void;
  delete(key: string): void;
  readRawStream(): MupdfBuffer;
  writeRawStream(buf: Uint8Array): void;
}

interface MupdfPdfDocument {
  countObjects(): number;
  countPages(): number;
  newIndirect(num: number): MupdfObject;
  newName(name: string): MupdfObject;
  loadImage(ref: MupdfObject): MupdfImage;
  subsetFonts(): void;
  saveToBuffer(options: string): MupdfBuffer;
  destroy(): void;
}

interface MupdfModule {
  PDFDocument: new (data: Uint8Array) => MupdfPdfDocument;
}

let cachedMupdf: Promise<MupdfModule> | null = null;

function getBasePath(): string {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/Mightycgm-Utility')) {
    return '/Mightycgm-Utility';
  }
  return '';
}

async function getMupdf(): Promise<MupdfModule> {
  if (!cachedMupdf) {
    const url = `${getBasePath()}/mupdf/mupdf.js`;
    cachedMupdf = import(/* webpackIgnore: true */ url) as Promise<MupdfModule>;
  }
  return cachedMupdf;
}

function resizeTo(w: number, h: number, maxEdge: number): { w: number; h: number } | null {
  if (maxEdge <= 0) return null;
  const longest = Math.max(w, h);
  if (longest <= maxEdge) return null;
  const scale = maxEdge / longest;
  return {
    w: Math.max(1, Math.round(w * scale)),
    h: Math.max(1, Math.round(h * scale)),
  };
}

export interface MupdfCompressResult {
  bytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  savedPercent: number;
  pageCount: number;
  imagesRecompressed: number;
}

export async function compressPdfWithMupdf(
  sourceBytes: ArrayBuffer,
  options: { quality: number; maxEdge: number; subsetFonts?: boolean }
): Promise<MupdfCompressResult> {
  const mupdf = await getMupdf();
  const input = new Uint8Array(sourceBytes);
  const doc = new mupdf.PDFDocument(input);
  let imagesRecompressed = 0;

  try {
    const count = doc.countObjects();
    for (let num = 1; num < count; num++) {
      const ref = doc.newIndirect(num);
      if (!ref.isStream()) continue;
      const subtype = ref.get('Subtype');
      if (!subtype.isName() || subtype.asName() !== 'Image') continue;
      const imageMask = ref.get('ImageMask');
      if (imageMask.isBoolean() && imageMask.asBoolean()) continue;
      if (!ref.get('SMask').isNull()) continue;

      let image: MupdfImage | null = null;
      let pix: MupdfPixmap | null = null;
      let scaled: MupdfPixmap | null = null;
      try {
        image = doc.loadImage(ref);
        pix = image.toPixmap();
        const target = resizeTo(pix.getWidth(), pix.getHeight(), options.maxEdge);
        const out = target
          ? (scaled = pix.warp(
              [
                [0, 0],
                [pix.getWidth(), 0],
                [pix.getWidth(), pix.getHeight()],
                [0, pix.getHeight()],
              ],
              target.w,
              target.h
            ))
          : pix;

        const cmyk = out.getNumberOfComponents() === 4;
        const jpeg = out.asJPEG(options.quality, cmyk);
        const raw = ref.readRawStream();
        const originalLen = raw.getLength();
        raw.destroy();
        if (jpeg.length >= originalLen) continue;

        ref.writeRawStream(jpeg);
        ref.put('Filter', doc.newName('DCTDecode'));
        ref.put('Width', out.getWidth());
        ref.put('Height', out.getHeight());
        ref.put('BitsPerComponent', 8);
        ref.put(
          'ColorSpace',
          doc.newName(
            cmyk
              ? 'DeviceCMYK'
              : out.getNumberOfComponents() === 1
                ? 'DeviceGray'
                : 'DeviceRGB'
          )
        );
        ref.delete('DecodeParms');
        imagesRecompressed++;
      } catch {
        // skip unsupported embedded image stream
      } finally {
        scaled?.destroy();
        pix?.destroy();
        image?.destroy();
      }
    }

    if (options.subsetFonts !== false) {
      try {
        doc.subsetFonts();
      } catch {
        // ignore font subsetting errors on unusual PDFs
      }
    }

    const pageCount = doc.countPages();
    const outBuf = doc.saveToBuffer('compress,compress-images,compress-fonts,garbage=deduplicate,clean');
    const outBytes = new Uint8Array(outBuf.asUint8Array());
    outBuf.destroy();

    const originalSize = input.byteLength;
    const compressedSize = outBytes.byteLength;
    const savedPercent =
      originalSize > 0 ? Math.round(((originalSize - compressedSize) / originalSize) * 100) : 0;

    return {
      bytes: outBytes,
      originalSize,
      compressedSize,
      savedPercent,
      pageCount,
      imagesRecompressed,
    };
  } finally {
    doc.destroy();
  }
}
