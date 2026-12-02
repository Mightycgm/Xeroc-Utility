'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  MapPin,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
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
  canvasToBlob,
  loadImageFromFile,
  parseImageMetadata,
  type MetadataReport,
} from '@/lib/engines/image';

type OutputFormat = 'png' | 'jpeg' | 'webp';

const FORMAT_MIME: Record<OutputFormat, { mime: string; ext: string; lossy: boolean }> = {
  png: { mime: 'image/png', ext: 'png', lossy: false },
  jpeg: { mime: 'image/jpeg', ext: 'jpg', lossy: true },
  webp: { mime: 'image/webp', ext: 'webp', lossy: true },
};

export default function MetadataStripperTool() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [report, setReport] = useState<MetadataReport | null>(null);
  const [outFormat, setOutFormat] = useState<OutputFormat>('png');
  const [quality, setQuality] = useState(0.92);
  const [cleanBlob, setCleanBlob] = useState<Blob | null>(null);
  const [cleanEntryCount, setCleanEntryCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const inspectFile = useCallback(async (nextFile: File) => {
    setError('');
    setCleanBlob(null);
    setCleanEntryCount(null);
    try {
      const buf = new Uint8Array(await nextFile.arrayBuffer());
      const parsed = parseImageMetadata(buf);
      setReport(parsed);
      setFile(nextFile);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(nextFile);
      });
      if (parsed.format === 'jpeg') setOutFormat('jpeg');
      else if (parsed.format === 'webp') setOutFormat('webp');
      else setOutFormat('png');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse file bytes.');
    }
  }, []);

  const stripViaCanvas = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const img = await loadImageFromFile(file);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      const spec = FORMAT_MIME[outFormat];
      if (outFormat === 'jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);

      const blob = await canvasToBlob(canvas, spec.mime, spec.lossy ? quality : undefined);
      const verifyBytes = new Uint8Array(await blob.arrayBuffer());
      const verified = parseImageMetadata(verifyBytes);
      setCleanBlob(blob);
      setCleanEntryCount(verified.entries.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clean canvas re-encode failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadClean = () => {
    if (!cleanBlob || !file) return;
    const base = file.name.replace(/\.[^/.]+$/, '') || 'image';
    downloadBlob(cleanBlob, `${base}-clean.${FORMAT_MIME[outFormat].ext}`);
  };

  const clear = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    setReport(null);
    setCleanBlob(null);
    setCleanEntryCount(null);
    setError('');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Metadata Stripper"
        subtitle="Inspect JPEG EXIF/TIFF/GPS & PNG tEXt/iTXt/zTXt chunks, then strip via clean canvas re-encode"
        icon="ShieldCheck"
        meta={
          report
            ? `${report.entries.length} TAGS FOUND`
            : 'EXIF · GPS · PNG CHUNKS'
        }
        actions={
          file && (
            <button type="button" onClick={clear} className="wb-btn border-0">
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
          )
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {!file ? (
              <DropZone
                accept="image/*"
                onFiles={(files) => {
                  if (files[0]) void inspectFile(files[0]);
                }}
                label="Drop photo or PNG/WebP/GIF here, click to browse, or paste"
                hint="Inspects raw binary EXIF, GPS, XMP, IPTC, C2PA & PNG text chunks"
              />
            ) : (
              <>
                <div className="border border-[var(--border)] checker-bg p-4 flex items-center justify-center min-h-[260px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt={file.name}
                    className="max-h-[340px] w-auto object-contain block"
                  />
                </div>

                <div className="border border-[var(--border)] bg-[var(--bg)]">
                  <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                      Detected Metadata ({report?.entries.length ?? 0})
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-fg)] uppercase">
                      {report?.format || 'unknown container'} · {formatBytes(file.size)}
                    </span>
                  </div>

                  {report?.gps && (
                    <div className="px-3 py-2.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono text-xs text-[var(--warning)]">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          GPS Location Embedded: {report.gps.lat.toFixed(5)}, {report.gps.lon.toFixed(5)}
                        </span>
                      </div>
                      <a
                        href={`https://maps.google.com/?q=${report.gps.lat},${report.gps.lon}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] text-[var(--primary)] hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        Map <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  {report?.c2pa && (
                    <div className="px-3 py-2 border-b border-[var(--border)] font-mono text-xs text-[var(--warning)] flex items-center gap-2">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      C2PA content provenance manifest detected in file bytes.
                    </div>
                  )}

                  {report && report.entries.length > 0 ? (
                    <div className="divide-y divide-[var(--border)] max-h-[300px] overflow-y-auto scrollbar-thin">
                      {report.entries.map((entry, idx) => (
                        <div key={`${entry.label}-${idx}`} className="px-3 py-2 flex items-start justify-between gap-3">
                          <span className="font-mono text-xs font-semibold text-[var(--fg)] shrink-0">
                            {entry.label}
                          </span>
                          <span className="font-mono text-xs text-[var(--muted-fg)] text-right break-all">
                            {entry.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 font-mono text-xs text-[var(--success)] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      No EXIF, GPS, XMP, or PNG text metadata blocks found in this file.
                    </div>
                  )}
                </div>
              </>
            )}

            {error && (
              <div className="border border-[var(--danger)] p-3 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Clean Re-encode Format">
              <div className="space-y-3">
                <Segmented
                  value={outFormat}
                  onChange={(f) => {
                    setOutFormat(f);
                    setCleanBlob(null);
                  }}
                  options={[
                    { value: 'png', label: 'PNG' },
                    { value: 'jpeg', label: 'JPEG' },
                    { value: 'webp', label: 'WebP' },
                  ]}
                />

                {FORMAT_MIME[outFormat].lossy && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-[var(--muted-fg)]">Quality</span>
                      <span className="tabular-nums text-[var(--fg)]">{Math.round(quality * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1}
                      step={0.02}
                      value={quality}
                      onChange={(e) => {
                        setQuality(Number(e.target.value));
                        setCleanBlob(null);
                      }}
                      className="app-slider"
                    />
                  </div>
                )}

                <p className="font-mono text-[11px] text-[var(--muted-fg)] leading-relaxed">
                  Re-encodes raw pixel data onto a fresh HTML5 canvas, discarding all EXIF, GPS, TIFF,
                  XMP, IPTC, thumbnails, and PNG text chunks.
                </p>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Strip & Verify">
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={!file || busy}
                  onClick={() => void stripViaCanvas()}
                  className="wb-btn-primary w-full text-xs"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {busy ? 'Re-encoding...' : 'Strip All Metadata'}
                </button>

                {cleanBlob && file && (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-[var(--success)] font-semibold">
                        Verified Clean ({cleanEntryCount ?? 0} tags)
                      </span>
                      <span className="text-[var(--muted-fg)] tabular-nums">
                        {formatBytes(file.size)} -&gt; {formatBytes(cleanBlob.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={downloadClean}
                      className="wb-btn w-full text-xs"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Clean Image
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
