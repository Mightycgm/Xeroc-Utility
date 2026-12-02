'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import {
  UNIT_CATEGORIES,
  type UnitCategoryKey,
  convertUnitValue,
  formatConvertedNumber,
} from '@/lib/engines/calc-other';

export default function UnitConverterTool() {
  const [categoryId, setCategoryId] = useState<UnitCategoryKey>('length');
  const [fromUnit, setFromUnit] = useState('m');
  const [toUnit, setToUnit] = useState('ft');
  const [fromValue, setFromValue] = useState('1');
  const [toValue, setToValue] = useState(() => {
    const cat = UNIT_CATEGORIES[0];
    const conv = convertUnitValue(cat, 1, 'm', 'ft');
    return conv !== null ? formatConvertedNumber(conv) : '';
  });
  const [lastEdited, setLastEdited] = useState<'from' | 'to'>('from');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const category = useMemo(
    () => UNIT_CATEGORIES.find((c) => c.id === categoryId) ?? UNIT_CATEGORIES[0],
    [categoryId],
  );

  const handleCategoryChange = (nextId: UnitCategoryKey) => {
    const nextCat = UNIT_CATEGORIES.find((c) => c.id === nextId) ?? UNIT_CATEGORIES[0];
    const nextFrom = nextCat.units[0].id;
    const nextTo = nextCat.units[Math.min(1, nextCat.units.length - 1)].id;
    setCategoryId(nextId);
    setFromUnit(nextFrom);
    setToUnit(nextTo);
    setFromValue('1');
    setLastEdited('from');
    const conv = convertUnitValue(nextCat, 1, nextFrom, nextTo);
    setToValue(conv !== null ? formatConvertedNumber(conv) : '');
  };

  const handleFromChange = (raw: string) => {
    setFromValue(raw);
    setLastEdited('from');
    const num = parseFloat(raw);
    if (raw.trim() === '' || Number.isNaN(num)) {
      setToValue('');
      return;
    }
    const conv = convertUnitValue(category, num, fromUnit, toUnit);
    setToValue(conv !== null ? formatConvertedNumber(conv) : '');
  };

  const handleToChange = (raw: string) => {
    setToValue(raw);
    setLastEdited('to');
    const num = parseFloat(raw);
    if (raw.trim() === '' || Number.isNaN(num)) {
      setFromValue('');
      return;
    }
    const conv = convertUnitValue(category, num, toUnit, fromUnit);
    setFromValue(conv !== null ? formatConvertedNumber(conv) : '');
  };

  const handleFromUnitChange = (nextFrom: string) => {
    setFromUnit(nextFrom);
    if (lastEdited === 'from') {
      const num = parseFloat(fromValue);
      if (!Number.isNaN(num)) {
        const conv = convertUnitValue(category, num, nextFrom, toUnit);
        setToValue(conv !== null ? formatConvertedNumber(conv) : '');
      }
    } else {
      const num = parseFloat(toValue);
      if (!Number.isNaN(num)) {
        const conv = convertUnitValue(category, num, toUnit, nextFrom);
        setFromValue(conv !== null ? formatConvertedNumber(conv) : '');
      }
    }
  };

  const handleToUnitChange = (nextTo: string) => {
    setToUnit(nextTo);
    if (lastEdited === 'from') {
      const num = parseFloat(fromValue);
      if (!Number.isNaN(num)) {
        const conv = convertUnitValue(category, num, fromUnit, nextTo);
        setToValue(conv !== null ? formatConvertedNumber(conv) : '');
      }
    } else {
      const num = parseFloat(toValue);
      if (!Number.isNaN(num)) {
        const conv = convertUnitValue(category, num, nextTo, fromUnit);
        setFromValue(conv !== null ? formatConvertedNumber(conv) : '');
      }
    }
  };

  const swapUnits = () => {
    const prevFrom = fromUnit;
    const prevTo = toUnit;
    setFromUnit(prevTo);
    setToUnit(prevFrom);
    const num = parseFloat(fromValue);
    if (!Number.isNaN(num)) {
      const conv = convertUnitValue(category, num, prevTo, prevFrom);
      setToValue(conv !== null ? formatConvertedNumber(conv) : '');
    }
  };

  const allUnitsBreakdown = useMemo(() => {
    const num = parseFloat(fromValue);
    if (Number.isNaN(num)) return [];
    return category.units.map((u) => {
      const conv = convertUnitValue(category, num, fromUnit, u.id);
      return {
        ...u,
        formatted: conv !== null ? formatConvertedNumber(conv) : '-',
      };
    });
  }, [category, fromValue, fromUnit]);

  const copyUnitVal = (val: string, id: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1400);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Unit Converter"
        subtitle="Bidirectional conversion across Length, Weight/Mass, Temperature, Area, Volume, Speed, Data Storage, and Time"
        icon="Scale"
        meta={category.label}
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Category
              </div>
              <Segmented<UnitCategoryKey>
                value={categoryId}
                onChange={handleCategoryChange}
                columns={4}
                options={UNIT_CATEGORIES.map((c) => ({
                  value: c.id,
                  label: c.label,
                }))}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-end">
              <div className="md:col-span-5 space-y-2">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                  From
                </label>
                <select
                  className="wb-select font-mono text-xs"
                  value={fromUnit}
                  onChange={(e) => handleFromUnitChange(e.target.value)}
                >
                  {category.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.symbol})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  className="wb-input font-mono text-base tabular-nums"
                  value={fromValue}
                  onChange={(e) => handleFromChange(e.target.value)}
                  placeholder="0"
                />
              </div>

              <div className="md:col-span-1 flex justify-center pb-1">
                <button
                  type="button"
                  onClick={swapUnits}
                  className="wb-btn p-2.5"
                  title="Swap units"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>
              </div>

              <div className="md:col-span-5 space-y-2">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                  To
                </label>
                <select
                  className="wb-select font-mono text-xs"
                  value={toUnit}
                  onChange={(e) => handleToUnitChange(e.target.value)}
                >
                  {category.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.symbol})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  className="wb-input font-mono text-base tabular-nums"
                  value={toValue}
                  onChange={(e) => handleToChange(e.target.value)}
                  placeholder="0"
                />
              </div>
            </div>

            <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 font-mono text-xs flex items-center justify-between gap-3">
              <span className="text-[var(--muted-fg)]">Bidirectional</span>
              <span className="font-semibold tabular-nums">
                {fromValue || '0'} {category.units.find((u) => u.id === fromUnit)?.symbol} ={' '}
                {toValue || '0'} {category.units.find((u) => u.id === toUnit)?.symbol}
              </span>
            </div>
          </div>
        }
        right={
          <WorkbenchSection title={`All ${category.label} Equivalents`}>
            {allUnitsBreakdown.length === 0 ? (
              <div className="font-mono text-xs text-[var(--muted-fg)]">
                Enter a numeric value on the left to view all unit equivalents.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[420px] overflow-auto scrollbar-thin">
                {allUnitsBreakdown.map((u) => (
                  <div
                    key={u.id}
                    className={`flex items-center justify-between gap-2 border px-3 py-2 font-mono text-xs ${
                      u.id === toUnit
                        ? 'border-[var(--primary)] bg-[var(--muted)]'
                        : 'border-[var(--border)] bg-[var(--bg)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[var(--muted-fg)]">{u.name}</span>
                      <span className="ml-1.5 text-[10px] text-[var(--muted-fg)]">({u.symbol})</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold tabular-nums text-[var(--fg)]">
                        {u.formatted}
                      </span>
                      <button
                        type="button"
                        className="wb-btn-ghost py-0.5 px-1.5 text-[10px]"
                        onClick={() => copyUnitVal(u.formatted, u.id)}
                      >
                        {copiedId === u.id ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </WorkbenchSection>
        }
      />
    </WorkbenchFrame>
  );
}
