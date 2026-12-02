'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dices,
  Download,
  Lock,
  Minus,
  Plus,
  Unlock,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadBlob, downloadText } from '@/lib/download';
import {
  contrastText,
  detectColourHex,
  generatePaletteByStrategy,
  getNearestColourName,
  hexToRgb,
  nudgeColourShade,
  PALETTE_STRATEGIES,
  rgbToOklch,
  type PaletteGenStrategy,
} from '@/lib/engines/colour';

interface PaletteSlot {
  id: string;
  hex: string;
  locked: boolean;
}

const INITIAL_SLOTS: PaletteSlot[] = [
  { id: 'slot-1', hex: '#09090B', locked: false },
  { id: 'slot-2', hex: '#272730', locked: false },
  { id: 'slot-3', hex: '#E11D2E', locked: false },
  { id: 'slot-4', hex: '#F59E0B', locked: false },
  { id: 'slot-5', hex: '#F4F4F5', locked: false },
];

export default function PaletteGennyTool() {
  const router = useRouter();
  const consumeColour = useCarryStore((s) => s.consumeColour);
  const setCarryColour = useCarryStore((s) => s.setColour);

  const [slots, setSlots] = useState<PaletteSlot[]>(INITIAL_SLOTS);
  const [strategy, setStrategy] = useState<PaletteGenStrategy>('random-cohesive');
  const [exportFormat, setExportFormat] = useState<'css' | 'tailwind' | 'json'>('css');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const generateNext = useCallback(
    (strat: PaletteGenStrategy = strategy) => {
      setSlots((prev) => {
        const lockedSlot = prev.find((s) => s.locked);
        const generated = generatePaletteByStrategy(strat, prev.length, lockedSlot?.hex);
        return prev.map((slot, idx) =>
          slot.locked ? slot : { ...slot, hex: generated[idx] ?? slot.hex }
        );
      });
    },
    [strategy]
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const carried = consumeColour();
      if (carried) {
        const parsed = detectColourHex(carried);
        if (parsed) {
          const generated = generatePaletteByStrategy('random-cohesive', 5, parsed);
          setSlots(
            generated.map((c, idx) => ({
              id: `slot-${idx + 1}`,
              hex: idx === 0 ? parsed : c,
              locked: idx === 0,
            }))
          );
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [consumeColour]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      generateNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [generateNext]);

  const toggleLock = (id: string) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, locked: !s.locked } : s)));
  };

  const nudgeSlot = (id: string, deltaL: number) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, hex: nudgeColourShade(s.hex, deltaL) } : s))
    );
  };

  const updateSlotHex = (id: string, raw: string) => {
    const parsed = detectColourHex(raw);
    if (!parsed) return;
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, hex: parsed } : s)));
  };

  const moveSlot = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= slots.length) return;
    setSlots((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {}
  };

  const exportSnippet = useMemo(() => {
    if (exportFormat === 'css') {
      const lines = slots.map((s, i) => `  --color-palette-${i + 1}: ${s.hex};`);
      return `:root {\n${lines.join('\n')}\n}`;
    }
    if (exportFormat === 'tailwind') {
      const lines = slots.map((s, i) => `  'palette-${i + 1}': '${s.hex}',`);
      return `colors: {\n${lines.join('\n')}\n}`;
    }
    return JSON.stringify(
      slots.map((s) => ({
        hex: s.hex,
        name: getNearestColourName(s.hex),
      })),
      null,
      2
    );
  }, [exportFormat, slots]);

  const exportPngStrip = () => {
    const width = 1250;
    const height = 300;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const colW = width / slots.length;
    slots.forEach((slot, idx) => {
      const x = idx * colW;
      ctx.fillStyle = slot.hex;
      ctx.fillRect(x, 0, Math.ceil(colW), height);
      ctx.fillStyle = contrastText(slot.hex);
      ctx.font = 'bold 22px monospace';
      ctx.fillText(slot.hex, x + 20, height - 44);
      ctx.font = '14px monospace';
      ctx.fillText(getNearestColourName(slot.hex), x + 20, height - 20);
    });

    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'generated-palette.png');
    }, 'image/png');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Palette Generator"
        subtitle="Generate 5-colour palettes via Spacebar, lock favourites, nudge OKLCH lightness, and export tokens"
        icon="SlidersHorizontal"
        meta={`${slots.filter((s) => s.locked).length}/5 LOCKED · SPACEBAR`}
        actions={
          <>
            <button
              type="button"
              onClick={exportPngStrip}
              className="wb-btn-ghost px-4 text-xs font-mono"
            >
              <Download className="w-3.5 h-3.5" />
              PNG Strip
            </button>
            <button
              type="button"
              onClick={() => generateNext()}
              className="wb-btn-primary px-4 text-xs font-mono"
            >
              <Dices className="w-3.5 h-3.5" />
              Generate (Space)
            </button>
          </>
        }
      />

      {/* Strategy Controls */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
            Strategy
          </label>
          <select
            value={strategy}
            onChange={(e) => {
              const nextStrat = e.target.value as PaletteGenStrategy;
              setStrategy(nextStrat);
              generateNext(nextStrat);
            }}
            className="wb-select w-auto font-mono text-xs py-1.5 pr-8"
          >
            {PALETTE_STRATEGIES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="font-mono text-[11px] text-[var(--muted-fg)]">
          Press <kbd className="border border-[var(--border-strong)] px-1.5 py-0.5 text-[var(--fg)]">Space</kbd> anywhere to roll unlocked swatches
        </div>
      </div>

      {/* 5 Interactive Columns */}
      <div className="grid grid-cols-1 sm:grid-cols-5 border-b-2 border-[var(--border-strong)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-strong)]">
        {slots.map((slot, idx) => {
          const fg = contrastText(slot.hex);
          const rgb = hexToRgb(slot.hex) ?? [0, 0, 0];
          const oklch = rgbToOklch(...rgb);
          return (
            <div
              key={slot.id}
              className="flex flex-col justify-between min-h-[260px] sm:min-h-[340px] p-4 transition-colors"
              style={{ backgroundColor: slot.hex, color: fg }}
            >
              {/* Top Controls */}
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveSlot(idx, -1)}
                    disabled={idx === 0}
                    title="Move left"
                    className="p-1.5 border border-current/30 hover:border-current disabled:opacity-25 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSlot(idx, 1)}
                    disabled={idx === slots.length - 1}
                    title="Move right"
                    className="p-1.5 border border-current/30 hover:border-current disabled:opacity-25 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => toggleLock(slot.id)}
                  title={slot.locked ? 'Unlock swatch' : 'Lock swatch'}
                  className={`px-2 py-1 border font-mono text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                    slot.locked ? 'border-current bg-black/15' : 'border-current/35 opacity-80 hover:opacity-100'
                  }`}
                >
                  {slot.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {slot.locked ? 'LOCKED' : 'LOCK'}
                </button>
              </div>

              {/* Bottom Info & Nudgers */}
              <div className="space-y-3 pt-8">
                <div>
                  <div className="font-mono text-lg font-bold tracking-tight tabular-nums">
                    {slot.hex}
                  </div>
                  <div className="font-mono text-[11px] opacity-85 truncate">
                    {getNearestColourName(slot.hex)}
                  </div>
                  <div className="font-mono text-[10px] opacity-75 tabular-nums mt-0.5">
                    L {(oklch[0] * 100).toFixed(0)}% · C {oklch[1].toFixed(2)}
                  </div>
                </div>

                {/* Shade Nudging */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => nudgeSlot(slot.id, -0.05)}
                    className="py-1.5 px-2 border border-current/35 hover:border-current font-mono text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    title="Darken shade"
                  >
                    <Minus className="w-3 h-3" />
                    Darker
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSlot(slot.id, 0.05)}
                    className="py-1.5 px-2 border border-current/35 hover:border-current font-mono text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    title="Lighten shade"
                  >
                    <Plus className="w-3 h-3" />
                    Lighter
                  </button>
                </div>

                {/* Direct Hex Edit + Actions */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    defaultValue={slot.hex}
                    key={slot.hex}
                    onBlur={(e) => updateSlotHex(slot.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        updateSlotHex(slot.id, (e.target as HTMLInputElement).value);
                      }
                    }}
                    aria-label={`Hex code for swatch ${idx + 1}`}
                    className="w-full px-2 py-1 bg-transparent border border-current/35 font-mono text-xs uppercase outline-none focus:border-current"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(slot.hex, `slot-${slot.id}`)}
                    title="Copy hex"
                    className="p-1.5 border border-current/35 hover:border-current cursor-pointer shrink-0"
                  >
                    {copiedKey === `slot-${slot.id}` ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCarryColour(slot.hex);
                      router.push('/tools/colour-atlas');
                    }}
                    title="Open in Colour Atlas"
                    className="p-1.5 border border-current/35 hover:border-current cursor-pointer shrink-0"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Export Section */}
      <WorkbenchSection
        title="Export Palette Tokens"
        right={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(exportSnippet, 'export-snippet')}
              className="wb-btn-primary py-1 px-3 text-xs"
            >
              {copiedKey === 'export-snippet' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedKey === 'export-snippet' ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={() => {
                const ext = exportFormat === 'json' ? 'json' : exportFormat === 'css' ? 'css' : 'js';
                downloadText(exportSnippet, `palette.${ext}`);
              }}
              className="wb-btn py-1 px-3 text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4">
            <Segmented
              value={exportFormat}
              onChange={setExportFormat}
              options={[
                { value: 'css', label: 'CSS' },
                { value: 'tailwind', label: 'Tailwind' },
                { value: 'json', label: 'JSON' },
              ]}
            />
          </div>
          <div className="lg:col-span-8">
            <pre className="p-3 bg-[var(--bg)] border border-[var(--border)] font-mono text-xs text-[var(--fg)] overflow-x-auto leading-relaxed">
              {exportSnippet}
            </pre>
          </div>
        </div>
      </WorkbenchSection>
    </WorkbenchFrame>
  );
}
