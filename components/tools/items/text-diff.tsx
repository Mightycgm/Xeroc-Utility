'use client';

import React, { useMemo, useState } from 'react';
import { createTwoFilesPatch, diffLines, diffWords, diffWordsWithSpace } from 'diff';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  RotateCcw,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { downloadText } from '@/lib/download';

type ViewMode = 'unified' | 'split';
type Granularity = 'lines' | 'words';

interface LineRow {
  type: 'added' | 'removed' | 'context';
  leftNum: number | null;
  rightNum: number | null;
  text: string;
}

interface SideBySideRow {
  leftNum: number | null;
  leftText: string | null;
  leftType: 'removed' | 'context' | 'empty';
  rightNum: number | null;
  rightText: string | null;
  rightType: 'added' | 'context' | 'empty';
}

const SAMPLE_A = `export function calculateTotal(items) {
  let total = 0;
  for (const item of items) {
    total += item.price * item.qty;
  }
  return total;
}`;

const SAMPLE_B = `export function calculateTotal(items: CartItem[], discount = 0): number {
  const subtotal = items.reduce((sum, item) => {
    return sum + item.price * item.quantity;
  }, 0);
  return Math.max(0, subtotal - discount);
}`;

function splitPartLines(val: string): string[] {
  const lines = val.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

export default function TextDiffTool() {
  const [textA, setTextA] = useState<string>(SAMPLE_A);
  const [textB, setTextB] = useState<string>(SAMPLE_B);
  const [viewMode, setViewMode] = useState<ViewMode>('unified');
  const [granularity, setGranularity] = useState<Granularity>('lines');
  const [ignoreWhitespace, setIgnoreWhitespace] = useState<boolean>(false);
  const [copiedPatch, setCopiedPatch] = useState<boolean>(false);

  const lineChanges = useMemo(
    () => diffLines(textA, textB, { ignoreWhitespace }),
    [textA, textB, ignoreWhitespace]
  );

  const wordChanges = useMemo(
    () => (ignoreWhitespace ? diffWords(textA, textB) : diffWordsWithSpace(textA, textB)),
    [textA, textB, ignoreWhitespace]
  );

  const stats = useMemo(() => {
    if (granularity === 'words') {
      let added = 0;
      let removed = 0;
      for (const part of wordChanges) {
        if (part.added) added++;
        else if (part.removed) removed++;
      }
      return { added, removed, unit: 'tokens' };
    }
    let added = 0;
    let removed = 0;
    for (const part of lineChanges) {
      const count = splitPartLines(part.value).length;
      if (part.added) added += count;
      else if (part.removed) removed += count;
    }
    return { added, removed, unit: 'lines' };
  }, [granularity, lineChanges, wordChanges]);

  const unifiedRows = useMemo<LineRow[]>(() => {
    const rows: LineRow[] = [];
    let leftLine = 1;
    let rightLine = 1;
    for (const part of lineChanges) {
      const lines = splitPartLines(part.value);
      for (const line of lines) {
        if (part.added) {
          rows.push({
            type: 'added',
            leftNum: null,
            rightNum: rightLine++,
            text: line,
          });
        } else if (part.removed) {
          rows.push({
            type: 'removed',
            leftNum: leftLine++,
            rightNum: null,
            text: line,
          });
        } else {
          rows.push({
            type: 'context',
            leftNum: leftLine++,
            rightNum: rightLine++,
            text: line,
          });
        }
      }
    }
    return rows;
  }, [lineChanges]);

  const sideBySideRows = useMemo<SideBySideRow[]>(() => {
    const rows: SideBySideRow[] = [];
    let leftLine = 1;
    let rightLine = 1;

    let i = 0;
    while (i < lineChanges.length) {
      const part = lineChanges[i];
      if (!part.added && !part.removed) {
        const lines = splitPartLines(part.value);
        for (const line of lines) {
          rows.push({
            leftNum: leftLine++,
            leftText: line,
            leftType: 'context',
            rightNum: rightLine++,
            rightText: line,
            rightType: 'context',
          });
        }
        i++;
        continue;
      }

      const removedLines: string[] = [];
      const addedLines: string[] = [];

      while (i < lineChanges.length && (lineChanges[i].removed || lineChanges[i].added)) {
        const p = lineChanges[i];
        const lines = splitPartLines(p.value);
        if (p.removed) removedLines.push(...lines);
        else if (p.added) addedLines.push(...lines);
        i++;
      }

      const maxLen = Math.max(removedLines.length, addedLines.length);
      for (let k = 0; k < maxLen; k++) {
        const hasLeft = k < removedLines.length;
        const hasRight = k < addedLines.length;
        rows.push({
          leftNum: hasLeft ? leftLine++ : null,
          leftText: hasLeft ? removedLines[k] : null,
          leftType: hasLeft ? 'removed' : 'empty',
          rightNum: hasRight ? rightLine++ : null,
          rightText: hasRight ? addedLines[k] : null,
          rightType: hasRight ? 'added' : 'empty',
        });
      }
    }
    return rows;
  }, [lineChanges]);

  const patchString = useMemo(
    () => createTwoFilesPatch('original.txt', 'modified.txt', textA, textB),
    [textA, textB]
  );

  const handleSwap = () => {
    setTextA(textB);
    setTextB(textA);
  };

  const handleClear = () => {
    setTextA('');
    setTextB('');
  };

  const handleCopyPatch = async () => {
    await navigator.clipboard.writeText(patchString);
    setCopiedPatch(true);
    setTimeout(() => setCopiedPatch(false), 1400);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Text Diff"
        subtitle="Compare original and modified text with line & word granularity"
        icon="GitCompare"
        meta={`+${stats.added} / -${stats.removed} ${stats.unit}`}
        actions={
          <>
            <button type="button" className="wb-btn-ghost" onClick={handleSwap}>
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap</span>
            </button>
            <button type="button" className="wb-btn-ghost" onClick={handleCopyPatch}>
              {copiedPatch ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedPatch ? 'Copied' : 'Patch'}</span>
            </button>
            <button
              type="button"
              className="wb-btn-ghost"
              onClick={() => downloadText(patchString, 'changes.diff', 'text/plain;charset=utf-8')}
            >
              <Download className="w-3.5 h-3.5" />
              <span>.diff</span>
            </button>
            <button type="button" className="wb-btn-ghost" onClick={handleClear}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </>
        }
      />

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b-2 border-[var(--border-strong)] bg-[var(--bg)]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-48">
            <Segmented
              value={viewMode}
              onChange={setViewMode}
              columns={2}
              options={[
                { value: 'unified', label: 'Unified' },
                { value: 'split', label: 'Side-by-Side' },
              ]}
            />
          </div>
          <div className="w-40">
            <Segmented
              value={granularity}
              onChange={setGranularity}
              columns={2}
              options={[
                { value: 'lines', label: 'Lines' },
                { value: 'words', label: 'Words' },
              ]}
            />
          </div>
          <label className="flex items-center gap-2 font-mono text-xs text-[var(--muted-fg)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(e) => setIgnoreWhitespace(e.target.checked)}
              className="accent-[var(--primary)]"
            />
            <span>Ignore whitespace</span>
          </label>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
          <span className="px-2 py-1 border border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]">
            +{stats.added} added
          </span>
          <span className="px-2 py-1 border border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]">
            -{stats.removed} removed
          </span>
        </div>
      </div>

      {/* Inputs */}
      <div className="grid grid-cols-1 md:grid-cols-2 border-b-2 border-[var(--border-strong)]">
        <WorkbenchSection
          title="Original (Text A)"
          right={
            <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
              {textA ? textA.split(/\r?\n/).length : 0} lines
            </span>
          }
          className="border-b md:border-b-0 md:border-r border-[var(--border)]"
        >
          <textarea
            className="wb-textarea font-mono text-xs scrollbar-thin"
            style={{ minHeight: '200px' }}
            value={textA}
            onChange={(e) => setTextA(e.target.value)}
            placeholder="Paste original text..."
            spellCheck={false}
          />
        </WorkbenchSection>

        <WorkbenchSection
          title="Modified (Text B)"
          right={
            <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
              {textB ? textB.split(/\r?\n/).length : 0} lines
            </span>
          }
        >
          <textarea
            className="wb-textarea font-mono text-xs scrollbar-thin"
            style={{ minHeight: '200px' }}
            value={textB}
            onChange={(e) => setTextB(e.target.value)}
            placeholder="Paste modified text..."
            spellCheck={false}
          />
        </WorkbenchSection>
      </div>

      {/* Diff Output */}
      <WorkbenchSection title={`Diff Result (${granularity === 'words' ? 'Word Diff' : viewMode === 'split' ? 'Side-by-Side' : 'Unified'})`}>
        {!textA && !textB ? (
          <div className="border border-[var(--border)] bg-[var(--bg)] p-8 text-center font-mono text-xs text-[var(--muted-fg)]">
            Enter text in Original and Modified panels above to compare differences.
          </div>
        ) : granularity === 'words' ? (
          <div className="border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-auto scrollbar-thin">
            {wordChanges.map((part, idx) => (
              <span
                key={idx}
                className={
                  part.added
                    ? 'bg-[var(--success)]/20 text-[var(--success)] underline decoration-[var(--success)]/60 px-0.5'
                    : part.removed
                    ? 'bg-[var(--danger)]/20 text-[var(--danger)] line-through px-0.5'
                    : 'text-[var(--fg)]'
                }
              >
                {part.value}
              </span>
            ))}
          </div>
        ) : viewMode === 'unified' ? (
          <div className="border border-[var(--border)] bg-[var(--bg)] font-mono text-xs max-h-[420px] overflow-auto scrollbar-thin divide-y divide-[var(--border)]/40">
            {unifiedRows.map((row, idx) => (
              <div
                key={idx}
                className={`grid grid-cols-[44px_44px_24px_1fr] items-start ${
                  row.type === 'added'
                    ? 'bg-[var(--success)]/12 text-[var(--success)]'
                    : row.type === 'removed'
                    ? 'bg-[var(--danger)]/12 text-[var(--danger)]'
                    : 'text-[var(--fg)]'
                }`}
              >
                <span className="px-2 py-1 text-right text-[11px] text-[var(--muted-fg)] select-none tabular-nums border-r border-[var(--border)]/60">
                  {row.leftNum ?? ''}
                </span>
                <span className="px-2 py-1 text-right text-[11px] text-[var(--muted-fg)] select-none tabular-nums border-r border-[var(--border)]/60">
                  {row.rightNum ?? ''}
                </span>
                <span className="py-1 text-center font-bold select-none">
                  {row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' '}
                </span>
                <pre className="py-1 pr-3 whitespace-pre-wrap break-all font-mono">
                  {row.text || ' '}
                </pre>
              </div>
            ))}
          </div>
        ) : (
          <div className="border border-[var(--border)] bg-[var(--bg)] font-mono text-xs max-h-[420px] overflow-auto scrollbar-thin divide-y divide-[var(--border)]/40">
            {sideBySideRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]">
                {/* Left */}
                <div
                  className={`grid grid-cols-[44px_20px_1fr] items-start ${
                    row.leftType === 'removed'
                      ? 'bg-[var(--danger)]/12 text-[var(--danger)]'
                      : row.leftType === 'empty'
                      ? 'bg-[var(--muted)]/40 text-[var(--muted-fg)]'
                      : 'text-[var(--fg)]'
                  }`}
                >
                  <span className="px-2 py-1 text-right text-[11px] text-[var(--muted-fg)] select-none tabular-nums border-r border-[var(--border)]/60">
                    {row.leftNum ?? ''}
                  </span>
                  <span className="py-1 text-center font-bold select-none">
                    {row.leftType === 'removed' ? '-' : ' '}
                  </span>
                  <pre className="py-1 pr-3 whitespace-pre-wrap break-all font-mono">
                    {row.leftText ?? ''}
                  </pre>
                </div>
                {/* Right */}
                <div
                  className={`grid grid-cols-[44px_20px_1fr] items-start ${
                    row.rightType === 'added'
                      ? 'bg-[var(--success)]/12 text-[var(--success)]'
                      : row.rightType === 'empty'
                      ? 'bg-[var(--muted)]/40 text-[var(--muted-fg)]'
                      : 'text-[var(--fg)]'
                  }`}
                >
                  <span className="px-2 py-1 text-right text-[11px] text-[var(--muted-fg)] select-none tabular-nums border-r border-[var(--border)]/60">
                    {row.rightNum ?? ''}
                  </span>
                  <span className="py-1 text-center font-bold select-none">
                    {row.rightType === 'added' ? '+' : ' '}
                  </span>
                  <pre className="py-1 pr-3 whitespace-pre-wrap break-all font-mono">
                    {row.rightText ?? ''}
                  </pre>
                </div>
              </div>
            ))}
          </div>
        )}
      </WorkbenchSection>
    </WorkbenchFrame>
  );
}
