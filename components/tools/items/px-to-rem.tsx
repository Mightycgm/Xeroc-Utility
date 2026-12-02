'use client';

import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  formatNumberClean,
  getTailwindSpacingEquivalent,
} from '@/lib/engines/text';

const REFERENCE_PX = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80, 96];
const ROOT_PRESETS = [12, 14, 16, 18, 20];

export default function PxToRemTool() {
  const [rootPx, setRootPx] = useState<string>('16');
  const [pxVal, setPxVal] = useState<string>('16');
  const [remVal, setRemVal] = useState<string>('1');
  const [emVal, setEmVal] = useState<string>('1');
  const [copiedKey, setCopiedKey] = useState<string>('');

  const safeRoot = (() => {
    const n = parseFloat(rootPx);
    return Number.isFinite(n) && n > 0 ? n : 16;
  })();

  const numericPx = (() => {
    const n = parseFloat(pxVal);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  })();

  const handleRootChange = (nextRootStr: string) => {
    setRootPx(nextRootStr);
    const nextRoot = parseFloat(nextRootStr);
    const px = parseFloat(pxVal);
    if (Number.isFinite(nextRoot) && nextRoot > 0 && Number.isFinite(px)) {
      const r = formatNumberClean(px / nextRoot, 4);
      setRemVal(r);
      setEmVal(r);
    }
  };

  const handlePxChange = (next: string) => {
    setPxVal(next);
    const n = parseFloat(next);
    if (Number.isFinite(n)) {
      const r = formatNumberClean(n / safeRoot, 4);
      setRemVal(r);
      setEmVal(r);
    } else {
      setRemVal('');
      setEmVal('');
    }
  };

  const handleRemChange = (next: string) => {
    setRemVal(next);
    setEmVal(next);
    const n = parseFloat(next);
    if (Number.isFinite(n)) {
      setPxVal(formatNumberClean(n * safeRoot, 3));
    } else {
      setPxVal('');
    }
  };

  const handleEmChange = (next: string) => {
    setEmVal(next);
    setRemVal(next);
    const n = parseFloat(next);
    if (Number.isFinite(n)) {
      setPxVal(formatNumberClean(n * safeRoot, 3));
    } else {
      setPxVal('');
    }
  };

  const twToken = getTailwindSpacingEquivalent(numericPx);

  const copyText = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1200);
  };

  const cssSnippet = `font-size: ${remVal || '0'}rem; /* ${pxVal || '0'}px @ ${safeRoot}px root */`;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="PX to REM"
        subtitle="Bidirectional PX <-> REM / EM converter with Tailwind spacing scale"
        icon="Ruler"
        meta={`Root: ${safeRoot}px`}
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            {/* Root Font Size */}
            <div className="border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Root / Parent Font Size (px)
                </label>
                <div className="flex flex-wrap gap-1">
                  {ROOT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleRootChange(String(preset))}
                      className={`px-2 py-0.5 font-mono text-[11px] border cursor-pointer ${
                        safeRoot === preset
                          ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                          : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                      }`}
                    >
                      {preset}px
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                min={1}
                step="any"
                className="wb-input font-mono text-sm tabular-nums"
                value={rootPx}
                onChange={(e) => handleRootChange(e.target.value)}
              />
            </div>

            {/* Bidirectional Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[var(--muted-fg)]">
                    Pixels (px)
                  </span>
                  <button
                    type="button"
                    className="font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--primary)] cursor-pointer"
                    onClick={() => copyText(`${pxVal}px`, 'px')}
                  >
                    {copiedKey === 'px' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  className="wb-input font-mono text-lg font-bold tabular-nums"
                  value={pxVal}
                  onChange={(e) => handlePxChange(e.target.value)}
                />
              </div>

              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[var(--muted-fg)]">
                    REM (rem)
                  </span>
                  <button
                    type="button"
                    className="font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--primary)] cursor-pointer"
                    onClick={() => copyText(`${remVal}rem`, 'rem')}
                  >
                    {copiedKey === 'rem' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  className="wb-input font-mono text-lg font-bold tabular-nums"
                  value={remVal}
                  onChange={(e) => handleRemChange(e.target.value)}
                />
              </div>

              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[var(--muted-fg)]">
                    EM (em)
                  </span>
                  <button
                    type="button"
                    className="font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--primary)] cursor-pointer"
                    onClick={() => copyText(`${emVal}em`, 'em')}
                  >
                    {copiedKey === 'em' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  className="wb-input font-mono text-lg font-bold tabular-nums"
                  value={emVal}
                  onChange={(e) => handleEmChange(e.target.value)}
                />
              </div>
            </div>

            {/* Tailwind & CSS Snippet */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Tailwind Spacing Scale
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)] mt-1">
                    w-{twToken} / p-{twToken} / gap-{twToken}
                  </div>
                </div>
                <button
                  type="button"
                  className="wb-btn py-1 px-2 text-xs"
                  onClick={() => copyText(twToken, 'tw')}
                >
                  {copiedKey === 'tw' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    CSS Declaration
                  </div>
                  <div className="font-mono text-xs text-[var(--fg)] mt-1 truncate">
                    {cssSnippet}
                  </div>
                </div>
                <button
                  type="button"
                  className="wb-btn py-1 px-2 text-xs shrink-0"
                  onClick={() => copyText(cssSnippet, 'css')}
                >
                  {copiedKey === 'css' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Visual Specimen */}
            <div className="border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2 overflow-hidden">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                Live Size Preview ({Math.min(Math.max(numericPx, 1), 120)}px clamped)
              </div>
              <div
                className="font-semibold text-[var(--fg)] leading-tight truncate"
                style={{ fontSize: `${Math.min(Math.max(numericPx, 1), 120)}px` }}
              >
                Sphinx of black quartz, judge my vow
              </div>
            </div>
          </div>
        }
        right={
          <WorkbenchSection title="Quick Reference Table (8px - 96px)">
            <div className="border border-[var(--border)] max-h-[500px] overflow-y-auto scrollbar-thin">
              <table className="w-full text-left border-collapse font-mono text-xs tabular-nums">
                <thead className="sticky top-0 bg-[var(--card)] border-b border-[var(--border-strong)] text-[11px] uppercase text-[var(--muted-fg)]">
                  <tr>
                    <th className="py-2 px-3">PX</th>
                    <th className="py-2 px-3">REM</th>
                    <th className="py-2 px-3">EM</th>
                    <th className="py-2 px-3">Tailwind</th>
                    <th className="py-2 px-3 text-right">Copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {REFERENCE_PX.map((px) => {
                    const rem = formatNumberClean(px / safeRoot, 4);
                    const tw = getTailwindSpacingEquivalent(px);
                    const isCurrent = Math.abs(numericPx - px) < 0.001;
                    return (
                      <tr
                        key={px}
                        onClick={() => handlePxChange(String(px))}
                        className={`cursor-pointer transition-colors ${
                          isCurrent
                            ? 'bg-[var(--muted)] text-[var(--fg)]'
                            : 'bg-[var(--bg)] hover:bg-[var(--muted)]'
                        }`}
                      >
                        <td className="py-2 px-3 font-semibold">{px}px</td>
                        <td className="py-2 px-3">{rem}rem</td>
                        <td className="py-2 px-3 text-[var(--muted-fg)]">{rem}em</td>
                        <td className="py-2 px-3 text-[var(--primary)]">{tw}</td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            className="wb-btn-ghost py-0.5 px-1.5 text-[11px]"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyText(`${rem}rem`, `row-${px}`);
                            }}
                          >
                            {copiedKey === `row-${px}` ? (
                              <Check className="w-3 h-3 text-[var(--success)]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </WorkbenchSection>
        }
      />
    </WorkbenchFrame>
  );
}
