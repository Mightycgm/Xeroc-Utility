'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, FileUp, Search, X } from 'lucide-react';
import { ALL_TOOLS, TOOL_CATEGORIES, getToolById, type ToolItem } from '@/lib/tools-registry';
import { ToolIcon } from '@/components/workbench/ToolIcon';
import { analyzeOmniInput, matchToolsForFile, matchToolsForQuery } from '@/lib/omni-reader';
import { useCarryStore } from '@/lib/carry-store';
import { formatBytes } from '@/lib/download';

export default function HomePage() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const setCarryFile = useCarryStore((s) => s.setFile);
  const setCarryText = useCarryStore((s) => s.setText);
  const setCarryColour = useCarryStore((s) => s.setColour);

  const answers = useMemo(() => (droppedFile ? [] : analyzeOmniInput(query)), [query, droppedFile]);

  const matchedTools = useMemo(() => {
    if (droppedFile) return matchToolsForFile(droppedFile);
    if (!query.trim()) return [];
    return matchToolsForQuery(query);
  }, [query, droppedFile]);

  const isFiltering = Boolean(droppedFile || query.trim());

  const openTool = (tool: ToolItem, overrideCarry?: { type: 'colour' | 'text'; value: string }) => {
    if (droppedFile) {
      setCarryFile(droppedFile);
    } else if (overrideCarry?.type === 'colour') {
      setCarryColour(overrideCarry.value);
    } else if (overrideCarry?.type === 'text') {
      setCarryText(overrideCarry.value);
    }
    router.push(tool.href);
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 md:px-6 py-6 md:py-10">
      {/* Hero + Omnibox */}
      <section className="mb-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h1 className="font-mono text-2xl md:text-3xl font-bold tracking-tight text-[var(--fg)]">
              UtilityHub <span className="text-[var(--primary)]">by Mightycgm</span>
            </h1>
            <p className="text-sm text-[var(--muted-fg)] mt-1">
              {ALL_TOOLS.length} browser-only tools across {TOOL_CATEGORIES.length} workbenches. Zero logins, zero uploads.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--muted-fg)] border border-[var(--border)] px-2.5 py-1 bg-[var(--card)]">
            CLIENT-SIDE · LOCAL-FIRST
          </span>
        </div>

        {/* Smart Omnibox Frame */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) {
              setDroppedFile(f);
              setQuery('');
            }
          }}
          className={`wb-frame transition-colors ${dragging ? 'border-[var(--primary)]' : ''}`}
        >
          <div className="flex items-stretch">
            <div className="px-3.5 flex items-center text-[var(--primary)] border-r border-[var(--border)] bg-[var(--bg)]">
              <Search className="w-4 h-4" />
            </div>

            {droppedFile ? (
              <div className="flex-1 flex items-center justify-between px-3.5 py-3 bg-[var(--bg)]">
                <div className="flex items-center gap-2.5 font-mono text-xs">
                  <span className="px-2 py-0.5 bg-[var(--primary)] text-[var(--primary-fg)] font-semibold">
                    FILE
                  </span>
                  <span className="text-[var(--fg)] font-semibold truncate">{droppedFile.name}</span>
                  <span className="text-[var(--muted-fg)] tabular-nums">
                    {formatBytes(droppedFile.size)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDroppedFile(null)}
                  className="wb-btn-ghost py-1 px-2 text-xs"
                >
                  <X className="w-3.5 h-3.5" /> Clear
                </button>
              </div>
            ) : (
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matchedTools.length > 0) {
                    openTool(matchedTools[0]);
                  }
                }}
                placeholder="Drop any file, search 56 tools, or paste #HEX, JSON, Base64, Unix timestamp, math..."
                className="flex-1 bg-[var(--bg)] px-3.5 py-3 font-mono text-xs md:text-sm text-[var(--fg)] placeholder:text-[var(--muted-fg)] outline-none min-w-0"
              />
            )}

            <div className="flex items-stretch border-l border-[var(--border)] divide-x divide-[var(--border)]">
              {query && !droppedFile && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="px-3 bg-[var(--card)] text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 bg-[var(--card)] text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] font-mono text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span className="hidden sm:inline">Drop / Browse</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setDroppedFile(f);
                    setQuery('');
                  }
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Instant Inline Answers */}
          {answers.length > 0 && (
            <div className="border-t-2 border-[var(--border-strong)] divide-y divide-[var(--border)] bg-[var(--card)]">
              {answers.map((ans, idx) => {
                const targetTool = getToolById(ans.toolId);
                if (!targetTool) return null;
                return (
                  <button
                    key={`${ans.toolId}-${idx}`}
                    type="button"
                    onClick={() =>
                      openTool(
                        targetTool,
                        ans.carryType && ans.carryValue
                          ? { type: ans.carryType, value: ans.carryValue }
                          : undefined
                      )
                    }
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[var(--muted)] cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {ans.swatchHex ? (
                        <span
                          className="w-5 h-5 border border-[var(--border-strong)] shrink-0"
                          style={{ backgroundColor: ans.swatchHex }}
                        />
                      ) : (
                        <ToolIcon name={targetTool.icon} className="w-4 h-4 text-[var(--primary)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] uppercase text-[var(--primary)] font-semibold mr-2">
                          {ans.label}
                        </span>
                        <span className="font-mono text-xs text-[var(--fg)] break-all">
                          {ans.value}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[var(--muted-fg)] flex items-center gap-1 shrink-0">
                      Open {targetTool.name} <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Filtered Results or Full Categorized Dense Grid */}
      {isFiltering ? (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
              {droppedFile
                ? `Compatible Tools for ${droppedFile.name} (${matchedTools.length})`
                : `Matching Tools (${matchedTools.length})`}
            </h2>
          </div>

          {matchedTools.length === 0 ? (
            <div className="wb-frame p-8 text-center font-mono text-xs text-[var(--muted-fg)]">
              No tools matched your input. Try clearing the search or picking a tool from the sidebar.
            </div>
          ) : (
            <div
              className="segmented border-2 border-[var(--border-strong)]"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}
            >
              {matchedTools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => openTool(tool)}
                  className="bg-[var(--card)] hover:bg-[var(--muted)] p-4 text-left flex flex-col gap-2 cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <ToolIcon name={tool.icon} className="w-4 h-4 text-[var(--primary)]" />
                    <span className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      {tool.categoryId}
                    </span>
                  </div>
                  <div className="font-mono text-xs font-bold text-[var(--fg)]">{tool.name}</div>
                  <p className="text-xs text-[var(--muted-fg)] leading-relaxed">{tool.description}</p>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-8">
          {TOOL_CATEGORIES.map((cat) => (
            <section key={cat.id}>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)] flex items-center gap-2">
                  <span className="inline-block w-2 h-2 bg-[var(--primary)]" />
                  {cat.name}
                </h2>
                <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                  {cat.tools.length} tools
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-[1px] bg-[var(--border)] border-2 border-[var(--border-strong)]">
                {cat.tools.map((tool) => (
                  <Link
                    key={tool.id}
                    href={tool.href}
                    prefetch={false}
                    className="bg-[var(--card)] hover:bg-[var(--muted)] p-4 flex flex-col justify-between gap-3 transition-colors group min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[var(--primary)] group-hover:translate-x-0.5 transition-transform">
                        <ToolIcon name={tool.icon} className="w-4 h-4" />
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[var(--muted-fg)] opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                    <div>
                      <h3 className="font-mono text-xs font-bold text-[var(--fg)] mb-1 truncate">
                        {tool.name}
                      </h3>
                      <p className="text-xs text-[var(--muted-fg)] leading-relaxed line-clamp-2">
                        {tool.description}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
