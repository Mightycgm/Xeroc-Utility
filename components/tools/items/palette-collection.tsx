'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Check, Code2, Copy, Search, X } from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import {
  contrastText,
  CURATED_PALETTES,
  CURATED_TAGS,
  detectColourHex,
  hexToRgb,
  type CuratedPalette,
  type CuratedTag,
} from '@/lib/engines/colour';

function paletteDistance(palette: CuratedPalette, targetRgb: [number, number, number]): number {
  let minD = Infinity;
  for (const hex of palette.colors) {
    const rgb = hexToRgb(hex);
    if (!rgb) continue;
    const dr = rgb[0] - targetRgb[0];
    const dg = rgb[1] - targetRgb[1];
    const db = rgb[2] - targetRgb[2];
    const d = dr * dr + dg * dg + db * db;
    if (d < minD) minD = d;
  }
  return minD;
}

export default function PaletteCollectionTool() {
  const router = useRouter();
  const consumeColour = useCarryStore((s) => s.consumeColour);
  const setCarryColour = useCarryStore((s) => s.setColour);

  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<'All' | CuratedTag>('All');
  const [matchHex, setMatchHex] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const carried = consumeColour();
      if (carried) {
        const parsed = detectColourHex(carried);
        if (parsed) setMatchHex(parsed);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [consumeColour]);

  const filteredPalettes = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = CURATED_PALETTES.filter((p) => {
      if (selectedTag !== 'All' && p.tag !== selectedTag) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tag.toLowerCase().includes(q) ||
        p.colors.some((c) => c.toLowerCase().includes(q))
      );
    });

    if (matchHex) {
      const targetRgb = hexToRgb(matchHex);
      if (targetRgb) {
        list = [...list].sort(
          (a, b) => paletteDistance(a, targetRgb) - paletteDistance(b, targetRgb)
        );
      }
    }
    return list;
  }, [query, selectedTag, matchHex]);

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {}
  };

  const toCssVars = (palette: CuratedPalette) => {
    const lines = palette.colors.map(
      (hex, idx) => `  --${palette.id}-${idx + 1}: ${hex};`
    );
    return `:root {\n${lines.join('\n')}\n}`;
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Palette Collection"
        subtitle="Curated design palettes with instant hex copy and CSS custom property export"
        icon="Library"
        meta={`${filteredPalettes.length} / ${CURATED_PALETTES.length} PALETTES`}
      />

      {/* Search & Tag Filter Bar */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[var(--muted-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search palettes by name, mood, or #HEX..."
              className="wb-input pl-9 font-mono text-xs"
            />
          </div>

          {matchHex && (
            <div className="flex items-center gap-2 px-3 py-1.5 border border-[var(--border-strong)] bg-[var(--card)] font-mono text-xs">
              <span
                className="w-3.5 h-3.5 border border-[var(--border-strong)]"
                style={{ backgroundColor: matchHex }}
              />
              <span>Sorted by match to {matchHex}</span>
              <button
                type="button"
                onClick={() => setMatchHex(null)}
                className="text-[var(--muted-fg)] hover:text-[var(--fg)] cursor-pointer"
                aria-label="Clear colour match sort"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['All', ...CURATED_TAGS] as const).map((tag) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag)}
                className={`px-3 py-1.5 font-mono text-xs font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      </div>

      {/* Palettes Grid */}
      <div className="p-4 md:p-5">
        {filteredPalettes.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-[var(--border-strong)] font-mono text-xs text-[var(--muted-fg)]">
            No palettes match &ldquo;{query}&rdquo;. Try another keyword or tag.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredPalettes.map((palette) => {
              const cssCode = toCssVars(palette);
              const showCss = inspectedId === palette.id;
              return (
                <div
                  key={palette.id}
                  className="border-2 border-[var(--border-strong)] bg-[var(--bg)] flex flex-col"
                >
                  {/* Interactive 5-Swatch Bar */}
                  <div className="grid grid-cols-5 h-24 border-b border-[var(--border-strong)] divide-x divide-[var(--border-strong)]">
                    {palette.colors.map((hex, idx) => {
                      const key = `${palette.id}-${idx}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => copyText(hex, key)}
                          title={`Copy ${hex}`}
                          className="group relative flex flex-col items-center justify-end p-1.5 cursor-pointer transition-opacity hover:opacity-95"
                          style={{ backgroundColor: hex, color: contrastText(hex) }}
                        >
                          <span className="font-mono text-[10px] font-semibold tabular-nums opacity-85 group-hover:opacity-100">
                            {copiedKey === key ? 'COPIED' : hex}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Card Body */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-mono text-sm font-bold text-[var(--fg)] truncate">
                          {palette.name}
                        </h3>
                        <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border border-[var(--border)] text-[var(--muted-fg)] shrink-0">
                          {palette.tag}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--muted-fg)] mt-1">{palette.description}</p>
                    </div>

                    {showCss && (
                      <pre className="p-2.5 bg-[var(--card)] border border-[var(--border)] font-mono text-[11px] text-[var(--fg)] overflow-x-auto leading-relaxed">
                        {cssCode}
                      </pre>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(cssCode, `css-${palette.id}`)}
                          className="wb-btn py-1 px-2.5 text-xs"
                        >
                          {copiedKey === `css-${palette.id}` ? (
                            <Check className="w-3 h-3 text-[var(--success)]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedKey === `css-${palette.id}` ? 'Copied CSS' : 'CSS Vars'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectedId(showCss ? null : palette.id)}
                          title="Toggle CSS preview"
                          className="wb-btn py-1 px-2 text-xs"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setCarryColour(palette.colors[3] ?? palette.colors[0]);
                          router.push('/tools/colour-atlas');
                        }}
                        className="wb-btn-ghost py-1 px-2 text-xs font-mono"
                      >
                        Atlas
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </WorkbenchFrame>
  );
}
