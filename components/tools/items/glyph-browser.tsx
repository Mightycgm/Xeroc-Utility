'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Search, X } from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  formatCodepoint,
  formatCssEscape,
  formatHtmlEntity,
  formatJsEscape,
  GLYPH_CATALOG,
  GLYPH_CATEGORIES,
  type GlyphCategory,
  type GlyphEntry,
} from '@/lib/engines/text';

type FilterCategory = 'All' | GlyphCategory;

export default function GlyphBrowserTool() {
  const [category, setCategory] = useState<FilterCategory>('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<GlyphEntry>(GLYPH_CATALOG[2]);
  const [copiedField, setCopiedField] = useState<string>('');

  const filteredGlyphs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLYPH_CATALOG.filter((entry) => {
      if (category !== 'All' && entry.category !== category) return false;
      if (!q) return true;
      const cp = formatCodepoint(entry.char).toLowerCase();
      const entity = formatHtmlEntity(entry).toLowerCase();
      return (
        entry.char.toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        cp.includes(q) ||
        entity.includes(q)
      );
    });
  }, [category, query]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: GLYPH_CATALOG.length };
    for (const c of GLYPH_CATEGORIES) map[c] = 0;
    for (const g of GLYPH_CATALOG) map[g.category] = (map[g.category] || 0) + 1;
    return map;
  }, []);

  const copyValue = async (val: string, fieldKey: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedField(fieldKey);
    setTimeout(() => setCopiedField(''), 1300);
  };

  const handleTileClick = (entry: GlyphEntry) => {
    setSelected(entry);
    copyValue(entry.char, 'tile');
  };

  const selectedCodepoint = formatCodepoint(selected.char);
  const selectedHtml = formatHtmlEntity(selected);
  const selectedCss = formatCssEscape(selected.char);
  const selectedJs = formatJsEscape(selected.char);

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Glyph Browser"
        subtitle="Search & copy typographic symbols, arrows, math, currency & box-drawing characters"
        icon="Type"
        meta={`${filteredGlyphs.length} / ${GLYPH_CATALOG.length} glyphs`}
      />

      {/* Search & Category Bar */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--muted-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            className="wb-input pl-9 pr-9 font-mono text-xs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, symbol, U+2192, or HTML entity (&rarr;)..."
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-fg)] hover:text-[var(--fg)] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['All', ...GLYPH_CATEGORIES] as FilterCategory[]).map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 font-mono text-[11px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
                }`}
              >
                {cat} ({categoryCounts[cat]})
              </button>
            );
          })}
        </div>
      </div>

      <WorkbenchSplit
        left={
          filteredGlyphs.length === 0 ? (
            <div className="py-16 text-center font-mono text-xs text-[var(--muted-fg)]">
              No glyphs matched &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5 max-h-[540px] overflow-y-auto scrollbar-thin pr-1">
              {filteredGlyphs.map((entry) => {
                const isSelected =
                  selected.char === entry.char && selected.name === entry.name;
                const cp = formatCodepoint(entry.char);
                return (
                  <button
                    key={`${entry.category}-${cp}-${entry.name}`}
                    type="button"
                    onClick={() => handleTileClick(entry)}
                    title={`${entry.name} (${cp})`}
                    className={`group flex flex-col items-center justify-center p-2 border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--primary)] bg-[var(--muted)]'
                        : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] hover:bg-[var(--muted)]'
                    }`}
                  >
                    <span className="text-xl leading-none text-[var(--fg)] mb-1.5">
                      {entry.char}
                    </span>
                    <span className="font-mono text-[9px] text-[var(--muted-fg)] tabular-nums truncate w-full text-center">
                      {cp}
                    </span>
                  </button>
                );
              })}
            </div>
          )
        }
        right={
          <>
            <WorkbenchSection
              title="Glyph Inspector"
              right={
                copiedField === 'tile' ? (
                  <span className="font-mono text-[11px] text-[var(--success)] flex items-center gap-1">
                    <Check className="w-3 h-3" /> Copied glyph
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                    {selected.category}
                  </span>
                )
              }
            >
              <div className="flex items-center gap-4 mb-4">
                <button
                  type="button"
                  onClick={() => copyValue(selected.char, 'char')}
                  className="w-20 h-20 border-2 border-[var(--border-strong)] bg-[var(--bg)] flex items-center justify-center text-4xl text-[var(--fg)] hover:border-[var(--primary)] cursor-pointer shrink-0"
                  title="Click to copy character"
                >
                  {selected.char}
                </button>
                <div className="min-w-0">
                  <div className="font-mono text-sm font-bold text-[var(--fg)] break-words">
                    {selected.name}
                  </div>
                  <div className="font-mono text-xs text-[var(--muted-fg)] mt-1 tabular-nums">
                    {selectedCodepoint}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {[
                  { key: 'char', label: 'Character', value: selected.char },
                  { key: 'cp', label: 'Codepoint', value: selectedCodepoint },
                  { key: 'html', label: 'HTML Entity', value: selectedHtml },
                  { key: 'css', label: 'CSS Escape', value: selectedCss },
                  { key: 'js', label: 'JS Escape', value: selectedJs },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                        {row.label}
                      </div>
                      <div className="font-mono text-xs text-[var(--fg)] truncate">
                        {row.value}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="wb-btn py-1 px-2 text-xs shrink-0"
                      onClick={() => copyValue(row.value, row.key)}
                    >
                      {copiedField === row.key ? (
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedField === row.key ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Usage Snippet">
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--muted-fg)] space-y-1">
                <div>
                  <span className="text-[var(--fg)]">CSS:</span>{' '}
                  <code>{`content: "${selectedCss}";`}</code>
                </div>
                <div>
                  <span className="text-[var(--fg)]">HTML:</span>{' '}
                  <code>{`<span>${selectedHtml}</span>`}</code>
                </div>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
