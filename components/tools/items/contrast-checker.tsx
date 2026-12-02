'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import {
  ArrowLeftRight,
  Check,
  Copy,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import {
  contrastRatio,
  detectColourHex,
  evaluateWcag,
  hexToRgb,
  nudgeColourShade,
  rgbToOklch,
} from '@/lib/engines/colour';

const PRESET_SWATCHES = [
  '#FFFFFF',
  '#F4F4F5',
  '#09090B',
  '#18181B',
  '#E11D2E',
  '#2563EB',
  '#15803D',
  '#F59E0B',
];

export default function ContrastCheckerTool() {
  const consumeColour = useCarryStore((s) => s.consumeColour);

  const [fg, setFg] = useState<string>('#F4F4F5');
  const [fgInput, setFgInput] = useState<string>('#F4F4F5');
  const [bg, setBg] = useState<string>('#09090B');
  const [bgInput, setBgInput] = useState<string>('#09090B');
  const [activePicker, setActivePicker] = useState<'fg' | 'bg' | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const carried = consumeColour();
      if (carried) {
        const parsed = detectColourHex(carried);
        if (parsed) {
          setFg(parsed);
          setFgInput(parsed);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [consumeColour]);

  const report = useMemo(() => evaluateWcag(fg, bg), [fg, bg]);

  const setForeground = (next: string) => {
    const upper = next.toUpperCase();
    setFg(upper);
    setFgInput(upper);
  };

  const setBackground = (next: string) => {
    const upper = next.toUpperCase();
    setBg(upper);
    setBgInput(upper);
  };

  const swapColours = () => {
    const prevFg = fg;
    const prevBg = bg;
    setForeground(prevBg);
    setBackground(prevFg);
  };

  const suggestAccessibleFg = (targetRatio = 4.5) => {
    const bgRgb = hexToRgb(bg);
    const fgRgb = hexToRgb(fg);
    if (!bgRgb || !fgRgb) return;
    const [bgL] = rgbToOklch(...bgRgb);
    const step = bgL > 0.55 ? -0.025 : 0.025;
    let candidate = fg;
    for (let i = 0; i < 40; i++) {
      if (contrastRatio(candidate, bg) >= targetRatio) {
        setForeground(candidate);
        return;
      }
      candidate = nudgeColourShade(candidate, step);
    }
    setForeground(bgL > 0.55 ? '#000000' : '#FFFFFF');
  };

  const copyPair = async () => {
    try {
      await navigator.clipboard.writeText(
        `color: ${fg};\nbackground-color: ${bg}; /* WCAG ${report.ratio.toFixed(2)}:1 (${report.rating}) */`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {}
  };

  const rules = [
    {
      id: 'aa-normal',
      title: 'WCAG AA Normal Text',
      req: '>= 4.5:1',
      desc: 'Body copy smaller than 18pt (24px) or 14pt bold (18.67px)',
      pass: report.aaNormal,
    },
    {
      id: 'aa-large',
      title: 'WCAG AA Large Text',
      req: '>= 3.0:1',
      desc: 'Headings >= 18pt (24px) or >= 14pt bold (18.67px)',
      pass: report.aaLarge,
    },
    {
      id: 'aaa-normal',
      title: 'WCAG AAA Normal Text',
      req: '>= 7.0:1',
      desc: 'Enhanced readability for long-form body text',
      pass: report.aaaNormal,
    },
    {
      id: 'aaa-large',
      title: 'WCAG AAA Large Text',
      req: '>= 4.5:1',
      desc: 'Enhanced readability for large display typography',
      pass: report.aaaLarge,
    },
    {
      id: 'ui-comp',
      title: 'UI Components & Icons',
      req: '>= 3.0:1',
      desc: 'Active inputs, borders, focus rings, and iconography',
      pass: report.uiComponents,
    },
  ];

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Contrast Checker"
        subtitle="Verify WCAG 2.1 AA & AAA legibility ratios across text sizes and UI components"
        icon="Contrast"
        meta={`${report.ratio.toFixed(2)} : 1 · ${report.rating}`}
        actions={
          <button type="button" onClick={copyPair} className="wb-btn-ghost px-4 text-xs font-mono">
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied CSS' : 'Copy CSS'}
          </button>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            {/* Pickers Row */}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
              {/* Foreground */}
              <div className="relative">
                <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                  Foreground (Text)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActivePicker(activePicker === 'fg' ? null : 'fg')}
                    aria-label="Pick foreground colour"
                    className="w-10 h-10 shrink-0 border-2 border-[var(--border-strong)] cursor-pointer"
                    style={{ backgroundColor: fg }}
                  />
                  <input
                    type="text"
                    value={fgInput}
                    onChange={(e) => {
                      setFgInput(e.target.value);
                      const parsed = detectColourHex(e.target.value);
                      if (parsed) setFg(parsed);
                    }}
                    className="wb-input font-mono text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {PRESET_SWATCHES.map((c) => (
                    <button
                      key={`fg-${c}`}
                      type="button"
                      onClick={() => setForeground(c)}
                      title={c}
                      className="w-5 h-5 border border-[var(--border-strong)] cursor-pointer"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                {activePicker === 'fg' && (
                  <div className="absolute top-20 left-0 z-30 p-3 bg-[var(--card)] border-2 border-[var(--border-strong)] shadow-2xl">
                    <HexColorPicker color={fg} onChange={setForeground} />
                    <button
                      type="button"
                      onClick={() => setActivePicker(null)}
                      className="wb-btn w-full mt-2 py-1 text-xs"
                    >
                      Close
                    </button>
                  </div>
                )}
              </div>

              {/* Swap */}
              <div className="flex justify-center pb-1">
                <button
                  type="button"
                  onClick={swapColours}
                  title="Swap foreground and background"
                  className="wb-btn px-3 py-2.5"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>
              </div>

              {/* Background */}
              <div className="relative">
                <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                  Background (Surface)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActivePicker(activePicker === 'bg' ? null : 'bg')}
                    aria-label="Pick background colour"
                    className="w-10 h-10 shrink-0 border-2 border-[var(--border-strong)] cursor-pointer"
                    style={{ backgroundColor: bg }}
                  />
                  <input
                    type="text"
                    value={bgInput}
                    onChange={(e) => {
                      setBgInput(e.target.value);
                      const parsed = detectColourHex(e.target.value);
                      if (parsed) setBg(parsed);
                    }}
                    className="wb-input font-mono text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {PRESET_SWATCHES.map((c) => (
                    <button
                      key={`bg-${c}`}
                      type="button"
                      onClick={() => setBackground(c)}
                      title={c}
                      className="w-5 h-5 border border-[var(--border-strong)] cursor-pointer"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                {activePicker === 'bg' && (
                  <div className="absolute top-20 right-0 z-30 p-3 bg-[var(--card)] border-2 border-[var(--border-strong)] shadow-2xl">
                    <HexColorPicker color={bg} onChange={setBackground} />
                    <button
                      type="button"
                      onClick={() => setActivePicker(null)}
                      className="wb-btn w-full mt-2 py-1 text-xs"
                    >
                      Close
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Live Preview Card */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Live Typography &amp; Component Preview
                </span>
                {!report.aaNormal && (
                  <button
                    type="button"
                    onClick={() => suggestAccessibleFg(4.5)}
                    className="wb-btn py-1 px-2.5 text-xs"
                  >
                    <Sparkles className="w-3 h-3 text-[var(--primary)]" />
                    Auto-Fix to AA (4.5:1)
                  </button>
                )}
              </div>

              <div
                className="border-2 border-[var(--border-strong)] p-6 space-y-5"
                style={{ backgroundColor: bg, color: fg }}
              >
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider opacity-75 mb-1">
                    Large Heading · 24px Bold
                  </div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    Precision optical instruments demand unambiguous contrast.
                  </h2>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider opacity-75 mb-1">
                    Normal Body Copy · 15px Regular
                  </div>
                  <p className="text-[15px] leading-relaxed opacity-95">
                    WCAG 2.1 measures relative luminance between foreground and background sRGB
                    channels. Aim for at least 4.5:1 for normal body copy and 7.0:1 for enhanced
                    AAA compliance in dense technical interfaces.
                  </p>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className="px-4 py-2 font-mono text-xs font-semibold border-2 cursor-default"
                    style={{
                      backgroundColor: fg,
                      color: bg,
                      borderColor: fg,
                    }}
                  >
                    Solid Action Button
                  </button>
                  <button
                    type="button"
                    className="px-4 py-2 font-mono text-xs font-semibold border-2 cursor-default"
                    style={{
                      backgroundColor: 'transparent',
                      color: fg,
                      borderColor: fg,
                    }}
                  >
                    Outlined Control
                  </button>
                  <span
                    className="px-2.5 py-1 font-mono text-xs border"
                    style={{ borderColor: fg }}
                  >
                    Status Badge
                  </span>
                </div>
              </div>
            </div>
          </div>
        }
        right={
          <>
            {/* Ratio Readout */}
            <WorkbenchSection title="WCAG 2.1 Contrast Ratio">
              <div className="p-4 border-2 border-[var(--border-strong)] bg-[var(--bg)] flex items-center justify-between gap-4">
                <div>
                  <div className="font-mono text-4xl font-bold tabular-nums text-[var(--fg)]">
                    {report.ratio.toFixed(2)}
                    <span className="text-lg text-[var(--muted-fg)]"> : 1</span>
                  </div>
                  <div className="font-mono text-xs text-[var(--muted-fg)] mt-1">
                    {fg} on {bg}
                  </div>
                </div>
                <div
                  className={`px-3 py-2 border-2 font-mono text-sm font-bold flex items-center gap-1.5 ${
                    report.aaNormal
                      ? 'border-[var(--success)] text-[var(--success)]'
                      : report.aaLarge
                        ? 'border-[var(--warning)] text-[var(--warning)]'
                        : 'border-[var(--danger)] text-[var(--danger)]'
                  }`}
                >
                  {report.aaNormal ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                  {report.rating}
                </div>
              </div>

              {!report.aaaNormal && (
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => suggestAccessibleFg(4.5)}
                    disabled={report.aaNormal}
                    className="wb-btn py-1.5 text-xs"
                  >
                    Nudge FG to AA (4.5:1)
                  </button>
                  <button
                    type="button"
                    onClick={() => suggestAccessibleFg(7.0)}
                    className="wb-btn py-1.5 text-xs"
                  >
                    Nudge FG to AAA (7.0:1)
                  </button>
                </div>
              )}
            </WorkbenchSection>

            {/* Compliance Matrix */}
            <WorkbenchSection title="Compliance Checklist">
              <div className="divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--bg)]">
                {rules.map((rule) => (
                  <div key={rule.id} className="p-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--fg)]">
                          {rule.title}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--muted-fg)] border border-[var(--border)] px-1">
                          {rule.req}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--muted-fg)] mt-0.5">{rule.desc}</p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 font-mono text-[11px] font-bold border ${
                        rule.pass
                          ? 'border-[var(--success)] text-[var(--success)]'
                          : 'border-[var(--danger)] text-[var(--danger)]'
                      }`}
                    >
                      {rule.pass ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                      {rule.pass ? 'PASS' : 'FAIL'}
                    </span>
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
