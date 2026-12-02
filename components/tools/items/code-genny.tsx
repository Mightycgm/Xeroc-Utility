'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, Download, RefreshCw } from 'lucide-react';
import type BwipJs from 'bwip-js/browser';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, downloadText } from '@/lib/download';

type BarcodeId =
  | 'code128'
  | 'ean13'
  | 'upca'
  | 'code39'
  | 'datamatrix'
  | 'azteccode'
  | 'pdf417';

interface BarcodeFormatDef {
  id: BarcodeId;
  label: string;
  kind: '1D' | '2D';
  sample: string;
  hint: string;
  supportsHeight: boolean;
  supportsText: boolean;
}

const FORMATS: BarcodeFormatDef[] = [
  {
    id: 'code128',
    label: 'Code 128',
    kind: '1D',
    sample: 'MIGHTY-2026-001',
    hint: 'Full ASCII (letters, digits, symbols)',
    supportsHeight: true,
    supportsText: true,
  },
  {
    id: 'ean13',
    label: 'EAN-13',
    kind: '1D',
    sample: '5901234123457',
    hint: '12 or 13 digits (check digit auto-verified)',
    supportsHeight: true,
    supportsText: true,
  },
  {
    id: 'upca',
    label: 'UPC-A',
    kind: '1D',
    sample: '012345678905',
    hint: '11 or 12 digits (check digit auto-verified)',
    supportsHeight: true,
    supportsText: true,
  },
  {
    id: 'code39',
    label: 'Code 39',
    kind: '1D',
    sample: 'CODE-39-TEST',
    hint: 'Uppercase A-Z, digits 0-9, and - . $ / + % space',
    supportsHeight: true,
    supportsText: true,
  },
  {
    id: 'datamatrix',
    label: 'Data Matrix',
    kind: '2D',
    sample: 'SN:DM-90421-TH',
    hint: 'Compact 2D matrix for serials & logistics',
    supportsHeight: false,
    supportsText: false,
  },
  {
    id: 'azteccode',
    label: 'Aztec',
    kind: '2D',
    sample: 'BOARDING:BKK-NRT-014',
    hint: '2D matrix used in transit & ticketing',
    supportsHeight: false,
    supportsText: false,
  },
  {
    id: 'pdf417',
    label: 'PDF417',
    kind: '2D',
    sample: 'ID:9981204|STATUS:VERIFIED',
    hint: 'Stacked 2D barcode for shipping & IDs',
    supportsHeight: false,
    supportsText: false,
  },
];

function stripHash(hex: string): string {
  const clean = hex.replace('#', '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean : '000000';
}

export default function CodeGennyTool() {
  const [bcid, setBcid] = useState<BarcodeId>('code128');
  const [payload, setPayload] = useState('MIGHTY-2026-001');
  const [scale, setScale] = useState(3);
  const [barHeight, setBarHeight] = useState(14);
  const [includeText, setIncludeText] = useState(true);
  const [fgColor, setFgColor] = useState('#09090b');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [error, setError] = useState('');
  const [svgMarkup, setSvgMarkup] = useState('');
  const [copiedSvg, setCopiedSvg] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const activeFormat = useMemo(
    () => FORMATS.find((f) => f.id === bcid) ?? FORMATS[0],
    [bcid],
  );

  const handleFormatChange = (nextId: BarcodeId) => {
    setBcid(nextId);
    const nextFmt = FORMATS.find((f) => f.id === nextId);
    if (nextFmt) {
      setPayload(nextFmt.sample);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const renderBarcode = async () => {
      if (!payload.trim()) {
        setError('Enter a payload to encode.');
        setSvgMarkup('');
        return;
      }

      try {
        const mod = await import('bwip-js/browser');
        const bwip = (
          (mod as unknown as { default?: typeof BwipJs }).default?.toCanvas
            ? (mod as unknown as { default: typeof BwipJs }).default
            : mod
        ) as typeof BwipJs;

        if (cancelled) return;

        const opts: BwipJs.RenderOptions = {
          bcid,
          text: payload,
          scale,
          barcolor: stripHash(fgColor),
          backgroundcolor: stripHash(bgColor),
          textcolor: stripHash(fgColor),
          paddingwidth: 6,
          paddingheight: 6,
        };

        if (activeFormat.supportsHeight) {
          opts.height = barHeight;
        }
        if (activeFormat.supportsText) {
          opts.includetext = includeText;
          opts.textxalign = 'center';
        }

        if (canvasRef.current) {
          bwip.toCanvas(canvasRef.current, opts);
        }
        const svg = bwip.toSVG(opts);
        if (!cancelled) {
          setSvgMarkup(svg);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message || 'Invalid input for selected barcode symbology.');
          setSvgMarkup('');
        }
      }
    };

    renderBarcode();
    return () => {
      cancelled = true;
    };
  }, [bcid, payload, scale, barHeight, includeText, fgColor, bgColor, activeFormat]);

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas || error) return;
    canvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(blob, `${bcid}-barcode.png`);
      }
    }, 'image/png');
  };

  const downloadSvg = () => {
    if (!svgMarkup || error) return;
    downloadText(svgMarkup, `${bcid}-barcode.svg`, 'image/svg+xml;charset=utf-8');
  };

  const copySvg = () => {
    if (!svgMarkup) return;
    navigator.clipboard.writeText(svgMarkup);
    setCopiedSvg(true);
    setTimeout(() => setCopiedSvg(false), 1800);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Barcode Generator"
        subtitle="Generate 1D & 2D industrial barcodes via bwip-js with vector SVG and PNG export"
        icon="Barcode"
        meta={`${activeFormat.label} · ${activeFormat.kind}`}
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            <div>
              <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] block mb-2">
                Symbology
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {FORMATS.map((fmt) => {
                  const active = fmt.id === bcid;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => handleFormatChange(fmt.id)}
                      className={`px-3 py-2 text-left border font-mono text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                          : 'bg-[var(--bg)] text-[var(--fg)] border-[var(--border)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="font-semibold truncate">{fmt.label}</div>
                      <div
                        className={`text-[10px] ${
                          active ? 'text-[var(--primary-fg)] opacity-85' : 'text-[var(--muted-fg)]'
                        }`}
                      >
                        {fmt.kind}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Barcode Data
                </label>
                <button
                  type="button"
                  onClick={() => setPayload(activeFormat.sample)}
                  className="wb-btn-ghost text-xs py-1 px-2"
                >
                  <RefreshCw className="w-3 h-3" />
                  Use Sample
                </button>
              </div>
              <input
                className="wb-input font-mono"
                value={payload}
                onChange={(e) => setPayload(e.target.value)}
                placeholder={activeFormat.sample}
              />
              <p className="font-mono text-[11px] text-[var(--muted-fg)]">{activeFormat.hint}</p>
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-4">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                Dimensions & Rendering
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between font-mono text-xs mb-1.5">
                    <span className="text-[var(--muted-fg)]">Scale Factor</span>
                    <span className="tabular-nums font-semibold">{scale}x</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    value={scale}
                    onChange={(e) => setScale(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                {activeFormat.supportsHeight && (
                  <div>
                    <div className="flex justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">Bar Height</span>
                      <span className="tabular-nums font-semibold">{barHeight} mm</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={40}
                      step={1}
                      value={barHeight}
                      onChange={(e) => setBarHeight(Number(e.target.value))}
                      className="app-slider"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                    Bar / Module Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                      className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] cursor-pointer shrink-0 p-0.5"
                    />
                    <input
                      className="wb-input font-mono text-xs"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                    Background Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] cursor-pointer shrink-0 p-0.5"
                    />
                    <input
                      className="wb-input font-mono text-xs"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {activeFormat.supportsText && (
                <label className="flex items-center gap-2 font-mono text-xs text-[var(--fg)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeText}
                    onChange={(e) => setIncludeText(e.target.checked)}
                  />
                  Include human-readable text below bars
                </label>
              )}
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Rendered Preview">
              <div className="checker-bg border border-[var(--border)] p-6 flex items-center justify-center min-h-[280px] overflow-auto">
                <canvas
                  ref={canvasRef}
                  className={error ? 'hidden' : 'max-w-full h-auto border border-[var(--border)]'}
                />
                {error && (
                  <div className="flex items-start gap-2 text-[var(--danger)] font-mono text-xs max-w-sm">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="wb-btn-primary flex-1"
                  disabled={Boolean(error)}
                  onClick={downloadPng}
                >
                  <Download className="w-4 h-4" />
                  Download PNG
                </button>
                <button
                  type="button"
                  className="wb-btn flex-1"
                  disabled={!svgMarkup || Boolean(error)}
                  onClick={downloadSvg}
                >
                  <Download className="w-4 h-4" />
                  Download SVG
                </button>
                <button
                  type="button"
                  className="wb-btn"
                  disabled={!svgMarkup || Boolean(error)}
                  onClick={copySvg}
                >
                  {copiedSvg ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedSvg ? 'Copied' : 'Copy SVG'}
                </button>
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
