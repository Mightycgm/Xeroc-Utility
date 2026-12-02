'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadText, formatBytes } from '@/lib/download';
import {
  DEFAULT_SVG_OPTIONS,
  optimiseSvgMarkup,
  svgToDataUri,
  svgToReactJsx,
  type SvgOptimiseOptions,
} from '@/lib/engines/image';

type CopyTab = 'svg' | 'datauri' | 'jsx';

function stripRootDimensions(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (doc.querySelector('parsererror') || !root.hasAttribute('viewBox')) return svg;
  root.removeAttribute('width');
  root.removeAttribute('height');
  return new XMLSerializer().serializeToString(doc);
}

export default function SvgOptimiserTool() {
  const [input, setInput] = useState('');
  const [fileName, setFileName] = useState('icon');
  const [options, setOptions] = useState<SvgOptimiseOptions>(DEFAULT_SVG_OPTIONS);
  const [outputTab, setOutputTab] = useState<CopyTab>('svg');
  const [zoom, setZoom] = useState(100);
  const [copied, setCopied] = useState(false);
  const [svgoOutput, setSvgoOutput] = useState('');
  const [svgoError, setSvgoError] = useState('');
  const [engineLabel, setEngineLabel] = useState('SVGO v4 AST');

  const fallbackResult = useMemo(() => optimiseSvgMarkup(input, options), [input, options]);

  useEffect(() => {
    if (!input.trim()) {
      setSvgoOutput('');
      setSvgoError('');
      return;
    }
    let cancelled = false;
    const run = async () => {
      try {
        const { optimize } = await import('svgo/browser');
        const out = optimize(input, {
          multipass: true,
          floatPrecision: options.precision,
          plugins: [
            {
              name: 'preset-default',
              params: {
                overrides: {
                  removeComments: options.stripComments ? undefined : false,
                  removeMetadata: options.stripMetadata ? undefined : false,
                  collapseGroups: options.removeEmptyGroups ? undefined : false,
                },
              },
            },
            {
              name: 'removeAttrs',
              params: { attrs: '(data-.*)' },
            },
          ],
        });
        const finalSvg = options.stripRootDimensions ? stripRootDimensions(out.data) : out.data;
        if (!cancelled) {
          setSvgoOutput(finalSvg);
          setSvgoError('');
          setEngineLabel('SVGO v4 AST');
        }
      } catch (err) {
        if (!cancelled) {
          setSvgoOutput(fallbackResult.svg);
          setSvgoError(err instanceof Error ? err.message : '');
          setEngineLabel('FALLBACK XML');
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [input, options, fallbackResult.svg]);

  const result = useMemo(
    () => ({ svg: svgoOutput || fallbackResult.svg, error: svgoError || fallbackResult.error }),
    [svgoOutput, svgoError, fallbackResult]
  );
  const optimisedSvg = result.svg;

  const previewBlobUrl = useMemo(() => {
    if (!optimisedSvg) return '';
    return URL.createObjectURL(new Blob([optimisedSvg], { type: 'image/svg+xml' }));
  }, [optimisedSvg]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const origBytes = useMemo(() => new Blob([input]).size, [input]);
  const optBytes = useMemo(() => new Blob([optimisedSvg]).size, [optimisedSvg]);
  const savedBytes = Math.max(0, origBytes - optBytes);
  const savedPct = origBytes > 0 && optimisedSvg ? Math.round(((origBytes - optBytes) / origBytes) * 100) : 0;

  const activeOutputText = useMemo(() => {
    if (!optimisedSvg) return '';
    if (outputTab === 'datauri') return svgToDataUri(optimisedSvg);
    if (outputTab === 'jsx') return svgToReactJsx(optimisedSvg);
    return optimisedSvg;
  }, [optimisedSvg, outputTab]);

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    setInput(text);
    setFileName(file.name.replace(/\.svg$/i, '') || 'icon');
  };

  const copyOutput = async () => {
    if (!activeOutputText) return;
    await navigator.clipboard.writeText(activeOutputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadSvg = () => {
    if (!optimisedSvg) return;
    downloadText(optimisedSvg, `${fileName}-optimised.svg`, 'image/svg+xml;charset=utf-8');
  };

  const clear = () => {
    setInput('');
    setFileName('icon');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="SVG Optimiser"
        subtitle="Minify SVG XML, strip editor metadata & round decimals; export SVG, Data URI or React JSX"
        icon="FileImage"
        meta={optimisedSvg ? `${savedPct}% SAVED · ${engineLabel}` : engineLabel}
        actions={
          input && (
            <button type="button" onClick={clear} className="wb-btn border-0">
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
          )
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            <DropZone
              accept=".svg,image/svg+xml"
              onFiles={(files) => void handleFiles(files)}
              label="Drop .svg file here, click to browse, or paste SVG markup below"
              hint="Strips comments, editor namespaces, empty groups & extra precision"
              className="py-5"
            />

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Source SVG Markup
                </span>
                <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                  {formatBytes(origBytes)}
                </span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">...</svg>'
                className="wb-textarea min-h-[180px] text-xs"
              />
            </div>

            {result.error && (
              <div className="border border-[var(--danger)] p-3 font-mono text-xs text-[var(--danger)]">
                {result.error}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Preview
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(50, z - 25))}
                    className="wb-btn py-1 px-2 text-xs"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[11px] tabular-nums w-12 text-center text-[var(--fg)]">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(400, z + 25))}
                    className="wb-btn py-1 px-2 text-xs"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="border border-[var(--border)] checker-bg min-h-[220px] flex items-center justify-center p-4 overflow-auto">
                {previewBlobUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={previewBlobUrl}
                    alt="Optimised SVG preview"
                    style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'center' }}
                    className="max-h-[180px] max-w-full object-contain transition-transform"
                  />
                ) : (
                  <span className="font-mono text-xs text-[var(--muted-fg)]">
                    SVG preview renders here
                  </span>
                )}
              </div>
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Byte Savings">
              <div className="grid grid-cols-3 gap-px bg-[var(--border)] border border-[var(--border)]">
                <div className="bg-[var(--bg)] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Original</div>
                  <div className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums mt-0.5">
                    {formatBytes(origBytes)}
                  </div>
                </div>
                <div className="bg-[var(--bg)] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Optimised</div>
                  <div className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums mt-0.5">
                    {optimisedSvg ? formatBytes(optBytes) : '-'}
                  </div>
                </div>
                <div className="bg-[var(--bg)] p-2.5">
                  <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Saved</div>
                  <div className="font-mono text-xs font-bold text-[var(--success)] tabular-nums mt-0.5">
                    {optimisedSvg ? `${formatBytes(savedBytes)} (${savedPct}%)` : '-'}
                  </div>
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Optimisation Rules">
              <div className="space-y-2 font-mono text-xs text-[var(--fg)]">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.stripComments}
                    onChange={(e) => setOptions((o) => ({ ...o, stripComments: e.target.checked }))}
                    className="accent-[var(--primary)]"
                  />
                  Strip XML comments
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.stripMetadata}
                    onChange={(e) => setOptions((o) => ({ ...o, stripMetadata: e.target.checked }))}
                    className="accent-[var(--primary)]"
                  />
                  Strip editor metadata & data-* attrs
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.removeEmptyGroups}
                    onChange={(e) => setOptions((o) => ({ ...o, removeEmptyGroups: e.target.checked }))}
                    className="accent-[var(--primary)]"
                  />
                  Remove empty &lt;g&gt; and &lt;defs&gt;
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.collapseWhitespace}
                    onChange={(e) => setOptions((o) => ({ ...o, collapseWhitespace: e.target.checked }))}
                    className="accent-[var(--primary)]"
                  />
                  Collapse whitespace &amp; path gaps
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.stripRootDimensions}
                    onChange={(e) => setOptions((o) => ({ ...o, stripRootDimensions: e.target.checked }))}
                    className="accent-[var(--primary)]"
                  />
                  Remove root width/height if viewBox set
                </label>

                <div className="pt-2 space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={options.roundDecimals}
                        onChange={(e) => setOptions((o) => ({ ...o, roundDecimals: e.target.checked }))}
                        className="accent-[var(--primary)]"
                      />
                      Round decimals
                    </label>
                    <span className="tabular-nums text-[var(--muted-fg)]">
                      {options.precision} places
                    </span>
                  </div>
                  {options.roundDecimals && (
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={1}
                      value={options.precision}
                      onChange={(e) => setOptions((o) => ({ ...o, precision: Number(e.target.value) }))}
                      className="app-slider"
                    />
                  )}
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Output">
              <div className="space-y-3">
                <Segmented
                  value={outputTab}
                  onChange={setOutputTab}
                  options={[
                    { value: 'svg', label: 'SVG' },
                    { value: 'datauri', label: 'Data URI' },
                    { value: 'jsx', label: 'React JSX' },
                  ]}
                />

                <textarea
                  readOnly
                  value={activeOutputText}
                  placeholder="Optimised output will appear here..."
                  className="wb-textarea min-h-[160px] text-xs"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!activeOutputText}
                    onClick={() => void copyOutput()}
                    className="wb-btn-primary flex-1 text-xs"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied
                      ? 'Copied'
                      : outputTab === 'svg'
                        ? 'Copy SVG'
                        : outputTab === 'datauri'
                          ? 'Copy Data URI'
                          : 'Copy JSX'}
                  </button>
                  <button
                    type="button"
                    disabled={!optimisedSvg}
                    onClick={downloadSvg}
                    className="wb-btn text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> .svg
                  </button>
                </div>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
