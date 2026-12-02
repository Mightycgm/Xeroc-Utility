'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Fingerprint, RefreshCw } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadText } from '@/lib/download';
import {
  clampIdCount,
  formatIdentifier,
  generateIdentifiers,
  ID_COUNT_MAX,
  ID_COUNT_MIN,
  IDENTIFIER_KINDS,
  NANOID_DEFAULT_LENGTH,
  uuid7Timestamp,
  type IdentifierKind,
} from '@/lib/engines/dev';

export default function UuidGennyTool() {
  const [kind, setKind] = useState<IdentifierKind>('uuid4');
  const [count, setCount] = useState(10);
  const [nanoidLen, setNanoidLen] = useState(NANOID_DEFAULT_LENGTH);
  const [uppercase, setUppercase] = useState(false);
  const [stripHyphens, setStripHyphens] = useState(false);
  const [rawIds, setRawIds] = useState<string[]>(() =>
    generateIdentifiers('uuid4', 10)
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const regenerate = (
    nextKind: IdentifierKind = kind,
    nextCount: number = count,
    nextLen: number = nanoidLen
  ) => {
    setRawIds(generateIdentifiers(nextKind, nextCount, nextLen));
  };

  const handleKindChange = (nextKind: IdentifierKind) => {
    setKind(nextKind);
    regenerate(nextKind, count, nanoidLen);
  };

  const handleCountChange = (val: number) => {
    const clamped = clampIdCount(val);
    setCount(clamped);
    regenerate(kind, clamped, nanoidLen);
  };

  const handleNanoidLenChange = (val: number) => {
    const clamped = Math.max(4, Math.min(64, Math.trunc(val)));
    setNanoidLen(clamped);
    if (kind === 'nanoid') {
      regenerate('nanoid', count, clamped);
    }
  };

  const formattedList = useMemo(
    () =>
      rawIds.map((id) => ({
        raw: id,
        display: formatIdentifier(id, kind, { uppercase, stripHyphens }),
        ts: kind === 'uuid7' ? new Date(uuid7Timestamp(id)).toISOString() : null,
      })),
    [rawIds, kind, uppercase, stripHyphens]
  );

  const allText = useMemo(
    () => formattedList.map((item) => item.display).join('\n'),
    [formattedList]
  );

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1500);
  };

  const activeSpec =
    IDENTIFIER_KINDS.find((k) => k.id === kind)?.spec ?? '';

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="UUID & Nano ID Generator"
        subtitle="Bulk generate UUID v4, timestamp-ordered UUID v7 (RFC 9562) & URL-safe Nano IDs"
        icon="Fingerprint"
        meta={`${formattedList.length} generated`}
        actions={
          <>
            <button
              type="button"
              onClick={() => regenerate()}
              className="wb-btn px-3"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Regenerate
            </button>
            <button
              type="button"
              onClick={() => copyText('all', allText)}
              className="wb-btn px-3"
            >
              {copiedKey === 'all' ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedKey === 'all' ? 'Copied All' : 'Copy All'}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText(allText, `${kind}-batch.txt`, 'text/plain;charset=utf-8')
              }
              className="wb-btn-primary px-4"
            >
              <Download className="w-3.5 h-3.5" />
              Download .txt
            </button>
          </>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                Generated Identifiers ({activeSpec})
              </span>
              <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                Click any row to copy
              </span>
            </div>

            <div className="border border-[var(--border)] bg-[var(--bg)] divide-y divide-[var(--border)] max-h-[540px] overflow-y-auto scrollbar-thin">
              {formattedList.map((item, idx) => {
                const rowKey = `row-${idx}`;
                const isCopied = copiedKey === rowKey;
                return (
                  <button
                    key={rowKey}
                    type="button"
                    onClick={() => copyText(rowKey, item.display)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--muted)] transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-[11px] text-[var(--muted-fg)] w-6 shrink-0 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <code className="font-mono text-xs sm:text-sm font-medium text-[var(--fg)] truncate">
                        {item.display}
                      </code>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {item.ts && (
                        <span className="hidden sm:inline font-mono text-[10px] text-[var(--muted-fg)] tabular-nums">
                          {item.ts}
                        </span>
                      )}
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[var(--muted-fg)] opacity-60 group-hover:opacity-100" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Identifier Format">
              <div className="space-y-3">
                <Segmented
                  value={kind}
                  onChange={handleKindChange}
                  options={IDENTIFIER_KINDS.map((k) => ({
                    value: k.id,
                    label: k.label,
                  }))}
                  columns={3}
                />
                <p className="font-mono text-xs text-[var(--muted-fg)]">{activeSpec}</p>
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Bulk Count"
              right={
                <span className="font-mono text-xs font-bold text-[var(--primary)] tabular-nums">
                  {count}
                </span>
              }
            >
              <div className="space-y-3">
                <input
                  type="range"
                  min={ID_COUNT_MIN}
                  max={ID_COUNT_MAX}
                  value={count}
                  onChange={(e) => handleCountChange(Number(e.target.value))}
                  className="app-slider"
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    {[1, 5, 10, 25, 50, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleCountChange(preset)}
                        className={`px-2 py-1 font-mono text-xs border cursor-pointer ${
                          count === preset
                            ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                            : 'bg-[var(--bg)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={ID_COUNT_MIN}
                    max={ID_COUNT_MAX}
                    value={count}
                    onChange={(e) => handleCountChange(Number(e.target.value))}
                    aria-label="Identifier count"
                    className="wb-input font-mono text-xs w-20 py-1 text-center"
                  />
                </div>
              </div>
            </WorkbenchSection>

            {kind === 'nanoid' ? (
              <WorkbenchSection
                title="Nano ID Length"
                right={
                  <span className="font-mono text-xs font-bold text-[var(--primary)] tabular-nums">
                    {nanoidLen} chars
                  </span>
                }
              >
                <div className="space-y-2">
                  <input
                    type="range"
                    min={6}
                    max={64}
                    value={nanoidLen}
                    onChange={(e) => handleNanoidLenChange(Number(e.target.value))}
                    className="app-slider"
                  />
                  <p className="font-mono text-[11px] text-[var(--muted-fg)]">
                    Default is 21 characters (~126 bits of entropy using URL-safe alphabet A-Za-z0-9_-).
                  </p>
                </div>
              </WorkbenchSection>
            ) : (
              <WorkbenchSection title="UUID Formatting">
                <div className="space-y-2.5">
                  <label className="flex items-center justify-between gap-3 p-2.5 border border-[var(--border)] bg-[var(--bg)] cursor-pointer">
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--fg)]">
                        Uppercase Hex
                      </div>
                      <div className="font-mono text-[11px] text-[var(--muted-fg)]">
                        Output A-F in uppercase
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={uppercase}
                      onChange={(e) => setUppercase(e.target.checked)}
                      className="accent-[var(--primary)] w-4 h-4"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-2.5 border border-[var(--border)] bg-[var(--bg)] cursor-pointer">
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--fg)]">
                        Remove Hyphens
                      </div>
                      <div className="font-mono text-[11px] text-[var(--muted-fg)]">
                        Compact 32-character hex string
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={stripHyphens}
                      onChange={(e) => setStripHyphens(e.target.checked)}
                      className="accent-[var(--primary)] w-4 h-4"
                    />
                  </label>
                </div>
              </WorkbenchSection>
            )}

            <WorkbenchSection title="Export Formats">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText('json', JSON.stringify(formattedList.map((x) => x.display), null, 2))
                  }
                  className="wb-btn text-xs flex-1"
                >
                  {copiedKey === 'json' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy JSON Array
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      JSON.stringify(formattedList.map((x) => x.display), null, 2),
                      `${kind}-batch.json`,
                      'application/json;charset=utf-8'
                    )
                  }
                  className="wb-btn text-xs flex-1"
                >
                  <Fingerprint className="w-3.5 h-3.5" />
                  Download .json
                </button>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
