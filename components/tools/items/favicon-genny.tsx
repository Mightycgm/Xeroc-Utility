'use client';

import React, { useCallback, useState } from 'react';
import { Archive, Check, Copy, Download, Image as ImageIcon, RotateCcw } from 'lucide-react';
import {
  DropZone,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, downloadDataUrl, formatBytes } from '@/lib/download';
import { buildIco, dataUrlToBytes, loadImageFromFile } from '@/lib/engines/image';

const FAVICON_SIZES = [
  { size: 16, file: 'favicon-16x16.png', role: 'Browser tab (1x)' },
  { size: 32, file: 'favicon-32x32.png', role: 'Browser tab (Retina)' },
  { size: 48, file: 'favicon-48x48.png', role: 'Windows shortcut / ICO' },
  { size: 180, file: 'apple-touch-icon.png', role: 'Apple Touch Icon' },
  { size: 192, file: 'android-chrome-192x192.png', role: 'Android / PWA' },
  { size: 512, file: 'android-chrome-512x512.png', role: 'PWA Splash Icon' },
] as const;

const ICO_FRAME_SIZES = new Set([16, 32, 48]);

interface GeneratedIcon {
  size: number;
  file: string;
  role: string;
  dataUrl: string;
  byteSize: number;
}

const HTML_TAGS = `<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">`;

export default function FaviconGennyTool() {
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [icons, setIcons] = useState<GeneratedIcon[]>([]);
  const [appName, setAppName] = useState('My App');
  const [themeColor, setThemeColor] = useState('#09090b');
  const [bgColor, setBgColor] = useState('#09090b');
  const [error, setError] = useState('');
  const [packingZip, setPackingZip] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);

  const generateFromFile = useCallback(async (file: File) => {
    setError('');
    try {
      const img = await loadImageFromFile(file);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      const edge = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = (img.naturalWidth - edge) / 2;
      const sy = (img.naturalHeight - edge) / 2;

      const generated: GeneratedIcon[] = FAVICON_SIZES.map((spec) => {
        canvas.width = spec.size;
        canvas.height = spec.size;
        ctx.clearRect(0, 0, spec.size, spec.size);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, edge, edge, 0, 0, spec.size, spec.size);
        const dataUrl = canvas.toDataURL('image/png');
        return {
          size: spec.size,
          file: spec.file,
          role: spec.role,
          dataUrl,
          byteSize: dataUrlToBytes(dataUrl).length,
        };
      });

      const reader = new FileReader();
      reader.onload = () => setSourceUrl(String(reader.result || ''));
      reader.readAsDataURL(file);

      setSourceName(file.name);
      setIcons(generated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to decode source image.');
    }
  }, []);

  const buildManifestText = () =>
    JSON.stringify(
      {
        name: appName || 'My App',
        short_name: appName || 'My App',
        icons: [
          { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
        theme_color: themeColor,
        background_color: bgColor,
        display: 'standalone',
      },
      null,
      2
    );

  const buildIcoBlob = (): Blob | null => {
    const frames = icons
      .filter((icon) => ICO_FRAME_SIZES.has(icon.size))
      .map((icon) => ({ size: icon.size, data: dataUrlToBytes(icon.dataUrl) }));
    if (frames.length === 0) return null;
    return new Blob([buildIco(frames)], { type: 'image/x-icon' });
  };

  const downloadIco = () => {
    const blob = buildIcoBlob();
    if (blob) downloadBlob(blob, 'favicon.ico');
  };

  const downloadZip = async () => {
    if (icons.length === 0) return;
    setPackingZip(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const icoBlob = buildIcoBlob();
      if (icoBlob) {
        zip.file('favicon.ico', icoBlob);
      }
      for (const icon of icons) {
        zip.file(icon.file, dataUrlToBytes(icon.dataUrl));
      }
      zip.file('site.webmanifest', buildManifestText());
      zip.file('head-tags.html', HTML_TAGS + '\n');
      const pack = await zip.generateAsync({ type: 'blob' });
      downloadBlob(pack, 'favicon-pack.zip');
    } finally {
      setPackingZip(false);
    }
  };

  const copyHtml = async () => {
    await navigator.clipboard.writeText(HTML_TAGS);
    setCopiedHtml(true);
    setTimeout(() => setCopiedHtml(false), 1800);
  };

  const clear = () => {
    setSourceUrl('');
    setSourceName('');
    setIcons([]);
    setError('');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Favicon Generator"
        subtitle="Generate multi-resolution PNG icons, real binary favicon.ico & site.webmanifest pack"
        icon="Image"
        meta={icons.length > 0 ? `${icons.length} SIZES + ICO` : '16 TO 512 PX'}
        actions={
          icons.length > 0 && (
            <button type="button" onClick={clear} className="wb-btn border-0">
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
          )
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {icons.length === 0 ? (
              <DropZone
                accept="image/*"
                onFiles={(files) => {
                  if (files[0]) void generateFromFile(files[0]);
                }}
                label="Drop square logo or image, click to browse, or paste"
                hint="Auto centre-crops to 1:1 · Generates 16, 32, 48, 180, 192 & 512 px"
              />
            ) : (
              <>
                <div className="flex items-center justify-between gap-3 p-3 border border-[var(--border)] bg-[var(--bg)]">
                  <div className="flex items-center gap-3 min-w-0">
                    {sourceUrl && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={sourceUrl}
                        alt="Source"
                        className="w-10 h-10 object-cover border border-[var(--border)] checker-bg shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-[var(--fg)] truncate">
                        {sourceName}
                      </p>
                      <p className="font-mono text-[11px] text-[var(--muted-fg)]">
                        Centre-cropped 1:1 across 6 target resolutions
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clear}
                    className="wb-btn text-xs shrink-0"
                  >
                    Replace
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {icons.map((icon) => {
                    const displayPx = Math.min(48, icon.size);
                    return (
                      <div
                        key={icon.size}
                        className="border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-14 border border-[var(--border)] checker-bg flex items-center justify-center shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={icon.dataUrl}
                              alt={`${icon.size}x${icon.size}`}
                              style={{ width: displayPx, height: displayPx }}
                              className="object-contain"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums">
                              {icon.size}x{icon.size}
                            </p>
                            <p className="font-mono text-[11px] text-[var(--muted-fg)] truncate">
                              {icon.role}
                            </p>
                            <p className="font-mono text-[10px] text-[var(--muted-fg)] tabular-nums">
                              {formatBytes(icon.byteSize)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => downloadDataUrl(icon.dataUrl, icon.file)}
                          className="wb-btn px-2.5 py-1.5 text-xs shrink-0"
                          title={`Download ${icon.file}`}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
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
            <WorkbenchSection title="Download Pack">
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={icons.length === 0 || packingZip}
                  onClick={() => void downloadZip()}
                  className="wb-btn-primary w-full text-xs"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {packingZip ? 'Packing ZIP...' : 'Download Full Pack (.zip)'}
                </button>
                <button
                  type="button"
                  disabled={icons.length === 0}
                  onClick={downloadIco}
                  className="wb-btn w-full text-xs"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> Download favicon.ico (16/32/48)
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Manifest Settings">
              <div className="space-y-2.5">
                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                    App Name
                  </label>
                  <input
                    type="text"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    className="wb-input font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                      Theme Colour
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="color"
                        value={themeColor}
                        onChange={(e) => setThemeColor(e.target.value)}
                        className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] p-0.5 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={themeColor}
                        onChange={(e) => setThemeColor(e.target.value)}
                        className="wb-input font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                      Background
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="color"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] p-0.5 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="wb-input font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="HTML Head Tags"
              right={
                <button type="button" onClick={() => void copyHtml()} className="wb-btn py-1 px-2 text-[11px]">
                  {copiedHtml ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedHtml ? 'Copied' : 'Copy'}
                </button>
              }
            >
              <pre className="p-3 border border-[var(--border)] bg-[var(--bg)] font-mono text-[11px] text-[var(--fg)] overflow-x-auto scrollbar-thin leading-relaxed">
                {HTML_TAGS}
              </pre>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
