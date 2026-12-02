'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadText } from '@/lib/download';
import { analyzeText } from '@/lib/engines/text';

const BILINGUAL_SAMPLE = `การนับคำภาษาไทยจำเป็นต้องใช้ตัวตัดคำที่เข้าใจโครงสร้างภาษา เช่น Intl.Segmenter เพื่อให้ได้จำนวนคำที่แม่นยำ

Accurate word counting for both Thai and English ensures reliable reading-time estimates, editorial limits, and clean content analytics. ภาษาไทยและ English ผสมกันในประโยคเดียวก็นับได้อย่างถูกต้อง!`;

export default function WordCounterTool() {
  const [text, setText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const consumeText = useCarryStore((s) => s.consumeText);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const carried = consumeText();
      if (carried) {
        setText(carried);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => analyzeText(text), [text]);

  const maxFreqCount = stats.topWords[0]?.count || 1;

  const handleCopy = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const handleExportReport = () => {
    const report = {
      words: stats.words,
      thaiWords: stats.thaiWords,
      latinWords: stats.latinWords,
      characters: stats.characters,
      charactersNoSpaces: stats.charactersNoSpaces,
      lines: stats.lines,
      paragraphs: stats.paragraphs,
      sentences: stats.sentences,
      readingTimeMinutes: stats.readingTimeMinutes,
      speakingTimeMinutes: stats.speakingTimeMinutes,
      topWords: stats.topWords,
    };
    downloadText(JSON.stringify(report, null, 2), 'word-stats.json', 'application/json;charset=utf-8');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Word Counter"
        subtitle="Thai & English word segmentation via Intl.Segmenter, reading time & frequency"
        icon="BookOpen"
        meta={`${stats.words.toLocaleString()} words | ${stats.characters.toLocaleString()} chars`}
        actions={
          <>
            <button
              type="button"
              className="wb-btn-ghost"
              onClick={() => setText(BILINGUAL_SAMPLE)}
            >
              <span>Sample</span>
            </button>
            <button
              type="button"
              className="wb-btn-ghost"
              onClick={handleCopy}
              disabled={!text}
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              className="wb-btn-ghost"
              onClick={handleExportReport}
              disabled={!text}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Stats JSON</span>
            </button>
            <button
              type="button"
              className="wb-btn-ghost"
              onClick={() => setText('')}
              disabled={!text}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                Text Input (Thai &amp; English supported)
              </span>
              <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                {stats.thaiWords} TH / {stats.latinWords} EN
              </span>
            </div>
            <textarea
              className="wb-textarea text-sm leading-relaxed scrollbar-thin"
              style={{ minHeight: '460px' }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste or type Thai / English text here..."
            />
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Metrics">
              <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                {[
                  { label: 'Words', value: stats.words.toLocaleString(), accent: true },
                  {
                    label: 'Characters (with spaces)',
                    value: stats.characters.toLocaleString(),
                  },
                  {
                    label: 'Characters (no spaces)',
                    value: stats.charactersNoSpaces.toLocaleString(),
                  },
                  { label: 'Sentences', value: stats.sentences.toLocaleString() },
                  { label: 'Lines', value: stats.lines.toLocaleString() },
                  { label: 'Paragraphs', value: stats.paragraphs.toLocaleString() },
                  {
                    label: 'Reading Time (200 wpm)',
                    value: stats.words === 0 ? '0 min' : `~${stats.readingTimeMinutes} min`,
                  },
                  {
                    label: 'Speaking Time (130 wpm)',
                    value: stats.words === 0 ? '0 min' : `~${stats.speakingTimeMinutes} min`,
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className={`border p-3 ${
                      card.accent
                        ? 'border-[var(--primary)] bg-[var(--muted)]/50'
                        : 'border-[var(--border)] bg-[var(--bg)]'
                    }`}
                  >
                    <div className="font-mono text-xl font-bold text-[var(--fg)]">
                      {card.value}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--muted-fg)] mt-1">
                      {card.label}
                    </div>
                  </div>
                ))}
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Top Word Frequency"
              right={
                <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                  Top {stats.topWords.length}
                </span>
              }
            >
              {stats.topWords.length === 0 ? (
                <div className="border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--muted-fg)] text-center">
                  Start typing to see word frequency breakdown.
                </div>
              ) : (
                <div className="space-y-2 max-h-[240px] overflow-y-auto scrollbar-thin pr-1">
                  {stats.topWords.map((item) => {
                    const pct = Math.round((item.count / maxFreqCount) * 100);
                    return (
                      <div key={item.word} className="space-y-1">
                        <div className="flex items-center justify-between font-mono text-xs">
                          <span className="text-[var(--fg)] truncate max-w-[75%]">
                            {item.word}
                          </span>
                          <span className="text-[var(--muted-fg)] tabular-nums">
                            {item.count}x
                          </span>
                        </div>
                        <div className="h-1.5 bg-[var(--bg)] border border-[var(--border)]">
                          <div
                            className="h-full bg-[var(--primary)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
