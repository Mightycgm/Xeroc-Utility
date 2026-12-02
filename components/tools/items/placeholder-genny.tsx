'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Download } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, downloadText } from '@/lib/download';
import { canvasToBlob } from '@/lib/engines/image';

const PRESETS = [
  { label: '1920x1080', width: 1920, height: 1080 },
  { label: '1200x630', width: 1200, height: 630 },
  { label: '800x600', width: 800, height: 600 },
  { label: '512x512', width: 512, height: 512 },
];

type ExportFormat = 'png' | 'svg';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export default function PlaceholderGennyTool() {
  const [width, setWidth] = useState(1200);
  const [height, setHeight] = useState(630);
  const [bgColor, setBgColor] = useState('#19191f');
  const [fgColor, setFgColor] = useState('#f4f4f5');
  const [label, setLabel] = useState('');
  const [showCrosshair, setShowCrosshair] = useState(true);
  const [format, setFormat] = useState<ExportFormat>('png');
  const [copied, setCopied] = useState(false);

  const safeW = Math.max(16, Math.min(4096, Math.round(width || 16)));
  const safeH = Math.max(16, Math.min(4096, Math.round(height || 16)));
  const displayLabel = label.trim() || `${safeW} x ${safeH}`;

  const fontSize = Math.max(12, Math.min(120, Math.round(Math.min(safeW, safeH) * 0.11)));

  const svgMarkup = useMemo(() => {
    const guides = showCrosshair
      ? `<line x1="0" y1="0" x2="${safeW}" y2="${safeH}" stroke="${escapeXml(fgColor)}" stroke-opacity="0.12" stroke-width="1"/><line x1="${safeW}" y1="0" x2="0" y2="${safeH}" stroke="${escapeXml(fgColor)}" stroke-opacity="0.12" stroke-width="1"/><rect x="0.5" y="0.5" width="${safeW - 1}" height="${safeH - 1}" fill="none" stroke="${escapeXml(fgColor)}" stroke-opacity="0.22" stroke-width="1"/>`
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${safeW}" height="${safeH}" viewBox="0 0 ${safeW} ${safeH}">
  <rect width="${safeW}" height="${safeH}" fill="${escapeXml(bgColor)}"/>
  ${guides}
  <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="${escapeXml(fgColor)}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="600" font-size="${fontSize}">${escapeXml(displayLabel)}</text>
</svg>`;
  }, [safeW, safeH, bgColor, fgColor, fontSize, displayLabel, showCrosshair]);

  const previewDataUri = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`,
    [svgMarkup]
  );

  const downloadImage = async () => {
    const filenameBase = `placeholder-${safeW}x${safeH}`;
    if (format === 'svg') {
      downloadText(svgMarkup, `${filenameBase}.svg`, 'image/svg+xml;charset=utf-8');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, safeW, safeH);

    if (showCrosshair) {
      ctx.save();
      ctx.strokeStyle = fgColor;
      ctx.globalAlpha = 0.12;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(safeW, safeH);
      ctx.moveTo(safeW, 0);
      ctx.lineTo(0, safeH);
      ctx.stroke();

      ctx.globalAlpha = 0.22;
      ctx.strokeRect(0.5, 0.5, safeW - 1, safeH - 1);
      ctx.restore();
    }

    ctx.fillStyle = fgColor;
    ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayLabel, safeW / 2, safeH / 2, safeW * 0.9);

    const blob = await canvasToBlob(canvas, 'image/png');
    downloadBlob(blob, `${filenameBase}.png`);
  };

  const copyOutput = async () => {
    if (format === 'svg') {
      await navigator.clipboard.writeText(svgMarkup);
    } else {
      await navigator.clipboard.writeText(previewDataUri);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Placeholder Generator"
        subtitle="Generate custom-sized placeholder PNG and SVG images with presets and custom labels"
        icon="LayoutGrid"
        meta={`${safeW} x ${safeH} px`}
      />

      <WorkbenchSplit
        left={
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-[var(--muted-fg)]">
              <span>Live Preview</span>
              <span className="tabular-nums">
                {safeW} x {safeH} · {format.toUpperCase()}
              </span>
            </div>
            <div className="border border-[var(--border)] checker-bg p-4 min-h-[420px] flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewDataUri}
                alt={`Placeholder ${safeW}x${safeH}`}
                className="max-h-[460px] max-w-full w-auto h-auto object-contain block border border-[var(--border)]"
              />
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Size Presets">
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((p) => {
                  const active = safeW === p.width && safeH === p.height;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setWidth(p.width);
                        setHeight(p.height);
                      }}
                      className={`px-3 py-2 font-mono text-xs border text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                          : 'bg-[var(--bg)] text-[var(--fg)] border-[var(--border)] hover:bg-[var(--muted)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Dimensions"
              right={
                <button
                  type="button"
                  onClick={() => {
                    setWidth(safeH);
                    setHeight(safeW);
                  }}
                  className="wb-btn py-1 px-2 text-[11px]"
                >
                  <ArrowLeftRight className="w-3 h-3" /> Swap
                </button>
              }
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                    Width (px)
                  </label>
                  <input
                    type="number"
                    min={16}
                    max={4096}
                    value={width}
                    onChange={(e) => setWidth(Number(e.target.value))}
                    className="wb-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                    Height (px)
                  </label>
                  <input
                    type="number"
                    min={16}
                    max={4096}
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value))}
                    className="wb-input font-mono text-xs"
                  />
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Colours & Label"
              right={
                <button
                  type="button"
                  onClick={() => {
                    setBgColor(fgColor);
                    setFgColor(bgColor);
                  }}
                  className="wb-btn py-1 px-2 text-[11px]"
                >
                  <ArrowLeftRight className="w-3 h-3" /> Invert
                </button>
              }
            >
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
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
                  <div>
                    <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                      Foreground
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="color"
                        value={fgColor}
                        onChange={(e) => setFgColor(e.target.value)}
                        className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] p-0.5 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={fgColor}
                        onChange={(e) => setFgColor(e.target.value)}
                        className="wb-input font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                    Custom Label (defaults to {safeW} x {safeH})
                  </label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={`${safeW} x ${safeH}`}
                    className="wb-input font-mono text-xs"
                  />
                </div>

                <label className="flex items-center gap-2 font-mono text-xs text-[var(--fg)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showCrosshair}
                    onChange={(e) => setShowCrosshair(e.target.checked)}
                    className="accent-[var(--primary)]"
                  />
                  Show diagonal frame guides
                </label>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Export">
              <div className="space-y-3">
                <Segmented
                  value={format}
                  onChange={setFormat}
                  options={[
                    { value: 'png', label: 'PNG' },
                    { value: 'svg', label: 'SVG' },
                  ]}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadImage()}
                    className="wb-btn-primary flex-1 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> Download {format.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyOutput()}
                    className="wb-btn text-xs"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : format === 'svg' ? 'Copy SVG' : 'Copy Data URI'}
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
