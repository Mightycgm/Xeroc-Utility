'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { downloadText } from '@/lib/download';
import {
  convertTypoUnit,
  formatNumberClean,
  generateTypeScale,
  MODULAR_SCALES,
  type TypoUnit,
} from '@/lib/engines/text';

const TYPO_UNITS: { unit: TypoUnit; label: string; desc: string }[] = [
  { unit: 'px', label: 'px', desc: 'CSS Pixels' },
  { unit: 'pt', label: 'pt', desc: 'Points (1/72 in)' },
  { unit: 'rem', label: 'rem', desc: 'Root EM' },
  { unit: 'em', label: 'em', desc: 'Relative EM' },
  { unit: 'pc', label: 'pc', desc: 'Picas (12 pt)' },
  { unit: 'mm', label: 'mm', desc: 'Millimetres' },
  { unit: 'in', label: 'in', desc: 'Inches' },
];

export default function TypoCalcTool() {
  // Unit converter state (canonical anchor in px)
  const [anchorValue, setAnchorValue] = useState<string>('16');
  const [anchorUnit, setAnchorUnit] = useState<TypoUnit>('px');
  const [rootPx, setRootPx] = useState<string>('16');
  const [dpi, setDpi] = useState<'96' | '72'>('96');
  const [copiedKey, setCopiedKey] = useState<string>('');

  // Modular scale state
  const [scaleBasePx, setScaleBasePx] = useState<string>('16');
  const [scalePresetId, setScalePresetId] = useState<string>('major-third');
  const [customRatio, setCustomRatio] = useState<string>('1.25');
  const [stepsUp, setStepsUp] = useState<number>(6);
  const [stepsDown, setStepsDown] = useState<number>(2);
  const [specimenText, setSpecimenText] = useState<string>(
    'Typography shapes the voice of every interface.'
  );

  const safeRoot = (() => {
    const n = parseFloat(rootPx);
    return Number.isFinite(n) && n > 0 ? n : 16;
  })();

  const safeDpi = dpi === '72' ? 72 : 96;

  const convertedUnits = useMemo(() => {
    const rawNum = parseFloat(anchorValue);
    const valid = Number.isFinite(rawNum);
    const out: Record<TypoUnit, string> = {
      px: '',
      pt: '',
      rem: '',
      em: '',
      pc: '',
      mm: '',
      in: '',
    };
    for (const { unit } of TYPO_UNITS) {
      if (!valid) {
        out[unit] = '';
      } else if (unit === anchorUnit) {
        out[unit] = anchorValue;
      } else {
        const res = convertTypoUnit(rawNum, anchorUnit, unit, safeRoot, safeDpi);
        out[unit] = formatNumberClean(res, 4);
      }
    }
    return out;
  }, [anchorValue, anchorUnit, safeRoot, safeDpi]);

  const activeRatio = useMemo(() => {
    if (scalePresetId === 'custom') {
      const r = parseFloat(customRatio);
      return Number.isFinite(r) && r > 1 ? r : 1.25;
    }
    return MODULAR_SCALES.find((s) => s.id === scalePresetId)?.ratio || 1.25;
  }, [scalePresetId, customRatio]);

  const scaleSteps = useMemo(() => {
    const base = parseFloat(scaleBasePx);
    return generateTypeScale(
      Number.isFinite(base) && base > 0 ? base : 16,
      activeRatio,
      stepsDown,
      stepsUp,
      safeRoot
    );
  }, [scaleBasePx, activeRatio, stepsDown, stepsUp, safeRoot]);

  const cssVariables = useMemo(() => {
    const lines = [
      `:root {`,
      `  --type-base: ${formatNumberClean(parseFloat(scaleBasePx) || 16, 2)}px;`,
      `  --type-ratio: ${formatNumberClean(activeRatio, 3)};`,
      ...scaleSteps
        .slice()
        .reverse()
        .map(
          (s) =>
            `  --text-${s.token}: ${formatNumberClean(s.rem, 4)}rem; /* ${formatNumberClean(s.px, 2)}px */`
        ),
      `}`,
    ];
    return lines.join('\n');
  }, [scaleBasePx, activeRatio, scaleSteps]);

  const copyText = async (val: string, key: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1200);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Typography Calculator"
        subtitle="Convert pt, px, em, rem, pc, mm, in & build modular type scales"
        icon="Hash"
        meta={`Ratio ${formatNumberClean(activeRatio, 3)} | ${safeDpi} DPI`}
      />

      {/* Part 1: 7-Unit Converter */}
      <WorkbenchSection
        title="Unit Converter (Edit Any Field)"
        right={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-[var(--muted-fg)]">Root (px)</span>
              <input
                type="number"
                min={1}
                step="any"
                className="wb-input w-20 py-1 px-2 font-mono text-xs tabular-nums"
                value={rootPx}
                onChange={(e) => setRootPx(e.target.value)}
              />
            </div>
            <div className="w-36">
              <Segmented
                value={dpi}
                onChange={setDpi}
                columns={2}
                options={[
                  { value: '96', label: '96 DPI' },
                  { value: '72', label: '72 DPI' },
                ]}
              />
            </div>
          </div>
        }
        className="border-b-2 border-[var(--border-strong)]"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {TYPO_UNITS.map(({ unit, label, desc }) => {
            const val = convertedUnits[unit];
            const isAnchor = anchorUnit === unit;
            return (
              <div
                key={unit}
                className={`border p-3 space-y-1.5 ${
                  isAnchor
                    ? 'border-[var(--primary)] bg-[var(--muted)]/50'
                    : 'border-[var(--border)] bg-[var(--bg)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold uppercase text-[var(--fg)]">
                    {label}
                  </span>
                  <button
                    type="button"
                    className="font-mono text-[10px] text-[var(--muted-fg)] hover:text-[var(--primary)] cursor-pointer"
                    onClick={() => copyText(`${val}${unit}`, `u-${unit}`)}
                  >
                    {copiedKey === `u-${unit}` ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  className="wb-input font-mono text-sm font-semibold tabular-nums"
                  value={val}
                  onChange={(e) => {
                    setAnchorUnit(unit);
                    setAnchorValue(e.target.value);
                  }}
                />
                <div className="font-mono text-[10px] text-[var(--muted-fg)] truncate">
                  {desc}
                </div>
              </div>
            );
          })}
        </div>
      </WorkbenchSection>

      {/* Part 2: Modular Type Scale Generator */}
      <WorkbenchSection
        title="Modular Type Scale Generator"
        right={
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="wb-btn py-1 px-2.5 text-xs"
              onClick={() => copyText(cssVariables, 'css-vars')}
            >
              {copiedKey === 'css-vars' ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'css-vars' ? 'Copied CSS' : 'Copy CSS Vars'}</span>
            </button>
            <button
              type="button"
              className="wb-btn-primary py-1 px-2.5 text-xs"
              onClick={() => downloadText(cssVariables, 'type-scale.css', 'text/css;charset=utf-8')}
            >
              <Download className="w-3.5 h-3.5" />
              <span>.css</span>
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 mb-5">
          <div className="md:col-span-2 space-y-1">
            <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
              Base Size (px)
            </label>
            <input
              type="number"
              min={8}
              max={64}
              step="any"
              className="wb-input font-mono text-xs tabular-nums"
              value={scaleBasePx}
              onChange={(e) => setScaleBasePx(e.target.value)}
            />
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
              Scale Ratio
            </label>
            <select
              className="wb-select font-mono text-xs"
              value={scalePresetId}
              onChange={(e) => {
                const nextId = e.target.value;
                setScalePresetId(nextId);
                const found = MODULAR_SCALES.find((s) => s.id === nextId);
                if (found) setCustomRatio(String(found.ratio));
              }}
            >
              {MODULAR_SCALES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.ratio})
                </option>
              ))}
              <option value="custom">Custom Ratio</option>
            </select>
          </div>

          {scalePresetId === 'custom' && (
            <div className="md:col-span-2 space-y-1">
              <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
                Custom Ratio
              </label>
              <input
                type="number"
                min={1.01}
                max={3}
                step={0.01}
                className="wb-input font-mono text-xs tabular-nums"
                value={customRatio}
                onChange={(e) => setCustomRatio(e.target.value)}
              />
            </div>
          )}

          <div className={`${scalePresetId === 'custom' ? 'md:col-span-4' : 'md:col-span-6'} space-y-1`}>
            <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
              Specimen Text
            </label>
            <input
              type="text"
              className="wb-input text-xs"
              value={specimenText}
              onChange={(e) => setSpecimenText(e.target.value)}
              placeholder="Enter preview text..."
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 mb-4 font-mono text-xs text-[var(--muted-fg)]">
          <div className="flex items-center gap-2">
            <span>Steps Up:</span>
            <input
              type="number"
              min={1}
              max={8}
              className="wb-input w-16 py-1 px-2 text-xs tabular-nums"
              value={stepsUp}
              onChange={(e) => setStepsUp(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
            />
          </div>
          <div className="flex items-center gap-2">
            <span>Steps Down:</span>
            <input
              type="number"
              min={0}
              max={4}
              className="wb-input w-16 py-1 px-2 text-xs tabular-nums"
              value={stepsDown}
              onChange={(e) => setStepsDown(Math.max(0, Math.min(4, Number(e.target.value) || 0)))}
            />
          </div>
        </div>

        {/* Live Specimen Table */}
        <div className="border border-[var(--border)] divide-y divide-[var(--border)] bg-[var(--bg)]">
          {scaleSteps.map((s) => {
            const pxRounded = formatNumberClean(s.px, 2);
            const remRounded = formatNumberClean(s.rem, 4);
            const ptRounded = formatNumberClean(s.pt, 2);
            const clampedPreview = Math.min(Math.max(s.px, 8), 96);
            return (
              <div
                key={s.step}
                className={`p-3.5 grid grid-cols-1 lg:grid-cols-[190px_1fr] gap-3 items-baseline ${
                  s.step === 0 ? 'bg-[var(--muted)]/40' : ''
                }`}
              >
                <div className="flex items-center justify-between lg:block font-mono text-xs tabular-nums">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 border border-[var(--border-strong)] bg-[var(--card)] text-[var(--fg)] font-semibold">
                      --text-{s.token}
                    </span>
                    {s.step === 0 && (
                      <span className="text-[10px] uppercase text-[var(--primary)] font-bold">
                        base
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--muted-fg)] lg:mt-1">
                    {pxRounded}px / {remRounded}rem / {ptRounded}pt
                  </div>
                </div>

                <div
                  className="text-[var(--fg)] font-semibold leading-tight overflow-hidden whitespace-nowrap text-ellipsis"
                  style={{ fontSize: `${clampedPreview}px` }}
                  title={`${pxRounded}px`}
                >
                  {specimenText || 'Specimen preview'}
                </div>
              </div>
            );
          })}
        </div>
      </WorkbenchSection>
    </WorkbenchFrame>
  );
}
