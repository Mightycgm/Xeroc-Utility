'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, Loader2, Trash2, VolumeX } from 'lucide-react';
import {
  DropZone,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, formatBytes } from '@/lib/download';
import {
  CONTAINERS,
  containerSupport,
  formatFps,
  formatTimestamp,
  muteVideo,
  probeVideo,
  type Container,
  type MuteResult,
  type VideoProbe,
} from '@/lib/engines/media';

export default function VideoMuter() {
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [probe, setProbe] = useState<VideoProbe | null>(null);
  const [probing, setProbing] = useState(false);
  const [support, setSupport] = useState<Record<Container, boolean> | null>(null);
  const [container, setContainer] = useState<Container | ''>('');

  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [result, setResult] = useState<MuteResult | null>(null);
  const [resultUrl, setResultUrl] = useState('');
  const [error, setError] = useState('');

  const tokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const sourceUrlRef = useRef('');
  const resultUrlRef = useRef('');

  const releaseSource = useCallback(() => {
    if (sourceUrlRef.current) {
      URL.revokeObjectURL(sourceUrlRef.current);
      sourceUrlRef.current = '';
    }
    setSourceUrl('');
  }, []);

  const releaseResult = useCallback(() => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = '';
    }
    setResultUrl('');
    setResult(null);
  }, []);

  useEffect(() => {
    const tokenObj = tokenRef;
    const abortObj = abortRef;
    return () => {
      tokenObj.current++;
      abortObj.current?.abort();
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const handleFiles = useCallback(
    async (files: File[]) => {
      const picked = files[0];
      if (!picked || busy) return;

      const looksVideo =
        picked.type.startsWith('video/') ||
        /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(picked.name);
      if (!looksVideo) {
        setError('Please drop a valid video file (MP4, MOV, WebM, MKV).');
        return;
      }

      const token = ++tokenRef.current;
      abortRef.current?.abort();
      abortRef.current = null;
      releaseSource();
      releaseResult();

      setFile(picked);
      setProbe(null);
      setSupport(null);
      setContainer('');
      setPct(0);
      setError('');
      setProbing(true);
      const nextSrc = URL.createObjectURL(picked);
      sourceUrlRef.current = nextSrc;
      setSourceUrl(nextSrc);

      try {
        const info = await probeVideo(picked);
        if (token !== tokenRef.current) return;
        setProbe(info);
        if (info) {
          const sup = await containerSupport(info.codec);
          if (token !== tokenRef.current) return;
          setSupport(sup);
        }
      } catch {
        if (token !== tokenRef.current) return;
      } finally {
        if (token === tokenRef.current) setProbing(false);
      }
    },
    [busy, releaseSource, releaseResult],
  );

  const targetContainer: Container = container || probe?.container || 'mp4';

  const handleMute = useCallback(async () => {
    if (!file || busy) return;
    const token = ++tokenRef.current;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setBusy(true);
    setPct(0);
    setError('');
    releaseResult();

    try {
      const muted = await muteVideo(file, targetContainer, {
        signal: ac.signal,
        onProgress: (fraction) => {
          if (token !== tokenRef.current) return;
          setPct(Math.round(Math.max(0, Math.min(1, fraction)) * 100));
        },
      });
      if (token !== tokenRef.current) return;
      const nextRes = URL.createObjectURL(muted.blob);
      resultUrlRef.current = nextRes;
      setResult(muted);
      setResultUrl(nextRes);
      setPct(100);
    } catch (err) {
      if (token !== tokenRef.current) return;
      if ((err as Error).name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not mute this video in your browser. Try MP4 or WebM.',
      );
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      if (token === tokenRef.current) setBusy(false);
    }
  }, [file, busy, targetContainer, releaseResult]);

  const handleDownload = useCallback(() => {
    if (!result || !file) return;
    const base = file.name.replace(/\.[^.]+$/, '') || 'video';
    downloadBlob(result.blob, `${base}-muted.${result.ext}`);
  }, [result, file]);

  const handleClear = useCallback(() => {
    tokenRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    releaseSource();
    releaseResult();
    setFile(null);
    setProbe(null);
    setSupport(null);
    setContainer('');
    setProbing(false);
    setBusy(false);
    setPct(0);
    setError('');
  }, [releaseSource, releaseResult]);

  const sizeDiff = useMemo(() => {
    if (!file || !result) return null;
    const delta = file.size - result.blob.size;
    const percent = file.size > 0 ? (delta / file.size) * 100 : 0;
    return {
      original: file.size,
      muted: result.blob.size,
      delta,
      percent,
    };
  }, [file, result]);

  const metaLabel = probe
    ? [
        `${probe.width}x${probe.height}`,
        probe.fps ? formatFps(probe.fps) : null,
        probe.duration > 0 ? formatTimestamp(probe.duration * 1000, '.') : null,
        `${probe.audioTracks} audio`,
      ]
        .filter(Boolean)
        .join(' · ')
    : file
      ? formatBytes(file.size)
      : undefined;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Video Muter"
        subtitle="Strip audio tracks locally using Mediabunny remuxing with MediaRecorder fallback"
        icon="VolumeX"
        meta={metaLabel}
        actions={
          file ? (
            <button type="button" onClick={handleClear} className="wb-btn-ghost px-4">
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          ) : undefined
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {!file ? (
              <DropZone
                accept="video/*,.mp4,.mov,.webm,.mkv"
                onFiles={handleFiles}
                label="Drop a video file here, click to browse, or paste (Ctrl+V)"
                hint="Supports MP4, MOV, WebM, MKV — removes audio streams locally"
              />
            ) : (
              <div className="border border-[var(--border)] bg-[var(--bg)]">
                <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border)] bg-[var(--card)]">
                  <span className="font-mono text-xs font-semibold truncate text-[var(--fg)]">
                    {resultUrl ? 'Muted Output Preview' : file.name}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted-fg)] shrink-0 ml-2">
                    {result ? `${result.ext.toUpperCase()} · ${formatBytes(result.blob.size)}` : formatBytes(file.size)}
                  </span>
                </div>
                <video
                  key={resultUrl || sourceUrl}
                  src={resultUrl || sourceUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full max-h-[380px] bg-black block"
                />
              </div>
            )}

            {busy && (
              <div className="space-y-1.5">
                <div className="flex justify-between font-mono text-[11px] text-[var(--muted-fg)]">
                  <span>Stripping audio track...</span>
                  <span className="tabular-nums">{pct}%</span>
                </div>
                <div className="w-full h-1.5 bg-[var(--muted)] border border-[var(--border)]">
                  <div
                    className="h-full bg-[var(--primary)] transition-all duration-150"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="border border-[var(--danger)] bg-[var(--bg)] px-3 py-2.5 font-mono text-xs text-[var(--danger)]"
              >
                {error}
              </div>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection title="Mute Settings">
              <div className="space-y-4">
                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1.5">
                    Output Container
                  </label>
                  <select
                    className="wb-select font-mono text-xs"
                    value={container}
                    disabled={!file || busy}
                    onChange={(e) => {
                      setContainer(e.target.value as Container | '');
                      releaseResult();
                    }}
                  >
                    <option value="">
                      Same as source ({(probe?.container || 'mp4').toUpperCase()})
                    </option>
                    {CONTAINERS.map((c) => {
                      const supported = support ? support[c.id] : true;
                      return (
                        <option key={c.id} value={c.id}>
                          {c.label}
                          {support && !supported ? ' (uses MediaRecorder fallback)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {probe && probe.audioTracks === 0 && (
                  <div className="border border-[var(--warning)] bg-[var(--bg)] px-3 py-2 font-mono text-[11px] text-[var(--warning)]">
                    No audio track detected in source metadata. You can still remux cleanly.
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleMute}
                  disabled={!file || busy || probing}
                  className="wb-btn-primary w-full py-2.5"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Muting Video ({pct}%)
                    </>
                  ) : probing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Inspecting Streams...
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-4 h-4" />
                      Remove Audio Track
                    </>
                  )}
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Size Comparison & Download">
              {result && sizeDiff ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--success)] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Muted Ready
                    </span>
                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 border border-[var(--border)] bg-[var(--bg)] text-[var(--muted-fg)]">
                      {result.method === 'mediabunny' ? 'Mediabunny' : 'MediaRecorder'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-px bg-[var(--border)] border border-[var(--border)]">
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                        Original
                      </div>
                      <div className="font-mono text-xs font-semibold tabular-nums mt-0.5">
                        {formatBytes(sizeDiff.original)}
                      </div>
                    </div>
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                        Muted
                      </div>
                      <div className="font-mono text-xs font-semibold tabular-nums mt-0.5">
                        {formatBytes(sizeDiff.muted)}
                      </div>
                    </div>
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                        Saved
                      </div>
                      <div className="font-mono text-xs font-semibold tabular-nums text-[var(--primary)] mt-0.5">
                        {sizeDiff.delta >= 0
                          ? `-${formatBytes(sizeDiff.delta)} (${sizeDiff.percent.toFixed(1)}%)`
                          : `+${formatBytes(Math.abs(sizeDiff.delta))}`}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownload}
                    className="wb-btn-primary w-full"
                  >
                    <Download className="w-4 h-4" />
                    Download .{result.ext}
                  </button>
                </div>
              ) : (
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Drop a video and click Remove Audio Track to preview the silent video and compare file sizes.
                </p>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
