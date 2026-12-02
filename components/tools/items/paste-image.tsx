'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, formatBytes } from '@/lib/download';
import { canvasToBlob, loadImageFromFile } from '@/lib/engines/image';

type ExportFormat = 'png' | 'jpeg' | 'webp';

const FORMAT_SPEC: Record<ExportFormat, { mime: string; ext: string; lossy: boolean }> = {
  png: { mime: 'image/png', ext: 'png', lossy: false },
  jpeg: { mime: 'image/jpeg', ext: 'jpg', lossy: true },
  webp: { mime: 'image/webp', ext: 'webp', lossy: true },
};

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export default function PasteImageTool() {
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState('clipboard-image');
  const [origSize, setOrigSize] = useState(0);
  const [mimeType, setMimeType] = useState('image/png');
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [format, setFormat] = useState<ExportFormat>('png');
  const [quality, setQuality] = useState(0.92);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Clipboard or dropped file is not an image.');
      return;
    }
    setError('');
    try {
      const img = await loadImageFromFile(file);
      setSourceImg(img);
      setFileName(file.name ? file.name.replace(/\.[^/.]+$/, '') : 'clipboard-image');
      setOrigSize(file.size);
      setMimeType(file.type || 'image/png');
      setRotation(0);
      setFlipH(false);
      setFlipV(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode image.');
    }
  }, []);

  // Global paste listener while an image is already loaded (DropZone handles paste when empty)
  useEffect(() => {
    if (!sourceImg) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            void loadFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [sourceImg, loadFile]);

  const drawCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement, opaqueBg: boolean) => {
      if (!sourceImg) return;
      const swapped = rotation === 90 || rotation === 270;
      const outW = swapped ? sourceImg.naturalHeight : sourceImg.naturalWidth;
      const outH = swapped ? sourceImg.naturalWidth : sourceImg.naturalHeight;

      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, outW, outH);
      if (opaqueBg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.save();
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.drawImage(sourceImg, -sourceImg.naturalWidth / 2, -sourceImg.naturalHeight / 2);
      ctx.restore();
    },
    [sourceImg, rotation, flipH, flipV]
  );

  useEffect(() => {
    if (sourceImg && canvasRef.current) {
      drawCanvas(canvasRef.current, false);
    }
  }, [sourceImg, drawCanvas]);

  const readFromClipboard = async () => {
    setError('');
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          const f = new File([blob], `pasted.${ext}`, { type: imgType });
          await loadFile(f);
          return;
        }
      }
      setError('No image found on the clipboard.');
    } catch {
      setError('Clipboard read permission denied. Press Ctrl+V directly on the page.');
    }
  };

  const exportImage = async () => {
    if (!sourceImg) return;
    const offscreen = document.createElement('canvas');
    drawCanvas(offscreen, format === 'jpeg');
    const spec = FORMAT_SPEC[format];
    const blob = await canvasToBlob(offscreen, spec.mime, spec.lossy ? quality : undefined);
    downloadBlob(blob, `${fileName}.${spec.ext}`);
  };

  const copyBackToClipboard = async () => {
    if (!sourceImg) return;
    const offscreen = document.createElement('canvas');
    drawCanvas(offscreen, false);
    try {
      const blob = await canvasToBlob(offscreen, 'image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not write PNG to clipboard in this browser context.');
    }
  };

  const clear = () => {
    setSourceImg(null);
    setOrigSize(0);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setError('');
  };

  const outW = sourceImg
    ? rotation === 90 || rotation === 270
      ? sourceImg.naturalHeight
      : sourceImg.naturalWidth
    : 0;
  const outH = sourceImg
    ? rotation === 90 || rotation === 270
      ? sourceImg.naturalWidth
      : sourceImg.naturalHeight
    : 0;
  const divisor = outW && outH ? gcd(outW, outH) : 1;
  const aspectText = outW && outH ? `${outW / divisor}:${outH / divisor}` : '-';

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Paste Image"
        subtitle="Paste screenshots from clipboard (Ctrl+V), inspect, rotate/flip & export instantly"
        icon="ClipboardPaste"
        meta={sourceImg ? `${outW} x ${outH} px` : 'READY FOR CTRL+V'}
        actions={
          <>
            <button type="button" onClick={() => void readFromClipboard()} className="wb-btn border-0">
              <ClipboardPaste className="w-3.5 h-3.5" /> Read Clipboard
            </button>
            {sourceImg && (
              <button type="button" onClick={clear} className="wb-btn border-0">
                Clear
              </button>
            )}
          </>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {!sourceImg ? (
              <DropZone
                accept="image/*"
                onFiles={(files) => {
                  if (files[0]) void loadFile(files[0]);
                }}
                label="Press Ctrl+V to paste clipboard image, or drop / browse"
                hint="Screenshots, copied web images, PNG, JPEG, WebP"
              />
            ) : (
              <div className="border border-[var(--border)] checker-bg p-4 flex items-center justify-center min-h-[420px]">
                <canvas
                  ref={canvasRef}
                  className="max-h-[460px] max-w-full w-auto h-auto object-contain block"
                />
              </div>
            )}

            {error && (
              <div className="border border-[var(--danger)] p-3 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Inspector">
              <div className="grid grid-cols-2 gap-px bg-[var(--border)] border border-[var(--border)]">
                <div className="bg-[var(--bg)] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Dimensions</div>
                  <div className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums mt-0.5">
                    {sourceImg ? `${outW} x ${outH} px` : '-'}
                  </div>
                </div>
                <div className="bg-[var(--bg)] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Aspect Ratio</div>
                  <div className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums mt-0.5">
                    {sourceImg ? `${aspectText} (${(outW / outH).toFixed(2)})` : '-'}
                  </div>
                </div>
                <div className="bg-[var(--bg)] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Input Size</div>
                  <div className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums mt-0.5">
                    {sourceImg ? formatBytes(origSize) : '-'}
                  </div>
                </div>
                <div className="bg-[var(--bg)] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Source MIME</div>
                  <div className="font-mono text-xs font-bold text-[var(--fg)] truncate mt-0.5">
                    {sourceImg ? mimeType : '-'}
                  </div>
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Transform">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!sourceImg}
                  onClick={() => setRotation((r) => (r + 270) % 360)}
                  className="wb-btn text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Rotate -90
                </button>
                <button
                  type="button"
                  disabled={!sourceImg}
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="wb-btn text-xs"
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate +90
                </button>
                <button
                  type="button"
                  disabled={!sourceImg}
                  onClick={() => setFlipH((f) => !f)}
                  className={`wb-btn text-xs ${flipH ? 'border-[var(--primary)] text-[var(--primary)]' : ''}`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" /> Flip Horizontal
                </button>
                <button
                  type="button"
                  disabled={!sourceImg}
                  onClick={() => setFlipV((f) => !f)}
                  className={`wb-btn text-xs ${flipV ? 'border-[var(--primary)] text-[var(--primary)]' : ''}`}
                >
                  <FlipVertical2 className="w-3.5 h-3.5" /> Flip Vertical
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Export Format">
              <div className="space-y-3">
                <Segmented
                  value={format}
                  onChange={setFormat}
                  options={[
                    { value: 'png', label: 'PNG' },
                    { value: 'jpeg', label: 'JPG' },
                    { value: 'webp', label: 'WebP' },
                  ]}
                />

                {FORMAT_SPEC[format].lossy && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-[var(--muted-fg)]">Quality</span>
                      <span className="tabular-nums text-[var(--fg)]">{Math.round(quality * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.02}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="app-slider"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!sourceImg}
                    onClick={() => void exportImage()}
                    className="wb-btn-primary flex-1 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> Download {format.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    disabled={!sourceImg}
                    onClick={() => void copyBackToClipboard()}
                    className="wb-btn text-xs"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy PNG'}
                  </button>
                </div>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
