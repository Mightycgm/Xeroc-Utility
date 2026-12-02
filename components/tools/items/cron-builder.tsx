'use client';

import React, { useMemo, useState } from 'react';
import { CalendarClock, Check, Clock, Copy, RotateCcw } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  CRON_PRESETS,
  describeCron,
  FIELD_RULES,
  nextRuns,
  parseCron,
  parseField,
  type FieldKind,
  type FieldParse,
} from '@/lib/engines/dev';

type FieldMode = 'every' | 'value' | 'range' | 'step';

interface FieldSubs {
  value: number;
  lo: number;
  hi: number;
  step: number;
}

const DEFAULT_FIELDS: Record<FieldKind, string> = {
  minute: '0',
  hour: '9',
  dom: '*',
  month: '*',
  dow: '1-5',
};

const DEFAULT_SUBS: Record<FieldKind, FieldSubs> = {
  minute: { value: 0, lo: 0, hi: 30, step: 5 },
  hour: { value: 9, lo: 9, hi: 17, step: 2 },
  dom: { value: 1, lo: 1, hi: 15, step: 2 },
  month: { value: 1, lo: 1, hi: 6, step: 2 },
  dow: { value: 1, lo: 1, hi: 5, step: 2 },
};

const MODE_OPTIONS: { value: FieldMode; label: string }[] = [
  { value: 'every', label: 'Every (*)' },
  { value: 'value', label: 'Fixed' },
  { value: 'range', label: 'Range' },
  { value: 'step', label: 'Step' },
];

function modeOf(parse: FieldParse): FieldMode | null {
  if (!parse.ok) return null;
  switch (parse.shape.kind) {
    case 'star':
      return 'every';
    case 'single':
      return 'value';
    case 'step':
      return 'step';
    case 'range':
      return parse.shape.step === 1 ? 'range' : null;
    default:
      return null;
  }
}

function formatRelative(target: Date, now: Date): string {
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return 'now';
  const mins = Math.floor(diffMs / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  if (days > 0) return `in ${days}d ${hours}h`;
  if (hours > 0) return `in ${hours}h ${remMins}m`;
  return `in ${remMins}m`;
}

export default function CronBuilderTool() {
  const [fields, setFields] = useState<Record<FieldKind, string>>(DEFAULT_FIELDS);
  const [boxText, setBoxText] = useState('0 9 * * 1-5');
  const [subs, setSubs] = useState<Record<FieldKind, FieldSubs>>(DEFAULT_SUBS);
  const [copied, setCopied] = useState(false);

  const parsed = useMemo(() => parseCron(boxText), [boxText]);

  const description = useMemo(
    () => (parsed.ok ? describeCron(parsed.fields) : null),
    [parsed]
  );

  const runs = useMemo(() => {
    if (!parsed.ok) return [];
    const now = new Date();
    const fmt = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return nextRuns(parsed, 6, now).map((date, idx) => ({
      idx: idx + 1,
      formatted: fmt.format(date),
      iso: date.toISOString(),
      relative: formatRelative(date, now),
    }));
  }, [parsed]);

  const timeZone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local',
    []
  );

  const writeFields = (next: Record<FieldKind, string>) => {
    setFields(next);
    setBoxText(FIELD_RULES.map((r) => next[r.kind]).join(' '));
    setSubs((prev) => {
      const updated = { ...prev };
      for (const rule of FIELD_RULES) {
        const p = parseField(next[rule.kind], rule);
        if (!p.ok) continue;
        if (p.shape.kind === 'single') {
          updated[rule.kind] = { ...updated[rule.kind], value: p.shape.value };
        } else if (p.shape.kind === 'range') {
          updated[rule.kind] = {
            ...updated[rule.kind],
            lo: p.shape.lo,
            hi: p.shape.hi,
            step: p.shape.step,
          };
        } else if (p.shape.kind === 'step') {
          updated[rule.kind] = { ...updated[rule.kind], step: p.shape.step };
        }
      }
      return updated;
    });
  };

  const handleBoxChange = (raw: string) => {
    setBoxText(raw);
    const parts = raw.trim().split(/\s+/).filter(Boolean);
    if (parts.length !== 5) return;
    writeFields({
      minute: parts[0]!,
      hour: parts[1]!,
      dom: parts[2]!,
      month: parts[3]!,
      dow: parts[4]!,
    });
  };

  const handleFieldText = (kind: FieldKind, val: string) => {
    writeFields({ ...fields, [kind]: val.trim() || '*' });
  };

  const handleModeChange = (kind: FieldKind, mode: FieldMode) => {
    const s = subs[kind];
    const expr =
      mode === 'every'
        ? '*'
        : mode === 'value'
          ? String(s.value)
          : mode === 'range'
            ? `${s.lo}-${s.hi}`
            : `*/${s.step}`;
    writeFields({ ...fields, [kind]: expr });
  };

  const handleSubChange = (kind: FieldKind, key: keyof FieldSubs, raw: string) => {
    const rule = FIELD_RULES.find((r) => r.kind === kind)!;
    const num = parseInt(raw, 10);
    if (Number.isNaN(num)) return;
    const min = key === 'step' ? 1 : rule.min;
    const max = key === 'step' ? rule.rangeMax - rule.min + 1 : rule.max;
    const clamped = Math.min(Math.max(num, min), max);

    const nextSub = { ...subs[kind], [key]: clamped };
    if (key === 'lo' && nextSub.lo > nextSub.hi) nextSub.hi = nextSub.lo;
    if (key === 'hi' && nextSub.hi < nextSub.lo) nextSub.lo = nextSub.hi;

    setSubs((prev) => ({ ...prev, [kind]: nextSub }));

    const currentParse = parseField(fields[kind], rule);
    const currentMode = modeOf(currentParse);
    let expr = fields[kind];
    if (key === 'value' || currentMode === 'value') {
      expr = String(nextSub.value);
    } else if (key === 'step' || currentMode === 'step') {
      expr = `*/${nextSub.step}`;
    } else if (key === 'lo' || key === 'hi' || currentMode === 'range') {
      expr = `${nextSub.lo}-${nextSub.hi}`;
    }
    setFields((prev) => {
      const updated = { ...prev, [kind]: expr };
      setBoxText(FIELD_RULES.map((r) => updated[r.kind]).join(' '));
      return updated;
    });
  };

  const copyExpression = () => {
    const text = parsed.ok ? parsed.expression : boxText;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const resetDefault = () => {
    writeFields(DEFAULT_FIELDS);
  };

  const parts = boxText.trim().split(/\s+/).filter(Boolean);
  const arityError = parts.length !== 5;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Cron Expression Builder"
        subtitle="Visual 5-field Vixie cron builder, plain-English decoder & next 6 run times"
        icon="CalendarClock"
        meta={timeZone}
        actions={
          <>
            <button type="button" onClick={resetDefault} className="wb-btn-ghost px-3">
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={copyExpression}
              className="wb-btn-primary px-4"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Cron'}
            </button>
          </>
        }
      />

      {/* Expression Bar & Human Summary */}
      <div className="p-4 md:p-5 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5">
            <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
              Cron Expression (MIN HOUR DOM MON DOW)
            </label>
            <input
              type="text"
              value={boxText}
              onChange={(e) => handleBoxChange(e.target.value)}
              spellCheck={false}
              aria-label="Cron expression"
              className={`wb-input font-mono text-base font-bold tracking-wider ${
                !parsed.ok ? 'border-[var(--danger)]' : ''
              }`}
              placeholder="* * * * *"
            />
          </div>
          <div className="md:col-span-7">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
              Schedule Summary
            </span>
            <div className="border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5 min-h-[42px] flex items-center">
              {parsed.ok && description ? (
                <p className="text-sm font-medium text-[var(--fg)]">{description}</p>
              ) : (
                <p className="font-mono text-xs text-[var(--danger)]">
                  {arityError
                    ? `Expected 5 fields (minute, hour, day, month, weekday); got ${parts.length}.`
                    : parsed.fields
                        .map((f, i) =>
                          f.ok ? null : `${FIELD_RULES[i]!.label}: ${f.error.text}${f.error.data ? ` (${f.error.data})` : ''}`
                        )
                        .filter(Boolean)
                        .join(' | ')}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mr-1">
            Presets:
          </span>
          {CRON_PRESETS.map((preset) => {
            const active = parsed.ok && parsed.expression === preset.expr;
            return (
              <button
                key={preset.expr}
                type="button"
                onClick={() => handleBoxChange(preset.expr)}
                title={preset.hint}
                className={`px-2.5 py-1 font-mono text-xs border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
                }`}
              >
                {preset.label}{' '}
                <span className="opacity-75">({preset.expr})</span>
              </button>
            );
          })}
        </div>
      </div>

      <WorkbenchSplit
        left={
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                5-Field Visual Editor
              </span>
              <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                Supports *, ranges (1-5), steps (*/5), lists (1,15) &amp; names (MON-FRI, JAN)
              </span>
            </div>

            <div className="divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--bg)]">
              {FIELD_RULES.map((rule) => {
                const source = fields[rule.kind];
                const fieldParse = parseField(source, rule);
                const mode = modeOf(fieldParse);
                const sub = subs[rule.kind];

                return (
                  <div key={rule.kind} className="p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 bg-[var(--muted)] border border-[var(--border)] text-[var(--primary)]">
                          {rule.shortLabel}
                        </span>
                        <span className="text-sm font-semibold text-[var(--fg)]">
                          {rule.label}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                          ({rule.min}-{rule.max})
                        </span>
                      </div>

                      <div className="w-28">
                        <input
                          type="text"
                          value={source}
                          onChange={(e) => handleFieldText(rule.kind, e.target.value)}
                          aria-label={`${rule.label} expression`}
                          className={`wb-input font-mono text-xs text-center font-semibold py-1 ${
                            !fieldParse.ok ? 'border-[var(--danger)]' : ''
                          }`}
                        />
                      </div>
                    </div>

                    <Segmented
                      value={(mode ?? 'every') as FieldMode}
                      onChange={(nextMode) => handleModeChange(rule.kind, nextMode)}
                      options={MODE_OPTIONS}
                      columns={4}
                    />

                    {mode === 'value' && (
                      <div className="flex items-center gap-3 pt-1">
                        <label className="font-mono text-xs text-[var(--muted-fg)] shrink-0">
                          At {rule.label.toLowerCase()}:
                        </label>
                        <input
                          type="number"
                          min={rule.min}
                          max={rule.max}
                          value={sub.value}
                          onChange={(e) => handleSubChange(rule.kind, 'value', e.target.value)}
                          className="wb-input font-mono text-xs w-24 py-1"
                        />
                      </div>
                    )}

                    {mode === 'range' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <label className="font-mono text-xs text-[var(--muted-fg)]">From</label>
                        <input
                          type="number"
                          min={rule.min}
                          max={rule.max}
                          value={sub.lo}
                          onChange={(e) => handleSubChange(rule.kind, 'lo', e.target.value)}
                          className="wb-input font-mono text-xs w-20 py-1"
                        />
                        <label className="font-mono text-xs text-[var(--muted-fg)]">to</label>
                        <input
                          type="number"
                          min={rule.min}
                          max={rule.max}
                          value={sub.hi}
                          onChange={(e) => handleSubChange(rule.kind, 'hi', e.target.value)}
                          className="wb-input font-mono text-xs w-20 py-1"
                        />
                      </div>
                    )}

                    {mode === 'step' && (
                      <div className="flex items-center gap-2 pt-1">
                        <label className="font-mono text-xs text-[var(--muted-fg)]">Every</label>
                        <input
                          type="number"
                          min={1}
                          max={rule.rangeMax - rule.min + 1}
                          value={sub.step}
                          onChange={(e) => handleSubChange(rule.kind, 'step', e.target.value)}
                          className="wb-input font-mono text-xs w-20 py-1"
                        />
                        <span className="font-mono text-xs text-[var(--muted-fg)]">
                          {rule.label.toLowerCase()}(s)
                        </span>
                      </div>
                    )}

                    {!fieldParse.ok && (
                      <p className="font-mono text-[11px] text-[var(--danger)]">
                        {fieldParse.error.text}
                        {fieldParse.error.data ? `: ${fieldParse.error.data}` : ''}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection
              title="Next 6 Execution Timestamps"
              right={
                <span className="font-mono text-[11px] text-[var(--muted-fg)] flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {timeZone}
                </span>
              }
            >
              {runs.length > 0 ? (
                <div className="divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--bg)]">
                  {runs.map((run) => (
                    <div
                      key={run.idx}
                      className="px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] text-[var(--muted-fg)] w-4 tabular-nums">
                          #{run.idx}
                        </span>
                        <span className="font-mono text-xs font-medium text-[var(--fg)] tabular-nums truncate">
                          {run.formatted}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--primary)] shrink-0 tabular-nums">
                        {run.relative}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--muted-fg)]">
                  Fix expression errors or choose a valid schedule to compute upcoming runs.
                </div>
              )}
            </WorkbenchSection>

            <WorkbenchSection title="Syntax Quick Reference">
              <div className="space-y-2 font-mono text-xs">
                <div className="grid grid-cols-3 gap-2 py-1 border-b border-[var(--border)] text-[var(--muted-fg)]">
                  <span>Token</span>
                  <span className="col-span-2">Meaning</span>
                </div>
                {[
                  ['*', 'Any value in field'],
                  ['*/5', 'Every 5th unit starting from min'],
                  ['1-5', 'Inclusive range (e.g. Mon-Fri)'],
                  ['0,15,30', 'Comma-separated list of values'],
                  ['MON-FRI', 'Named weekdays (SUN=0 or 7 .. SAT=6)'],
                  ['JAN-DEC', 'Named months (1 .. 12)'],
                ].map(([token, desc]) => (
                  <div key={token} className="grid grid-cols-3 gap-2 py-0.5">
                    <code className="text-[var(--primary)] font-semibold">{token}</code>
                    <span className="col-span-2 text-[var(--muted-fg)]">{desc}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t border-[var(--border)] flex items-center gap-2 text-[11px] font-mono text-[var(--muted-fg)]">
                <CalendarClock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                <span>
                  When both Day of Month and Day of Week are restricted, Vixie cron triggers when either matches.
                </span>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
