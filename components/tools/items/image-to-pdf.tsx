'use client';

import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Download,
  FilePlus2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, downloadDataUrl, formatBytes } from '@/lib/download';
import {
  buildPdfFromImages,
  createPngZipBlob,
  pdfBytesToBlob,
  renderPdfPagesToPngs,
  type PdfOrientation,
  type PdfPageSizePreset,
  type RenderedPdfPage,
} from '@/lib/engines/pdf';

interface QueuedImage {
  id: string;
  file: File;
  previewUrl: string;
}

type ToolMode = 'images-to-pdf' | 'pdf-to-pngs';

export default function ImageToPdfTool() {
  const [mode, setMode] = useState<ToolMode>('images-to-pdf');

  // Images -> PDF state
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [pageSize, setPageSize] = useState<PdfPageSizePreset>('a4');
  const [orientation, setOrientation] = useState<PdfOrientation>('auto');
  const [marginPt, setMarginPt] = useState(24);
  const [buildingPdf, setBuildingPdf] = useState(false);
  const [builtPdfInfo, setBuiltPdfInfo] = useState<{ bytes: Uint8Array; pages: number } | null>(null);

  // PDF -> PNGs state
  const [sourcePdf, setSourcePdf] = useState<File | null>(null);
  const [dpi, setDpi] = useState<'96' | '144' | '216' | '300'>('144');
  const [renderingPngs, setRenderingPngs] = useState(false);
  const [renderProgress, setRenderProgress] = useState({ current: 0, total: 0 });
  const [renderedPngs, setRenderedPngs] = useState<RenderedPdfPage[]>([]);
  const [zipping, setZipping] = useState(false);

  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleImageDrop = (incoming: File[]) => {
    const valid = incoming.filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) {
      setError('Please select valid image files (PNG, JPEG, WebP, GIF, BMP).');
      return;
    }
    setError('');
    setBuiltPdfInfo(null);
    const items: QueuedImage[] = valid.map((file, idx) => ({
      id: `${file.name}-${Date.now()}-${idx}-${Math.random()}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImages((prev) => [...prev, ...items]);
  };

  const moveImage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    setBuiltPdfInfo(null);
    setImages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeImage = (index: number) => {
    setBuiltPdfInfo(null);
    setImages((prev) => {
      const item = prev[index];
      if (item) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleBuildPdf = async () => {
    if (images.length === 0) return;
    setBuildingPdf(true);
    setError('');
    try {
      const bytes = await buildPdfFromImages(
        images.map((i) => i.file),
        { pageSize, marginPt, orientation }
      );
      setBuiltPdfInfo({ bytes, pages: images.length });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build PDF from images.');
    } finally {
      setBuildingPdf(false);
    }
  };

  const handlePdfDrop = async (incoming: File[]) => {
    const pdf = incoming.find(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'
    );
    if (!pdf) {
      setError('Please select a valid PDF file.');
      return;
    }
    setError('');
    setSourcePdf(pdf);
    await runRenderPngs(pdf, Number(dpi));
  };

  const runRenderPngs = async (file: File, targetDpi: number) => {
    setRenderingPngs(true);
    setError('');
    setRenderedPngs([]);
    setRenderProgress({ current: 0, total: 0 });
    try {
      const bytes = await file.arrayBuffer();
      const pages = await renderPdfPagesToPngs(bytes, targetDpi, (current, total) => {
        setRenderProgress({ current, total });
      });
      setRenderedPngs(pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to render PDF pages to PNG.');
    } finally {
      setRenderingPngs(false);
    }
  };

  const handleDownloadZip = async () => {
    if (renderedPngs.length === 0 || !sourcePdf) return;
    setZipping(true);
    try {
      const zipBlob = await createPngZipBlob(renderedPngs, sourcePdf.name);
      const base = sourcePdf.name.replace(/\.pdf$/i, '') || 'document';
      downloadBlob(zipBlob, `${base}-pngs.zip`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ZIP archive.');
    } finally {
      setZipping(false);
    }
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Images to PDF & PDF to PNGs"
        subtitle="Combine images into a formatted PDF document or render PDF pages to high-DPI PNGs"
        icon="FileImage"
        meta={
          mode === 'images-to-pdf'
            ? `${images.length} image(s)`
            : sourcePdf
              ? `${renderedPngs.length} PNG(s) @ ${dpi} DPI`
              : `${dpi} DPI`
        }
        actions={
          mode === 'images-to-pdf' && builtPdfInfo ? (
            <button
              type="button"
              onClick={() => downloadBlob(pdfBytesToBlob(builtPdfInfo.bytes), 'images.pdf')}
              className="wb-btn-primary px-3.5 py-2 text-xs border-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF ({formatBytes(builtPdfInfo.bytes.byteLength)})</span>
            </button>
          ) : mode === 'pdf-to-pngs' && renderedPngs.length > 0 ? (
            <button
              type="button"
              disabled={zipping}
              onClick={() => void handleDownloadZip()}
              className="wb-btn-primary px-3.5 py-2 text-xs border-0"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{zipping ? 'Creating ZIP...' : `Download All .zip (${renderedPngs.length})`}</span>
            </button>
          ) : undefined
        }
      />

      <div className="border-b border-[var(--border)] p-4 bg-[var(--card)]">
        <div className="max-w-md">
          <Segmented
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError('');
            }}
            options={[
              { value: 'images-to-pdf', label: 'Images -> PDF' },
              { value: 'pdf-to-pngs', label: 'PDF -> PNGs' },
            ]}
          />
        </div>
      </div>

      {mode === 'images-to-pdf' ? (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              <DropZone
                accept="image/*"
                multiple
                onFiles={handleImageDrop}
                label="Drop PNG, JPEG, WebP, or GIF images here, or paste (Ctrl+V)"
                hint="Reorder images below before building your multi-page PDF"
              />

              {error && (
                <div className="border border-[var(--danger)] bg-[var(--danger)]/10 px-3 py-2 font-mono text-xs text-[var(--danger)]">
                  {error}
                </div>
              )}

              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {images.map((item, idx) => (
                    <div
                      key={item.id}
                      className="border border-[var(--border)] bg-[var(--bg)] flex flex-col"
                    >
                      <div className="px-2 py-1 border-b border-[var(--border)] flex items-center justify-between bg-[var(--card)]">
                        <span className="font-mono text-[11px] font-bold text-[var(--fg)]">
                          #{idx + 1}
                        </span>
                        <span
                          className="font-mono text-[10px] text-[var(--muted-fg)] truncate max-w-[100px]"
                          title={item.file.name}
                        >
                          {item.file.name}
                        </span>
                      </div>
                      <div className="p-2 h-36 flex items-center justify-center checker-bg">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="grid grid-cols-3 divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[var(--card)]">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveImage(idx, -1)}
                          title="Move left"
                          className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() => moveImage(idx, 1)}
                          title="Move right"
                          className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          title="Remove image"
                          className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--danger)] hover:bg-[var(--muted)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          }
          right={
            <>
              <WorkbenchSection title="Page Layout">
                <div className="space-y-4">
                  <div>
                    <label className="block font-mono text-xs text-[var(--muted-fg)] mb-1.5">
                      Page Size
                    </label>
                    <Segmented
                      value={pageSize}
                      onChange={(v) => {
                        setPageSize(v);
                        setBuiltPdfInfo(null);
                      }}
                      options={[
                        { value: 'a4', label: 'A4' },
                        { value: 'letter', label: 'Letter' },
                        { value: 'fit', label: 'Fit Image' },
                      ]}
                    />
                  </div>

                  {pageSize !== 'fit' && (
                    <div>
                      <label className="block font-mono text-xs text-[var(--muted-fg)] mb-1.5">
                        Orientation
                      </label>
                      <Segmented
                        value={orientation}
                        onChange={(v) => {
                          setOrientation(v);
                          setBuiltPdfInfo(null);
                        }}
                        options={[
                          { value: 'auto', label: 'Auto' },
                          { value: 'portrait', label: 'Portrait' },
                          { value: 'landscape', label: 'Landscape' },
                        ]}
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">Page Margin</span>
                      <span className="text-[var(--fg)] tabular-nums">{marginPt} pt</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={72}
                      step={4}
                      value={marginPt}
                      onChange={(e) => {
                        setMarginPt(Number(e.target.value));
                        setBuiltPdfInfo(null);
                      }}
                      className="app-slider"
                    />
                  </div>
                </div>
              </WorkbenchSection>

              <WorkbenchSection title="Export PDF">
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={images.length === 0 || buildingPdf}
                    onClick={() => void handleBuildPdf()}
                    className="wb-btn-primary w-full"
                  >
                    <FilePlus2 className="w-4 h-4" />
                    <span>
                      {buildingPdf
                        ? 'Building PDF...'
                        : `Build ${images.length}-Page PDF`}
                    </span>
                  </button>

                  {builtPdfInfo && (
                    <div className="border border-[var(--success)]/40 bg-[var(--success)]/10 p-3 space-y-2">
                      <div className="font-mono text-xs text-[var(--success)]">
                        PDF Ready · {builtPdfInfo.pages} page(s) ·{' '}
                        {formatBytes(builtPdfInfo.bytes.byteLength)}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(pdfBytesToBlob(builtPdfInfo.bytes), 'images.pdf')
                        }
                        className="wb-btn w-full text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download images.pdf</span>
                      </button>
                    </div>
                  )}
                </div>
              </WorkbenchSection>
            </>
          }
        />
      ) : (
        <div className="divide-y divide-[var(--border)]">
          <WorkbenchSection>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-8">
                <DropZone
                  accept=".pdf,application/pdf"
                  onFiles={(f) => void handlePdfDrop(f)}
                  label={sourcePdf ? `Loaded: ${sourcePdf.name}` : 'Drop a PDF file to render PNG pages'}
                  hint="Exports high-DPI PNG images individually or bundled as a .zip archive"
                />
              </div>
              <div className="lg:col-span-4 space-y-3">
                <div>
                  <label className="block font-mono text-xs text-[var(--muted-fg)] mb-1.5">
                    Render Resolution
                  </label>
                  <Segmented
                    value={dpi}
                    onChange={(v) => setDpi(v)}
                    options={[
                      { value: '96', label: '96 DPI' },
                      { value: '144', label: '144 DPI' },
                      { value: '216', label: '216 DPI' },
                      { value: '300', label: '300 DPI' },
                    ]}
                  />
                </div>
                <button
                  type="button"
                  disabled={!sourcePdf || renderingPngs}
                  onClick={() => sourcePdf && void runRenderPngs(sourcePdf, Number(dpi))}
                  className="wb-btn-primary w-full"
                >
                  <RefreshCw className={`w-4 h-4 ${renderingPngs ? 'animate-spin' : ''}`} />
                  <span>
                    {renderingPngs
                      ? `Rendering ${renderProgress.current}/${renderProgress.total || '...'}...`
                      : `Render All Pages @ ${dpi} DPI`}
                  </span>
                </button>
              </div>
            </div>

            {error && (
              <div className="mt-3 border border-[var(--danger)] bg-[var(--danger)]/10 px-3 py-2 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}
          </WorkbenchSection>

          {renderedPngs.length > 0 && (
            <WorkbenchSection
              title={`Rendered PNG Pages (${renderedPngs.length})`}
              right={
                <button
                  type="button"
                  disabled={zipping}
                  onClick={() => void handleDownloadZip()}
                  className="wb-btn text-xs py-1 px-2.5"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>{zipping ? 'Creating ZIP...' : 'Download All (.zip)'}</span>
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {renderedPngs.map((pg) => {
                  const base = (sourcePdf?.name || 'document').replace(/\.pdf$/i, '');
                  return (
                    <div
                      key={pg.pageNumber}
                      className="border border-[var(--border)] bg-[var(--bg)] flex flex-col"
                    >
                      <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between font-mono text-xs">
                        <span className="font-semibold text-[var(--fg)]">Page {pg.pageNumber}</span>
                        <span className="text-[var(--muted-fg)] tabular-nums">
                          {pg.width} x {pg.height} px
                        </span>
                      </div>
                      <div className="p-3 flex-1 flex items-center justify-center checker-bg">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pg.dataUrl}
                          alt={`Page ${pg.pageNumber}`}
                          className="max-h-72 w-auto object-contain border border-[var(--border)] bg-white"
                        />
                      </div>
                      <div className="p-2 border-t border-[var(--border)] bg-[var(--card)]">
                        <button
                          type="button"
                          onClick={() =>
                            downloadDataUrl(pg.dataUrl, `${base}-page-${pg.pageNumber}.png`)
                          }
                          className="wb-btn w-full text-xs"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PNG ({formatBytes(pg.blob.size)})</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </WorkbenchSection>
          )}
        </div>
      )}
    </WorkbenchFrame>
  );
}
