'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, Copy } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  TARGET_TIMEZONES,
  type TimeOffsetUnit,
  addTimeOffset,
  diffDates,
  formatInTimezone,
  parseTimeInput,
} from '@/lib/engines/calc-other';
import { useCarryStore } from '@/lib/carry-store';

type CalcTab = 'convert' | 'diff' | 'math';

function toLocalDateTimeInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function TimeCalcTool() {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [tab, setTab] = useState<CalcTab>('convert');

  // Converter state
  const [inputStr, setInputStr] = useState<string>(() => String(Math.floor(Date.now() / 1000)));
  const [epochUnit, setEpochUnit] = useState<'auto' | 's' | 'ms'>('auto');

  // Date Difference state
  const [diffStart, setDiffStart] = useState<string>(() => toLocalDateTimeInputValue(new Date()));
  const [diffEnd, setDiffEnd] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 7 * 86_400_000)),
  );

  // Add/Subtract state
  const [mathBase, setMathBase] = useState<string>(() => toLocalDateTimeInputValue(new Date()));
  const [mathOp, setMathOp] = useState<'add' | 'subtract'>('add');
  const [mathAmount, setMathAmount] = useState<number>(14);
  const [mathUnit, setMathUnit] = useState<TimeOffsetUnit>('days');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const consumeText = useCarryStore((s) => s.consumeText);
  useEffect(() => {
    const carried = consumeText();
    if (!carried) return;
    const t = setTimeout(() => {
      setInputStr(carried.trim());
      setTab('convert');
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live ticking epoch clock
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const parsedDate = useMemo(
    () => parseTimeInput(inputStr, epochUnit),
    [inputStr, epochUnit],
  );

  const diffResult = useMemo(() => {
    const a = new Date(diffStart);
    const b = new Date(diffEnd);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
    return diffDates(a, b);
  }, [diffStart, diffEnd]);

  const mathResultDate = useMemo(() => {
    const base = new Date(mathBase);
    if (Number.isNaN(base.getTime()) || !Number.isFinite(mathAmount)) return null;
    return addTimeOffset(base, mathAmount, mathUnit, mathOp);
  }, [mathBase, mathAmount, mathUnit, mathOp]);

  const copyText = (val: string, key: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const liveSeconds = Math.floor(nowMs / 1000);

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Time & Unix Epoch Calculator"
        subtitle="Convert Unix timestamps (s/ms), ISO 8601, and world timezones, plus date diff & offset math"
        icon="Clock"
        meta={`EPOCH ${liveSeconds}`}
        actions={
          <div className="flex items-center gap-2 px-3 py-1.5 font-mono text-xs">
            <span className="text-[var(--muted-fg)]">Live:</span>
            <span className="tabular-nums font-semibold">{liveSeconds}s</span>
            <button
              type="button"
              className="wb-btn-ghost py-0.5 px-1.5 text-[11px]"
              onClick={() => copyText(String(liveSeconds), 'live-epoch')}
            >
              {copiedKey === 'live-epoch' ? 'Copied' : 'Copy'}
            </button>
          </div>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Calculator Mode
              </div>
              <Segmented<CalcTab>
                value={tab}
                onChange={setTab}
                columns={3}
                options={[
                  { value: 'convert', label: 'Timestamp & TZ' },
                  { value: 'diff', label: 'Date Difference' },
                  { value: 'math', label: 'Add / Subtract' },
                ]}
              />
            </div>

            {tab === 'convert' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                      Unix Epoch (s/ms) or Date String
                    </label>
                    <button
                      type="button"
                      className="wb-btn text-xs py-1 px-2.5"
                      onClick={() => setInputStr(String(Math.floor(Date.now() / 1000)))}
                    >
                      Set Now (s)
                    </button>
                  </div>
                  <input
                    className="wb-input font-mono"
                    value={inputStr}
                    onChange={(e) => setInputStr(e.target.value)}
                    placeholder="1700000000 or 2026-12-03T12:00:00Z"
                  />
                </div>

                <div>
                  <div className="font-mono text-[11px] text-[var(--muted-fg)] mb-1.5">
                    Numeric Epoch Interpretation
                  </div>
                  <Segmented<'auto' | 's' | 'ms'>
                    value={epochUnit}
                    onChange={setEpochUnit}
                    columns={3}
                    options={[
                      { value: 'auto', label: 'Auto (10/13 digits)' },
                      { value: 's', label: 'Seconds (s)' },
                      { value: 'ms', label: 'Milliseconds (ms)' },
                    ]}
                  />
                </div>

                {parsedDate ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {[
                      ['Unix Seconds', String(Math.floor(parsedDate.getTime() / 1000)), 'unix-s'],
                      ['Unix Milliseconds', String(parsedDate.getTime()), 'unix-ms'],
                      ['ISO 8601', parsedDate.toISOString(), 'iso'],
                      ['RFC 2822 / UTC', parsedDate.toUTCString(), 'rfc'],
                    ].map(([label, val, key]) => (
                      <div
                        key={key}
                        className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                            {label}
                          </span>
                          <button
                            type="button"
                            className="wb-btn-ghost py-0 px-1.5 text-[10px]"
                            onClick={() => copyText(val, key)}
                          >
                            {copiedKey === key ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <div className="font-mono text-xs font-semibold break-all tabular-nums">
                          {val}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--danger)]">
                    Invalid timestamp or date string.
                  </div>
                )}
              </div>
            )}

            {tab === 'diff' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Start Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      className="wb-input font-mono text-xs"
                      value={diffStart}
                      onChange={(e) => setDiffStart(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      End Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      className="wb-input font-mono text-xs"
                      value={diffEnd}
                      onChange={(e) => setDiffEnd(e.target.value)}
                    />
                  </div>
                </div>

                {diffResult && (
                  <div className="border border-[var(--border-strong)] bg-[var(--bg)] p-4 space-y-3">
                    <div className="font-mono text-[11px] uppercase text-[var(--muted-fg)]">
                      Duration Breakdown ({diffResult.direction})
                    </div>
                    <div className="font-mono text-base md:text-lg font-bold tabular-nums">
                      {diffResult.days}d {diffResult.hours}h {diffResult.minutes}m {diffResult.seconds}s
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] font-mono text-xs">
                      <div>
                        <span className="text-[var(--muted-fg)] block text-[10px]">Total Hours</span>
                        <span className="tabular-nums font-semibold">{diffResult.totalHours.toLocaleString()}</span>
                      </div>
                      <div>
                        <span className="text-[var(--muted-fg)] block text-[10px]">Total Minutes</span>
                        <span className="tabular-nums font-semibold">{diffResult.totalMinutes.toLocaleString()}</span>
                      </div>
                      <div>
                        <span className="text-[var(--muted-fg)] block text-[10px]">Total Seconds</span>
                        <span className="tabular-nums font-semibold">{diffResult.totalSeconds.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'math' && (
              <div className="space-y-4">
                <div>
                  <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                    Base Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    className="wb-input font-mono text-xs"
                    value={mathBase}
                    onChange={(e) => setMathBase(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="font-mono text-[11px] uppercase text-[var(--muted-fg)] block mb-1">
                      Operation
                    </label>
                    <select
                      className="wb-select text-xs font-mono"
                      value={mathOp}
                      onChange={(e) => setMathOp(e.target.value as 'add' | 'subtract')}
                    >
                      <option value="add">Add (+)</option>
                      <option value="subtract">Subtract (-)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase text-[var(--muted-fg)] block mb-1">
                      Amount
                    </label>
                    <input
                      type="number"
                      className="wb-input font-mono text-xs"
                      value={mathAmount}
                      onChange={(e) => setMathAmount(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase text-[var(--muted-fg)] block mb-1">
                      Unit
                    </label>
                    <select
                      className="wb-select text-xs font-mono"
                      value={mathUnit}
                      onChange={(e) => setMathUnit(e.target.value as TimeOffsetUnit)}
                    >
                      <option value="seconds">Seconds</option>
                      <option value="minutes">Minutes</option>
                      <option value="hours">Hours</option>
                      <option value="days">Days</option>
                      <option value="weeks">Weeks</option>
                      <option value="months">Months</option>
                      <option value="years">Years</option>
                    </select>
                  </div>
                </div>

                {mathResultDate && (
                  <div className="border border-[var(--border-strong)] bg-[var(--bg)] p-4 space-y-2">
                    <div className="font-mono text-[11px] uppercase text-[var(--muted-fg)]">
                      Resulting Date &amp; Timestamp
                    </div>
                    <div className="font-mono text-sm font-bold">
                      {formatInTimezone(mathResultDate)}
                    </div>
                    <div className="font-mono text-xs text-[var(--muted-fg)]">
                      ISO: {mathResultDate.toISOString()} · Unix: {Math.floor(mathResultDate.getTime() / 1000)}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection
              title={
                tab === 'math' && mathResultDate
                  ? 'Resulting Timezone Grid'
                  : 'World Timezone Grid'
              }
            >
              {(() => {
                const target = tab === 'math' ? mathResultDate : parsedDate;
                if (!target) {
                  return (
                    <div className="font-mono text-xs text-[var(--muted-fg)]">
                      Provide a valid date or epoch value.
                    </div>
                  );
                }
                return (
                  <div className="space-y-2">
                    {TARGET_TIMEZONES.map((tz) => {
                      const formatted = formatInTimezone(target, tz.timeZone);
                      return (
                        <div
                          key={tz.id}
                          className="flex items-center justify-between gap-3 border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-[11px] font-semibold text-[var(--muted-fg)]">
                              {tz.label}
                            </div>
                            <div className="font-mono text-xs font-semibold text-[var(--fg)] tabular-nums mt-0.5">
                              {formatted}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="wb-btn-ghost py-1 px-2 text-[11px] shrink-0"
                            onClick={() => copyText(formatted, tz.id)}
                          >
                            {copiedKey === tz.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </WorkbenchSection>

            <WorkbenchSection title="Live Reference Clock">
              <div className="flex items-center gap-2 font-mono text-xs text-[var(--muted-fg)]">
                <CalendarClock className="w-4 h-4 text-[var(--primary)] shrink-0" />
                <span className="tabular-nums">{new Date(nowMs).toISOString()}</span>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
