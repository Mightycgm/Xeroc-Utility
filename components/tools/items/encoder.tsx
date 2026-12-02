'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Trash2 } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  base64ToUtf8,
  computeWebCryptoHashes,
  decodeHtmlEntities,
  encodeHtmlEntities,
  utf8ToBase64,
} from '@/lib/engines/calc-other';
import { useCarryStore } from '@/lib/carry-store';

type EncoderTab = 'base64' | 'url' | 'html' | 'hash';
type Direction = 'encode' | 'decode';

interface HashOutput {
  md5: string;
  sha1: string;
  sha256: string;
  sha512: string;
}

export default function EncoderTool() {
  const [tab, setTab] = useState<EncoderTab>('base64');
  const [direction, setDirection] = useState<Direction>('encode');
  const [input, setInput] = useState('Hello, UtilityHub!');
  const [hashes, setHashes] = useState<HashOutput | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const consumeText = useCarryStore((s) => s.consumeText);
  useEffect(() => {
    const carried = consumeText();
    if (!carried) return;
    const t = setTimeout(() => {
      setInput(carried);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const transformResult = useMemo<{ output: string; error: string }>(() => {
    if (tab === 'hash') return { output: '', error: '' };
    if (!input) return { output: '', error: '' };

    try {
      if (tab === 'base64') {
        const out = direction === 'encode' ? utf8ToBase64(input) : base64ToUtf8(input);
        return { output: out, error: '' };
      }
      if (tab === 'url') {
        const out =
          direction === 'encode' ? encodeURIComponent(input) : decodeURIComponent(input);
        return { output: out, error: '' };
      }
      const out =
        direction === 'encode' ? encodeHtmlEntities(input) : decodeHtmlEntities(input);
      return { output: out, error: '' };
    } catch (err) {
      return {
        output: '',
        error: (err as Error).message || 'Invalid input for decoding.',
      };
    }
  }, [tab, direction, input]);

  useEffect(() => {
    if (tab !== 'hash') return;
    let cancelled = false;

    const runHashes = async () => {
      if (!input) {
        setHashes(null);
        return;
      }
      try {
        const [cryptoJsMod, webHashes] = await Promise.all([
          import('crypto-js'),
          computeWebCryptoHashes(input),
        ]);
        if (cancelled) return;
        const CryptoJS = cryptoJsMod.default;
        setHashes({
          md5: CryptoJS.MD5(input).toString(),
          sha1: webHashes.sha1,
          sha256: webHashes.sha256,
          sha512: webHashes.sha512,
        });
      } catch (err) {
        console.error('Hash computation failed:', err);
      }
    };

    runHashes();
    return () => {
      cancelled = true;
    };
  }, [tab, input]);

  const copyValue = (val: string, key: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const swapInputOutput = () => {
    if (tab === 'hash' || !transformResult.output) return;
    setInput(transformResult.output);
    setDirection((d) => (d === 'encode' ? 'decode' : 'encode'));
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Encoding & Hash Studio"
        subtitle="UTF-8 Base64, URL encoding, HTML entities, and MD5 / SHA-1 / SHA-256 / SHA-512 hashing"
        icon="Shield"
        meta={tab === 'hash' ? 'MD5 + Web Crypto SHA' : `${tab.toUpperCase()} · ${direction}`}
        actions={
          tab !== 'hash' ? (
            <button
              type="button"
              className="wb-btn border-0"
              onClick={() => setDirection((d) => (d === 'encode' ? 'decode' : 'encode'))}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {direction === 'encode' ? 'Mode: Encode' : 'Mode: Decode'}
            </button>
          ) : undefined
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Tool Mode
              </div>
              <Segmented<EncoderTab>
                value={tab}
                onChange={setTab}
                columns={4}
                options={[
                  { value: 'base64', label: 'Base64' },
                  { value: 'url', label: 'URL' },
                  { value: 'html', label: 'HTML Entities' },
                  { value: 'hash', label: 'Hashes' },
                ]}
              />
            </div>

            {tab !== 'hash' && (
              <div className="flex items-center gap-2">
                <Segmented<Direction>
                  value={direction}
                  onChange={setDirection}
                  columns={2}
                  options={[
                    { value: 'encode', label: 'Encode' },
                    { value: 'decode', label: 'Decode' },
                  ]}
                />
                <button
                  type="button"
                  className="wb-btn text-xs shrink-0"
                  disabled={!transformResult.output}
                  onClick={swapInputOutput}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Swap
                </button>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Input Payload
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
                rows={8}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Enter text, encoded string, or payload to hash..."
              />
            </div>
          </div>
        }
        right={
          tab === 'hash' ? (
            <WorkbenchSection title="Cryptographic Digests">
              {hashes ? (
                <div className="space-y-3">
                  {(
                    [
                      ['MD5 (128-bit · crypto-js)', hashes.md5, 'md5'],
                      ['SHA-1 (160-bit · Web Crypto)', hashes.sha1, 'sha1'],
                      ['SHA-256 (256-bit · Web Crypto)', hashes.sha256, 'sha256'],
                      ['SHA-512 (512-bit · Web Crypto)', hashes.sha512, 'sha512'],
                    ] as const
                  ).map(([label, digest, key]) => (
                    <div key={key} className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[var(--muted-fg)]">
                          {label}
                        </span>
                        <button
                          type="button"
                          className="wb-btn-ghost py-0.5 px-2 text-[11px]"
                          onClick={() => copyValue(digest, key)}
                        >
                          {copiedKey === key ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedKey === key ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="font-mono text-xs break-all text-[var(--fg)] select-all">
                        {digest}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="font-mono text-xs text-[var(--muted-fg)]">
                  Enter input text on the left to compute digests.
                </div>
              )}
            </WorkbenchSection>
          ) : (
            <WorkbenchSection
              title="Output"
              right={
                <button
                  type="button"
                  className="wb-btn text-xs py-1 px-2.5"
                  disabled={!transformResult.output}
                  onClick={() => copyValue(transformResult.output, 'output')}
                >
                  {copiedKey === 'output' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'output' ? 'Copied' : 'Copy'}
                </button>
              }
            >
              {transformResult.error ? (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--danger)]">
                  {transformResult.error}
                </div>
              ) : (
                <pre className="font-mono text-xs md:text-sm bg-[var(--bg)] border border-[var(--border)] p-4 whitespace-pre-wrap break-all min-h-[200px] max-h-96 overflow-auto scrollbar-thin">
                  {transformResult.output || 'Output will appear here.'}
                </pre>
              )}
            </WorkbenchSection>
          )
        }
      />
    </WorkbenchFrame>
  );
}
