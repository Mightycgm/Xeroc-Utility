'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { Check, Copy, Dices, Download } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadText } from '@/lib/download';
import {
  contrastRatio,
  contrastText,
  detectColourHex,
  generateTailwindShades,
  randomHex,
  type TailwindMode,
} from '@/lib/engines/colour';

const DEFAULT_HEX = '#3B82F6';

const MODES: { id: TailwindMode; label: string; desc: string }[] = [
  { id: 'classic', label: 'Classic', desc: 'Uniform OKLCH hue with balanced sRGB chroma curve' },
  { id: 'hue-shift', label: 'Hue Shift', desc: 'Warmer highlights and cooler shadows for depth' },
  { id: 'luminance-anchored', label: 'Anchored', desc: 'Pushes 50–100 lighter and 900–950 deeper for contrast' },
  { id: 'vivid', label: 'Vivid', desc: 'Maximizes OKLCH chroma across mid and light steps' },
  { id: 'muted', label: 'Muted', desc: 'Restrained saturation for slate-like neutral surfaces' },
];

export default function TailwindShadesTool() {
  const consumeColour = useCarryStore((s) => s.consumeColour);

  const [baseHex, setBaseHex] = useState<string>(DEFAULT_HEX);
  const [inputVal, setInputVal] = useState<string>(DEFAULT_HEX);
  const [tokenName, setTokenName] = useState<string>('primary');
  const [mode, setMode] = useState<TailwindMode>('classic');
  const [exportTab, setExportTab] = useState<'v4' | 'v3' | 'css'>('v4');
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const carried = consumeColour();
      if (carried) {
        const parsed = detectColourHex(carried);
        if (parsed) {
          setBaseHex(parsed);
          setInputVal(parsed);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [consumeColour]);

  const selectHex = (next: string) => {
    const upper = next.toUpperCase();
    setBaseHex(upper);
    setInputVal(upper);
  };

  const cleanToken = useMemo(
    () => tokenName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'primary',
    [tokenName]
  );

  const shades = useMemo(() => generateTailwindShades(baseHex, mode), [baseHex, mode]);

  const shadeMap = useMemo(() => {
    const map: Record<number, string> = {};
    for (const s of shades) map[s.level] = s.hex;
    return map;
  }, [shades]);

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {}
  };

  const exportCode = useMemo(() => {
    if (exportTab === 'v4') {
      const lines = shades.map(
        (s) =>
          `  --color-${cleanToken}-${s.level}: oklch(${s.oklch[0].toFixed(3)} ${s.oklch[1].toFixed(3)} ${s.oklch[2].toFixed(1)}); /* ${s.hex} */`
      );
      return `@theme {\n${lines.join('\n')}\n}`;
    }
    if (exportTab === 'v3') {
      const lines = shades.map((s) => `        ${s.level}: '${s.hex}',`);
      return `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n        ${cleanToken}: {\n${lines.join('\n')}\n        },\n      },\n    },\n  },\n};`;
    }
    const lines = shades.map((s) => `  --${cleanToken}-${s.level}: ${s.hex};`);
    return `:root {\n${lines.join('\n')}\n}`;
  }, [exportTab, shades, cleanToken]);

  const currentMode = MODES.find((m) => m.id === mode) ?? MODES[0];

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Tailwind Shade Generator"
        subtitle="Generate perceptual 50–950 Tailwind scales in OKLCH with live UI preview and v3 / v4 CSS export"
        icon="Wind"
        meta={`${baseHex} · ${currentMode.label.toUpperCase()}`}
        actions={
          <button
            type="button"
            onClick={() => selectHex(randomHex())}
            className="wb-btn-ghost px-4 text-xs font-mono"
          >
            <Dices className="w-3.5 h-3.5" />
            Random
          </button>
        }
      />

      {/* Top Controls */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-4 relative">
          <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
            Base Colour
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              aria-label="Toggle colour picker"
              className="w-10 h-10 shrink-0 border-2 border-[var(--border-strong)] cursor-pointer"
              style={{ backgroundColor: baseHex }}
            />
            <input
              type="text"
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                const parsed = detectColourHex(e.target.value);
                if (parsed) setBaseHex(parsed);
              }}
              placeholder="#3B82F6"
              className="wb-input font-mono text-sm"
            />
          </div>
          {pickerOpen && (
            <div className="absolute top-20 left-0 z-30 p-3 bg-[var(--card)] border-2 border-[var(--border-strong)] shadow-2xl">
              <HexColorPicker color={baseHex} onChange={selectHex} />
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="wb-btn w-full mt-2 py-1 text-xs"
              >
                Done
              </button>
            </div>
          )}
        </div>

        <div className="md:col-span-3">
          <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
            Token Name
          </label>
          <input
            type="text"
            value={tokenName}
            onChange={(e) => setTokenName(e.target.value)}
            placeholder="primary"
            className="wb-input font-mono text-sm"
          />
        </div>

        <div className="md:col-span-5">
          <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
            Curve Mode — {currentMode.desc}
          </label>
          <div className="grid grid-cols-5 gap-1">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`py-2 px-1.5 font-mono text-[11px] font-semibold border truncate cursor-pointer transition-colors ${
                  mode === m.id
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 50-950 Interactive Strip */}
      <div className="p-4 border-b-2 border-[var(--border-strong)]">
        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-11 border-2 border-[var(--border-strong)] divide-x divide-[var(--border)]">
          {shades.map((s) => {
            const fg = contrastText(s.hex);
            return (
              <button
                key={s.level}
                type="button"
                onClick={() => copyText(s.hex, `strip-${s.level}`)}
                className="h-20 p-2 flex flex-col justify-between text-left cursor-pointer hover:opacity-95 transition-opacity"
                style={{ backgroundColor: s.hex, color: fg }}
              >
                <span className="font-mono text-xs font-bold tabular-nums">{s.level}</span>
                <span className="font-mono text-[10px] tabular-nums opacity-90">
                  {copiedKey === `strip-${s.level}` ? 'COPIED' : s.hex}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <WorkbenchSplit
        left={
          <div className="space-y-6">
            {/* Live UI Component Preview */}
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-3">
                Live UI Component Preview ({cleanToken}-50..950)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Light Surface Card */}
                <div
                  className="p-4 border-2 space-y-4"
                  style={{
                    backgroundColor: shadeMap[50],
                    borderColor: shadeMap[200],
                    color: shadeMap[950],
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
                      style={{
                        backgroundColor: shadeMap[100],
                        color: shadeMap[800],
                        border: `1px solid ${shadeMap[300]}`,
                      }}
                    >
                      Light Surface
                    </span>
                    <span className="font-mono text-xs font-semibold" style={{ color: shadeMap[700] }}>
                      50 / 100 / 900
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold" style={{ color: shadeMap[950] }}>
                      Deploy Token Scale
                    </h3>
                    <p className="text-xs mt-1 leading-relaxed" style={{ color: shadeMap[800] }}>
                      Readable hierarchy generated with balanced OKLCH chroma across surface and text steps.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="px-3 py-1.5 font-mono text-xs font-semibold cursor-default"
                      style={{
                        backgroundColor: shadeMap[600],
                        color: contrastText(shadeMap[600]),
                      }}
                    >
                      Primary (600)
                    </button>
                    <button
                      type="button"
                      className="px-3 py-1.5 font-mono text-xs font-semibold border cursor-default"
                      style={{
                        backgroundColor: shadeMap[100],
                        borderColor: shadeMap[300],
                        color: shadeMap[800],
                      }}
                    >
                      Secondary (100)
                    </button>
                  </div>
                </div>

                {/* Dark Surface Card */}
                <div
                  className="p-4 border-2 space-y-4"
                  style={{
                    backgroundColor: shadeMap[950],
                    borderColor: shadeMap[800],
                    color: shadeMap[50],
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
                      style={{
                        backgroundColor: shadeMap[900],
                        color: shadeMap[200],
                        border: `1px solid ${shadeMap[700]}`,
                      }}
                    >
                      Dark Surface
                    </span>
                    <span className="font-mono text-xs font-semibold" style={{ color: shadeMap[400] }}>
                      950 / 900 / 300
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold" style={{ color: shadeMap[50] }}>
                      Night Telemetry
                    </h3>
                    <p className="text-xs mt-1 leading-relaxed" style={{ color: shadeMap[200] }}>
                      Dark mode cards stay legible using 950 backgrounds, 800 hairlines, and 300 accents.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="px-3 py-1.5 font-mono text-xs font-semibold cursor-default"
                      style={{
                        backgroundColor: shadeMap[500],
                        color: contrastText(shadeMap[500]),
                      }}
                    >
                      Action (500)
                    </button>
                    <button
                      type="button"
                      className="px-3 py-1.5 font-mono text-xs font-semibold border cursor-default"
                      style={{
                        backgroundColor: 'transparent',
                        borderColor: shadeMap[600],
                        color: shadeMap[200],
                      }}
                    >
                      Ghost (600)
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Detailed Scale Table */}
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Scale Breakdown &amp; Contrast
              </div>
              <div className="divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--bg)]">
                {shades.map((s) => {
                  const vsWhite = contrastRatio(s.hex, '#FFFFFF');
                  const vsBlack = contrastRatio(s.hex, '#000000');
                  return (
                    <div
                      key={`row-${s.level}`}
                      className="px-3 py-2 flex items-center justify-between gap-3 text-xs font-mono"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 font-bold tabular-nums text-[var(--fg)]">
                          {s.level}
                        </span>
                        <span
                          className="w-6 h-6 shrink-0 border border-[var(--border-strong)]"
                          style={{ backgroundColor: s.hex }}
                        />
                        <span className="font-semibold tabular-nums text-[var(--fg)]">
                          {s.hex}
                        </span>
                        <span className="hidden sm:inline text-[11px] text-[var(--muted-fg)] tabular-nums">
                          oklch({s.oklch[0].toFixed(2)} {s.oklch[1].toFixed(3)} {s.oklch[2].toFixed(0)})
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="hidden md:inline text-[10px] text-[var(--muted-fg)] tabular-nums">
                          W:{vsWhite.toFixed(1)} · B:{vsBlack.toFixed(1)}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(s.hex, `tbl-${s.level}`)}
                          className="wb-btn py-1 px-2 text-[11px]"
                        >
                          {copiedKey === `tbl-${s.level}` ? (
                            <Check className="w-3 h-3 text-[var(--success)]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        }
        right={
          <WorkbenchSection
            title="Export Tailwind Scale"
            right={
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyText(exportCode, 'export-tw')}
                  className="wb-btn-primary py-1 px-2.5 text-xs"
                >
                  {copiedKey === 'export-tw' ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedKey === 'export-tw' ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      exportCode,
                      `${cleanToken}-shades.${exportTab === 'v3' ? 'js' : 'css'}`
                    )
                  }
                  className="wb-btn py-1 px-2.5 text-xs"
                >
                  <Download className="w-3 h-3" />
                </button>
              </div>
            }
          >
            <div className="space-y-3">
              <Segmented
                value={exportTab}
                onChange={setExportTab}
                options={[
                  { value: 'v4', label: 'Tailwind v4' },
                  { value: 'v3', label: 'Tailwind v3' },
                  { value: 'css', label: 'CSS Vars' },
                ]}
              />
              <pre className="p-3 bg-[var(--bg)] border border-[var(--border)] font-mono text-xs text-[var(--fg)] overflow-x-auto leading-relaxed">
                {exportCode}
              </pre>
            </div>
          </WorkbenchSection>
        }
      />
    </WorkbenchFrame>
  );
}
