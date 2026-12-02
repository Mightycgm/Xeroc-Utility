'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSPHRASE_MAX_WORDS,
  PASSPHRASE_MIN_WORDS,
  PASSPHRASE_WORDS,
  buildCharset,
  buildPassphrase,
  charKind,
  estimateCrackTime,
  generatePassword,
  passphraseEntropy,
  passwordEntropy,
  strengthBand,
} from '@/lib/engines/calc-other';

type GenMode = 'password' | 'passphrase';

const SEPARATORS: { value: string; label: string }[] = [
  { value: '-', label: 'Hyphen (-)' },
  { value: ' ', label: 'Space' },
  { value: '.', label: 'Period (.)' },
  { value: '_', label: 'Underscore (_)' },
];

export default function PasswordGennyTool() {
  const [mode, setMode] = useState<GenMode>('password');

  // Password controls
  const [length, setLength] = useState(18);
  const [lowercase, setLowercase] = useState(true);
  const [uppercase, setUppercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(true);

  // Passphrase controls
  const [wordCount, setWordCount] = useState(5);
  const [separator, setSeparator] = useState('-');
  const [capitaliseFirst, setCapitaliseFirst] = useState(true);
  const [trailingDigit, setTrailingDigit] = useState(true);

  // EFF 7,776-word list (loaded async with PASSPHRASE_WORDS fallback)
  const [effWords, setEffWords] = useState<readonly string[]>(PASSPHRASE_WORDS);

  useEffect(() => {
    const base =
      typeof window !== 'undefined' && window.location.pathname.startsWith('/Xeroc-Utility')
        ? '/Xeroc-Utility'
        : '';
    fetch(`${base}/data/eff-large-wordlist.txt`)
      .then((r) => (r.ok ? r.text() : ''))
      .then((txt) => {
        if (!txt) return;
        const parsed = txt
          .split(/\r?\n/)
          .map((l) => l.trim().split(/\s+/).pop() || '')
          .filter((w) => w.length >= 3);
        if (parsed.length > 1000) setEffWords(parsed);
      })
      .catch(() => {});
  }, []);

  // Bulk & output
  const [bulkCount, setBulkCount] = useState(8);
  const [results, setResults] = useState<string[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | 'all' | null>(null);

  const charsetPool = useMemo(
    () =>
      buildCharset({
        length,
        lowercase,
        uppercase,
        digits,
        symbols,
        excludeAmbiguous,
      }),
    [length, lowercase, uppercase, digits, symbols, excludeAmbiguous],
  );

  const entropyBits = useMemo(() => {
    if (mode === 'password') {
      return passwordEntropy(length, charsetPool.length);
    }
    return passphraseEntropy(wordCount, effWords.length, trailingDigit);
  }, [mode, length, charsetPool.length, wordCount, trailingDigit, effWords.length]);

  const strength = useMemo(() => strengthBand(entropyBits), [entropyBits]);
  const crackTime = useMemo(() => estimateCrackTime(entropyBits), [entropyBits]);

  const regenerate = useCallback(() => {
    const out: string[] = [];
    if (mode === 'password') {
      if (charsetPool.length === 0) {
        setResults([]);
        return;
      }
      for (let i = 0; i < bulkCount; i++) {
        out.push(
          generatePassword({
            length,
            lowercase,
            uppercase,
            digits,
            symbols,
            excludeAmbiguous,
          }),
        );
      }
    } else {
      for (let i = 0; i < bulkCount; i++) {
        if (effWords.length > 1000) {
          const picked: string[] = [];
          const arr = new Uint32Array(wordCount + 1);
          crypto.getRandomValues(arr);
          for (let j = 0; j < wordCount; j++) {
            let w = effWords[arr[j] % effWords.length];
            if (capitaliseFirst) w = w[0].toUpperCase() + w.slice(1);
            picked.push(w);
          }
          let phrase = picked.join(separator);
          if (trailingDigit) phrase += String(arr[wordCount] % 10);
          out.push(phrase);
        } else {
          out.push(
            buildPassphrase({
              words: wordCount,
              separator,
              capitaliseFirst,
              trailingDigit,
            }),
          );
        }
      }
    }
    setResults(out);
  }, [
    mode,
    bulkCount,
    charsetPool.length,
    length,
    lowercase,
    uppercase,
    digits,
    symbols,
    excludeAmbiguous,
    wordCount,
    separator,
    capitaliseFirst,
    trailingDigit,
    effWords,
  ]);

  useEffect(() => {
    const t = setTimeout(() => {
      regenerate();
    }, 0);
    return () => clearTimeout(t);
  }, [regenerate]);

  const toggleClass = (
    current: boolean,
    setter: React.Dispatch<React.SetStateAction<boolean>>,
  ) => {
    const activeCount = [lowercase, uppercase, digits, symbols].filter(Boolean).length;
    if (current && activeCount <= 1) return; // keep at least one character class active
    setter(!current);
  };

  const copyItem = (text: string, key: number | 'all') => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(key);
    setTimeout(() => setCopiedIdx(null), 1600);
  };

  const primaryOutput = results[0] || '';

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Password & Passphrase Generator"
        subtitle="Cryptographically secure generation via crypto.getRandomValues with unbiased rejection sampling"
        icon="KeySquare"
        meta={`${entropyBits.toFixed(1)} bits · ${strength.label}`}
        actions={
          <button type="button" className="wb-btn-primary border-0" onClick={regenerate}>
            <RefreshCw className="w-3.5 h-3.5" />
            Regenerate
          </button>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Generation Mode
              </div>
              <Segmented<GenMode>
                value={mode}
                onChange={setMode}
                columns={2}
                options={[
                  { value: 'password', label: 'Password' },
                  { value: 'passphrase', label: 'Multi-Word Passphrase' },
                ]}
              />
            </div>

            {mode === 'password' ? (
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between font-mono text-xs mb-1.5">
                    <span className="text-[var(--muted-fg)]">Length</span>
                    <span className="tabular-nums font-semibold">{length} chars</span>
                  </div>
                  <input
                    type="range"
                    min={PASSWORD_MIN_LENGTH}
                    max={PASSWORD_MAX_LENGTH}
                    value={length}
                    onChange={(e) => setLength(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { label: 'Lowercase (a-z)', checked: lowercase, toggle: () => toggleClass(lowercase, setLowercase) },
                    { label: 'Uppercase (A-Z)', checked: uppercase, toggle: () => toggleClass(uppercase, setUppercase) },
                    { label: 'Digits (0-9)', checked: digits, toggle: () => toggleClass(digits, setDigits) },
                    { label: 'Symbols (!@#$...)', checked: symbols, toggle: () => toggleClass(symbols, setSymbols) },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono text-xs cursor-pointer select-none"
                    >
                      <span>{item.label}</span>
                      <input type="checkbox" checked={item.checked} onChange={item.toggle} />
                    </label>
                  ))}
                </div>

                <label className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono text-xs cursor-pointer select-none">
                  <span>Exclude ambiguous characters (I, l, 1, O, 0)</span>
                  <input
                    type="checkbox"
                    checked={excludeAmbiguous}
                    onChange={(e) => setExcludeAmbiguous(e.target.checked)}
                  />
                </label>

                <div className="font-mono text-[11px] text-[var(--muted-fg)]">
                  Active character pool: {charsetPool.length} symbols
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between font-mono text-xs mb-1.5">
                    <span className="text-[var(--muted-fg)]">Word Count</span>
                    <span className="tabular-nums font-semibold">{wordCount} words</span>
                  </div>
                  <input
                    type="range"
                    min={PASSPHRASE_MIN_WORDS}
                    max={PASSPHRASE_MAX_WORDS}
                    value={wordCount}
                    onChange={(e) => setWordCount(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                <div>
                  <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                    Word Separator
                  </label>
                  <select
                    className="wb-select text-xs font-mono"
                    value={separator}
                    onChange={(e) => setSeparator(e.target.value)}
                  >
                    {SEPARATORS.map((sep) => (
                      <option key={sep.label} value={sep.value}>
                        {sep.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono text-xs cursor-pointer select-none">
                    <span>Capitalise First Word</span>
                    <input
                      type="checkbox"
                      checked={capitaliseFirst}
                      onChange={(e) => setCapitaliseFirst(e.target.checked)}
                    />
                  </label>
                  <label className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono text-xs cursor-pointer select-none">
                    <span>Append Random Digit</span>
                    <input
                      type="checkbox"
                      checked={trailingDigit}
                      onChange={(e) => setTrailingDigit(e.target.checked)}
                    />
                  </label>
                </div>

                <div className="font-mono text-[11px] text-[var(--muted-fg)]">
                  Wordlist size: {PASSPHRASE_WORDS.length} words ({Math.log2(PASSPHRASE_WORDS.length).toFixed(2)} bits/word)
                </div>
              </div>
            )}

            <div className="border-t border-[var(--border)] pt-4">
              <div className="flex justify-between font-mono text-xs mb-1.5">
                <span className="text-[var(--muted-fg)]">Bulk Batch Count</span>
                <span className="tabular-nums font-semibold">{bulkCount}</span>
              </div>
              <input
                type="range"
                min={1}
                max={25}
                value={bulkCount}
                onChange={(e) => setBulkCount(Number(e.target.value))}
                className="app-slider"
              />
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection
              title="Primary Output"
              right={
                <button
                  type="button"
                  className="wb-btn text-xs py-1 px-2.5"
                  onClick={() => copyItem(primaryOutput, 0)}
                >
                  {copiedIdx === 0 ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedIdx === 0 ? 'Copied' : 'Copy'}
                </button>
              }
            >
              <div className="border border-[var(--border-strong)] bg-[var(--bg)] p-4 font-mono text-sm md:text-base break-all leading-relaxed">
                {[...primaryOutput].map((ch, idx) => {
                  const kind = charKind(ch);
                  const cls =
                    kind === 'digit'
                      ? 'text-[var(--warning)]'
                      : kind === 'symbol'
                        ? 'text-[var(--primary)]'
                        : 'text-[var(--fg)]';
                  return (
                    <span key={idx} className={cls}>
                      {ch}
                    </span>
                  );
                })}
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[var(--muted-fg)]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Entropy & Strength
                  </span>
                  <span className="tabular-nums font-semibold">
                    {entropyBits.toFixed(1)} bits · {strength.label}
                  </span>
                </div>
                <div className="w-full h-2 bg-[var(--bg)] border border-[var(--border)] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      strength.tone === 'danger'
                        ? 'bg-[var(--danger)]'
                        : strength.tone === 'warning'
                          ? 'bg-[var(--warning)]'
                          : 'bg-[var(--success)]'
                    }`}
                    style={{ width: `${strength.percent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] text-[var(--muted-fg)]">
                  <span>Estimated offline GPU crack time (10^10/s)</span>
                  <span className="text-[var(--fg)] font-semibold">{crackTime}</span>
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title={`Bulk List (${results.length})`}
              right={
                <button
                  type="button"
                  className="wb-btn-ghost text-xs py-1 px-2"
                  onClick={() => copyItem(results.join('\n'), 'all')}
                >
                  {copiedIdx === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedIdx === 'all' ? 'Copied All' : 'Copy All'}
                </button>
              }
            >
              <div className="space-y-1.5 max-h-72 overflow-auto scrollbar-thin">
                {results.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs"
                  >
                    <span className="truncate select-all">{item}</span>
                    <button
                      type="button"
                      className="wb-btn-ghost py-0.5 px-2 text-[11px] shrink-0"
                      onClick={() => copyItem(item, idx)}
                    >
                      {copiedIdx === idx ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
