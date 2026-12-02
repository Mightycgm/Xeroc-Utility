'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Dices,
  Download,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadBlob } from '@/lib/download';
import {
  clamp,
  detectColourHex,
  hexToRgbaCss,
  randomHex,
} from '@/lib/engines/colour';

type GradientKind = 'linear' | 'radial' | 'conic';

interface GradientStop {
  id: string;
  hex: string;
  position: number;
  opacity: number;
}

function makeId(): string {
  return Math.random().toString(36).slice(2, 9);
}

const PRESETS: { label: string; kind: GradientKind; angle: number; stops: Omit<GradientStop, 'id'>[] }[] = [
  {
    label: 'Signal Red',
    kind: 'linear',
    angle: 135,
    stops: [
      { hex: '#E11D2E', position: 0, opacity: 100 },
      { hex: '#7F1D1D', position: 55, opacity: 100 },
      { hex: '#09090B', position: 100, opacity: 100 },
    ],
  },
  {
    label: 'Cyber Volt',
    kind: 'linear',
    angle: 120,
    stops: [
      { hex: '#06B6D4', position: 0, opacity: 100 },
      { hex: '#6366F1', position: 50, opacity: 100 },
      { hex: '#EC4899', position: 100, opacity: 100 },
    ],
  },
  {
    label: 'Amber Horizon',
    kind: 'radial',
    angle: 90,
    stops: [
      { hex: '#FDE047', position: 0, opacity: 100 },
      { hex: '#F97316', position: 50, opacity: 100 },
      { hex: '#1E1B4B', position: 100, opacity: 100 },
    ],
  },
  {
    label: 'Prism Sweep',
    kind: 'conic',
    angle: 45,
    stops: [
      { hex: '#3B82F6', position: 0, opacity: 100 },
      { hex: '#10B981', position: 35, opacity: 100 },
      { hex: '#F59E0B', position: 70, opacity: 100 },
      { hex: '#3B82F6', position: 100, opacity: 100 },
    ],
  },
];

export default function GradientGennyTool() {
  const consumeColour = useCarryStore((s) => s.consumeColour);

  const [kind, setKind] = useState<GradientKind>('linear');
  const [angle, setAngle] = useState<number>(135);
  const [posX, setPosX] = useState<number>(50);
  const [posY, setPosY] = useState<number>(50);
  const [radialShape, setRadialShape] = useState<'ellipse' | 'circle'>('ellipse');
  const [repeating, setRepeating] = useState<boolean>(false);
  const [stops, setStops] = useState<GradientStop[]>([
    { id: 's1', hex: '#E11D2E', position: 0, opacity: 100 },
    { id: 's2', hex: '#7C3AED', position: 52, opacity: 100 },
    { id: 's3', hex: '#0F172A', position: 100, opacity: 100 },
  ]);
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const carried = consumeColour();
      if (carried) {
        const parsed = detectColourHex(carried);
        if (parsed) {
          setStops((prev) =>
            prev.map((s, idx) => (idx === 0 ? { ...s, hex: parsed } : s))
          );
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [consumeColour]);

  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.position - b.position),
    [stops]
  );

  const cssGradientValue = useMemo(() => {
    const stopList = sortedStops
      .map((s) => `${hexToRgbaCss(s.hex, s.opacity / 100)} ${s.position}%`)
      .join(', ');
    const prefix = repeating ? 'repeating-' : '';
    if (kind === 'linear') {
      return `${prefix}linear-gradient(${angle}deg, ${stopList})`;
    }
    if (kind === 'radial') {
      return `${prefix}radial-gradient(${radialShape} at ${posX}% ${posY}%, ${stopList})`;
    }
    return `${prefix}conic-gradient(from ${angle}deg at ${posX}% ${posY}%, ${stopList})`;
  }, [kind, angle, posX, posY, radialShape, repeating, sortedStops]);

  const cssBlock = `background: ${cssGradientValue};`;

  const updateStop = (id: string, patch: Partial<GradientStop>) => {
    setStops((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const addStop = () => {
    const sorted = sortedStops;
    let maxGap = -1;
    let insertPos = 50;
    for (let i = 0; i < sorted.length - 1; i++) {
      const gap = sorted[i + 1].position - sorted[i].position;
      if (gap > maxGap) {
        maxGap = gap;
        insertPos = Math.round(sorted[i].position + gap / 2);
      }
    }
    setStops((prev) => [
      ...prev,
      { id: makeId(), hex: randomHex(), position: clamp(insertPos, 0, 100), opacity: 100 },
    ]);
  };

  const removeStop = (id: string) => {
    if (stops.length <= 2) return;
    setStops((prev) => prev.filter((s) => s.id !== id));
    if (editingStopId === id) setEditingStopId(null);
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= stops.length) return;
    setStops((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const randomizeGradient = () => {
    setAngle(Math.floor(Math.random() * 360));
    setStops((prev) =>
      prev.map((s) => ({
        ...s,
        hex: randomHex(),
      }))
    );
  };

  const copyCss = async () => {
    try {
      await navigator.clipboard.writeText(cssBlock);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {}
  };

  const exportPng = () => {
    const width = 1600;
    const height = 900;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (kind === 'linear') {
      const rad = ((angle - 90) * Math.PI) / 180;
      const diag = Math.hypot(width, height);
      const grad = ctx.createLinearGradient(
        width / 2 - (Math.cos(rad) * diag) / 2,
        height / 2 - (Math.sin(rad) * diag) / 2,
        width / 2 + (Math.cos(rad) * diag) / 2,
        height / 2 + (Math.sin(rad) * diag) / 2
      );
      for (const s of sortedStops) {
        grad.addColorStop(clamp(s.position / 100, 0, 1), hexToRgbaCss(s.hex, s.opacity / 100));
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (kind === 'radial') {
      const cx = (posX / 100) * width;
      const cy = (posY / 100) * height;
      const r = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      for (const s of sortedStops) {
        grad.addColorStop(clamp(s.position / 100, 0, 1), hexToRgbaCss(s.hex, s.opacity / 100));
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else {
      const cx = (posX / 100) * width;
      const cy = (posY / 100) * height;
      const startAngle = ((angle - 90) * Math.PI) / 180;
      const grad = ctx.createConicGradient(startAngle, cx, cy);
      for (const s of sortedStops) {
        grad.addColorStop(clamp(s.position / 100, 0, 1), hexToRgbaCss(s.hex, s.opacity / 100));
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `gradient-${kind}.png`);
    }, 'image/png');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Gradient Generator"
        subtitle="Build multi-stop Linear, Radial & Conic CSS gradients with opacity and PNG export"
        icon="Blend"
        meta={`${kind.toUpperCase()} · ${stops.length} STOPS`}
        actions={
          <>
            <button
              type="button"
              onClick={randomizeGradient}
              className="wb-btn-ghost px-4 text-xs font-mono"
            >
              <Dices className="w-3.5 h-3.5" />
              Randomize
            </button>
            <button
              type="button"
              onClick={exportPng}
              className="wb-btn-ghost px-4 text-xs font-mono"
            >
              <Download className="w-3.5 h-3.5" />
              PNG 1600×900
            </button>
          </>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {/* Live Full Canvas Preview */}
            <div className="checker-bg border-2 border-[var(--border-strong)] relative overflow-hidden">
              <div
                className="w-full h-72 sm:h-96 transition-[background] duration-75"
                style={{ background: cssGradientValue }}
              />
              <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <span className="px-2.5 py-1 bg-[var(--card)]/90 border border-[var(--border-strong)] font-mono text-[11px] text-[var(--fg)] tabular-nums">
                  {kind === 'linear'
                    ? `${angle}deg`
                    : kind === 'radial'
                      ? `${radialShape} @ ${posX}% ${posY}%`
                      : `from ${angle}deg @ ${posX}% ${posY}%`}
                </span>
                <span className="px-2.5 py-1 bg-[var(--card)]/90 border border-[var(--border-strong)] font-mono text-[11px] text-[var(--muted-fg)]">
                  {sortedStops.map((s) => s.hex).join(' → ')}
                </span>
              </div>
            </div>

            {/* Presets */}
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Quick Presets
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PRESETS.map((p) => {
                  const previewCss = `${p.kind === 'linear' ? `linear-gradient(${p.angle}deg` : p.kind === 'radial' ? 'radial-gradient(circle' : `conic-gradient(from ${p.angle}deg`}, ${p.stops.map((s) => `${s.hex} ${s.position}%`).join(', ')})`;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setKind(p.kind);
                        setAngle(p.angle);
                        setStops(p.stops.map((s) => ({ ...s, id: makeId() })));
                        setEditingStopId(null);
                      }}
                      className="border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] p-1.5 text-left cursor-pointer transition-colors"
                    >
                      <div className="h-8 w-full mb-1.5" style={{ background: previewCss }} />
                      <div className="font-mono text-[11px] text-[var(--fg)] truncate">{p.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* CSS Output */}
            <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  CSS Output
                </span>
                <button type="button" onClick={copyCss} className="wb-btn-primary py-1 px-3 text-xs">
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy CSS'}
                </button>
              </div>
              <pre className="font-mono text-xs text-[var(--fg)] whitespace-pre-wrap break-all leading-relaxed">
                {cssBlock}
              </pre>
            </div>
          </div>
        }
        right={
          <>
            {/* Gradient Mode & Geometry */}
            <WorkbenchSection title="Geometry & Mode">
              <div className="space-y-4">
                <Segmented
                  value={kind}
                  onChange={setKind}
                  options={[
                    { value: 'linear', label: 'Linear' },
                    { value: 'radial', label: 'Radial' },
                    { value: 'conic', label: 'Conic' },
                  ]}
                />

                {(kind === 'linear' || kind === 'conic') && (
                  <div>
                    <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">Angle</span>
                      <span className="tabular-nums text-[var(--fg)] font-semibold">{angle} deg</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={angle}
                      onChange={(e) => setAngle(Number(e.target.value))}
                      className="app-slider"
                    />
                  </div>
                )}

                {kind === 'radial' && (
                  <div>
                    <span className="block font-mono text-xs text-[var(--muted-fg)] mb-1.5">Shape</span>
                    <Segmented
                      value={radialShape}
                      onChange={setRadialShape}
                      options={[
                        { value: 'ellipse', label: 'Ellipse' },
                        { value: 'circle', label: 'Circle' },
                      ]}
                    />
                  </div>
                )}

                {(kind === 'radial' || kind === 'conic') && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between font-mono text-xs mb-1">
                        <span className="text-[var(--muted-fg)]">Origin X</span>
                        <span className="tabular-nums text-[var(--fg)]">{posX}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={posX}
                        onChange={(e) => setPosX(Number(e.target.value))}
                        className="app-slider"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between font-mono text-xs mb-1">
                        <span className="text-[var(--muted-fg)]">Origin Y</span>
                        <span className="tabular-nums text-[var(--fg)]">{posY}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={posY}
                        onChange={(e) => setPosY(Number(e.target.value))}
                        className="app-slider"
                      />
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between font-mono text-xs pt-1 cursor-pointer">
                  <span className="text-[var(--muted-fg)]">Repeating Gradient</span>
                  <input
                    type="checkbox"
                    checked={repeating}
                    onChange={(e) => setRepeating(e.target.checked)}
                    className="w-4 h-4 accent-[var(--primary)]"
                  />
                </label>
              </div>
            </WorkbenchSection>

            {/* Color Stops */}
            <WorkbenchSection
              title={`Colour Stops (${stops.length})`}
              right={
                <button type="button" onClick={addStop} className="wb-btn py-1 px-2.5 text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  Add Stop
                </button>
              }
            >
              <div className="space-y-2.5">
                {stops.map((stop, idx) => {
                  const isEditing = editingStopId === stop.id;
                  return (
                    <div
                      key={stop.id}
                      className="border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingStopId(isEditing ? null : stop.id)}
                          aria-label={`Pick colour for stop ${idx + 1}`}
                          className="w-8 h-8 shrink-0 border border-[var(--border-strong)] cursor-pointer"
                          style={{ backgroundColor: stop.hex }}
                        />
                        <input
                          type="text"
                          value={stop.hex}
                          onChange={(e) => {
                            const val = e.target.value;
                            const parsed = detectColourHex(val);
                            updateStop(stop.id, { hex: parsed ?? val });
                          }}
                          className="wb-input py-1 px-2 font-mono text-xs uppercase flex-1 min-w-0"
                        />
                        <div className="flex items-center border border-[var(--border)] divide-x divide-[var(--border)]">
                          <button
                            type="button"
                            onClick={() => moveStop(idx, -1)}
                            disabled={idx === 0}
                            title="Move stop up"
                            className="p-1.5 text-[var(--muted-fg)] hover:text-[var(--fg)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStop(idx, 1)}
                            disabled={idx === stops.length - 1}
                            title="Move stop down"
                            className="p-1.5 text-[var(--muted-fg)] hover:text-[var(--fg)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStop(stop.id)}
                            disabled={stops.length <= 2}
                            title="Remove stop"
                            className="p-1.5 text-[var(--muted-fg)] hover:text-[var(--danger)] disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-1 pb-2 border-b border-[var(--border)]">
                          <HexColorPicker
                            color={detectColourHex(stop.hex) ?? '#000000'}
                            onChange={(c) => updateStop(stop.id, { hex: c.toUpperCase() })}
                            style={{ width: '100%', height: '140px' }}
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between font-mono text-[10px] text-[var(--muted-fg)] mb-1">
                            <span>Pos</span>
                            <span className="tabular-nums text-[var(--fg)]">{stop.position}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={stop.position}
                            onChange={(e) =>
                              updateStop(stop.id, { position: Number(e.target.value) })
                            }
                            className="app-slider"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between font-mono text-[10px] text-[var(--muted-fg)] mb-1">
                            <span>Opacity</span>
                            <span className="tabular-nums text-[var(--fg)]">{stop.opacity}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={stop.opacity}
                            onChange={(e) =>
                              updateStop(stop.id, { opacity: Number(e.target.value) })
                            }
                            className="app-slider"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
