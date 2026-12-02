'use client';

import { useRef, useState } from 'react';
import {
  Crop,
  Download,
  RefreshCw,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, formatBytes } from '@/lib/download';
import {
  pdfBytesToBlob,
  renderPdfPages,
  rotateAndCropPdf,
  type PageTransformConfig,
} from '@/lib/engines/pdf';

interface PagePreview {
  pageNumber: number;
  dataUrl: string;
}

const DEFAULT_TRANSFORM: PageTransformConfig = {
  rotateDelta: 0,
  cropTop: 0,
  cropRight: 0,
  cropBottom: 0,
  cropLeft: 0,
};

export default function PdfRotateCropTool() {
  const sourceBytesRef = useRef<ArrayBuffer | null>(null);

  const [fileName, setFileName] = useState('');
  const [previews, setPreviews] = useState<PagePreview[]>([]);
  const [configs, setConfigs] = useState<PageTransformConfig[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [applyScope, setApplyScope] = useState<'all' | 'selected'>('all');

  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);
  const [outputPreviews, setOutputPreviews] = useState<PagePreview[] | null>(null);
  const [error, setError] = useState('');

  const handleFile = async (incoming: File[]) => {
    const file = incoming.find(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'
    );
    if (!file) {
      setError('Please select a valid PDF file.');
      return;
    }

    setError('');
    setLoading(true);
    setOutputBytes(null);
    setOutputPreviews(null);

    try {
      const bytes = await file.arrayBuffer();
      sourceBytesRef.current = bytes;
      setFileName(file.name);

      const rendered = await renderPdfPages(bytes, {
        maxWidth: 300,
        format: 'image/jpeg',
        quality: 0.82,
      });

      setPreviews(rendered.map((r) => ({ pageNumber: r.pageNumber, dataUrl: r.dataUrl })));
      setConfigs(rendered.map(() => ({ ...DEFAULT_TRANSFORM })));
      setSelectedIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
    } finally {
      setLoading(false);
    }
  };

  const rotatePage = (idx: number, delta: 90 | 180 | 270) => {
    setOutputBytes(null);
    setOutputPreviews(null);
    setConfigs((prev) =>
      prev.map((c, i) =>
        i === idx
          ? { ...c, rotateDelta: ((c.rotateDelta + delta) % 360) as 0 | 90 | 180 | 270 }
          : c
      )
    );
  };

  const rotateAll = (delta: 90 | 180 | 270) => {
    setOutputBytes(null);
    setOutputPreviews(null);
    setConfigs((prev) =>
      prev.map((c) => ({
        ...c,
        rotateDelta: ((c.rotateDelta + delta) % 360) as 0 | 90 | 180 | 270,
      }))
    );
  };

  const updateCropField = (
    field: 'cropTop' | 'cropRight' | 'cropBottom' | 'cropLeft',
    val: number
  ) => {
    const clean = Math.max(0, Math.min(400, Number.isFinite(val) ? val : 0));
    setOutputBytes(null);
    setOutputPreviews(null);
    setConfigs((prev) =>
      prev.map((c, i) => {
        if (applyScope === 'all' || i === selectedIdx) {
          return { ...c, [field]: clean };
        }
        return c;
      })
    );
  };

  const resetAll = () => {
    setOutputBytes(null);
    setOutputPreviews(null);
    setConfigs((prev) => prev.map(() => ({ ...DEFAULT_TRANSFORM })));
  };

  const handleApplyAndPreview = async () => {
    if (!sourceBytesRef.current || configs.length === 0) return;
    setProcessing(true);
    setError('');
    try {
      const out = await rotateAndCropPdf(sourceBytesRef.current, configs);
      setOutputBytes(out);
      const renderedOut = await renderPdfPages(out.slice().buffer, {
        maxWidth: 300,
        format: 'image/jpeg',
        quality: 0.85,
      });
      setOutputPreviews(
        renderedOut.map((r) => ({ pageNumber: r.pageNumber, dataUrl: r.dataUrl }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply rotation and crop.');
    } finally {
      setProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!outputBytes) return;
    const base = (fileName || 'document').replace(/\.pdf$/i, '');
    downloadBlob(pdfBytesToBlob(outputBytes), `${base}-edited.pdf`);
  };

  const activeConfig = configs[selectedIdx] ?? DEFAULT_TRANSFORM;
  const displayPreviews = outputPreviews ?? previews;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="PDF Rotate & Crop"
        subtitle="Rotate individual or all pages and trim page margins in points (pt)"
        icon="Crop"
        meta={previews.length > 0 ? `${fileName} · ${previews.length} page(s)` : 'READY'}
        actions={
          outputBytes ? (
            <button
              type="button"
              onClick={handleDownload}
              className="wb-btn-primary px-3.5 py-2 text-xs border-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF ({formatBytes(outputBytes.byteLength)})</span>
            </button>
          ) : undefined
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            <DropZone
              accept=".pdf,application/pdf"
              onFiles={(f) => void handleFile(f)}
              label={fileName ? `Loaded: ${fileName}` : 'Drop a PDF file here, or click to browse'}
              hint="Click any page thumbnail to inspect or edit individual rotation & crop"
            />

            {loading && (
              <div className="flex items-center gap-2 font-mono text-xs text-[var(--muted-fg)] py-4">
                <RefreshCw className="w-4 h-4 animate-spin text-[var(--primary)]" />
                <span>Rendering page thumbnails...</span>
              </div>
            )}

            {error && (
              <div className="border border-[var(--danger)] bg-[var(--danger)]/10 px-3 py-2 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}

            {displayPreviews.length > 0 && (
              <div className="space-y-2">
                {outputPreviews && (
                  <div className="flex items-center justify-between border border-[var(--success)]/40 bg-[var(--success)]/10 px-3 py-2 font-mono text-xs text-[var(--success)]">
                    <span>Showing processed output preview</span>
                    <button
                      type="button"
                      onClick={() => setOutputPreviews(null)}
                      className="underline cursor-pointer"
                    >
                      Show original draft
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {displayPreviews.map((pg, idx) => {
                    const cfg = configs[idx] ?? DEFAULT_TRANSFORM;
                    const isSelected = idx === selectedIdx;
                    const showDraftTransform = !outputPreviews;
                    return (
                      <div
                        key={pg.pageNumber}
                        className={`border bg-[var(--bg)] flex flex-col ${
                          isSelected
                            ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]'
                            : 'border-[var(--border)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedIdx(idx)}
                          className="px-2 py-1.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between font-mono text-[11px] cursor-pointer"
                        >
                          <span className="font-semibold text-[var(--fg)]">
                            Page {pg.pageNumber}
                          </span>
                          <span className="text-[var(--muted-fg)] tabular-nums">
                            {cfg.rotateDelta}°
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedIdx(idx)}
                          className="p-3 h-44 flex items-center justify-center bg-[var(--muted)]/40 overflow-hidden cursor-pointer relative"
                        >
                          <div
                            className="relative transition-transform duration-150"
                            style={
                              showDraftTransform
                                ? { transform: `rotate(${cfg.rotateDelta}deg)` }
                                : undefined
                            }
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pg.dataUrl}
                              alt={`Page ${pg.pageNumber}`}
                              className="max-h-36 w-auto object-contain border border-[var(--border)] bg-white"
                            />
                            {showDraftTransform &&
                              (cfg.cropTop > 0 ||
                                cfg.cropRight > 0 ||
                                cfg.cropBottom > 0 ||
                                cfg.cropLeft > 0) && (
                                <div
                                  className="absolute inset-0 border-2 border-dashed border-[var(--primary)] pointer-events-none"
                                  style={{
                                    top: `${Math.min(40, (cfg.cropTop / 792) * 100)}%`,
                                    right: `${Math.min(40, (cfg.cropRight / 612) * 100)}%`,
                                    bottom: `${Math.min(40, (cfg.cropBottom / 792) * 100)}%`,
                                    left: `${Math.min(40, (cfg.cropLeft / 612) * 100)}%`,
                                  }}
                                />
                              )}
                          </div>
                        </button>

                        <div className="grid grid-cols-3 divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[var(--card)]">
                          <button
                            type="button"
                            onClick={() => rotatePage(idx, 270)}
                            title="Rotate 90 deg CCW"
                            className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => rotatePage(idx, 90)}
                            title="Rotate 90 deg CW"
                            className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] cursor-pointer"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => rotatePage(idx, 180)}
                            title="Rotate 180 deg"
                            className="py-1.5 font-mono text-[10px] font-semibold text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] cursor-pointer"
                          >
                            180°
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Target Scope">
              <Segmented
                value={applyScope}
                onChange={setApplyScope}
                options={[
                  { value: 'all', label: 'All Pages' },
                  {
                    value: 'selected',
                    label: previews.length > 0 ? `Page ${selectedIdx + 1} Only` : 'Selected Page',
                  },
                ]}
              />
            </WorkbenchSection>

            <WorkbenchSection title="Rotation">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={configs.length === 0}
                  onClick={() =>
                    applyScope === 'all' ? rotateAll(270) : rotatePage(selectedIdx, 270)
                  }
                  className="wb-btn text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  disabled={configs.length === 0}
                  onClick={() =>
                    applyScope === 'all' ? rotateAll(90) : rotatePage(selectedIdx, 90)
                  }
                  className="wb-btn text-xs"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>+90°</span>
                </button>
                <button
                  type="button"
                  disabled={configs.length === 0}
                  onClick={() =>
                    applyScope === 'all' ? rotateAll(180) : rotatePage(selectedIdx, 180)
                  }
                  className="wb-btn text-xs"
                >
                  <span>180°</span>
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Margin Crop (pt)"
              right={
                <button
                  type="button"
                  disabled={configs.length === 0}
                  onClick={resetAll}
                  className="font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--fg)] underline cursor-pointer"
                >
                  Reset All
                </button>
              }
            >
              <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                {(
                  [
                    ['cropTop', 'Top (pt)'],
                    ['cropRight', 'Right (pt)'],
                    ['cropBottom', 'Bottom (pt)'],
                    ['cropLeft', 'Left (pt)'],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field}>
                    <label className="block text-[var(--muted-fg)] mb-1">{label}</label>
                    <input
                      type="number"
                      min={0}
                      max={400}
                      step={4}
                      disabled={configs.length === 0}
                      value={activeConfig[field]}
                      onChange={(e) => updateCropField(field, Number(e.target.value))}
                      className="wb-input tabular-nums"
                    />
                  </div>
                ))}
              </div>
              <p className="font-mono text-[11px] text-[var(--muted-fg)] mt-2">
                72 pt = 1 inch (25.4 mm). Cropping updates the PDF CropBox non-destructively.
              </p>
            </WorkbenchSection>

            <WorkbenchSection title="Apply & Export">
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={configs.length === 0 || processing}
                  onClick={() => void handleApplyAndPreview()}
                  className="wb-btn-primary w-full"
                >
                  <Crop className="w-4 h-4" />
                  <span>{processing ? 'Processing...' : 'Apply Rotate & Crop'}</span>
                </button>

                {outputBytes && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="wb-btn w-full"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Edited PDF ({formatBytes(outputBytes.byteLength)})</span>
                  </button>
                )}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
