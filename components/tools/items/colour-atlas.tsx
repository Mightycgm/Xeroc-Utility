'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { HexColorPicker } from 'react-colorful';
import {
  ArrowUpRight,
  Check,
  Copy,
  Dices,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import {
  contrastText,
  detectColourHex,
  evaluateWcag,
  generateHarmonyColours,
  generateTintsAndShades,
  getNearestColourName,
  hexToRgb,
  luminance,
  maxOklchChroma,
  randomHex,
  rgbToCmyk,
  rgbToHsl,
  rgbToHsv,
  rgbToOklch,
} from '@/lib/engines/colour';

const DEFAULT_HEX = '#E11D2E';

export default function ColourAtlasTool() {
  const router = useRouter();
  const consumeColour = useCarryStore((s) => s.consumeColour);
  const setCarryColour = useCarryStore((s) => s.setColour);

  const [hex, setHex] = useState<string>(DEFAULT_HEX);
  const [inputValue, setInputValue] = useState<string>(DEFAULT_HEX);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [varName, setVarName] = useState<string>('brand');

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const carried = consumeColour();
      if (carried) {
        const parsed = detectColourHex(carried);
        if (parsed) {
          setHex(parsed);
          setInputValue(parsed);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [consumeColour]);

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {}
  };

  const applyInput = (raw: string) => {
    setInputValue(raw);
    const parsed = detectColourHex(raw);
    if (parsed) {
      setHex(parsed);
    }
  };

  const selectHex = (nextHex: string) => {
    const upper = nextHex.toUpperCase();
    setHex(upper);
    setInputValue(upper);
  };

  const sendToTool = (href: string) => {
    setCarryColour(hex);
    router.push(href);
  };

  const data = useMemo(() => {
    const rgb = hexToRgb(hex) ?? [225, 29, 46];
    const hsl = rgbToHsl(...rgb);
    const hsv = rgbToHsv(...rgb);
    const cmyk = rgbToCmyk(...rgb);
    const oklch = rgbToOklch(...rgb);
    const lum = luminance(...rgb);
    const maxC = maxOklchChroma(oklch[0], oklch[2]);
    const chromaPct = maxC > 0 ? Math.round((oklch[1] / maxC) * 100) : 0;

    const formats = [
      { id: 'hex', label: 'HEX', value: hex },
      { id: 'rgb', label: 'RGB', value: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})` },
      { id: 'hsl', label: 'HSL', value: `hsl(${Math.round(hsl[0])}, ${Math.round(hsl[1])}%, ${Math.round(hsl[2])}%)` },
      { id: 'hsv', label: 'HSV', value: `hsv(${Math.round(hsv[0])}, ${Math.round(hsv[1])}%, ${Math.round(hsv[2])}%)` },
      { id: 'cmyk', label: 'CMYK', value: `cmyk(${cmyk[0]}%, ${cmyk[1]}%, ${cmyk[2]}%, ${cmyk[3]}%)` },
      { id: 'oklch', label: 'OKLCH', value: `oklch(${oklch[0].toFixed(3)} ${oklch[1].toFixed(3)} ${oklch[2].toFixed(1)})` },
    ];

    const { tints, shades } = generateTintsAndShades(hex, 10);
    const onWhite = evaluateWcag(hex, '#FFFFFF');
    const onBlack = evaluateWcag(hex, '#000000');

    const harmonies = [
      { label: 'Complementary', colors: generateHarmonyColours(hex, 'complementary') },
      { label: 'Analogous', colors: generateHarmonyColours(hex, 'analogous') },
      { label: 'Triadic', colors: generateHarmonyColours(hex, 'triadic') },
      { label: 'Split-Comp', colors: generateHarmonyColours(hex, 'split-complementary') },
      { label: 'Tetradic', colors: generateHarmonyColours(hex, 'tetradic') },
    ];

    const cleanVar = varName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '') || 'accent';
    const cssSnippet = `:root {\n  --color-${cleanVar}: ${hex};\n  --color-${cleanVar}-rgb: ${rgb[0]} ${rgb[1]} ${rgb[2]};\n  --color-${cleanVar}-oklch: oklch(${oklch[0].toFixed(3)} ${oklch[1].toFixed(3)} ${oklch[2].toFixed(1)});\n}`;

    return {
      name: getNearestColourName(hex),
      lum,
      chromaPct,
      formats,
      tints,
      shades,
      onWhite,
      onBlack,
      harmonies,
      cssSnippet,
      fgText: contrastText(hex),
    };
  }, [hex, varName]);

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Colour Atlas"
        subtitle="Full technical colour specimen: notations, 10-step tints & shades, harmonies, WCAG contrast, and CSS tokens"
        icon="SwatchBook"
        meta={hex}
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

      {/* Input & Quick Routing Toolbar */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[260px] max-w-md relative">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            aria-label="Toggle colour picker"
            className="w-10 h-10 shrink-0 border-2 border-[var(--border-strong)] cursor-pointer"
            style={{ backgroundColor: hex }}
          />
          <input
            type="text"
            value={inputValue}
            onChange={(e) => applyInput(e.target.value)}
            placeholder="Enter #HEX, rgb(...), hsl(...), oklch(...), or name"
            className="wb-input font-mono text-sm"
          />
          {pickerOpen && (
            <div className="absolute top-12 left-0 z-30 p-3 bg-[var(--card)] border-2 border-[var(--border-strong)] shadow-2xl">
              <HexColorPicker color={hex} onChange={selectHex} />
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

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mr-1">
            Open in
          </span>
          {[
            { label: 'Converter', href: '/tools/colour-converter' },
            { label: 'Contrast', href: '/tools/contrast-checker' },
            { label: 'Harmony', href: '/tools/harmony-genny' },
            { label: 'Tailwind', href: '/tools/tailwind-shades' },
          ].map((dest) => (
            <button
              key={dest.href}
              type="button"
              onClick={() => sendToTool(dest.href)}
              className="wb-btn py-1.5 px-2.5 text-xs"
            >
              {dest.label}
              <ArrowUpRight className="w-3 h-3 text-[var(--muted-fg)]" />
            </button>
          ))}
        </div>
      </div>

      <WorkbenchSplit
        left={
          <div className="space-y-6">
            {/* Hero Specimen Banner */}
            <div
              className="border-2 border-[var(--border-strong)] p-5 flex flex-col justify-between min-h-[150px]"
              style={{ backgroundColor: hex, color: data.fgText }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider opacity-80">
                    Nearest Specimen Name
                  </div>
                  <div className="font-mono text-2xl font-bold tracking-tight mt-0.5">
                    {data.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(hex, 'hero-hex')}
                  className="px-2.5 py-1.5 border font-mono text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{
                    borderColor: data.fgText,
                    backgroundColor: 'transparent',
                    color: data.fgText,
                  }}
                >
                  {copiedKey === 'hero-hex' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {hex}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono text-xs pt-4 opacity-90 tabular-nums">
                <span>Rel. Luminance: {data.lum.toFixed(4)}</span>
                <span>sRGB Gamut Chroma: {data.chromaPct}%</span>
              </div>
            </div>

            {/* Notations Grid */}
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2.5">
                Color Space Conversions
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.formats.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => copyText(f.value, `fmt-${f.id}`)}
                    className="flex items-center justify-between gap-2 p-2.5 border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] text-left cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                        {f.label}
                      </div>
                      <div className="font-mono text-xs text-[var(--fg)] truncate tabular-nums mt-0.5">
                        {f.value}
                      </div>
                    </div>
                    <span className="text-[var(--muted-fg)] shrink-0">
                      {copiedKey === `fmt-${f.id}` ? (
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Tints & Shades 10-Step Scale */}
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                    Tints (10-Step toward White)
                  </span>
                  <span className="font-mono text-[10px] text-[var(--muted-fg)]">
                    Click swatch to copy
                  </span>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 border border-[var(--border-strong)] divide-x divide-[var(--border)]">
                  {data.tints.map((c, idx) => (
                    <button
                      key={`tint-${idx}`}
                      type="button"
                      onClick={() => copyText(c, `tint-${idx}`)}
                      title={`Copy ${c}`}
                      className="h-14 flex flex-col items-center justify-end p-1 cursor-pointer hover:opacity-90 transition-opacity"
                      style={{ backgroundColor: c, color: contrastText(c) }}
                    >
                      <span className="font-mono text-[9px] tabular-nums leading-none">
                        {copiedKey === `tint-${idx}` ? 'OK' : c.slice(1, 5)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                    Shades (10-Step toward Black)
                  </span>
                  <span className="font-mono text-[10px] text-[var(--muted-fg)]">
                    Click swatch to copy
                  </span>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 border border-[var(--border-strong)] divide-x divide-[var(--border)]">
                  {data.shades.map((c, idx) => (
                    <button
                      key={`shade-${idx}`}
                      type="button"
                      onClick={() => copyText(c, `shade-${idx}`)}
                      title={`Copy ${c}`}
                      className="h-14 flex flex-col items-center justify-end p-1 cursor-pointer hover:opacity-90 transition-opacity"
                      style={{ backgroundColor: c, color: contrastText(c) }}
                    >
                      <span className="font-mono text-[9px] tabular-nums leading-none">
                        {copiedKey === `shade-${idx}` ? 'OK' : c.slice(1, 5)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        }
        right={
          <>
            {/* WCAG Contrast on White & Black */}
            <WorkbenchSection title="WCAG 2.1 Legibility">
              <div className="space-y-3">
                {[
                  { id: 'white', label: 'On Pure White (#FFFFFF)', bg: '#FFFFFF', report: data.onWhite },
                  { id: 'black', label: 'On Pure Black (#000000)', bg: '#000000', report: data.onBlack },
                ].map((item) => (
                  <div key={item.id} className="border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-mono text-xs text-[var(--muted-fg)]">{item.label}</span>
                      <span className="font-mono text-sm font-bold tabular-nums text-[var(--fg)]">
                        {item.report.ratio.toFixed(2)}:1
                      </span>
                    </div>
                    <div
                      className="px-3 py-2 border border-[var(--border)] font-semibold text-sm mb-2.5"
                      style={{ backgroundColor: item.bg, color: hex }}
                    >
                      Sample UI text at 14px &amp; 18px Bold
                    </div>
                    <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                      {[
                        { name: 'AA Normal', pass: item.report.aaNormal },
                        { name: 'AA Large', pass: item.report.aaLarge },
                        { name: 'AAA Normal', pass: item.report.aaaNormal },
                      ].map((badge) => (
                        <span
                          key={badge.name}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 border ${
                            badge.pass
                              ? 'border-[var(--success)] text-[var(--success)]'
                              : 'border-[var(--border)] text-[var(--muted-fg)]'
                          }`}
                        >
                          {badge.pass ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : (
                            <ShieldAlert className="w-3 h-3" />
                          )}
                          {badge.name}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </WorkbenchSection>

            {/* Harmonies */}
            <WorkbenchSection title="Colour Harmonies">
              <div className="space-y-3">
                {data.harmonies.map((h) => (
                  <div key={h.label} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-[var(--fg)]">{h.label}</span>
                      <span className="font-mono text-[10px] text-[var(--muted-fg)] tabular-nums">
                        {h.colors.join(' · ')}
                      </span>
                    </div>
                    <div className="grid grid-flow-col auto-cols-fr h-8 border border-[var(--border-strong)] divide-x divide-[var(--border)]">
                      {h.colors.map((c, idx) => (
                        <button
                          key={`${h.label}-${idx}`}
                          type="button"
                          onClick={() => copyText(c, `harm-${h.label}-${idx}`)}
                          title={`Copy ${c}`}
                          className="cursor-pointer flex items-center justify-center font-mono text-[10px]"
                          style={{ backgroundColor: c, color: contrastText(c) }}
                        >
                          {copiedKey === `harm-${h.label}-${idx}` ? 'Copied' : c}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </WorkbenchSection>

            {/* CSS Variables Snippet */}
            <WorkbenchSection
              title="CSS Custom Properties"
              right={
                <button
                  type="button"
                  onClick={() => copyText(data.cssSnippet, 'css-snippet')}
                  className="wb-btn py-1 px-2.5 text-xs"
                >
                  {copiedKey === 'css-snippet' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'css-snippet' ? 'Copied' : 'Copy CSS'}
                </button>
              }
            >
              <div className="mb-2 flex items-center gap-2">
                <label className="font-mono text-[11px] text-[var(--muted-fg)] shrink-0">
                  Token name
                </label>
                <input
                  type="text"
                  value={varName}
                  onChange={(e) => setVarName(e.target.value)}
                  placeholder="brand"
                  className="wb-input py-1 px-2 text-xs font-mono"
                />
              </div>
              <pre className="p-3 bg-[var(--bg)] border border-[var(--border)] font-mono text-xs text-[var(--fg)] overflow-x-auto leading-relaxed">
                {data.cssSnippet}
              </pre>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
