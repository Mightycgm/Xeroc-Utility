'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
} from '@/components/workbench/Workbench';
import {
  filterStatuses,
  HTTP_STATUSES,
  STATUS_CLASSES,
  TOTAL_STATUSES,
  type StatusClass,
} from '@/lib/engines/dev';

const CLASS_BADGE_COLORS: Record<StatusClass, string> = {
  1: 'border-sky-500/50 text-sky-400 bg-sky-500/10',
  2: 'border-emerald-500/50 text-emerald-400 bg-emerald-500/10',
  3: 'border-amber-500/50 text-amber-400 bg-amber-500/10',
  4: 'border-orange-500/50 text-orange-400 bg-orange-500/10',
  5: 'border-red-500/50 text-red-400 bg-red-500/10',
};

export default function HttpStatusTool() {
  const [search, setSearch] = useState('');
  const [activeClass, setActiveClass] = useState<StatusClass | null>(null);
  const [copiedCode, setCopiedCode] = useState<number | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<StatusClass>>(new Set());
  const [expandedCodes, setExpandedCodes] = useState<Set<number>>(new Set([200, 404, 429, 500]));

  const classCounts = useMemo(
    () =>
      STATUS_CLASSES.map((info) => ({
        ...info,
        count: HTTP_STATUSES.filter((s) => s.class === info.class).length,
      })),
    []
  );

  const groups = useMemo(
    () => filterStatuses(search, activeClass),
    [search, activeClass]
  );

  const totalMatches = useMemo(
    () => groups.reduce((sum, g) => sum + g.items.length, 0),
    [groups]
  );

  const toggleGroup = (cls: StatusClass) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(cls)) next.delete(cls);
      else next.add(cls);
      return next;
    });
  };

  const toggleRow = (code: number) => {
    setExpandedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const copyCode = (code: number, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(String(code));
    setCopiedCode(code);
    setTimeout(() => {
      setCopiedCode((curr) => (curr === code ? null : curr));
    }, 1500);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="HTTP Status Code Reference"
        subtitle="Searchable 1xx-5xx status codes with official RFC phrases, practical meanings & common causes"
        icon="Server"
        meta={`${totalMatches} / ${TOTAL_STATUSES} codes`}
      />

      {/* Search & Filter Toolbar */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--muted-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${TOTAL_STATUSES} codes by number, phrase, meaning, or cause (e.g. 429, timeout, CORS, redirect)...`}
            aria-label="Search HTTP status codes"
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
            onClick={() => setActiveClass(null)}
            className={`px-3 py-1.5 font-mono text-xs font-semibold border transition-colors cursor-pointer ${
              activeClass === null
                ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
            }`}
          >
            All ({TOTAL_STATUSES})
          </button>
          {classCounts.map((info) => {
            const active = activeClass === info.class;
            return (
              <button
                key={info.class}
                type="button"
                onClick={() => setActiveClass(active ? null : info.class)}
                className={`px-3 py-1.5 font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                }`}
              >
                {info.range} {info.name} ({info.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Results */}
      <div className="divide-y divide-[var(--border)]">
        {groups.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="font-mono text-sm text-[var(--fg)]">No matching HTTP status codes</p>
            <p className="font-mono text-xs text-[var(--muted-fg)]">
              Try clearing your filter or searching for another code or keyword.
            </p>
          </div>
        ) : (
          groups.map((group) => {
            const isCollapsed = collapsedGroups.has(group.class);
            return (
              <div key={group.class}>
                <button
                  type="button"
                  onClick={() => toggleGroup(group.class)}
                  className="w-full px-4 py-2.5 bg-[var(--muted)] flex items-center justify-between text-left border-b border-[var(--border)] hover:bg-[var(--card)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-[var(--muted-fg)]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--muted-fg)]" />
                    )}
                    <span
                      className={`font-mono text-xs font-bold px-2 py-0.5 border ${CLASS_BADGE_COLORS[group.class]}`}
                    >
                      {group.range}
                    </span>
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                      {group.name}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[var(--muted-fg)] tabular-nums">
                    {group.items.length} {group.items.length === 1 ? 'code' : 'codes'}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-[var(--border)]">
                    {group.items.map((item) => {
                      const isExpanded = expandedCodes.has(item.code) || search.trim().length > 0;
                      const isCopied = copiedCode === item.code;

                      return (
                        <div key={item.code} className="bg-[var(--card)]">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => toggleRow(item.code)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleRow(item.code);
                              }
                            }}
                            className="px-4 py-3 flex items-start sm:items-center justify-between gap-3 cursor-pointer hover:bg-[var(--bg)] transition-colors"
                          >
                            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                              <span
                                className={`font-mono text-sm font-bold px-2 py-0.5 border shrink-0 tabular-nums ${CLASS_BADGE_COLORS[item.class]}`}
                              >
                                {item.code}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                                    {item.phrase}
                                  </span>
                                  {item.cacheable && (
                                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 border border-[var(--border)] text-[var(--muted-fg)]">
                                      Cacheable
                                    </span>
                                  )}
                                  {item.registered !== 'standard' && (
                                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 border border-amber-500/40 text-amber-400">
                                      {item.registered}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[var(--muted-fg)] mt-0.5">
                                  {item.meaning}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => copyCode(item.code, e)}
                                className="wb-btn px-2.5 py-1 text-xs"
                                title={`Copy ${item.code}`}
                              >
                                {isCopied ? (
                                  <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                {isCopied ? 'Copied' : String(item.code)}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="px-4 pb-3 pt-1 pl-16 bg-[var(--bg)] border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="space-y-1">
                                <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)] block">
                                  Common Causes
                                </span>
                                <ul className="text-xs text-[var(--fg)] space-y-0.5 list-disc list-inside">
                                  {item.causes.map((cause, idx) => (
                                    <li key={idx} className="text-[var(--muted-fg)]">
                                      {cause}
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--primary)] hover:underline shrink-0"
                              >
                                {item.ref}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          )}
                        </div>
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
