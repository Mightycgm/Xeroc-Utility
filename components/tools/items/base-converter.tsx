'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  type RadixBase,
  formatBigIntBases,
  parseBigIntBase,
} from '@/lib/engines/calc-other';
import { useCarryStore } from '@/lib/carry-store';

interface FieldState {
  decimal: string;
  hex: string;
  binary: string;
  octal: string;
}

function groupBinary(bin: string): string {
  const neg = bin.startsWith('-');
  const raw = neg ? bin.slice(1) : bin;
  const padLen = Math.ceil(raw.length / 4) * 4;
  const padded = raw.padStart(padLen, '0');
  const grouped = (padded.match(/.{1,4}/g) || []).join(' ');
  return neg ? `-${grouped}` : grouped;
}

const PRESETS: { label: string; base: RadixBase; value: string }[] = [
  { label: '0xFF (255)', base: 16, value: 'FF' },
  { label: '16-bit Max', base: 10, value: '65535' },
  { label: '32-bit Max', base: 10, value: '4294967295' },
  { label: '64-bit Max (u64)', base: 10, value: '18446744073709551615' },
  { label: '0xDEADBEEF', base: 16, value: 'DEADBEEF' },
  { label: 'ASCII "Hello"', base: 16, value: '48656C6C6F' },
];

export default function BaseConverterTool() {
  const [fields, setFields] = useState<FieldState>({
    decimal: '255',
    hex: 'FF',
    binary: '11111111',
    octal: '377',
  });
  const [activeBase, setActiveBase] = useState<RadixBase>(10);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const updateFromBase = (raw: string, base: RadixBase) => {
    setActiveBase(base);
    const keyMap: Record<RadixBase, keyof FieldState> = {
      10: 'decimal',
      16: 'hex',
      2: 'binary',
      8: 'octal',
    };
    const activeKey = keyMap[base];

    if (!raw.trim()) {
      setFields({ decimal: '', hex: '', binary: '', octal: '' });
      setError('');
      return;
    }

    const parsed = parseBigIntBase(raw, base);
    if (parsed === null) {
      setFields((prev) => ({ ...prev, [activeKey]: raw }));
      setError(`Invalid base-${base} integer.`);
      return;
    }

    const formatted = formatBigIntBases(parsed);
    setFields({
      decimal: base === 10 ? raw : formatted.decimal,
      hex: base === 16 ? raw : formatted.hex,
      binary: base === 2 ? raw : formatted.binary,
      octal: base === 8 ? raw : formatted.octal,
    });
    setError('');
  };

  const consumeText = useCarryStore((s) => s.consumeText);
  useEffect(() => {
    const carried = consumeText();
    if (!carried) return;
    const trimmed = carried.trim();
    const t = setTimeout(() => {
      if (/^0x[0-9a-fA-F]+$/i.test(trimmed)) {
        updateFromBase(trimmed, 16);
      } else if (/^0b[01]+$/i.test(trimmed)) {
        updateFromBase(trimmed, 2);
      } else if (/^-?\d+$/.test(trimmed)) {
        updateFromBase(trimmed, 10);
      }
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentInfo = useMemo(() => {
    const keyMap: Record<RadixBase, keyof FieldState> = {
      10: 'decimal',
      16: 'hex',
      2: 'binary',
      8: 'octal',
    };
    const parsed = parseBigIntBase(fields[keyMap[activeBase]], activeBase);
    if (parsed === null) return null;
    return formatBigIntBases(parsed);
  }, [fields, activeBase]);

  const copyVal = (val: string, key: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const baseInputs: { base: RadixBase; key: keyof FieldState; label: string; prefix: string; placeholder: string }[] = [
    { base: 10, key: 'decimal', label: 'Decimal (Base 10)', prefix: 'DEC', placeholder: 'e.g. 18446744073709551615' },
    { base: 16, key: 'hex', label: 'Hexadecimal (Base 16)', prefix: '0x', placeholder: 'e.g. DEADBEEF' },
    { base: 2, key: 'binary', label: 'Binary (Base 2)', prefix: '0b', placeholder: 'e.g. 11111111' },
    { base: 8, key: 'octal', label: 'Octal (Base 8)', prefix: '0o', placeholder: 'e.g. 377' },
  ];

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Number Base Converter"
        subtitle="Real-time BigInt converter for Decimal, Hexadecimal, Binary, and Octal (64-bit & arbitrary precision)"
        icon="Binary"
        meta={currentInfo ? `${currentInfo.bitLength} bits` : 'BigInt'}
        actions={
          <button
            type="button"
            className="wb-btn border-0"
            onClick={() => updateFromBase('', 10)}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {baseInputs.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                    {item.label}
                  </label>
                  <button
                    type="button"
                    className="wb-btn-ghost py-0.5 px-2 text-[11px]"
                    disabled={!fields[item.key]}
                    onClick={() => copyVal(fields[item.key], item.key)}
                  >
                    {copiedKey === item.key ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedKey === item.key ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="flex items-stretch">
                  <span className="border border-r-0 border-[var(--border)] bg-[var(--muted)] px-3 flex items-center font-mono text-xs text-[var(--muted-fg)] select-none">
                    {item.prefix}
                  </span>
                  <input
                    className="wb-input font-mono"
                    value={fields[item.key]}
                    onChange={(e) => updateFromBase(e.target.value, item.base)}
                    placeholder={item.placeholder}
                  />
                </div>
              </div>
            ))}

            {error && (
              <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}

            <div className="pt-2 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                Quick Presets
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="wb-btn text-xs py-1 px-2.5 font-mono"
                    onClick={() => updateFromBase(p.value, p.base)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Bit Width & Range">
              {currentInfo ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      Bit Length
                    </div>
                    <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                      {currentInfo.bitLength} bits
                    </div>
                  </div>
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      Byte Width
                    </div>
                    <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                      {currentInfo.byteLength} bytes
                    </div>
                  </div>
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      Signed 64-bit (int64)
                    </div>
                    <div
                      className={`font-mono text-xs font-semibold mt-1 ${
                        currentInfo.fitsSigned64 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                      }`}
                    >
                      {currentInfo.fitsSigned64 ? 'Within range' : 'Exceeds int64'}
                    </div>
                  </div>
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      Unsigned 64-bit (uint64)
                    </div>
                    <div
                      className={`font-mono text-xs font-semibold mt-1 ${
                        currentInfo.fitsUnsigned64 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                      }`}
                    >
                      {currentInfo.fitsUnsigned64 ? 'Within range' : 'Exceeds uint64'}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="font-mono text-xs text-[var(--muted-fg)]">
                  Enter a valid integer to inspect bit metrics.
                </div>
              )}
            </WorkbenchSection>

            <WorkbenchSection title="Grouped Nibble Binary">
              <pre className="font-mono text-xs bg-[var(--bg)] border border-[var(--border)] p-3 whitespace-pre-wrap break-all text-[var(--fg)]">
                {currentInfo ? groupBinary(currentInfo.binary) : '-'}
              </pre>
            </WorkbenchSection>

            <WorkbenchSection title="Big-Endian ASCII Byte Preview">
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-sm tracking-widest break-all">
                {currentInfo ? currentInfo.asciiPreview || '-' : '-'}
              </div>
              <p className="font-mono text-[11px] text-[var(--muted-fg)] mt-2">
                Printable ASCII bytes (0x20-0x7E) rendered directly; non-printable bytes shown as dots.
              </p>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
