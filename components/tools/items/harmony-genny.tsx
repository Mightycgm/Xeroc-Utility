'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { HexColorPicker } from 'react-colorful';
import { ArrowUpRight, Check, Copy, Dices } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import {
  contrastText,
  detectColourHex,
  generateHarmonyColours,
  getNearestColourName,
  HARMONY_SCHEMES,
  hexToRgb,
  randomHex,
  rgbToHsl,
  rgbToOklch,
  type HarmonyType,
} from '@/lib/engines/colour';

const DEFAULT_HEX = '#2563EB';

export default function HarmonyGennyTool() {
  const router = useRouter();
  const consumeColour = useCarryStore((s) => s.consumeColour);
  const setCarryColour = useCarryStore((s) => s.setColour);

  const [baseHex, setBaseHex] = useState<string>(DEFAULT_HEX);
  const [inputVal, setInputVal] = useState<string>(DEFAULT_HEX);
  const [scheme, setScheme] = useState<HarmonyType>('triadic');
  const [exportFormat, setExportFormat] = useState<'css' | 'tailwind' | 'json'>('css');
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

  const copyText = async (val: string, key: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {}
  };

  const schemeInfo = useMemo(
    () => HARMONY_SCHEMES.find((s) => s.id === scheme) ?? HARMONY_SCHEMES[0],
    [scheme]
  );

  const harmonyColours = useMemo(() => {
    const list = generateHarmonyColours(baseHex, scheme);
    return list.map((hex, index) => {
      const rgb = hexToRgb(hex) ?? [0, 0, 0];
      const hsl = rgbToHsl(...rgb);
      const oklch = rgbToOklch(...rgb);
      return {
        index,
        hex,
        name: getNearestColourName(hex),
        hue: Math.round(hsl[0]),
        rgbText: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`,
        hslText: `hsl(${Math.round(hsl[0])}, ${Math.round(hsl[1])}%, ${Math.round(hsl[2])}%)`,
        oklchText: `oklch(${oklch[0].toFixed(3)} ${oklch[1].toFixed(3)} ${oklch[2].toFixed(1)})`,
        textContrast: contrastText(hex),
      };
    });
  }, [baseHex, scheme]);

  const exportSnippet = useMemo(() => {
    if (exportFormat === 'css') {
      const lines = harmonyColours.map((c, i) => `  --harmony-${i + 1}: ${c.hex};`);
      return `:root {\n${lines.join('\n')}\n}`;
    }
    if (exportFormat === 'tailwind') {
      const lines = harmonyColours.map((c, i) => `  'harmony-${i + 1}': '${c.hex}',`);
      return `colors: {\n${lines.join('\n')}\n}`;
    }
    return JSON.stringify(
      harmonyColours.map((c) => ({ hex: c.hex, name: c.name, oklch: c.oklchText })),
      null,
      2
    );
  }, [exportFormat, harmonyColours]);

  // SVG Colour Wheel points
  const wheelPoints = useMemo(() => {
    const cx = 90;
    const cy = 90;
    const r = 64;
    return harmonyColours.map((c) => {
      const rad = ((c.hue - 90) * Math.PI) / 180;
      return {
        hex: c.hex,
        x: cx + r * Math.cos(rad),
        y: cy + r * Math.sin(rad),
      };
    });
  }, [harmonyColours]);

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Harmony Generator"
        subtitle="Generate Complementary, Analogous, Triadic, Split-Complementary, Tetradic & Monochromatic colour schemes"
        icon="Aperture"
        meta={`${schemeInfo.label.toUpperCase()} · ${harmonyColours.length} SWATCHES`}
        actions={
          <button
            type="button"
            onClick={() => selectHex(randomHex())}
            className="wb-btn-ghost px-4 text-xs font-mono"
          >
            <Dices className="w-3.5 h-3.5" />
            Random Base
          </button>
        }
      />

      {/* Scheme Selector Bar */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-1.5">
          {HARMONY_SCHEMES.map((item) => {
            const active = item.id === scheme;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setScheme(item.id)}
                className={`px-3 py-2 font-mono text-xs font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <p className="font-mono text-xs text-[var(--muted-fg)]">{schemeInfo.description}</p>
      </div>

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            {/* Large Swatch Strip */}
            <div className="grid grid-flow-col auto-cols-fr border-2 border-[var(--border-strong)] divide-x divide-[var(--border-strong)] min-h-[170px]">
              {harmonyColours.map((item) => (
                <button
                  key={`strip-${item.index}`}
                  type="button"
                  onClick={() => copyText(item.hex, `strip-${item.index}`)}
                  className="p-3 flex flex-col justify-between text-left cursor-pointer hover:opacity-95 transition-opacity"
                  style={{ backgroundColor: item.hex, color: item.textContrast }}
                >
                  <span className="font-mono text-[10px] uppercase tracking-wider opacity-80">
                    {item.index === 0 ? 'Base' : `H${item.index + 1}`}
                  </span>
                  <div>
                    <div className="font-mono text-sm font-bold tabular-nums">
                      {copiedKey === `strip-${item.index}` ? 'COPIED' : item.hex}
                    </div>
                    <div className="font-mono text-[10px] opacity-85 truncate mt-0.5">
                      {item.name}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {/* Detailed Swatch Breakdown */}
            <div className="divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--bg)]">
              {harmonyColours.map((item) => (
                <div
                  key={`row-${item.index}`}
                  className="p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 shrink-0 border border-[var(--border-strong)]"
                      style={{ backgroundColor: item.hex }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums">
                          {item.hex}
                        </span>
                        <span className="font-mono text-xs text-[var(--muted-fg)]">
                          {item.name}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums mt-0.5 truncate">
                        {item.hslText} · {item.oklchText}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyText(item.hex, `hex-${item.index}`)}
                      className="wb-btn py-1 px-2.5 text-xs"
                    >
                      {copiedKey === `hex-${item.index}` ? (
                        <Check className="w-3 h-3 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCarryColour(item.hex);
                        router.push('/tools/colour-atlas');
                      }}
                      title="Inspect in Colour Atlas"
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Base Colour & Hue Geometry">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="space-y-2">
                  <HexColorPicker
                    color={baseHex}
                    onChange={selectHex}
                    style={{ width: '100%', height: '165px' }}
                  />
                  <input
                    type="text"
                    value={inputVal}
                    onChange={(e) => {
                      setInputVal(e.target.value);
                      const parsed = detectColourHex(e.target.value);
                      if (parsed) setBaseHex(parsed);
                    }}
                    placeholder="#2563EB"
                    className="wb-input font-mono text-xs uppercase"
                  />
                </div>

                {/* Colour Wheel Geometry Diagram */}
                <div className="flex flex-col items-center justify-center p-3 border border-[var(--border)] bg-[var(--bg)]">
                  <svg width="180" height="180" viewBox="0 0 180 180" aria-label="Harmony angle diagram">
                    <defs>
                      <linearGradient id="ring" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="var(--border-strong)" />
                        <stop offset="100%" stopColor="var(--border)" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="90"
                      cy="90"
                      r="64"
                      fill="none"
                      stroke="url(#ring)"
                      strokeWidth="12"
                    />
                    <circle cx="90" cy="90" r="3" fill="var(--muted-fg)" />
                    {wheelPoints.map((pt, i) => (
                      <line
                        key={`line-${i}`}
                        x1="90"
                        y1="90"
                        x2={pt.x}
                        y2={pt.y}
                        stroke="var(--border-strong)"
                        strokeWidth="1.5"
                      />
                    ))}
                    {wheelPoints.length > 1 && (
                      <polygon
                        points={wheelPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="none"
                        stroke="var(--muted-fg)"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                    )}
                    {wheelPoints.map((pt, i) => (
                      <circle
                        key={`dot-${i}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={i === 0 ? 10 : 8}
                        fill={pt.hex}
                        stroke="var(--fg)"
                        strokeWidth={i === 0 ? 2 : 1.5}
                      />
                    ))}
                  </svg>
                  <span className="font-mono text-[10px] text-[var(--muted-fg)] mt-1">
                    Hue Wheel Geometry ({harmonyColours[0]?.hue ?? 0} deg base)
                  </span>
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Export Harmony"
              right={
                <button
                  type="button"
                  onClick={() => copyText(exportSnippet, 'export-all')}
                  className="wb-btn-primary py-1 px-2.5 text-xs"
                >
                  {copiedKey === 'export-all' ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedKey === 'export-all' ? 'Copied' : 'Copy Code'}
                </button>
              }
            >
              <div className="space-y-3">
                <Segmented
                  value={exportFormat}
                  onChange={setExportFormat}
                  options={[
                    { value: 'css', label: 'CSS Vars' },
                    { value: 'tailwind', label: 'Tailwind' },
                    { value: 'json', label: 'JSON' },
                  ]}
                />
                <pre className="p-3 bg-[var(--bg)] border border-[var(--border)] font-mono text-xs text-[var(--fg)] overflow-x-auto leading-relaxed">
                  {exportSnippet}
                </pre>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
