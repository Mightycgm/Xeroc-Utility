'use client';

import { useRef, useState } from 'react';
import { Download, Minimize2, RefreshCw } from 'lucide-react';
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
  compressPdfLossless,
  compressPdfRasterized,
  pdfBytesToBlob,
  type CompressionPreset,
  type CompressionResult,
} from '@/lib/engines/pdf';
import { compressPdfWithMupdf } from '@/lib/engines/mupdf-compress';

type CompressionMode = 'mupdf' | 'rasterize' | 'lossless';

const PRESET_META: Record<CompressionPreset, { label: string; dpi: number; note: string }> = {
  screen: {
    label: 'Screen (96 DPI)',
    dpi: 96,
    note: 'Smallest size for email, web upload, and quick viewing.',
  },
  ebook: {
    label: 'Ebook (150 DPI)',
    dpi: 150,
    note: 'Balanced clarity and compact file size for reading.',
  },
  print: {
    label: 'Print (220 DPI)',
    dpi: 220,
    note: 'Higher detail suitable for printing while reducing bloat.',
  },
};

export default function PdfCompressorTool() {
  const sourceBytesRef = useRef<ArrayBuffer | null>(null);

  const [fileName, setFileName] = useState('');
  const [originalSize, setOriginalSize] = useState(0);
  const [pageCount, setPageCount] = useState(0);

  const [mode, setMode] = useState<CompressionMode>('mupdf');
  const [preset, setPreset] = useState<CompressionPreset>('ebook');
  const [jpegQuality, setJpegQuality] = useState(75);
  const [maxImageEdge, setMaxImageEdge] = useState(1600);
  const [imagesTouched, setImagesTouched] = useState<number | null>(null);

  const [compressing, setCompressing] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [result, setResult] = useState<CompressionResult | null>(null);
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
    setResult(null);

    try {
      const bytes = await file.arrayBuffer();
      sourceBytesRef.current = bytes;
      setFileName(file.name);
      setOriginalSize(bytes.byteLength);

      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      setPageCount(doc.getPageCount());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect PDF file.');
    }
  };

  const handleCompress = async () => {
    if (!sourceBytesRef.current) return;
    setCompressing(true);
    setError('');
    setResult(null);
    setProgress({ current: 0, total: pageCount });

    try {
      setImagesTouched(null);
      if (mode === 'mupdf') {
        const mRes = await compressPdfWithMupdf(sourceBytesRef.current, {
          quality: jpegQuality,
          maxEdge: maxImageEdge,
          subsetFonts: true,
        });
        setImagesTouched(mRes.imagesRecompressed);
        setResult({
          bytes: mRes.bytes,
          originalBytes: mRes.originalSize,
          compressedBytes: mRes.compressedSize,
          savedBytes: mRes.originalSize - mRes.compressedSize,
          savingsPercent: mRes.savedPercent,
          pageCount: mRes.pageCount,
        });
      } else {
        const res =
          mode === 'lossless'
            ? await compressPdfLossless(sourceBytesRef.current)
            : await compressPdfRasterized(
                sourceBytesRef.current,
                preset,
                jpegQuality / 100,
                (current, total) => setProgress({ current, total })
              );
        setResult(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress PDF.');
    } finally {
      setCompressing(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const base = (fileName || 'document').replace(/\.pdf$/i, '');
    downloadBlob(pdfBytesToBlob(result.bytes), `${base}-compressed.pdf`);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="PDF Compressor"
        subtitle="Vector-preserving MuPDF WASM compression (font subsetting + in-place image recompression)"
        icon="Minimize2"
        meta={originalSize > 0 ? `${fileName} · ${formatBytes(originalSize)}` : 'LOCAL-FIRST'}
        actions={
          result ? (
            <button
              type="button"
              onClick={handleDownload}
              className="wb-btn-primary px-3.5 py-2 text-xs border-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download ({formatBytes(result.compressedBytes)})</span>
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
              label={
                fileName
                  ? `Loaded: ${fileName} (${formatBytes(originalSize)})`
                  : 'Drop a PDF file here, or click to browse'
              }
              hint="Zero server uploads · All compression runs locally in your browser"
            />

            {error && (
              <div className="border border-[var(--danger)] bg-[var(--danger)]/10 px-3 py-2 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}

            {originalSize > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Original Size
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums mt-1">
                    {formatBytes(originalSize)}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--muted-fg)] tabular-nums">
                    {originalSize.toLocaleString()} bytes
                  </div>
                </div>

                <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Page Count
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums mt-1">
                    {pageCount} page(s)
                  </div>
                </div>

                <div className="border border-[var(--border)] bg-[var(--bg)] p-3 col-span-2 sm:col-span-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Compressed Size
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums mt-1">
                    {result ? formatBytes(result.compressedBytes) : '--'}
                  </div>
                  {result && (
                    <div className="font-mono text-[10px] text-[var(--muted-fg)] tabular-nums">
                      {result.compressedBytes.toLocaleString()} bytes
                    </div>
                  )}
                </div>
              </div>
            )}

            {compressing && mode === 'rasterize' && (
              <div className="border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="flex items-center gap-2 text-[var(--fg)]">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
                    <span>Re-compressing pages @ {PRESET_META[preset].dpi} DPI</span>
                  </span>
                  <span className="tabular-nums text-[var(--muted-fg)]">
                    {progress.current} / {progress.total || pageCount}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[var(--muted)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--primary)] transition-all duration-150"
                    style={{
                      width: `${
                        progress.total > 0
                          ? Math.round((progress.current / progress.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {result && (
              <div
                className={`border p-4 space-y-2 ${
                  result.savedBytes > 0
                    ? 'border-[var(--success)]/40 bg-[var(--success)]/10'
                    : 'border-[var(--warning)]/40 bg-[var(--warning)]/10'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs font-bold">
                  <span
                    className={
                      result.savedBytes > 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                    }
                  >
                    {result.savedBytes > 0
                      ? `Reduced by ${result.savingsPercent}% (${formatBytes(result.savedBytes)} saved)`
                      : `File grew by ${formatBytes(Math.abs(result.savedBytes))} — try Rasterize mode or lower DPI/quality`}
                  </span>
                  <span className="tabular-nums text-[var(--muted-fg)]">
                    {result.originalBytes.toLocaleString()} B -&gt;{' '}
                    {result.compressedBytes.toLocaleString()} B
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="wb-btn-primary w-full text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Compressed PDF</span>
                </button>
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Compression Mode">
              <div className="space-y-3">
                <Segmented
                  value={mode}
                  onChange={(m) => {
                    setMode(m);
                    setResult(null);
                  }}
                  options={[
                    { value: 'mupdf', label: 'MuPDF Smart' },
                    { value: 'rasterize', label: 'Rasterize' },
                    { value: 'lossless', label: 'Lossless' },
                  ]}
                />
                <p className="font-mono text-[11px] text-[var(--muted-fg)] leading-relaxed">
                  {mode === 'mupdf'
                    ? 'Powered by MuPDF WASM: keeps vector text & selectable fonts 100% sharp, subsets fonts, deduplicates objects, and recompresses embedded raster images in-place.'
                    : mode === 'rasterize'
                      ? 'Renders each page at the chosen DPI and re-encodes as JPEG. Best for scanned PDFs.'
                      : 'Rebuilds PDF object streams via pdf-lib without altering text vectors or images.'}
                </p>
                {imagesTouched !== null && (
                  <p className="font-mono text-[11px] text-[var(--primary)] tabular-nums">
                    Embedded images recompressed: {imagesTouched}
                  </p>
                )}
              </div>
            </WorkbenchSection>

            {mode === 'mupdf' && (
              <WorkbenchSection title="MuPDF Image Recompression">
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">Embedded Image Quality</span>
                      <span className="text-[var(--fg)] tabular-nums">{jpegQuality}%</span>
                    </div>
                    <input
                      type="range"
                      min={35}
                      max={95}
                      step={5}
                      value={jpegQuality}
                      onChange={(e) => {
                        setJpegQuality(Number(e.target.value));
                        setResult(null);
                      }}
                      className="app-slider"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">Max Image Edge</span>
                      <span className="text-[var(--fg)] tabular-nums">
                        {maxImageEdge === 0 ? 'Original' : `${maxImageEdge} px`}
                      </span>
                    </div>
                    <Segmented
                      value={String(maxImageEdge)}
                      onChange={(v) => {
                        setMaxImageEdge(Number(v));
                        setResult(null);
                      }}
                      options={[
                        { value: '1200', label: '1200px' },
                        { value: '1600', label: '1600px' },
                        { value: '2400', label: '2400px' },
                        { value: '0', label: 'Keep' },
                      ]}
                    />
                  </div>
                </div>
              </WorkbenchSection>
            )}

            {mode === 'rasterize' && (
              <WorkbenchSection title="Rasterization Preset & Quality">
                <div className="space-y-4">
                  <div>
                    <label className="block font-mono text-xs text-[var(--muted-fg)] mb-1.5">
                      Resolution Preset
                    </label>
                    <Segmented
                      value={preset}
                      onChange={(p) => {
                        setPreset(p);
                        setResult(null);
                      }}
                      options={[
                        { value: 'screen', label: 'Screen 96' },
                        { value: 'ebook', label: 'Ebook 150' },
                        { value: 'print', label: 'Print 220' },
                      ]}
                    />
                    <p className="font-mono text-[11px] text-[var(--muted-fg)] mt-1.5">
                      {PRESET_META[preset].note}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">JPEG Quality</span>
                      <span className="text-[var(--fg)] tabular-nums">{jpegQuality}%</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={95}
                      step={5}
                      value={jpegQuality}
                      onChange={(e) => {
                        setJpegQuality(Number(e.target.value));
                        setResult(null);
                      }}
                      className="app-slider"
                    />
                  </div>
                </div>
              </WorkbenchSection>
            )}

            <WorkbenchSection title="Run Compression">
              <button
                type="button"
                disabled={originalSize === 0 || compressing}
                onClick={() => void handleCompress()}
                className="wb-btn-primary w-full"
              >
                {compressing ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Minimize2 className="w-4 h-4" />
                )}
                <span>{compressing ? 'Compressing...' : 'Compress PDF'}</span>
              </button>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
