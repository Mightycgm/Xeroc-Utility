'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Sparkles, Trash2 } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  atbash,
  autoDetectCipher,
  binaryToText,
  caesarShift,
  morseToText,
  rot13,
  textToBinary,
  textToMorse,
  vigenere,
} from '@/lib/engines/calc-other';
import { useCarryStore } from '@/lib/carry-store';

type CipherMode = 'auto' | 'caesar' | 'rot13' | 'atbash' | 'vigenere' | 'morse' | 'binary';
type Direction = 'decode' | 'encode';

const CIPHER_TABS: { value: CipherMode; label: string }[] = [
  { value: 'auto', label: 'Auto-Detect' },
  { value: 'caesar', label: 'Caesar' },
  { value: 'rot13', label: 'ROT13' },
  { value: 'atbash', label: 'Atbash' },
  { value: 'vigenere', label: 'Vigenere' },
  { value: 'morse', label: 'Morse' },
  { value: 'binary', label: 'Binary' },
];

const SAMPLES: { label: string; mode: CipherMode; text: string }[] = [
  {
    label: 'Caesar (+7)',
    mode: 'auto',
    text: 'AOL XBPJR IYVDU MVE QBTWZ VCLY AOL SHGF KVN',
  },
  {
    label: 'ROT13',
    mode: 'auto',
    text: 'Abj vf gur jvagre bs bhe qvfpbagrag znqr tybevbhf fhzzre',
  },
  {
    label: 'Atbash',
    mode: 'atbash',
    text: 'Gsv jfrxp yildm ulc qfnkh levi gsv ozab wlt',
  },
  {
    label: 'Morse',
    mode: 'auto',
    text: '.... . .-.. .-.. --- / .-- --- .-. .-.. -..',
  },
  {
    label: 'Binary',
    mode: 'auto',
    text: '01001000 01100101 01101100 01101100 01101111',
  },
];

export default function DecoderTool() {
  const [mode, setMode] = useState<CipherMode>('auto');
  const [direction, setDirection] = useState<Direction>('decode');
  const [input, setInput] = useState('AOL XBPJR IYVDU MVE QBTWZ VCLY AOL SHGF KVN');
  const [caesarKey, setCaesarKey] = useState(7);
  const [vigenereKey, setVigenereKey] = useState('SECRET');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const consumeText = useCarryStore((s) => s.consumeText);
  useEffect(() => {
    const carried = consumeText();
    if (!carried) return;
    const t = setTimeout(() => {
      setInput(carried);
      setMode('auto');
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const autoCandidates = useMemo(() => {
    if (mode !== 'auto') return [];
    return autoDetectCipher(input);
  }, [mode, input]);

  const directOutput = useMemo(() => {
    if (mode === 'auto') {
      return autoCandidates[0]?.plaintext ?? '';
    }
    if (!input) return '';
    switch (mode) {
      case 'caesar':
        return caesarShift(input, direction === 'encode' ? caesarKey : -caesarKey);
      case 'rot13':
        return rot13(input);
      case 'atbash':
        return atbash(input);
      case 'vigenere':
        return vigenere(input, vigenereKey, direction);
      case 'morse':
        return direction === 'encode' ? textToMorse(input) : morseToText(input);
      case 'binary':
        try {
          return direction === 'encode' ? textToBinary(input) : binaryToText(input);
        } catch {
          return 'Invalid binary sequence';
        }
    }
  }, [mode, input, direction, caesarKey, vigenereKey, autoCandidates]);

  const copyText = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Classical Cipher & Decoder"
        subtitle="Encode, decode, and frequency-score Caesar, ROT13, Atbash, Vigenere, Morse, and Binary text"
        icon="KeyRound"
        meta={mode === 'auto' ? 'Auto-Detect' : `${mode.toUpperCase()} · ${direction}`}
        actions={
          mode !== 'auto' && mode !== 'rot13' && mode !== 'atbash' ? (
            <button
              type="button"
              className="wb-btn border-0"
              onClick={() => setDirection((d) => (d === 'decode' ? 'encode' : 'decode'))}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {direction === 'decode' ? 'Mode: Decode' : 'Mode: Encode'}
            </button>
          ) : undefined
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Cipher / Detection Mode
              </div>
              <Segmented<CipherMode>
                value={mode}
                onChange={setMode}
                columns={4}
                options={CIPHER_TABS}
              />
            </div>

            {mode === 'caesar' && (
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="text-[var(--muted-fg)]">Shift Offset</span>
                  <span className="tabular-nums font-semibold">
                    {direction === 'encode' ? `+${caesarKey}` : `-${caesarKey}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={25}
                  value={caesarKey}
                  onChange={(e) => setCaesarKey(Number(e.target.value))}
                  className="app-slider"
                />
              </div>
            )}

            {mode === 'vigenere' && (
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-1.5">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                  Vigenere Keyword (A-Z)
                </label>
                <input
                  className="wb-input font-mono uppercase"
                  value={vigenereKey}
                  onChange={(e) => setVigenereKey(e.target.value)}
                  placeholder="SECRET"
                />
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Input Text
                </label>
                <button
                  type="button"
                  className="wb-btn-ghost text-xs py-1 px-2"
                  onClick={() => setInput('')}
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              </div>
              <textarea
                className="wb-textarea"
                rows={7}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste ciphertext or plaintext here..."
              />
            </div>

            <div className="space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                Sample Payloads
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLES.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    className="wb-btn text-xs py-1 px-2.5"
                    onClick={() => {
                      setInput(s.text);
                      setMode(s.mode);
                      setDirection('decode');
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection
              title={mode === 'auto' ? 'Best Auto-Detected Match' : 'Result'}
              right={
                <button
                  type="button"
                  className="wb-btn text-xs py-1 px-2.5"
                  onClick={() => copyText(directOutput, 'primary')}
                >
                  {copiedKey === 'primary' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'primary' ? 'Copied' : 'Copy'}
                </button>
              }
            >
              {mode === 'auto' && autoCandidates[0] && (
                <div className="mb-2 flex items-center justify-between font-mono text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[var(--primary)] font-semibold">
                    <Sparkles className="w-3.5 h-3.5" />
                    {autoCandidates[0].method}
                  </span>
                  <span className="text-[var(--muted-fg)] tabular-nums">
                    Score {autoCandidates[0].score.toFixed(2)}
                  </span>
                </div>
              )}
              <pre className="font-mono text-xs md:text-sm bg-[var(--bg)] border border-[var(--border)] p-3.5 whitespace-pre-wrap break-words min-h-[120px] max-h-64 overflow-auto scrollbar-thin">
                {directOutput || 'Enter text on the left to process.'}
              </pre>
            </WorkbenchSection>

            {mode === 'auto' && autoCandidates.length > 1 && (
              <WorkbenchSection title="All Ranked Candidates (English Frequency Score)">
                <div className="space-y-2 max-h-80 overflow-auto scrollbar-thin">
                  {autoCandidates.map((cand, idx) => (
                    <div
                      key={`${cand.method}-${idx}`}
                      className="border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-[var(--fg)]">
                          #{idx + 1} {cand.method}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[var(--muted-fg)] tabular-nums">
                            {cand.score.toFixed(2)}
                          </span>
                          <button
                            type="button"
                            className="wb-btn-ghost py-0.5 px-1.5 text-[11px]"
                            onClick={() => copyText(cand.plaintext, `cand-${idx}`)}
                          >
                            {copiedKey === `cand-${idx}` ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>
                      <p className="font-mono text-xs text-[var(--muted-fg)] break-words line-clamp-2">
                        {cand.plaintext}
                      </p>
                    </div>
                  ))}
                </div>
              </WorkbenchSection>
            )}
          </>
        }
      />
    </WorkbenchFrame>
  );
}
