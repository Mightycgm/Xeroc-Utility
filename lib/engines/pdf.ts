'use client';

export interface MarkdownConversionOptions {
  includePageDividers: boolean;
  detectHeadings: boolean;
  detectLists: boolean;
  detectTables: boolean;
  stripHeadersFooters: boolean;
  cleanHyphenation: boolean;
  wrapForAi: boolean;
}

export interface MarkdownConversionResult {
  fileName: string;
  fileSize: number;
  totalPages: number;
  markdown: string;
  wordCount: number;
  charCount: number;
  estMarkdownTokens: number;
  estOriginalPdfTokens: number;
  tokenSavingsPercent: number;
}

export interface RenderedPdfPage {
  pageNumber: number;
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

export interface PageSourceRef {
  sourceId: string;
  fileName: string;
  pageIndex: number; // 0-based index in source PDF
}

export type PdfPageSizePreset = 'a4' | 'letter' | 'fit';
export type PdfOrientation = 'auto' | 'portrait' | 'landscape';

export interface PageTransformConfig {
  rotateDelta: 0 | 90 | 180 | 270;
  cropTop: number;
  cropRight: number;
  cropBottom: number;
  cropLeft: number;
}

export type NumberSlot =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type NumberFormatPreset = 'page-n-of-total' | 'n' | 'dash-n-dash' | 'custom';

export interface PageNumberOptions {
  slot: NumberSlot;
  format: NumberFormatPreset;
  customTemplate: string;
  startNumber: number;
  fontSize: number;
  marginPt: number;
  colorHex: string;
  skipFirstPage: boolean;
}

export type CompressionPreset = 'screen' | 'ebook' | 'print';

export interface CompressionResult {
  bytes: Uint8Array;
  originalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  savingsPercent: number;
  pageCount: number;
}

function getPdfBasePath(): string {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/Xeroc-Utility')) {
    return '/Xeroc-Utility';
  }
  return '';
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = `${getPdfBasePath()}/pdfjs/pdf.worker.min.mjs`;
  return pdfjs;
}

async function loadPdfLib() {
  return import('pdf-lib');
}

export function pdfBytesToBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes.slice().buffer], { type: 'application/pdf' });
}

interface PdfJsTextItem {
  str: string;
  dir?: string;
  transform: number[];
  width?: number;
  height?: number;
  fontName?: string;
  hasEOL?: boolean;
}

function isTextItem(item: unknown): item is PdfJsTextItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    'transform' in item &&
    Array.isArray((item as PdfJsTextItem).transform)
  );
}

export async function convertPdfToMarkdown(
  bytes: ArrayBuffer,
  fileName: string,
  options: MarkdownConversionOptions,
  onProgress?: (current: number, total: number) => void
): Promise<MarkdownConversionResult> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes.slice(0) });
  const pdf = await loadingTask.promise;

  try {
    const numPages = pdf.numPages;
    const fontSizes: number[] = [];

    for (let p = 1; p <= Math.min(numPages, 5); p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      for (const rawItem of content.items) {
        if (!isTextItem(rawItem)) continue;
        if (rawItem.str && rawItem.str.trim()) {
          const size = Math.abs(rawItem.transform[0] || rawItem.transform[3] || rawItem.height || 12);
          fontSizes.push(size);
        }
      }
    }

    fontSizes.sort((a, b) => a - b);
    const bodyFontSize = fontSizes.length > 0 ? fontSizes[Math.floor(fontSizes.length / 2)] : 12;

    const pageMarkdownList: string[] = [];

    for (let p = 1; p <= numPages; p++) {
      onProgress?.(p, numPages);

      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const items: PdfJsTextItem[] = [];
      for (const rawItem of content.items) {
        if (isTextItem(rawItem)) items.push(rawItem);
      }

      if (items.length === 0) {
        if (options.includePageDividers) {
          pageMarkdownList.push(`<!-- Page ${p}: Empty / Image Only -->`);
        }
        continue;
      }

      interface LineGroup {
        y: number;
        fontSize: number;
        isBold: boolean;
        items: { x: number; text: string; width: number }[];
      }

      const linesMap = new Map<number, LineGroup>();

      for (const item of items) {
        if (!item.str) continue;
        const text = item.str;
        if (!text.trim() && text !== ' ') continue;

        const x = item.transform[4] || 0;
        const y = Math.round((item.transform[5] || 0) / 3) * 3;
        const fontSize = Math.abs(item.transform[0] || item.transform[3] || item.height || bodyFontSize);
        const rawFontName = (item.fontName || '').toLowerCase();
        const styleFontFamily = (
          (item.fontName && content.styles?.[item.fontName]?.fontFamily) ||
          ''
        ).toLowerCase();
        const combinedFont = `${rawFontName} ${styleFontFamily}`;
        const isBold =
          combinedFont.includes('bold') ||
          combinedFont.includes('black') ||
          combinedFont.includes('heavy') ||
          combinedFont.includes('semibold');
        const width = item.width || text.length * (fontSize * 0.5);

        const existing = linesMap.get(y);
        if (!existing) {
          linesMap.set(y, {
            y,
            fontSize,
            isBold,
            items: [{ x, text, width }],
          });
        } else {
          existing.items.push({ x, text, width });
          if (fontSize > existing.fontSize) existing.fontSize = fontSize;
          if (isBold) existing.isBold = true;
        }
      }

      const sortedLines = Array.from(linesMap.values()).sort((a, b) => b.y - a.y);

      let contentLines = sortedLines;
      if (options.stripHeadersFooters && sortedLines.length > 3) {
        const firstLineText = sortedLines[0].items.map((i) => i.text).join('').trim();
        const isPageNumber = (s: string) =>
          /^(page\s*\d+(\s*of\s*\d+)?|\d+|-\s*\d+\s*-)$/i.test(s);

        if (isPageNumber(firstLineText) || (firstLineText.length < 25 && numPages > 2)) {
          contentLines = contentLines.slice(1);
        }
        if (contentLines.length > 0) {
          const lastIdx = contentLines.length - 1;
          const currentLast = contentLines[lastIdx].items.map((i) => i.text).join('').trim();
          if (isPageNumber(currentLast)) {
            contentLines = contentLines.slice(0, lastIdx);
          }
        }
      }

      const formattedPageLines: string[] = [];
      let inTable = false;
      let tableRows: string[][] = [];

      const flushTable = () => {
        if (tableRows.length > 0) {
          const colCount = Math.max(...tableRows.map((r) => r.length));
          if (colCount >= 2) {
            const headerRow = [...tableRows[0]];
            while (headerRow.length < colCount) headerRow.push('');
            const headerStr = `| ${headerRow.map((c) => c.replace(/\|/g, '\\|') || ' ').join(' | ')} |`;
            const sepStr = `| ${Array(colCount).fill('---').join(' | ')} |`;
            const bodyStrs = tableRows.slice(1).map((row) => {
              const padded = [...row];
              while (padded.length < colCount) padded.push('');
              return `| ${padded.map((c) => c.replace(/\|/g, '\\|') || ' ').join(' | ')} |`;
            });
            formattedPageLines.push(`\n${headerStr}\n${sepStr}\n${bodyStrs.join('\n')}\n`);
          } else {
            tableRows.forEach((r) => formattedPageLines.push(r.join(' ')));
          }
          tableRows = [];
          inTable = false;
        }
      };

      for (let i = 0; i < contentLines.length; i++) {
        const line = contentLines[i];
        line.items.sort((a, b) => a.x - b.x);

        const isTableRow =
          options.detectTables &&
          line.items.length >= 2 &&
          line.items.some((item, idx) => {
            if (idx === 0) return false;
            const prev = line.items[idx - 1];
            const gap = item.x - (prev.x + prev.width);
            return gap > 20;
          });

        if (isTableRow) {
          const cols: string[] = [];
          let currentCell = '';
          for (let c = 0; c < line.items.length; c++) {
            const item = line.items[c];
            if (c > 0) {
              const prev = line.items[c - 1];
              const gap = item.x - (prev.x + prev.width);
              if (gap > 20) {
                cols.push(currentCell.trim());
                currentCell = '';
              }
            }
            currentCell += (currentCell ? ' ' : '') + item.text.trim();
          }
          if (currentCell.trim()) cols.push(currentCell.trim());

          if (cols.length >= 2) {
            inTable = true;
            tableRows.push(cols);
            continue;
          }
        }

        if (inTable) {
          flushTable();
        }

        let lineText = '';
        for (let k = 0; k < line.items.length; k++) {
          const it = line.items[k];
          if (k > 0) {
            const prev = line.items[k - 1];
            const gap = it.x - (prev.x + prev.width);
            if (gap > 3 && !lineText.endsWith(' ') && !it.text.startsWith(' ')) {
              lineText += ' ';
            }
          }
          lineText += it.text;
        }
        lineText = lineText.trim();
        if (!lineText) continue;

        if (options.detectHeadings) {
          const fontRatio = line.fontSize / bodyFontSize;
          if (fontRatio >= 1.6 && lineText.length < 120) {
            formattedPageLines.push(`\n# ${lineText.replace(/^[#\s]+/, '')}\n`);
            continue;
          } else if (fontRatio >= 1.3 && lineText.length < 150) {
            formattedPageLines.push(`\n## ${lineText.replace(/^[#\s]+/, '')}\n`);
            continue;
          } else if (
            (fontRatio >= 1.15 || (line.isBold && lineText.length < 80)) &&
            !lineText.endsWith('.')
          ) {
            formattedPageLines.push(`\n### ${lineText.replace(/^[#\s]+/, '')}\n`);
            continue;
          }
        }

        if (options.detectLists) {
          const bulletMatch = lineText.match(/^([•\-\*▪–—]|\d+[.)])\s+(.*)/);
          if (bulletMatch) {
            const marker = bulletMatch[1];
            const rest = bulletMatch[2];
            if (/^\d+[.)]/.test(marker)) {
              formattedPageLines.push(`${marker} ${rest}`);
            } else {
              formattedPageLines.push(`- ${rest}`);
            }
            continue;
          }
        }

        formattedPageLines.push(lineText);
      }

      if (inTable) flushTable();

      let pageContent = '';
      for (let j = 0; j < formattedPageLines.length; j++) {
        const cur = formattedPageLines[j];
        const next = formattedPageLines[j + 1];

        if (
          cur.startsWith('#') ||
          cur.startsWith('|') ||
          cur.startsWith('- ') ||
          /^\d+\.\s/.test(cur)
        ) {
          pageContent += cur + '\n';
        } else {
          if (
            options.cleanHyphenation &&
            cur.endsWith('-') &&
            next &&
            !next.startsWith('#') &&
            !next.startsWith('-')
          ) {
            pageContent += cur.slice(0, -1);
          } else if (
            next &&
            !next.startsWith('#') &&
            !next.startsWith('|') &&
            !next.startsWith('- ') &&
            !/^\d+\.\s/.test(next)
          ) {
            pageContent += cur + ' ';
          } else {
            pageContent += cur + '\n\n';
          }
        }
      }

      let cleanPage = pageContent.replace(/\n{3,}/g, '\n\n').trim();

      if (options.includePageDividers) {
        cleanPage = `\n\n---\n\n<!-- Page ${p} -->\n\n` + cleanPage;
      }

      pageMarkdownList.push(cleanPage);
    }

    let finalMarkdown = pageMarkdownList.join('\n\n').trim();

    if (options.wrapForAi) {
      finalMarkdown = `<document filename="${fileName}" total_pages="${numPages}" format="markdown_compact">\n${finalMarkdown}\n</document>`;
    }

    const charCount = finalMarkdown.length;
    const wordCount = finalMarkdown.trim().split(/\s+/).filter(Boolean).length;
    const estMarkdownTokens = Math.ceil(charCount / 3.8);
    const estOriginalPdfTokens = Math.max(Math.ceil(bytes.byteLength / 2), numPages * 1850);
    const tokenSavingsPercent = Math.max(
      0,
      Math.min(95, Math.round((1 - estMarkdownTokens / estOriginalPdfTokens) * 100))
    );

    return {
      fileName,
      fileSize: bytes.byteLength,
      totalPages: numPages,
      markdown: finalMarkdown,
      wordCount,
      charCount,
      estMarkdownTokens,
      estOriginalPdfTokens,
      tokenSavingsPercent,
    };
  } finally {
    await loadingTask.destroy();
  }
}

export async function renderPdfPages(
  bytes: ArrayBuffer,
  options: {
    scale?: number;
    maxWidth?: number;
    format?: 'image/png' | 'image/jpeg';
    quality?: number;
    pageNumbers?: number[];
  } = {},
  onProgress?: (current: number, total: number) => void
): Promise<RenderedPdfPage[]> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes.slice(0) });
  const pdf = await loadingTask.promise;
  const format = options.format ?? 'image/png';
  const quality = options.quality ?? 0.92;

  try {
    const targets =
      options.pageNumbers && options.pageNumbers.length > 0
        ? options.pageNumbers
        : Array.from({ length: pdf.numPages }, (_, i) => i + 1);

    const results: RenderedPdfPage[] = [];

    for (let idx = 0; idx < targets.length; idx++) {
      const pageNumber = targets[idx];
      onProgress?.(idx + 1, targets.length);

      const page = await pdf.getPage(pageNumber);
      let scale = options.scale ?? 1.5;
      if (options.maxWidth) {
        const baseVp = page.getViewport({ scale: 1 });
        if (baseVp.width > 0) {
          scale = options.maxWidth / baseVp.width;
        }
      }
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to acquire 2D canvas context');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const dataUrl = canvas.toDataURL(format, quality);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode canvas image'))),
          format,
          quality
        );
      });

      results.push({
        pageNumber,
        dataUrl,
        blob,
        width: canvas.width,
        height: canvas.height,
      });
    }

    return results;
  } finally {
    await loadingTask.destroy();
  }
}

export async function renderPdfPagesToPngs(
  bytes: ArrayBuffer,
  dpi: number,
  onProgress?: (current: number, total: number) => void
): Promise<RenderedPdfPage[]> {
  const scale = Math.max(0.5, dpi / 72);
  return renderPdfPages(bytes, { scale, format: 'image/png' }, onProgress);
}

export async function createPngZipBlob(
  pages: { pageNumber: number; blob: Blob }[],
  baseName: string
): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const cleanBase = baseName.replace(/\.pdf$/i, '') || 'document';
  const padLen = Math.max(2, String(pages.length).length);

  for (const page of pages) {
    const num = String(page.pageNumber).padStart(padLen, '0');
    zip.file(`${cleanBase}-page-${num}.png`, page.blob);
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function buildPdfFromPageRefs(
  sources: Map<string, ArrayBuffer>,
  refs: PageSourceRef[]
): Promise<Uint8Array> {
  const { PDFDocument } = await loadPdfLib();
  const outDoc = await PDFDocument.create();
  const loadedDocs = new Map<string, Awaited<ReturnType<typeof PDFDocument.load>>>();

  for (const ref of refs) {
    let srcDoc = loadedDocs.get(ref.sourceId);
    if (!srcDoc) {
      const bytes = sources.get(ref.sourceId);
      if (!bytes) throw new Error(`Missing source PDF for ${ref.fileName}`);
      srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      loadedDocs.set(ref.sourceId, srcDoc);
    }
    const [copied] = await outDoc.copyPages(srcDoc, [ref.pageIndex]);
    outDoc.addPage(copied);
  }

  return outDoc.save({ useObjectStreams: true });
}

async function fileToPngBytes(file: File): Promise<{ bytes: ArrayBuffer; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to acquire 2D canvas context');
    ctx.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to convert image to PNG'))),
        'image/png'
      );
    });
    return {
      bytes: await blob.arrayBuffer(),
      width: bitmap.width,
      height: bitmap.height,
    };
  } finally {
    bitmap.close();
  }
}

export async function buildPdfFromImages(
  files: File[],
  options: {
    pageSize: PdfPageSizePreset;
    marginPt: number;
    orientation?: PdfOrientation;
  }
): Promise<Uint8Array> {
  const { PDFDocument } = await loadPdfLib();
  const pdf = await PDFDocument.create();
  const margin = Math.max(0, options.marginPt);
  const orientation = options.orientation ?? 'auto';

  for (const file of files) {
    const rawBytes = await file.arrayBuffer();
    let img;

    if (file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)) {
      try {
        img = await pdf.embedJpg(rawBytes);
      } catch {
        const converted = await fileToPngBytes(file);
        img = await pdf.embedPng(converted.bytes);
      }
    } else if (file.type === 'image/png' || /\.png$/i.test(file.name)) {
      try {
        img = await pdf.embedPng(rawBytes);
      } catch {
        const converted = await fileToPngBytes(file);
        img = await pdf.embedPng(converted.bytes);
      }
    } else {
      const converted = await fileToPngBytes(file);
      img = await pdf.embedPng(converted.bytes);
    }

    let pageWidth: number;
    let pageHeight: number;

    if (options.pageSize === 'fit') {
      pageWidth = img.width + margin * 2;
      pageHeight = img.height + margin * 2;
    } else {
      const baseW = options.pageSize === 'a4' ? 595.28 : 612;
      const baseH = options.pageSize === 'a4' ? 841.89 : 792;
      const useLandscape =
        orientation === 'landscape' ||
        (orientation === 'auto' && img.width > img.height);
      pageWidth = useLandscape ? baseH : baseW;
      pageHeight = useLandscape ? baseW : baseH;
    }

    const page = pdf.addPage([pageWidth, pageHeight]);
    const availW = Math.max(1, pageWidth - margin * 2);
    const availH = Math.max(1, pageHeight - margin * 2);
    const scale = Math.min(availW / img.width, availH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const x = (pageWidth - drawW) / 2;
    const y = (pageHeight - drawH) / 2;

    page.drawImage(img, { x, y, width: drawW, height: drawH });
  }

  return pdf.save({ useObjectStreams: true });
}

export async function rotateAndCropPdf(
  bytes: ArrayBuffer,
  configs: PageTransformConfig[]
): Promise<Uint8Array> {
  const { PDFDocument, degrees } = await loadPdfLib();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();

  pages.forEach((page, idx) => {
    const cfg = configs[idx];
    if (!cfg) return;

    const existingAngle = ((page.getRotation().angle % 360) + 360) % 360;
    const totalAngle = (existingAngle + cfg.rotateDelta) % 360;
    if (cfg.rotateDelta !== 0) {
      page.setRotation(degrees(totalAngle));
    }

    const top = Math.max(0, cfg.cropTop);
    const right = Math.max(0, cfg.cropRight);
    const bottom = Math.max(0, cfg.cropBottom);
    const left = Math.max(0, cfg.cropLeft);

    if (top > 0 || right > 0 || bottom > 0 || left > 0) {
      const box = page.getCropBox();
      // Map visual margins (relative to rotated view) into PDF unrotated coordinate space
      let pdfLeft = left;
      let pdfRight = right;
      let pdfTop = top;
      let pdfBottom = bottom;

      if (totalAngle === 90) {
        pdfLeft = top;
        pdfRight = bottom;
        pdfTop = right;
        pdfBottom = left;
      } else if (totalAngle === 180) {
        pdfLeft = right;
        pdfRight = left;
        pdfTop = bottom;
        pdfBottom = top;
      } else if (totalAngle === 270) {
        pdfLeft = bottom;
        pdfRight = top;
        pdfTop = left;
        pdfBottom = right;
      }

      const maxCropX = Math.max(0, box.width - 10);
      const maxCropY = Math.max(0, box.height - 10);
      const clampedLeft = Math.min(pdfLeft, maxCropX);
      const clampedRight = Math.min(pdfRight, Math.max(0, maxCropX - clampedLeft));
      const clampedBottom = Math.min(pdfBottom, maxCropY);
      const clampedTop = Math.min(pdfTop, Math.max(0, maxCropY - clampedBottom));

      const newX = box.x + clampedLeft;
      const newY = box.y + clampedBottom;
      const newW = Math.max(10, box.width - clampedLeft - clampedRight);
      const newH = Math.max(10, box.height - clampedBottom - clampedTop);

      page.setCropBox(newX, newY, newW, newH);
    }
  });

  return doc.save({ useObjectStreams: true });
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [0.1, 0.1, 0.1];
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export function formatPageNumberLabel(
  pageNumber: number,
  totalPages: number,
  format: NumberFormatPreset,
  customTemplate: string
): string {
  const template =
    format === 'page-n-of-total'
      ? 'Page {n} of {total}'
      : format === 'n'
        ? '{n}'
        : format === 'dash-n-dash'
          ? '- {n} -'
          : customTemplate || 'Page {n} of {total}';

  return template
    .replace(/\{n\}/g, String(pageNumber))
    .replace(/\{total\}/g, String(totalPages));
}

export async function stampPageNumbers(
  bytes: ArrayBuffer,
  options: PageNumberOptions
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const totalPages = pages.length;
  const [r, g, b] = hexToRgbTuple(options.colorHex);
  const color = rgb(r, g, b);
  const fontSize = Math.max(6, Math.min(72, options.fontSize));
  const margin = Math.max(4, options.marginPt);

  pages.forEach((page, idx) => {
    if (options.skipFirstPage && idx === 0) return;

    const currentNum = options.startNumber + idx;
    const rawLabel = formatPageNumberLabel(
      currentNum,
      totalPages,
      options.format,
      options.customTemplate
    );
    // Standard Helvetica only encodes WinAnsi characters
    const label = rawLabel.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
    if (!label) return;

    const box = page.getCropBox();
    const textWidth = font.widthOfTextAtSize(label, fontSize);
    const textHeight = font.heightAtSize(fontSize, { descender: false });

    const isTop = options.slot.startsWith('top-');
    const isLeft = options.slot.endsWith('-left');
    const isRight = options.slot.endsWith('-right');

    const x = isLeft
      ? box.x + margin
      : isRight
        ? box.x + box.width - margin - textWidth
        : box.x + (box.width - textWidth) / 2;

    const y = isTop
      ? box.y + box.height - margin - textHeight
      : box.y + margin;

    page.drawText(label, {
      x: Math.max(box.x, x),
      y: Math.max(box.y, y),
      size: fontSize,
      font,
      color,
    });
  });

  return doc.save({ useObjectStreams: true });
}

export async function compressPdfLossless(bytes: ArrayBuffer): Promise<CompressionResult> {
  const { PDFDocument } = await loadPdfLib();
  const doc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  const out = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 50,
  });

  const originalBytes = bytes.byteLength;
  const compressedBytes = out.byteLength;
  const savedBytes = originalBytes - compressedBytes;
  const savingsPercent =
    originalBytes > 0 ? Math.round((savedBytes / originalBytes) * 100) : 0;

  return {
    bytes: out,
    originalBytes,
    compressedBytes,
    savedBytes,
    savingsPercent,
    pageCount: doc.getPageCount(),
  };
}

const COMPRESSION_DPI: Record<CompressionPreset, number> = {
  screen: 96,
  ebook: 150,
  print: 220,
};

export async function compressPdfRasterized(
  bytes: ArrayBuffer,
  preset: CompressionPreset,
  jpegQuality: number,
  onProgress?: (current: number, total: number) => void
): Promise<CompressionResult> {
  const pdfjs = await loadPdfJs();
  const { PDFDocument } = await loadPdfLib();

  const dpi = COMPRESSION_DPI[preset];
  const scale = dpi / 72;
  const quality = Math.max(0.2, Math.min(0.95, jpegQuality));

  const loadingTask = pdfjs.getDocument({ data: bytes.slice(0) });
  const srcPdf = await loadingTask.promise;
  const outDoc = await PDFDocument.create();

  try {
    const numPages = srcPdf.numPages;

    for (let p = 1; p <= numPages; p++) {
      onProgress?.(p, numPages);

      const page = await srcPdf.getPage(p);
      const ptViewport = page.getViewport({ scale: 1 });
      const renderViewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to acquire 2D canvas context');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise;

      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode JPEG page'))),
          'image/jpeg',
          quality
        );
      });

      const jpgBytes = await jpgBlob.arrayBuffer();
      const embeddedJpg = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([ptViewport.width, ptViewport.height]);
      outPage.drawImage(embeddedJpg, {
        x: 0,
        y: 0,
        width: ptViewport.width,
        height: ptViewport.height,
      });
    }

    const out = await outDoc.save({ useObjectStreams: true });
    const originalBytes = bytes.byteLength;
    const compressedBytes = out.byteLength;
    const savedBytes = originalBytes - compressedBytes;
    const savingsPercent =
      originalBytes > 0 ? Math.round((savedBytes / originalBytes) * 100) : 0;

    return {
      bytes: out,
      originalBytes,
      compressedBytes,
      savedBytes,
      savingsPercent,
      pageCount: numPages,
    };
  } finally {
    await loadingTask.destroy();
  }
}
