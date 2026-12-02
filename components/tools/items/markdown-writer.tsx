'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  CaseLower,
  CaseSensitive,
  CaseUpper,
  Check,
  Copy,
  Download,
  Eraser,
  Replace,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  type TextTransformAction,
  applyTextAction,
  findAndReplaceText,
} from '@/lib/engines/calc-other';
import { downloadText } from '@/lib/download';
import { useCarryStore } from '@/lib/carry-store';

const STORAGE_KEY = 'uh-scratchpad-text';

export default function MarkdownWriterTool() {
  const [text, setText] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [findQuery, setFindQuery] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const consumeText = useCarryStore((s) => s.consumeText);

  useEffect(() => {
    const carried = consumeText();
    const t = setTimeout(() => {
      if (carried) {
        setText(carried);
        setHydrated(true);
        return;
      }
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved !== null) {
          setText(saved);
        }
      } catch {
        // ignore storage errors
      }
      setHydrated(true);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, text);
    } catch {
      // ignore quota errors
    }
  }, [text, hydrated]);

  const stats = useMemo(() => {
    const lines = text ? text.split('\n').length : 0;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const chars = text.length;
    const bytes = new TextEncoder().encode(text).length;
    return { lines, words, chars, bytes };
  }, [text]);

  const pushHistory = (prev: string) => {
    setHistory((h) => [prev, ...h].slice(0, 20));
  };

  const runAction = (action: TextTransformAction, label: string) => {
    pushHistory(text);
    setText(applyTextAction(text, action));
    setStatusMsg(`Applied: ${label}`);
  };

  const runFindReplace = () => {
    const res = findAndReplaceText(text, findQuery, replaceValue, { matchCase, useRegex });
    if (res.error) {
      setStatusMsg(`Regex error: ${res.error}`);
      return;
    }
    if (res.count === 0) {
      setStatusMsg('No matches found');
      return;
    }
    pushHistory(text);
    setText(res.result);
    setStatusMsg(`Replaced ${res.count} occurrence${res.count === 1 ? '' : 's'}`);
  };

  const undo = () => {
    if (history.length === 0) return;
    const [prev, ...rest] = history;
    setText(prev);
    setHistory(rest);
    setStatusMsg('Reverted last transform');
  };

  const copyAll = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Text Scratchpad"
        subtitle="Persistent localStorage scratchpad with line sorting, deduplication, case transforms, and find/replace"
        icon="FileEdit"
        meta={`${stats.lines} lines · ${stats.words} words · ${stats.chars} chars`}
        actions={
          <div className="flex items-stretch divide-x divide-[var(--border)]">
            <button
              type="button"
              className="wb-btn border-0"
              disabled={history.length === 0}
              onClick={undo}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Undo
            </button>
            <button type="button" className="wb-btn border-0" onClick={copyAll}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              className="wb-btn border-0"
              onClick={() => downloadText(text, 'scratchpad.txt')}
            >
              <Download className="w-3.5 h-3.5" />
              Export .txt
            </button>
          </div>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                Scratchpad Buffer (Auto-Saved)
              </span>
              <button
                type="button"
                className="wb-btn-ghost text-xs py-1 px-2 text-[var(--danger)]"
                onClick={() => {
                  pushHistory(text);
                  setText('');
                  setStatusMsg('Cleared buffer');
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
            <textarea
              className="wb-textarea min-h-[420px]"
              rows={18}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste lists, notes, logs, or snippets here. Automatically saved in your browser..."
            />
            <div className="flex items-center justify-between font-mono text-[11px] text-[var(--muted-fg)]">
              <span>{statusMsg || 'Ready'}</span>
              <span className="tabular-nums">{stats.bytes} bytes UTF-8</span>
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Line Operations">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="wb-btn text-xs justify-start"
                  onClick={() => runAction('sort-asc', 'Sort A-Z')}
                >
                  <ArrowDownAZ className="w-3.5 h-3.5" />
                  Sort A-Z
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs justify-start"
                  onClick={() => runAction('sort-desc', 'Sort Z-A')}
                >
                  <ArrowUpZA className="w-3.5 h-3.5" />
                  Sort Z-A
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs justify-start"
                  onClick={() => runAction('dedupe', 'Remove Duplicate Lines')}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Deduplicate Lines
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs justify-start"
                  onClick={() => runAction('trim', 'Trim Whitespace')}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Trim Whitespace
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs justify-start col-span-2"
                  onClick={() => runAction('remove-empty', 'Remove Empty Lines')}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Remove Empty Lines
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Case Transforms">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  className="wb-btn text-xs"
                  onClick={() => runAction('upper', 'UPPERCASE')}
                >
                  <CaseUpper className="w-3.5 h-3.5" />
                  UPPER
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs"
                  onClick={() => runAction('lower', 'lowercase')}
                >
                  <CaseLower className="w-3.5 h-3.5" />
                  lower
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs"
                  onClick={() => runAction('title', 'Title Case')}
                >
                  <CaseSensitive className="w-3.5 h-3.5" />
                  Title Case
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs"
                  onClick={() => runAction('camel', 'camelCase')}
                >
                  camelCase
                </button>
                <button
                  type="button"
                  className="wb-btn text-xs col-span-2 sm:col-span-2"
                  onClick={() => runAction('snake', 'snake_case')}
                >
                  snake_case
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Find & Replace">
              <div className="space-y-2.5">
                <input
                  className="wb-input font-mono text-xs"
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  placeholder="Find text or pattern..."
                />
                <input
                  className="wb-input font-mono text-xs"
                  value={replaceValue}
                  onChange={(e) => setReplaceValue(e.target.value)}
                  placeholder="Replace with..."
                />
                <div className="flex items-center gap-4 font-mono text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={matchCase}
                      onChange={(e) => setMatchCase(e.target.checked)}
                    />
                    Match Case
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useRegex}
                      onChange={(e) => setUseRegex(e.target.checked)}
                    />
                    Regex
                  </label>
                </div>
                <button
                  type="button"
                  className="wb-btn-primary w-full text-xs"
                  disabled={!findQuery}
                  onClick={runFindReplace}
                >
                  <Replace className="w-3.5 h-3.5" />
                  Replace All
                </button>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
