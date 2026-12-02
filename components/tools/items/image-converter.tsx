'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Download,
  Lock,
  Play,
  Trash2,
  Unlock,
  X,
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
import {
  canvasToBlob,
  canvasToBmpBlob,
  canvasToGifBlob,
  canvasToIcoBlob,
  loadImageFromFile,
} from '@/lib/engines/image';
import {
  canvasToIcnsBlob,
  canvasToJxlBlob,
  canvasToSquooshBlob,
  canvasToTiffBlob,
} from '@/lib/engines/jxl-tiff';

type TargetFormat = 'png' | 'jpeg' | 'webp' | 'avif' | 'jxl' | 'gif' | 'bmp' | 'tiff' | 'ico' | 'icns';
type ResizeMode = 'original' | 'dimensions' | 'scale';
type BgFill = 'transparent' | 'white' | 'black';

interface FormatSpec {
  id: TargetFormat;
  label: string;
  ext: string;
  mime: string;
  lossy: boolean;
  opaque: boolean;
}

const FORMATS: FormatSpec[] = [
  { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', lossy: false, opaque: false },
  { id: 'jpeg', label: 'JPEG', ext: 'jpg', mime: 'image/jpeg', lossy: true, opaque: true },
  { id: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp', lossy: true, opaque: false },
  { id: 'avif', label: 'AVIF', ext: 'avif', mime: 'image/avif', lossy: true, opaque: false },
  { id: 'jxl', label: 'JXL', ext: 'jxl', mime: 'image/jxl', lossy: true, opaque: false },
  { id: 'gif', label: 'GIF', ext: 'gif', mime: 'image/gif', lossy: false, opaque: false },
  { id: 'bmp', label: 'BMP', ext: 'bmp', mime: 'image/bmp', lossy: false, opaque: true },
  { id: 'tiff', label: 'TIFF', ext: 'tiff', mime: 'image/tiff', lossy: false, opaque: false },
  { id: 'ico', label: 'ICO', ext: 'ico', mime: 'image/x-icon', lossy: false, opaque: false },
  { id: 'icns', label: 'ICNS', ext: 'icns', mime: 'image/icns', lossy: false, opaque: false },
];

interface QueueItem {
  id: string;
  file: File;
  previewUrl: string;
  origWidth: number;
  origHeight: number;
  status: 'idle' | 'converting' | 'done' | 'error';
  convertedBlob?: Blob;
  convertedUrl?: string;
  outWidth?: number;
  outHeight?: number;
  error?: string;
}

export default function ImageConverterTool() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [format, setFormat] = useState<TargetFormat>('webp');
  const [quality, setQuality] = useState(0.88);
  const [resizeMode, setResizeMode] = useState<ResizeMode>('original');
  const [targetWidth, setTargetWidth] = useState<number>(1280);
  const [targetHeight, setTargetHeight] = useState<number>(720);
  const [aspectLocked, setAspectLocked] = useState(true);
  const [scalePercent, setScalePercent] = useState(100);
  const [bgFill, setBgFill] = useState<BgFill>('transparent');
  const [icoSize, setIcoSize] = useState<number>(64);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);

  const itemsRef = useRef<QueueItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
        if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
      }
    };
  }, []);

  const addFiles = useCallback(async (files: File[]) => {
    const added: QueueItem[] = [];
    for (const file of files) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp|ico|svg|avif)$/i.test(file.name)) {
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      let origWidth = 0;
      let origHeight = 0;
      try {
        const img = await loadImageFromFile(file);
        origWidth = img.naturalWidth;
        origHeight = img.naturalHeight;
      } catch {
        // dimensions stay 0
      }
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
        origWidth,
        origHeight,
        status: 'idle',
      });
    }
    if (added.length > 0) {
      setItems((prev) => {
        if (prev.length === 0 && added[0].origWidth > 0) {
          setTargetWidth(added[0].origWidth);
          setTargetHeight(added[0].origHeight);
        }
        return [...prev, ...added];
      });
    }
  }, []);

  const handleWidthChange = (nextW: number) => {
    const cleanW = Math.max(1, nextW || 1);
    setTargetWidth(cleanW);
    if (aspectLocked && items[0]?.origWidth && items[0]?.origHeight) {
      const ratio = items[0].origHeight / items[0].origWidth;
      setTargetHeight(Math.max(1, Math.round(cleanW * ratio)));
    }
  };

  const handleHeightChange = (nextH: number) => {
    const cleanH = Math.max(1, nextH || 1);
    setTargetHeight(cleanH);
    if (aspectLocked && items[0]?.origWidth && items[0]?.origHeight) {
      const ratio = items[0].origWidth / items[0].origHeight;
      setTargetWidth(Math.max(1, Math.round(cleanH * ratio)));
    }
  };

  const convertItem = async (item: QueueItem): Promise<QueueItem> => {
    try {
      const img = await loadImageFromFile(item.file);
      let outW = img.naturalWidth;
      let outH = img.naturalHeight;

      if (resizeMode === 'scale') {
        const factor = Math.max(0.05, scalePercent / 100);
        outW = Math.max(1, Math.round(img.naturalWidth * factor));
        outH = Math.max(1, Math.round(img.naturalHeight * factor));
      } else if (resizeMode === 'dimensions') {
        if (aspectLocked) {
          const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
          outW = Math.max(1, targetWidth);
          outH = Math.max(1, Math.round(outW * ratio));
        } else {
          outW = Math.max(1, targetWidth);
          outH = Math.max(1, targetHeight);
        }
      }

      if (format === 'ico') {
        outW = icoSize;
        outH = icoSize;
      }

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      const spec = FORMATS.find((f) => f.id === format)!;
      if (spec.opaque || bgFill !== 'transparent') {
        ctx.fillStyle = bgFill === 'black' ? '#000000' : '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, outW, outH);

      let blob: Blob;
      if (format === 'bmp') {
        blob = await canvasToBmpBlob(canvas);
      } else if (format === 'ico') {
        blob = await canvasToIcoBlob(canvas, icoSize);
      } else if (format === 'icns') {
        blob = await canvasToIcnsBlob(canvas);
      } else if (format === 'tiff') {
        blob = canvasToTiffBlob(canvas);
      } else if (format === 'jxl') {
        blob = await canvasToJxlBlob(canvas, Math.round(quality * 100));
      } else if (format === 'avif') {
        blob = await canvasToSquooshBlob(canvas, 'avif', Math.round(quality * 100));
      } else if (format === 'jpeg') {
        try {
          blob = await canvasToSquooshBlob(canvas, 'mozjpeg', Math.round(quality * 100));
        } catch {
          blob = await canvasToBlob(canvas, spec.mime, quality);
        }
      } else if (format === 'png') {
        try {
          blob = await canvasToSquooshBlob(canvas, 'oxipng', 100);
        } catch {
          blob = await canvasToBlob(canvas, spec.mime);
        }
      } else if (format === 'webp') {
        try {
          blob = await canvasToSquooshBlob(canvas, 'webp', Math.round(quality * 100));
        } catch {
          blob = await canvasToBlob(canvas, spec.mime, quality);
        }
      } else if (format === 'gif') {
        blob = await canvasToGifBlob(canvas);
      } else {
        blob = await canvasToBlob(canvas, spec.mime, spec.lossy ? quality : undefined);
      }

      if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
      const convertedUrl = URL.createObjectURL(blob);

      return {
        ...item,
        status: 'done',
        convertedBlob: blob,
        convertedUrl,
        outWidth: outW,
        outHeight: outH,
        error: undefined,
      };
    } catch (err) {
      return {
        ...item,
        status: 'error',
        error: err instanceof Error ? err.message : 'Conversion failed',
      };
    }
  };

  const convertAll = async () => {
    if (items.length === 0 || busy) return;
    setBusy(true);
    setItems((prev) => prev.map((it) => ({ ...it, status: 'converting' })));
    try {
      const results: QueueItem[] = [];
      for (const item of items) {
        results.push(await convertItem(item));
      }
      setItems(results);
    } finally {
      setBusy(false);
    }
  };

  const convertSingle = async (id: string) => {
    const target = items.find((i) => i.id === id);
    if (!target) return;
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, status: 'converting' } : i)));
    const next = await convertItem(target);
    setItems((prev) => prev.map((i) => (i.id === id ? next : i)));
  };

  const downloadSingle = (item: QueueItem) => {
    if (!item.convertedBlob) return;
    const spec = FORMATS.find((f) => f.id === format)!;
    const base = item.file.name.replace(/\.[^/.]+$/, '') || 'image';
    downloadBlob(item.convertedBlob, `${base}.${spec.ext}`);
  };

  const downloadZipAll = async () => {
    const done = items.filter((i) => i.status === 'done' && i.convertedBlob);
    if (done.length === 0) return;
    setZipping(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const spec = FORMATS.find((f) => f.id === format)!;
      const used = new Set<string>();
      for (const item of done) {
        const base = item.file.name.replace(/\.[^/.]+$/, '') || 'image';
        let name = `${base}.${spec.ext}`;
        let counter = 2;
        while (used.has(name)) {
          name = `${base}-${counter++}.${spec.ext}`;
        }
        used.add(name);
        zip.file(name, item.convertedBlob!);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `converted-${spec.id}.zip`);
    } finally {
      setZipping(false);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const victim = prev.find((i) => i.id === id);
      if (victim) {
        URL.revokeObjectURL(victim.previewUrl);
        if (victim.convertedUrl) URL.revokeObjectURL(victim.convertedUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearAll = () => {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
      if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
    }
    setItems([]);
  };

  const activeFormat = FORMATS.find((f) => f.id === format)!;
  const doneCount = items.filter((i) => i.status === 'done').length;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Image Converter"
        subtitle="Batch convert across PNG, JPEG, WebP, GIF, BMP & ICO with resize and ZIP export"
        icon="RefreshCw"
        meta={`${items.length} QUEUED · ${format.toUpperCase()}`}
        actions={
          items.length > 0 && (
            <button type="button" onClick={clearAll} className="wb-btn border-0">
              <Trash2 className="w-3.5 h-3.5" /> Clear Queue
            </button>
          )
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            <DropZone
              accept="image/*,.ico,.bmp,.svg,.webp,.png,.jpg,.jpeg,.gif"
              multiple
              onFiles={(files) => void addFiles(files)}
              label="Drop images here, click to browse, or paste (Ctrl+V)"
              hint="Supports batch queue · PNG, JPEG, WebP, GIF, BMP, ICO, SVG"
            />

            {items.length > 0 && (
              <div className="border border-[var(--border)] divide-y divide-[var(--border)] bg-[var(--bg)]">
                {items.map((item) => {
                  const pctDiff =
                    item.convertedBlob && item.file.size > 0
                      ? Math.round(((item.convertedBlob.size - item.file.size) / item.file.size) * 100)
                      : null;
                  return (
                    <div
                      key={item.id}
                      className="p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.convertedUrl || item.previewUrl}
                          alt={item.file.name}
                          className="w-11 h-11 object-cover border border-[var(--border)] checker-bg shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-semibold text-[var(--fg)] truncate">
                            {item.file.name}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                            {item.origWidth > 0 ? `${item.origWidth}x${item.origHeight} · ` : ''}
                            {formatBytes(item.file.size)}
                            {item.convertedBlob && (
                              <>
                                {' -> '}
                                <span className="text-[var(--fg)]">
                                  {item.outWidth}x{item.outHeight} · {formatBytes(item.convertedBlob.size)}
                                </span>
                                {pctDiff !== null && (
                                  <span
                                    className={
                                      pctDiff <= 0 ? ' text-[var(--success)]' : ' text-[var(--warning)]'
                                    }
                                  >
                                    {' '}
                                    ({pctDiff > 0 ? `+${pctDiff}%` : `${pctDiff}%`})
                                  </span>
                                )}
                              </>
                            )}
                          </p>
                          {item.error && (
                            <p className="font-mono text-[11px] text-[var(--danger)]">{item.error}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.status === 'done' && item.convertedBlob ? (
                          <button
                            type="button"
                            onClick={() => downloadSingle(item)}
                            className="wb-btn-primary py-1.5 px-2.5 text-xs"
                          >
                            <Download className="w-3.5 h-3.5" /> {activeFormat.label}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={item.status === 'converting'}
                            onClick={() => void convertSingle(item.id)}
                            className="wb-btn py-1.5 px-2.5 text-xs"
                          >
                            {item.status === 'converting' ? 'Working...' : 'Convert'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label="Remove item"
                          className="wb-btn py-1.5 px-2 text-xs"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Output Format">
              <Segmented
                columns={3}
                value={format}
                onChange={(f) => {
                  setFormat(f);
                  setItems((prev) => prev.map((it) => ({ ...it, status: 'idle' })));
                }}
                options={FORMATS.map((f) => ({ value: f.id, label: f.label }))}
              />

              {format === 'ico' && (
                <div className="mt-3 space-y-1.5">
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)]">
                    ICO Icon Dimension
                  </label>
                  <Segmented
                    columns={4}
                    value={String(icoSize)}
                    onChange={(v) => setIcoSize(Number(v))}
                    options={[
                      { value: '16', label: '16px' },
                      { value: '32', label: '32px' },
                      { value: '64', label: '64px' },
                      { value: '128', label: '128px' },
                    ]}
                  />
                </div>
              )}
            </WorkbenchSection>

            {activeFormat.lossy && (
              <WorkbenchSection
                title="Compression Quality"
                right={
                  <span className="font-mono text-xs tabular-nums text-[var(--fg)]">
                    {Math.round(quality * 100)}%
                  </span>
                }
              >
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.02}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="app-slider"
                />
              </WorkbenchSection>
            )}

            {format !== 'ico' && (
              <WorkbenchSection
                title="Resize"
                right={
                  resizeMode === 'dimensions' && (
                    <button
                      type="button"
                      onClick={() => setAspectLocked((v) => !v)}
                      className="wb-btn py-1 px-2 text-[11px]"
                    >
                      {aspectLocked ? (
                        <>
                          <Lock className="w-3 h-3 text-[var(--primary)]" /> Aspect Locked
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3 h-3" /> Unlocked
                        </>
                      )}
                    </button>
                  )
                }
              >
                <div className="space-y-3">
                  <Segmented
                    value={resizeMode}
                    onChange={setResizeMode}
                    options={[
                      { value: 'original', label: 'Original' },
                      { value: 'dimensions', label: 'W x H' },
                      { value: 'scale', label: 'Scale %' },
                    ]}
                  />

                  {resizeMode === 'dimensions' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                          Width (px)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={8192}
                          value={targetWidth}
                          onChange={(e) => handleWidthChange(Number(e.target.value))}
                          className="wb-input font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                          Height (px)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={8192}
                          value={targetHeight}
                          onChange={(e) => handleHeightChange(Number(e.target.value))}
                          className="wb-input font-mono text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {resizeMode === 'scale' && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-[var(--muted-fg)]">Scale Factor</span>
                        <span className="tabular-nums text-[var(--fg)]">{scalePercent}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={200}
                        step={5}
                        value={scalePercent}
                        onChange={(e) => setScalePercent(Number(e.target.value))}
                        className="app-slider"
                      />
                    </div>
                  )}
                </div>
              </WorkbenchSection>
            )}

            <WorkbenchSection title="Alpha Background Fill">
              <Segmented
                value={bgFill}
                onChange={setBgFill}
                options={[
                  { value: 'transparent', label: 'Transparent' },
                  { value: 'white', label: 'White' },
                  { value: 'black', label: 'Black' },
                ]}
              />
            </WorkbenchSection>

            <WorkbenchSection title="Batch Actions">
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={items.length === 0 || busy}
                  onClick={() => void convertAll()}
                  className="wb-btn-primary w-full text-xs"
                >
                  <Play className="w-3.5 h-3.5" />
                  {busy ? 'Converting Batch...' : `Convert All (${items.length})`}
                </button>
                <button
                  type="button"
                  disabled={doneCount === 0 || zipping}
                  onClick={() => void downloadZipAll()}
                  className="wb-btn w-full text-xs"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {zipping ? 'Building ZIP...' : `Download ZIP (${doneCount})`}
                </button>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
