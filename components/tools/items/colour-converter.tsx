'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { HexColorPicker } from 'react-colorful';
import { ArrowUpRight, Check, Copy, Dices } from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import {
  clamp,
  cmykToRgb,
  contrastText,
  detectColourHex,
  getNearestColourName,
  hexToRgb,
  hslToRgb,
  hsvToRgb,
  normaliseHex,
  oklchToHex,
  randomHex,
  rgbToCmyk,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
  rgbToOklch,
} from '@/lib/engines/colour';

const DEFAULT_HEX = '#3B82F6';

export default function ColourConverterTool() {
  const router = useRouter();
  const consumeColour = useCarryStore((s) => s.consumeColour);
  const setCarryColour = useCarryStore((s) => s.setColour);

  const [hex, setHex] = useState<string>(DEFAULT_HEX);
  const [hexDraft, setHexDraft] = useState<string>(DEFAULT_HEX);
  const [pasteDraft, setPasteDraft] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const carried = consumeColour();
      if (carried) {
        const parsed = detectColourHex(carried);
        if (parsed) {
          setHex(parsed);
          setHexDraft(parsed);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [consumeColour]);

  const rgb = hexToRgb(hex) ?? [59, 130, 246];
  const hsl = rgbToHsl(...rgb);
  const hsv = rgbToHsv(...rgb);
  const cmyk = rgbToCmyk(...rgb);
  const oklch = rgbToOklch(...rgb);

  const updateFromHex = (next: string) => {
    const upper = next.toUpperCase();
    setHex(upper);
    setHexDraft(upper);
  };

  const handleHexInput = (val: string) => {
    setHexDraft(val);
    const norm = normaliseHex(val);
    if (norm) setHex(norm);
  };

  const handlePasteAny = (val: string) => {
    setPasteDraft(val);
    const parsed = detectColourHex(val);
    if (parsed) {
      updateFromHex(parsed);
    }
  };

  const updateRgb = (idx: 0 | 1 | 2, val: number) => {
    const next: [number, number, number] = [...rgb];
    next[idx] = clamp(Number.isFinite(val) ? val : 0, 0, 255);
    updateFromHex(rgbToHex(...next));
  };

  const updateHsl = (idx: 0 | 1 | 2, val: number) => {
    const next: [number, number, number] = [...hsl];
    const max = idx === 0 ? 360 : 100;
    next[idx] = clamp(Number.isFinite(val) ? val : 0, 0, max);
    updateFromHex(rgbToHex(...hslToRgb(...next)));
  };

  const updateHsv = (idx: 0 | 1 | 2, val: number) => {
    const next: [number, number, number] = [...hsv];
    const max = idx === 0 ? 360 : 100;
    next[idx] = clamp(Number.isFinite(val) ? val : 0, 0, max);
    updateFromHex(rgbToHex(...hsvToRgb(...next)));
  };

  const updateCmyk = (idx: 0 | 1 | 2 | 3, val: number) => {
    const next: [number, number, number, number] = [...cmyk];
    next[idx] = clamp(Number.isFinite(val) ? val : 0, 0, 100);
    updateFromHex(rgbToHex(...cmykToRgb(...next)));
  };

  const updateOklch = (idx: 0 | 1 | 2, val: number) => {
    const next: [number, number, number] = [...oklch];
    const max = idx === 0 ? 1 : idx === 1 ? 0.4 : 360;
    next[idx] = clamp(Number.isFinite(val) ? val : 0, 0, max);
    updateFromHex(oklchToHex(...next));
  };

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {}
  };

  const formattedStrings = [
    { id: 'hex', label: 'HEX', value: hex },
    { id: 'rgb', label: 'RGB', value: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})` },
    { id: 'hsl', label: 'HSL', value: `hsl(${Math.round(hsl[0])}, ${Math.round(hsl[1])}%, ${Math.round(hsl[2])}%)` },
    { id: 'hsv', label: 'HSV', value: `hsv(${Math.round(hsv[0])}, ${Math.round(hsv[1])}%, ${Math.round(hsv[2])}%)` },
    { id: 'cmyk', label: 'CMYK', value: `cmyk(${cmyk[0]}%, ${cmyk[1]}%, ${cmyk[2]}%, ${cmyk[3]}%)` },
    { id: 'oklch', label: 'OKLCH', value: `oklch(${oklch[0].toFixed(3)} ${oklch[1].toFixed(3)} ${oklch[2].toFixed(1)})` },
  ];

  const allSummary = formattedStrings.map((s) => `${s.label}: ${s.value}`).join('\n');

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Colour Converter"
        subtitle="Interactive picker with live two-way editing across HEX, RGB, HSL, HSV, CMYK & OKLCH"
        icon="Pipette"
        meta={hex}
        actions={
          <button
            type="button"
            onClick={() => updateFromHex(randomHex())}
            className="wb-btn-ghost px-4 text-xs font-mono"
          >
            <Dices className="w-3.5 h-3.5" />
            Random
          </button>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            {/* Picker + Preview Swatch */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-7 border-2 border-[var(--border-strong)] bg-[var(--bg)] p-3 flex flex-col items-center justify-center">
                <HexColorPicker
                  color={hex}
                  onChange={updateFromHex}
                  style={{ width: '100%', height: '220px' }}
                />
              </div>

              <div className="sm:col-span-5 flex flex-col justify-between gap-3">
                <div
                  className="flex-1 min-h-[120px] border-2 border-[var(--border-strong)] p-4 flex flex-col justify-between"
                  style={{ backgroundColor: hex, color: contrastText(hex) }}
                >
                  <div className="font-mono text-[10px] uppercase tracking-wider opacity-80">
                    Active Swatch
                  </div>
                  <div>
                    <div className="font-mono text-xl font-bold tabular-nums">{hex}</div>
                    <div className="font-mono text-xs opacity-85 mt-0.5">
                      {getNearestColourName(hex)}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1">
                    Quick Parse Any Format
                  </label>
                  <input
                    type="text"
                    value={pasteDraft}
                    onChange={(e) => handlePasteAny(e.target.value)}
                    placeholder="Paste oklch(...), rgb(...), hsl(...)"
                    className="wb-input font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Live Editable Channel Inputs */}
            <div className="space-y-3">
              {/* HEX */}
              <div className="p-3 border border-[var(--border)] bg-[var(--bg)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-semibold text-[var(--fg)]">HEX</span>
                  <button
                    type="button"
                    onClick={() => copyText(hex, 'copy-hex')}
                    className="wb-btn py-1 px-2 text-[11px]"
                  >
                    {copiedKey === 'copy-hex' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
                <input
                  type="text"
                  value={hexDraft}
                  onChange={(e) => handleHexInput(e.target.value)}
                  className="wb-input font-mono text-sm uppercase"
                />
              </div>

              {/* RGB */}
              <div className="p-3 border border-[var(--border)] bg-[var(--bg)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-semibold text-[var(--fg)]">RGB (0–255)</span>
                  <button
                    type="button"
                    onClick={() => copyText(formattedStrings[1].value, 'copy-rgb')}
                    className="wb-btn py-1 px-2 text-[11px]"
                  >
                    {copiedKey === 'copy-rgb' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {formattedStrings[1].value}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['R', 'G', 'B'] as const).map((ch, idx) => (
                    <label key={ch} className="block">
                      <span className="font-mono text-[10px] text-[var(--muted-fg)]">{ch}</span>
                      <input
                        type="number"
                        min={0}
                        max={255}
                        value={rgb[idx]}
                        onChange={(e) => updateRgb(idx as 0 | 1 | 2, Number(e.target.value))}
                        className="wb-input font-mono text-xs tabular-nums mt-0.5"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* HSL & HSV */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 border border-[var(--border)] bg-[var(--bg)]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-xs font-semibold text-[var(--fg)]">HSL</span>
                    <button
                      type="button"
                      onClick={() => copyText(formattedStrings[2].value, 'copy-hsl')}
                      className="wb-btn py-1 px-2 text-[11px]"
                    >
                      {copiedKey === 'copy-hsl' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { lbl: 'H', max: 360, val: Math.round(hsl[0]) },
                      { lbl: 'S%', max: 100, val: Math.round(hsl[1]) },
                      { lbl: 'L%', max: 100, val: Math.round(hsl[2]) },
                    ].map((f, idx) => (
                      <label key={f.lbl}>
                        <span className="font-mono text-[10px] text-[var(--muted-fg)]">{f.lbl}</span>
                        <input
                          type="number"
                          min={0}
                          max={f.max}
                          value={f.val}
                          onChange={(e) => updateHsl(idx as 0 | 1 | 2, Number(e.target.value))}
                          className="wb-input font-mono text-xs tabular-nums mt-0.5 px-2"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="p-3 border border-[var(--border)] bg-[var(--bg)]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-xs font-semibold text-[var(--fg)]">HSV</span>
                    <button
                      type="button"
                      onClick={() => copyText(formattedStrings[3].value, 'copy-hsv')}
                      className="wb-btn py-1 px-2 text-[11px]"
                    >
                      {copiedKey === 'copy-hsv' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { lbl: 'H', max: 360, val: Math.round(hsv[0]) },
                      { lbl: 'S%', max: 100, val: Math.round(hsv[1]) },
                      { lbl: 'V%', max: 100, val: Math.round(hsv[2]) },
                    ].map((f, idx) => (
                      <label key={f.lbl}>
                        <span className="font-mono text-[10px] text-[var(--muted-fg)]">{f.lbl}</span>
                        <input
                          type="number"
                          min={0}
                          max={f.max}
                          value={f.val}
                          onChange={(e) => updateHsv(idx as 0 | 1 | 2, Number(e.target.value))}
                          className="wb-input font-mono text-xs tabular-nums mt-0.5 px-2"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* CMYK */}
              <div className="p-3 border border-[var(--border)] bg-[var(--bg)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-semibold text-[var(--fg)]">CMYK (%)</span>
                  <button
                    type="button"
                    onClick={() => copyText(formattedStrings[4].value, 'copy-cmyk')}
                    className="wb-btn py-1 px-2 text-[11px]"
                  >
                    {copiedKey === 'copy-cmyk' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['C', 'M', 'Y', 'K'] as const).map((ch, idx) => (
                    <label key={ch}>
                      <span className="font-mono text-[10px] text-[var(--muted-fg)]">{ch}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={cmyk[idx]}
                        onChange={(e) => updateCmyk(idx as 0 | 1 | 2 | 3, Number(e.target.value))}
                        className="wb-input font-mono text-xs tabular-nums mt-0.5"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* OKLCH */}
              <div className="p-3 border border-[var(--border)] bg-[var(--bg)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-semibold text-[var(--fg)]">OKLCH (Perceptual)</span>
                  <button
                    type="button"
                    onClick={() => copyText(formattedStrings[5].value, 'copy-oklch')}
                    className="wb-btn py-1 px-2 text-[11px]"
                  >
                    {copiedKey === 'copy-oklch' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { lbl: 'L (0–1)', step: 0.01, max: 1, val: Number(oklch[0].toFixed(3)) },
                    { lbl: 'C (0–0.4)', step: 0.005, max: 0.4, val: Number(oklch[1].toFixed(3)) },
                    { lbl: 'H (0–360)', step: 1, max: 360, val: Number(oklch[2].toFixed(1)) },
                  ].map((f, idx) => (
                    <label key={f.lbl}>
                      <span className="font-mono text-[10px] text-[var(--muted-fg)]">{f.lbl}</span>
                      <input
                        type="number"
                        min={0}
                        max={f.max}
                        step={f.step}
                        value={f.val}
                        onChange={(e) => updateOklch(idx as 0 | 1 | 2, Number(e.target.value))}
                        className="wb-input font-mono text-xs tabular-nums mt-0.5"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection
              title="One-Click Format Strings"
              right={
                <button
                  type="button"
                  onClick={() => copyText(allSummary, 'copy-all')}
                  className="wb-btn py-1 px-2.5 text-xs"
                >
                  {copiedKey === 'copy-all' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'copy-all' ? 'Copied' : 'Copy All'}
                </button>
              }
            >
              <div className="divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--bg)]">
                {formattedStrings.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => copyText(row.value, `row-${row.id}`)}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-[var(--muted)] cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)] block">
                        {row.label}
                      </span>
                      <span className="font-mono text-xs text-[var(--fg)] tabular-nums truncate block">
                        {row.value}
                      </span>
                    </div>
                    {copiedKey === `row-${row.id}` ? (
                      <Check className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[var(--muted-fg)] shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Send Colour to Workbench">
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Colour Atlas', href: '/tools/colour-atlas' },
                  { label: 'Contrast Checker', href: '/tools/contrast-checker' },
                  { label: 'Harmony Generator', href: '/tools/harmony-genny' },
                  { label: 'Tailwind Shades', href: '/tools/tailwind-shades' },
                  { label: 'Gradient Genny', href: '/tools/gradient-genny' },
                  { label: 'Palette Genny', href: '/tools/palette-genny' },
                ].map((tool) => (
                  <button
                    key={tool.href}
                    type="button"
                    onClick={() => {
                      setCarryColour(hex);
                      router.push(tool.href);
                    }}
                    className="wb-btn justify-between text-xs py-2 px-3"
                  >
                    <span className="truncate">{tool.label}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[var(--muted-fg)] shrink-0" />
                  </button>
                ))}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
