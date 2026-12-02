'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob } from '@/lib/download';
import { canvasToBlob, loadImageFromFile } from '@/lib/engines/image';

type LayoutMode = 'single' | 'tiled';
type GridPosition = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
type ExportFormat = 'png' | 'jpeg';

const POSITIONS: { id: GridPosition; label: string }[] = [
  { id: 'tl', label: 'TL' },
  { id: 'tc', label: 'TC' },
  { id: 'tr', label: 'TR' },
  { id: 'ml', label: 'ML' },
  { id: 'mc', label: 'C' },
  { id: 'mr', label: 'MR' },
  { id: 'bl', label: 'BL' },
  { id: 'bc', label: 'BC' },
  { id: 'br', label: 'BR' },
];

export default function WatermarkerTool() {
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState('watermarked');
  const [text, setText] = useState('CONFIDENTIAL');
  const [layout, setLayout] = useState<LayoutMode>('single');
  const [position, setPosition] = useState<GridPosition>('br');
  const [fontSize, setFontSize] = useState(42);
  const [opacity, setOpacity] = useState(45);
  const [angle, setAngle] = useState(-25);
  const [color, setColor] = useState('#ffffff');
  const [margin, setMargin] = useState(32);
  const [tileSpacing, setTileSpacing] = useState(220);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [jpegQuality, setJpegQuality] = useState(0.92);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadFile = useCallback(async (file: File) => {
    setError('');
    try {
      const img = await loadImageFromFile(file);
      setSourceImg(img);
      setFileName(file.name.replace(/\.[^/.]+$/, '') || 'watermarked');
      const suggestedFont = Math.max(16, Math.min(140, Math.round(Math.min(img.naturalWidth, img.naturalHeight) * 0.055)));
      setFontSize(suggestedFont);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load image.');
    }
  }, []);

  const renderWatermarked = useCallback(
    (target: HTMLCanvasElement, opaqueBg: boolean) => {
      if (!sourceImg) return;
      const w = sourceImg.naturalWidth;
      const h = sourceImg.naturalHeight;
      target.width = w;
      target.height = h;
      const ctx = target.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      if (opaqueBg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(sourceImg, 0, 0);

      const label = text.trim();
      if (!label) return;

      ctx.save();
      ctx.globalAlpha = Math.max(0.02, Math.min(1, opacity / 100));
      ctx.fillStyle = color;
      ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = 'middle';

      const rad = (angle * Math.PI) / 180;

      if (layout === 'tiled') {
        ctx.textAlign = 'center';
        const stepX = Math.max(80, tileSpacing);
        const stepY = Math.max(70, Math.round(tileSpacing * 0.72));
        const diag = Math.hypot(w, h);
        ctx.translate(w / 2, h / 2);
        ctx.rotate(rad);
        for (let y = -diag; y <= diag; y += stepY) {
          const offset = Math.round(y / stepY) % 2 === 0 ? 0 : stepX / 2;
          for (let x = -diag; x <= diag; x += stepX) {
            ctx.fillText(label, x + offset, y);
          }
        }
      } else {
        const pad = Math.max(0, margin);
        const col = position[1]; // l, c, r
        const row = position[0]; // t, m, b

        const x = col === 'l' ? pad : col === 'c' ? w / 2 : w - pad;
        const y = row === 't' ? pad + fontSize / 2 : row === 'm' ? h / 2 : h - pad - fontSize / 2;

        ctx.textAlign = col === 'l' ? 'left' : col === 'c' ? 'center' : 'right';
        ctx.translate(x, y);
        ctx.rotate(rad);
        ctx.fillText(label, 0, 0);
      }

      ctx.restore();
    },
    [sourceImg, text, layout, position, fontSize, opacity, angle, color, margin, tileSpacing]
  );

  useEffect(() => {
    if (sourceImg && canvasRef.current) {
      renderWatermarked(canvasRef.current, false);
    }
  }, [sourceImg, renderWatermarked]);

  const exportImage = async () => {
    if (!sourceImg) return;
    const offscreen = document.createElement('canvas');
    renderWatermarked(offscreen, exportFormat === 'jpeg');
    const mime = exportFormat === 'jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await canvasToBlob(offscreen, mime, exportFormat === 'jpeg' ? jpegQuality : undefined);
    downloadBlob(blob, `${fileName}-watermarked.${exportFormat === 'jpeg' ? 'jpg' : 'png'}`);
  };

  const copyPng = async () => {
    if (!sourceImg) return;
    const offscreen = document.createElement('canvas');
    renderWatermarked(offscreen, false);
    try {
      const blob = await canvasToBlob(offscreen, 'image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard copy failed in this browser context.');
    }
  };

  const clear = () => {
    setSourceImg(null);
    setError('');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Watermarker"
        subtitle="Stamp single 9-point or tiled text watermarks onto images with live canvas preview"
        icon="Stamp"
        meta={sourceImg ? `${sourceImg.naturalWidth} x ${sourceImg.naturalHeight} px` : 'LIVE CANVAS'}
        actions={
          sourceImg && (
            <button type="button" onClick={clear} className="wb-btn border-0">
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
          )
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
                label="Drop image to watermark, click to browse, or paste (Ctrl+V)"
                hint="PNG, JPEG, WebP · Rendered locally on HTML5 canvas"
              />
            ) : (
              <div className="border border-[var(--border)] checker-bg p-4 min-h-[420px] flex items-center justify-center">
                <canvas
                  ref={canvasRef}
                  className="max-h-[480px] max-w-full w-auto h-auto object-contain block"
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
            <WorkbenchSection title="Watermark Text">
              <div className="space-y-3">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Enter watermark text..."
                  className="wb-input font-mono text-xs"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] p-0.5 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="wb-input font-mono text-xs"
                  />
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Placement">
              <div className="space-y-3">
                <Segmented
                  value={layout}
                  onChange={setLayout}
                  options={[
                    { value: 'single', label: '9-Point Grid' },
                    { value: 'tiled', label: 'Tiled Pattern' },
                  ]}
                />

                {layout === 'single' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-1">
                      {POSITIONS.map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          onClick={() => setPosition(pos.id)}
                          className={`py-2 font-mono text-xs font-semibold border cursor-pointer transition-colors ${
                            position === pos.id
                              ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                              : 'bg-[var(--bg)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                          }`}
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-[var(--muted-fg)]">Edge Margin</span>
                        <span className="tabular-nums text-[var(--fg)]">{margin} px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={4}
                        value={margin}
                        onChange={(e) => setMargin(Number(e.target.value))}
                        className="app-slider"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-[var(--muted-fg)]">Tile Spacing</span>
                      <span className="tabular-nums text-[var(--fg)]">{tileSpacing} px</span>
                    </div>
                    <input
                      type="range"
                      min={90}
                      max={500}
                      step={10}
                      value={tileSpacing}
                      onChange={(e) => setTileSpacing(Number(e.target.value))}
                      className="app-slider"
                    />
                  </div>
                )}
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Typography & Angle">
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-[var(--muted-fg)]">Font Size</span>
                    <span className="tabular-nums text-[var(--fg)]">{fontSize} px</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={200}
                    step={2}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-[var(--muted-fg)]">Opacity</span>
                    <span className="tabular-nums text-[var(--fg)]">{opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={1}
                    value={opacity}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-[var(--muted-fg)]">Angle</span>
                    <span className="tabular-nums text-[var(--fg)]">{angle} deg</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={angle}
                    onChange={(e) => setAngle(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Export">
              <div className="space-y-3">
                <Segmented
                  value={exportFormat}
                  onChange={setExportFormat}
                  options={[
                    { value: 'png', label: 'PNG' },
                    { value: 'jpeg', label: 'JPG' },
                  ]}
                />

                {exportFormat === 'jpeg' && (
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-[var(--muted-fg)]">JPG Quality</span>
                      <span className="tabular-nums text-[var(--fg)]">{Math.round(jpegQuality * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1}
                      step={0.02}
                      value={jpegQuality}
                      onChange={(e) => setJpegQuality(Number(e.target.value))}
                      className="app-slider"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!sourceImg}
                    onClick={() => void exportImage()}
                    className="wb-btn-primary flex-1 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> Download {exportFormat.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    disabled={!sourceImg}
                    onClick={() => void copyPng()}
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
