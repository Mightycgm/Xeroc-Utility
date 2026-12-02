'use client';

import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Search, X } from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
} from '@/components/workbench/Workbench';
import {
  filterTailwindCheatsheet,
  TAILWIND_CATEGORIES,
  TOTAL_TAILWIND_CLASSES,
} from '@/lib/engines/dev';

export default function TailwindCheatsheetTool() {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [copiedClass, setCopiedClass] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const categories = useMemo(
    () => filterTailwindCheatsheet(search, activeCategory),
    [search, activeCategory]
  );

  const visibleCount = useMemo(
    () => categories.reduce((sum, c) => sum + c.items.length, 0),
    [categories]
  );

  const copyClass = (cls: string) => {
    navigator.clipboard.writeText(cls);
    setCopiedClass(cls);
    setTimeout(() => {
      setCopiedClass((curr) => (curr === cls ? null : curr));
    }, 1500);
  };

  const toggleCategory = (name: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Tailwind CSS Cheat Sheet"
        subtitle="Searchable utility classes across Layout, Flexbox/Grid, Spacing, Sizing, Typography, Colors, Borders & Effects"
        icon="BookMarked"
        meta={`${visibleCount} / ${TOTAL_TAILWIND_CLASSES} classes`}
      />

      {/* Search & Category Pills */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--muted-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${TOTAL_TAILWIND_CLASSES} classes or CSS properties (e.g. grid-cols, justify-content, shadow, truncate)...`}
            aria-label="Search Tailwind classes"
            className="wb-input pl-9 pr-16 font-mono text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="wb-btn-ghost absolute right-1 top-1/2 -translate-y-1/2 px-2 py-1 text-xs"
            >
              <X className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCategory(null)}
            className={`px-3 py-1.5 font-mono text-xs font-semibold border transition-colors cursor-pointer ${
              activeCategory === null
                ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
            }`}
          >
            All Categories
          </button>
          {TAILWIND_CATEGORIES.map((name) => {
            const active = activeCategory === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => setActiveCategory(active ? null : name)}
                className={`px-3 py-1.5 font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Sections */}
      <div className="divide-y divide-[var(--border)]">
        {categories.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="font-mono text-sm text-[var(--fg)]">No matching Tailwind classes</p>
            <p className="font-mono text-xs text-[var(--muted-fg)]">
              Try searching by CSS property like &quot;display&quot;, &quot;gap&quot;, or &quot;border-radius&quot;.
            </p>
          </div>
        ) : (
          categories.map((category) => {
            const isCollapsed = collapsed.has(category.name) && search.trim() === '';
            return (
              <div key={category.name}>
                <button
                  type="button"
                  onClick={() => toggleCategory(category.name)}
                  className="w-full px-4 py-2.5 bg-[var(--muted)] flex items-center justify-between text-left border-b border-[var(--border)] hover:bg-[var(--card)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-[var(--muted-fg)]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--muted-fg)]" />
                    )}
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                      {category.name}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[var(--muted-fg)] tabular-nums">
                    {category.items.length} utilities
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-[var(--border)]">
                    {category.items.map((item) => {
                      const isCopied = copiedClass === item.class;
                      return (
                        <button
                          key={`${category.name}-${item.class}`}
                          type="button"
                          onClick={() => copyClass(item.class)}
                          className="p-3 bg-[var(--card)] hover:bg-[var(--bg)] text-left flex items-start justify-between gap-2.5 transition-colors cursor-pointer group"
                          title={`Click to copy ${item.class}`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <code className="font-mono text-xs font-bold text-[var(--primary)]">
                                {item.class}
                              </code>
                              {item.example && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 border border-[var(--border)] text-[var(--muted-fg)]">
                                  e.g. {item.example}
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[11px] text-[var(--muted-fg)] break-words">
                              {item.css}
                            </p>
                          </div>

                          <span className="shrink-0 text-[var(--muted-fg)] group-hover:text-[var(--fg)] pt-0.5">
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </WorkbenchFrame>
  );
}
