'use client';

import { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileDigit,
  RefreshCw,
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
  formatPageNumberLabel,
  pdfBytesToBlob,
  renderPdfPages,
  stampPageNumbers,
  type NumberFormatPreset,
  type NumberSlot,
} from '@/lib/engines/pdf';

const SLOTS: { slot: NumberSlot; label: string }[] = [
  { slot: 'top-left', label: 'Top Left' },
  { slot: 'top-center', label: 'Top Center' },
  { slot: 'top-right', label: 'Top Right' },
  { slot: 'bottom-left', label: 'Bottom Left' },
  { slot: 'bottom-center', label: 'Bottom Center' },
  { slot: 'bottom-right', label: 'Bottom Right' },
];

const COLOR_SWATCHES = ['#111111', '#52525b', '#e11d2e', '#1d4ed8', '#15803d'];

export default function PdfPageNumbererTool() {
  const sourceBytesRef = useRef<ArrayBuffer | null>(null);

  const [fileName, setFileName] = useState('');
  const [totalPages, setTotalPages] = useState(0);
  const [previewThumb, setPreviewThumb] = useState('');
  const [previewPageNum, setPreviewPageNum] = useState(1);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [slot, setSlot] = useState<NumberSlot>('bottom-center');
  const [format, setFormat] = useState<NumberFormatPreset>('page-n-of-total');
  const [customTemplate, setCustomTemplate] = useState('Document - {n}/{total}');
  const [startNumber, setStartNumber] = useState(1);
  const [fontSize, setFontSize] = useState(11);
  const [marginPt, setMarginPt] = useState(24);
  const [colorHex, setColorHex] = useState('#111111');
  const [skipFirstPage, setSkipFirstPage] = useState(false);

  const [stamping, setStamping] = useState(false);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState('');

  const loadPreviewPage = async (bytes: ArrayBuffer, pageNumber: number) => {
    setLoadingPreview(true);
    try {
      const rendered = await renderPdfPages(bytes, {
        maxWidth: 420,
        format: 'image/png',
        pageNumbers: [pageNumber],
      });
      if (rendered[0]) setPreviewThumb(rendered[0].dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to render page preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleFile = async (incoming: File[]) => {
    const file = incoming.find(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'
    );
    if (!file) {
      setError('Please select a valid PDF file.');
      return;
    }

    setError('');
    setOutputBytes(null);
    setLoadingPreview(true);

    try {
      const bytes = await file.arrayBuffer();
      sourceBytesRef.current = bytes;
      setFileName(file.name);
      setPreviewPageNum(1);

      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      setTotalPages(doc.getPageCount());

      await loadPreviewPage(bytes, 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read PDF.');
      setLoadingPreview(false);
    }
  };

  const changePreviewPage = async (nextPage: number) => {
    if (!sourceBytesRef.current || nextPage < 1 || nextPage > totalPages) return;
    setPreviewPageNum(nextPage);
    await loadPreviewPage(sourceBytesRef.current, nextPage);
  };

  const handleStamp = async () => {
    if (!sourceBytesRef.current) return;
    setStamping(true);
    setError('');
    try {
      const out = await stampPageNumbers(sourceBytesRef.current, {
        slot,
        format,
        customTemplate,
        startNumber,
        fontSize,
        marginPt,
        colorHex,
        skipFirstPage,
      });
      setOutputBytes(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stamp page numbers.');
    } finally {
      setStamping(false);
    }
  };

  const handleDownload = () => {
    if (!outputBytes) return;
    const base = (fileName || 'document').replace(/\.pdf$/i, '');
    downloadBlob(pdfBytesToBlob(outputBytes), `${base}-numbered.pdf`);
  };

  const previewLabel =
    skipFirstPage && previewPageNum === 1
      ? '(Skipped on page 1)'
      : formatPageNumberLabel(
          startNumber + previewPageNum - 1,
          totalPages || 10,
          format,
          customTemplate
        );

  const isTop = slot.startsWith('top-');
  const horizAlign = slot.endsWith('-left')
    ? 'justify-start text-left'
    : slot.endsWith('-right')
      ? 'justify-end text-right'
      : 'justify-center text-center';

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="PDF Page Numbers"
        subtitle="Stamp page numbers or custom header/footer text across all PDF pages"
        icon="FileDigit"
        meta={totalPages > 0 ? `${fileName} · ${totalPages} page(s)` : 'READY'}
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
              hint="Preview live placement before stamping onto the PDF"
            />

            {error && (
              <div className="border border-[var(--danger)] bg-[var(--danger)]/10 px-3 py-2 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}

            {previewThumb && (
              <div className="border border-[var(--border)] bg-[var(--bg)]">
                <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between font-mono text-xs">
                  <span className="text-[var(--muted-fg)]">
                    Live Placement Preview (Page {previewPageNum} of {totalPages})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={previewPageNum <= 1 || loadingPreview}
                      onClick={() => void changePreviewPage(previewPageNum - 1)}
                      className="wb-btn p-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={previewPageNum >= totalPages || loadingPreview}
                      onClick={() => void changePreviewPage(previewPageNum + 1)}
                      className="wb-btn p-1"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-4 flex items-center justify-center checker-bg">
                  <div className="relative inline-block border border-[var(--border-strong)] bg-white shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewThumb}
                      alt={`Page ${previewPageNum} preview`}
                      className="max-h-[440px] w-auto block"
                    />
                    <div
                      className={`absolute left-0 right-0 flex px-4 pointer-events-none ${horizAlign}`}
                      style={{
                        top: isTop ? `${Math.min(18, Math.max(4, marginPt / 4))}%` : undefined,
                        bottom: !isTop ? `${Math.min(18, Math.max(4, marginPt / 4))}%` : undefined,
                        color: colorHex,
                        fontSize: `${Math.max(9, Math.min(20, fontSize * 0.85))}px`,
                        fontFamily: 'Helvetica, Arial, sans-serif',
                        fontWeight: 600,
                      }}
                    >
                      <span className="bg-white/75 px-1">{previewLabel}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Position Slot (6 Anchors)">
              <div className="grid grid-cols-3 gap-1.5">
                {SLOTS.map((item) => {
                  const active = slot === item.slot;
                  return (
                    <button
                      key={item.slot}
                      type="button"
                      onClick={() => {
                        setSlot(item.slot);
                        setOutputBytes(null);
                      }}
                      className={`px-2 py-2.5 border font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                          : 'bg-[var(--bg)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Format & Text">
              <div className="space-y-3">
                <Segmented
                  value={format}
                  onChange={(v) => {
                    setFormat(v);
                    setOutputBytes(null);
                  }}
                  columns={2}
                  options={[
                    { value: 'page-n-of-total', label: 'Page {n} of {total}' },
                    { value: 'n', label: '{n}' },
                    { value: 'dash-n-dash', label: '- {n} -' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                />

                {format === 'custom' && (
                  <div>
                    <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                      Custom Header/Footer Template (supports {'{n}'} and {'{total}'})
                    </label>
                    <input
                      type="text"
                      value={customTemplate}
                      onChange={(e) => {
                        setCustomTemplate(e.target.value);
                        setOutputBytes(null);
                      }}
                      className="wb-input font-mono text-xs"
                      placeholder="Page {n} of {total}"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                  <div>
                    <label className="block text-[var(--muted-fg)] mb-1">Start Number</label>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={startNumber}
                      onChange={(e) => {
                        setStartNumber(Math.max(0, Number(e.target.value) || 0));
                        setOutputBytes(null);
                      }}
                      className="wb-input tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--muted-fg)] mb-1">Font Size (pt)</label>
                    <input
                      type="number"
                      min={6}
                      max={48}
                      value={fontSize}
                      onChange={(e) => {
                        setFontSize(Math.max(6, Math.min(48, Number(e.target.value) || 11)));
                        setOutputBytes(null);
                      }}
                      className="wb-input tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between font-mono text-xs mb-1">
                    <span className="text-[var(--muted-fg)]">Edge Margin</span>
                    <span className="text-[var(--fg)] tabular-nums">{marginPt} pt</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={72}
                    step={2}
                    value={marginPt}
                    onChange={(e) => {
                      setMarginPt(Number(e.target.value));
                      setOutputBytes(null);
                    }}
                    className="app-slider"
                  />
                </div>

                <div>
                  <label className="block font-mono text-xs text-[var(--muted-fg)] mb-1.5">
                    Text Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={colorHex}
                      onChange={(e) => {
                        setColorHex(e.target.value);
                        setOutputBytes(null);
                      }}
                      className="w-9 h-8 border border-[var(--border)] bg-[var(--bg)] cursor-pointer p-0.5"
                    />
                    <input
                      type="text"
                      value={colorHex}
                      onChange={(e) => {
                        setColorHex(e.target.value);
                        setOutputBytes(null);
                      }}
                      className="wb-input font-mono text-xs flex-1"
                    />
                    <div className="flex items-center gap-1">
                      {COLOR_SWATCHES.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => {
                            setColorHex(swatch);
                            setOutputBytes(null);
                          }}
                          className="w-6 h-6 border border-[var(--border-strong)] cursor-pointer"
                          style={{ backgroundColor: swatch }}
                          title={swatch}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <label className="flex items-center gap-2 font-mono text-xs text-[var(--fg)] cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={skipFirstPage}
                    onChange={(e) => {
                      setSkipFirstPage(e.target.checked);
                      setOutputBytes(null);
                    }}
                    className="accent-[var(--primary)]"
                  />
                  <span>Skip page 1 (cover page)</span>
                </label>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Stamp & Export">
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={totalPages === 0 || stamping}
                  onClick={() => void handleStamp()}
                  className="wb-btn-primary w-full"
                >
                  {stamping ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileDigit className="w-4 h-4" />
                  )}
                  <span>{stamping ? 'Stamping...' : 'Stamp Page Numbers'}</span>
                </button>

                {outputBytes && (
                  <div className="border border-[var(--success)]/40 bg-[var(--success)]/10 p-3 space-y-2">
                    <div className="font-mono text-xs text-[var(--success)]">
                      Stamped {totalPages} page(s) · {formatBytes(outputBytes.byteLength)}
                    </div>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="wb-btn w-full text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Numbered PDF</span>
                    </button>
                  </div>
                )}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
