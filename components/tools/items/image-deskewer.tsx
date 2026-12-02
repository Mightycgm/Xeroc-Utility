'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Move, RotateCcw } from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob } from '@/lib/download';
import {
  DESKEW_ASPECTS,
  fitAspect,
  insetQuad,
  outputSize,
  warpPerspective,
  type Aspect,
  type Quad,
} from '@/lib/engines/image';

const CORNER_LABELS = ['Top-Left', 'Top-Right', 'Bottom-Right', 'Bottom-Left'];
const PREVIEW_MAX_EDGE = 720;

const NUDGE_MAP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export default function ImageDeskewerTool() {
  const [fileName, setFileName] = useState('');
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [aspectLabel, setAspectLabel] = useState<string>('Auto');
  const [draggingIndex, setDraggingIndex] = useState<number>(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const sourceDataRef = useRef<ImageData | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const resultCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ index: number; left: number; top: number; scale: number } | null>(null);
  const rafRef = useRef<number>(0);
  const fullDrawnRef = useRef(false);

  const aspect: Aspect = useMemo(
    () => DESKEW_ASPECTS.find((a) => a.label === aspectLabel) || DESKEW_ASPECTS[0],
    [aspectLabel]
  );

  const outputDims = useMemo(() => {
    if (!quad) return { width: 0, height: 0 };
    return fitAspect(outputSize(quad), aspect.ratio);
  }, [quad, aspect]);

  const drawWarped = useCallback(
    (full: boolean, nextQuad?: Quad, nextAspect?: Aspect) => {
      const canvas = resultCanvasRef.current;
      const src = sourceDataRef.current;
      const activeQuad = nextQuad || quad;
      const activeAspect = nextAspect || aspect;
      if (!canvas || !src || !activeQuad) return;

      const target = fitAspect(outputSize(activeQuad), activeAspect.ratio);
      const scale = full ? 1 : Math.min(1, PREVIEW_MAX_EDGE / Math.max(target.width, target.height));
      const w = Math.max(1, Math.round(target.width * scale));
      const h = Math.max(1, Math.round(target.height * scale));
      const warped = warpPerspective(src, activeQuad, w, h);
      canvas.width = warped.width;
      canvas.height = warped.height;
      const ctx = canvas.getContext('2d');
      ctx?.putImageData(warped, 0, 0);
      fullDrawnRef.current = full;
    },
    [quad, aspect]
  );

  const scheduleDraw = useCallback(
    (full: boolean, nextQuad?: Quad, nextAspect?: Aspect) => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => drawWarped(full, nextQuad, nextAspect));
    },
    [drawWarped]
  );

  useEffect(() => {
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  useEffect(() => {
    if (dims && sourceDataRef.current && sourceCanvasRef.current) {
      const c = sourceCanvasRef.current;
      c.width = dims.w;
      c.height = dims.h;
      c.getContext('2d')?.putImageData(sourceDataRef.current, 0, 0);
      scheduleDraw(true);
    }
  }, [dims, scheduleDraw]);

  const loadFile = useCallback(async (file: File) => {
    setError('');
    try {
      const bitmap = await createImageBitmap(file);
      const offscreen = document.createElement('canvas');
      offscreen.width = bitmap.width;
      offscreen.height = bitmap.height;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();

      const imgData = ctx.getImageData(0, 0, offscreen.width, offscreen.height);
      sourceDataRef.current = imgData;
      const initialQuad = insetQuad(offscreen.width, offscreen.height, 0.1);
      setFileName(file.name);
      setDims({ w: offscreen.width, h: offscreen.height });
      setQuad(initialQuad);
      fullDrawnRef.current = false;
    } catch {
      setError('This file could not be decoded as an image.');
    }
  }, []);

  const updateCorner = (index: number, x: number, y: number, full: boolean) => {
    if (!quad || !dims) return;
    const next = [...quad] as Quad;
    next[index] = {
      x: Math.max(0, Math.min(dims.w, x)),
      y: Math.max(0, Math.min(dims.h, y)),
    };
    setQuad(next);
    scheduleDraw(full, next);
  };

  const handlePointerDown = (index: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !stageRef.current || !dims) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width) return;
    dragRef.current = {
      index,
      left: rect.left,
      top: rect.top,
      scale: dims.w / rect.width,
    };
    setDraggingIndex(index);
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    updateCorner(
      drag.index,
      (e.clientX - drag.left) * drag.scale,
      (e.clientY - drag.top) * drag.scale,
      false
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!dragRef.current) return;
    dragRef.current = null;
    setDraggingIndex(-1);
    scheduleDraw(true);
  };

  const handleNudge = (index: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    const delta = NUDGE_MAP[e.key];
    if (!delta || !quad) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    updateCorner(index, quad[index].x + delta[0] * step, quad[index].y + delta[1] * step, true);
  };

  const resetCorners = () => {
    if (!dims) return;
    const next = insetQuad(dims.w, dims.h, 0.1);
    setQuad(next);
    scheduleDraw(true, next);
  };

  const clear = () => {
    cancelAnimationFrame(rafRef.current);
    sourceDataRef.current = null;
    setDims(null);
    setQuad(null);
    setFileName('');
    setError('');
  };

  const downloadPng = async () => {
    const canvas = resultCanvasRef.current;
    if (!canvas || busy) return;
    setBusy(true);
    try {
      if (!fullDrawnRef.current) {
        drawWarped(true);
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const base = fileName.replace(/\.[^/.]+$/, '') || 'image';
        downloadBlob(blob, `${base}-deskewed.png`);
      }
    } finally {
      setBusy(false);
    }
  };

  const polygonPoints = quad ? quad.map((p) => `${p.x},${p.y}`).join(' ') : '';
  const shadePath =
    quad && dims
      ? `M0 0H${dims.w}V${dims.h}H0Z M${quad[0].x} ${quad[0].y}L${quad[1].x} ${quad[1].y}L${quad[2].x} ${quad[2].y}L${quad[3].x} ${quad[3].y}Z`
      : '';

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Image De-skewer"
        subtitle="Rectify skewed documents, signs & photos with 4-corner homography perspective warp"
        icon="Maximize2"
        meta={dims ? `${outputDims.width} x ${outputDims.height} px` : 'HOMOGRAPHY WARP'}
        actions={
          quad && (
            <>
              <button type="button" onClick={resetCorners} className="wb-btn border-0">
                <RotateCcw className="w-3.5 h-3.5" /> Reset Quad
              </button>
              <button type="button" onClick={clear} className="wb-btn border-0">
                Clear
              </button>
            </>
          )
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {!quad || !dims ? (
              <DropZone
                accept="image/*"
                onFiles={(files) => {
                  if (files[0]) void loadFile(files[0]);
                }}
                label="Drop skewed photo or document, click to browse, or paste"
                hint="Drag the 4 corner handles over the document bounds"
              />
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono text-[11px] text-[var(--muted-fg)]">
                  <span>Source ({dims.w} x {dims.h})</span>
                  <span className="flex items-center gap-1">
                    <Move className="w-3 h-3 text-[var(--primary)]" /> Drag corners (arrows nudge)
                  </span>
                </div>
                <div className="border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-center overflow-hidden">
                  <div ref={stageRef} className="relative inline-block max-w-full select-none touch-none">
                    <canvas
                      ref={sourceCanvasRef}
                      className="block max-h-[500px] w-auto max-w-full h-auto"
                    />
                    <svg
                      viewBox={`0 0 ${dims.w} ${dims.h}`}
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      <path d={shadePath} fill="rgba(0,0,0,0.45)" fillRule="evenodd" />
                      <polygon
                        points={polygonPoints}
                        fill="none"
                        stroke="var(--primary)"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                    {quad.map((corner, idx) => (
                      <button
                        key={CORNER_LABELS[idx]}
                        type="button"
                        aria-label={CORNER_LABELS[idx]}
                        onPointerDown={(e) => handlePointerDown(idx, e)}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        onKeyDown={(e) => handleNudge(idx, e)}
                        style={{
                          left: `${(corner.x / dims.w) * 100}%`,
                          top: `${(corner.y / dims.h) * 100}%`,
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 border-2 cursor-grab focus:outline-none ${
                          draggingIndex === idx
                            ? 'bg-[var(--primary)] border-[var(--primary-fg)] scale-110'
                            : 'bg-[var(--bg)] border-[var(--primary)] hover:bg-[var(--primary)]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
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
            <WorkbenchSection title="Output Aspect Ratio">
              <div className="space-y-2.5">
                <Segmented
                  columns={4}
                  value={aspectLabel}
                  onChange={(val) => {
                    setAspectLabel(val);
                    const nextAspect = DESKEW_ASPECTS.find((a) => a.label === val) || DESKEW_ASPECTS[0];
                    scheduleDraw(true, undefined, nextAspect);
                  }}
                  options={DESKEW_ASPECTS.map((a) => ({ value: a.label, label: a.label }))}
                />
                {quad && (
                  <p className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    Output resolution: {outputDims.width} x {outputDims.height} px
                  </p>
                )}
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Warped Preview">
              <div className="border border-[var(--border)] checker-bg min-h-[260px] flex items-center justify-center p-3">
                {quad ? (
                  <canvas
                    ref={resultCanvasRef}
                    className="max-h-[340px] max-w-full w-auto h-auto object-contain block"
                  />
                ) : (
                  <span className="font-mono text-xs text-[var(--muted-fg)]">
                    Warped result appears here
                  </span>
                )}
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Export">
              <button
                type="button"
                disabled={!quad || busy}
                onClick={() => void downloadPng()}
                className="wb-btn-primary w-full text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                {busy ? 'Rendering Full Resolution...' : 'Download Straightened PNG'}
              </button>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
