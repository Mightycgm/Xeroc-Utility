'use client';

import React, { useCallback, useEffect, useState } from 'react';
import * as exifr from 'exifr';
import {
  Camera,
  Calendar,
  Cpu,
  Download,
  ExternalLink,
  Focus,
  MapPin,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Tag,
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

interface ExifSummary {
  camera: string | null;
  lens: string | null;
  dateTaken: string | null;
  software: string | null;
  gps: { lat: number; lon: number; alt?: number } | null;
  rawTagCount: number;
  rawTags: { key: string; value: string }[];
}

function formatExifValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? String(val) : val.toISOString().replace('T', ' ').slice(0, 19);
  }
  if (val instanceof Uint8Array || ArrayBuffer.isView(val)) {
    return `[Binary ${val.byteLength} bytes]`;
  }
  if (Array.isArray(val)) {
    const preview = val.slice(0, 6).map((item) => (typeof item === 'number' ? Number(item.toFixed(4)) : String(item)));
    return val.length > 6 ? `${preview.join(', ')} (+${val.length - 6} more)` : preview.join(', ');
  }
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : Number(val.toFixed(5)).toString();
  }
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return '[Object]';
    }
  }
  return String(val).trim();
}

function extractExifSummary(raw: Record<string, unknown> | null | undefined): ExifSummary {
  if (!raw || typeof raw !== 'object') {
    return {
      camera: null,
      lens: null,
      dateTaken: null,
      software: null,
      gps: null,
      rawTagCount: 0,
      rawTags: [],
    };
  }

  const entries = Object.entries(raw).filter(([, v]) => v !== undefined && v !== null && v !== '');
  const make = typeof raw.Make === 'string' ? raw.Make.trim() : '';
  const model = typeof raw.Model === 'string' ? raw.Model.trim() : '';
  let camera: string | null = null;
  if (make && model) {
    camera = model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
  } else if (model || make) {
    camera = model || make;
  }

  const lensModel = typeof raw.LensModel === 'string' ? raw.LensModel.trim() : '';
  const lensMake = typeof raw.LensMake === 'string' ? raw.LensMake.trim() : '';
  const lens = lensModel || lensMake || null;

  const dateCandidate = raw.DateTimeOriginal ?? raw.CreateDate ?? raw.ModifyDate ?? raw.DateTime;
  const dateTaken = dateCandidate ? formatExifValue(dateCandidate) : null;

  const softwareCandidate = raw.Software ?? raw.ProcessingSoftware ?? raw.HostComputer;
  const software = softwareCandidate ? formatExifValue(softwareCandidate) : null;

  const lat = typeof raw.latitude === 'number' && Number.isFinite(raw.latitude) ? raw.latitude : null;
  const lon = typeof raw.longitude === 'number' && Number.isFinite(raw.longitude) ? raw.longitude : null;
  const alt = typeof raw.GPSAltitude === 'number' && Number.isFinite(raw.GPSAltitude) ? raw.GPSAltitude : undefined;
  const gps = lat !== null && lon !== null ? { lat, lon, alt } : null;

  const rawTags = entries
    .map(([key, value]) => ({ key, value: formatExifValue(value) }))
    .filter((item) => item.value.length > 0)
    .sort((a, b) => a.key.localeCompare(b.key));

  return {
    camera,
    lens,
    dateTaken,
    software,
    gps,
    rawTagCount: entries.length,
    rawTags,
  };
}

export default function MetadataStripperTool() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [report, setReport] = useState<MetadataReport | null>(null);
  const [exifSummary, setExifSummary] = useState<ExifSummary | null>(null);
  const [showRawExif, setShowRawExif] = useState(false);
  const [outFormat, setOutFormat] = useState<OutputFormat>('png');
  const [quality, setQuality] = useState(0.92);
  const [cleanBlob, setCleanBlob] = useState<Blob | null>(null);
  const [cleanVerify, setCleanVerify] = useState<{ binaryTags: number; exifTags: number } | null>(null);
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
    setCleanVerify(null);
    setShowRawExif(false);
    try {
      const [buf, rawExif] = await Promise.all([
        nextFile.arrayBuffer().then((ab) => new Uint8Array(ab)),
        exifr.parse(nextFile, { gps: true, tiff: true, exif: true }).catch(() => null),
      ]);
      const parsed = parseImageMetadata(buf);
      const summary = extractExifSummary(rawExif as Record<string, unknown> | null);

      setReport(parsed);
      setExifSummary(summary);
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
      const [verifyBytes, verifiedExif] = await Promise.all([
        blob.arrayBuffer().then((ab) => new Uint8Array(ab)),
        exifr.parse(blob, { gps: true, tiff: true, exif: true }).catch(() => null),
      ]);
      const verifiedBinary = parseImageMetadata(verifyBytes);
      const verifiedExifCount =
        verifiedExif && typeof verifiedExif === 'object' ? Object.keys(verifiedExif).length : 0;

      setCleanBlob(blob);
      setCleanVerify({
        binaryTags: verifiedBinary.entries.length,
        exifTags: verifiedExifCount,
      });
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
    setExifSummary(null);
    setShowRawExif(false);
    setCleanBlob(null);
    setCleanVerify(null);
    setError('');
  };

  const detectedGps = exifSummary?.gps ?? (report?.gps ? { lat: report.gps.lat, lon: report.gps.lon } : null);
  const totalDetectedCount = (exifSummary?.rawTagCount ?? 0) + (report?.entries.length ?? 0);

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Metadata Stripper"
        subtitle="Live EXIF/GPS/TIFF inspector powered by exifr + binary chunk scanner, stripped via clean canvas re-encode"
        icon="ShieldCheck"
        meta={
          file
            ? `${exifSummary?.rawTagCount ?? 0} EXIF · ${report?.entries.length ?? 0} CHUNKS`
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
                hint="Inspects live EXIF (camera, lens, GPS, date, software), XMP, IPTC, C2PA & PNG chunks"
              />
            ) : (
              <>
                <div className="border border-[var(--border)] checker-bg p-4 flex items-center justify-center min-h-[240px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt={file.name}
                    className="max-h-[320px] w-auto object-contain block"
                  />
                </div>

                {/* Live EXIF Inspector Card */}
                <div className="border border-[var(--border)] bg-[var(--bg)]">
                  <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-[var(--primary)]" />
                      Live EXIF Inspector ({exifSummary?.rawTagCount ?? 0} raw tags)
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-fg)] uppercase">
                      {report?.format || 'unknown'} · {formatBytes(file.size)}
                    </span>
                  </div>

                  {detectedGps && (
                    <div className="px-3 py-2.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono text-xs text-[var(--warning)]">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          GPS Embedded: {detectedGps.lat.toFixed(6)}, {detectedGps.lon.toFixed(6)}
                          {exifSummary?.gps?.alt !== undefined ? ` (${exifSummary.gps.alt.toFixed(1)}m)` : ''}
                        </span>
                      </div>
                      <a
                        href={`https://maps.google.com/?q=${detectedGps.lat},${detectedGps.lon}`}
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-[var(--border)] border-b border-[var(--border)]">
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)] flex items-center gap-1.5">
                        <Camera className="w-3 h-3" /> Camera Make / Model
                      </div>
                      <div className="font-mono text-xs font-semibold text-[var(--fg)] mt-1 truncate">
                        {exifSummary?.camera || 'None detected'}
                      </div>
                    </div>
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)] flex items-center gap-1.5">
                        <Focus className="w-3 h-3" /> Lens
                      </div>
                      <div className="font-mono text-xs font-semibold text-[var(--fg)] mt-1 truncate">
                        {exifSummary?.lens || 'None detected'}
                      </div>
                    </div>
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)] flex items-center gap-1.5">
                        <Calendar className="w-3 h-3" /> Date Taken
                      </div>
                      <div className="font-mono text-xs font-semibold text-[var(--fg)] mt-1 truncate tabular-nums">
                        {exifSummary?.dateTaken || 'None detected'}
                      </div>
                    </div>
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)] flex items-center gap-1.5">
                        <Cpu className="w-3 h-3" /> Software
                      </div>
                      <div className="font-mono text-xs font-semibold text-[var(--fg)] mt-1 truncate">
                        {exifSummary?.software || 'None detected'}
                      </div>
                    </div>
                  </div>

                  {exifSummary && exifSummary.rawTags.length > 0 && (
                    <div className="border-b border-[var(--border)]">
                      <button
                        type="button"
                        onClick={() => setShowRawExif((v) => !v)}
                        className="w-full px-3 py-2 flex items-center justify-between font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--card)] transition-colors cursor-pointer"
                      >
                        <span className="uppercase font-semibold">
                          Raw EXIF Tags ({exifSummary.rawTags.length})
                        </span>
                        <span>{showRawExif ? 'Hide ▲' : 'Inspect All ▼'}</span>
                      </button>
                      {showRawExif && (
                        <div className="divide-y divide-[var(--border)] max-h-[260px] overflow-y-auto scrollbar-thin border-t border-[var(--border)]">
                          {exifSummary.rawTags.map((tag) => (
                            <div key={tag.key} className="px-3 py-1.5 flex items-start justify-between gap-3">
                              <span className="font-mono text-[11px] font-semibold text-[var(--fg)] shrink-0">
                                {tag.key}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--muted-fg)] text-right break-all">
                                {tag.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {report && report.entries.length > 0 ? (
                    <div className="divide-y divide-[var(--border)] max-h-[240px] overflow-y-auto scrollbar-thin">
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
                  ) : totalDetectedCount === 0 ? (
                    <div className="p-4 font-mono text-xs text-[var(--success)] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      No EXIF, GPS, XMP, or PNG text metadata blocks found in this file.
                    </div>
                  ) : null}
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
                    setCleanVerify(null);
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
                        setCleanVerify(null);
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
                  {busy ? 'Re-encoding & Verifying...' : 'Strip All Metadata'}
                </button>

                {cleanBlob && file && cleanVerify && (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-[var(--success)] font-semibold flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verified Clean ({cleanVerify.exifTags} EXIF · {cleanVerify.binaryTags} chunks)
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                      Size: {formatBytes(file.size)} -&gt; {formatBytes(cleanBlob.size)}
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
