'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  FastForward,
  Loader2,
  Pause,
  Play,
  Rewind,
  Scissors,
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
import { downloadBlob, formatBytes } from '@/lib/download';
import {
  CONTAINERS,
  containerSupport,
  formatFps,
  formatTimestamp,
  parseTimestamp,
  probeVideo,
  resolveVideoDuration,
  trimVideo,
  type Container,
  type TrimResult,
  type VideoProbe,
} from '@/lib/engines/media';

type TrimMode = 'keyframe' | 'exact';

export default function VideoTrimmer() {
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [duration, setDuration] = useState(0);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [fps, setFps] = useState(30);
  const [playing, setPlaying] = useState(false);

  const [inMs, setInMs] = useState(0);
  const [outMs, setOutMs] = useState(0);
  const [inDraft, setInDraft] = useState<string | null>(null);
  const [outDraft, setOutDraft] = useState<string | null>(null);

  const [mode, setMode] = useState<TrimMode>('keyframe');
  const [probe, setProbe] = useState<VideoProbe | null>(null);
  const [support, setSupport] = useState<Record<Container, boolean> | null>(null);
  const [container, setContainer] = useState<Container | ''>('');

  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [result, setResult] = useState<TrimResult | null>(null);
  const [resultUrl, setResultUrl] = useState('');
  const [error, setError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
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
      setDuration(0);
      setDims({ w: 0, h: 0 });
      setFps(30);
      setPlaying(false);
      setInMs(0);
      setOutMs(0);
      setInDraft(null);
      setOutDraft(null);
      setProbe(null);
      setSupport(null);
      setContainer('');
      setPct(0);
      setError('');
      const nextSrc = URL.createObjectURL(picked);
      sourceUrlRef.current = nextSrc;
      setSourceUrl(nextSrc);

      try {
        const info = await probeVideo(picked);
        if (token !== tokenRef.current) return;
        setProbe(info);
        if (info?.fps) setFps(info.fps);
        if (info) {
          const sup = await containerSupport(info.codec);
          if (token !== tokenRef.current) return;
          setSupport(sup);
        } else {
          setError('Unsupported container or no video track detected.');
        }
      } catch {
        if (token !== tokenRef.current) return;
        setError('Failed to inspect video container metadata.');
      }
    },
    [busy, releaseSource, releaseResult],
  );

  const handleLoadedMetadata = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    const dur = await resolveVideoDuration(video);
    setDuration(dur);
    setDims({ w: video.videoWidth, h: video.videoHeight });
    const totalMs = Math.round(dur * 1000);
    setInMs(0);
    setOutMs(totalMs);
  }, []);

  const totalMs = Math.max(0, Math.round(duration * 1000));
  const targetContainer: Container = container || probe?.container || 'mp4';
  const containerSupported = support?.[targetContainer] ?? false;

  const commitTimestamp = useCallback(
    (which: 'in' | 'out', raw: string) => {
      const parsed = parseTimestamp(raw);
      if (which === 'in') setInDraft(null);
      else setOutDraft(null);
      if (parsed === null) return;
      const clamped = Math.max(0, Math.min(totalMs, parsed));
      if (which === 'in') {
        setInMs(Math.min(clamped, outMs));
      } else {
        setOutMs(Math.max(clamped, inMs));
      }
      releaseResult();
    },
    [inMs, outMs, totalMs, releaseResult],
  );

  const markAtPlayhead = useCallback(
    (which: 'in' | 'out') => {
      const video = videoRef.current;
      if (!video) return;
      const ms = Math.max(0, Math.min(totalMs, Math.round(video.currentTime * 1000)));
      if (which === 'in') {
        setInMs(ms);
        if (ms > outMs) setOutMs(totalMs);
      } else {
        setOutMs(ms);
        if (ms < inMs) setInMs(0);
      }
      releaseResult();
    },
    [totalMs, inMs, outMs, releaseResult],
  );

  const jumpBy = useCallback(
    (seconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.pause();
      video.currentTime = Math.max(0, Math.min(duration, video.currentTime + seconds));
    },
    [duration],
  );

  const togglePlayback = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  }, []);

  const handleTrim = useCallback(async () => {
    if (!file || busy || outMs <= inMs || !duration) return;
    const token = ++tokenRef.current;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    videoRef.current?.pause();
    setBusy(true);
    setPct(0);
    setError('');
    releaseResult();

    try {
      const res = await trimVideo(file, {
        start: inMs / 1000,
        end: outMs / 1000,
        mode,
        container: targetContainer,
        signal: ac.signal,
        onProgress: (fraction) => {
          if (token !== tokenRef.current) return;
          setPct(Math.round(Math.max(0, Math.min(1, fraction)) * 100));
        },
      });
      if (token !== tokenRef.current) return;
      const nextRes = URL.createObjectURL(res.blob);
      resultUrlRef.current = nextRes;
      setResult(res);
      setResultUrl(nextRes);
      setPct(100);
    } catch (err) {
      if (token !== tokenRef.current) return;
      if ((err as Error).name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not trim this video with the selected browser codec/container.',
      );
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      if (token === tokenRef.current) setBusy(false);
    }
  }, [file, busy, outMs, inMs, duration, mode, targetContainer, releaseResult]);

  const handleDownload = useCallback(() => {
    if (!result || !file) return;
    const base = file.name.replace(/\.[^.]+$/, '') || 'video';
    const stamp = formatTimestamp(result.start * 1000, '.').replace(/[:.]/g, '-');
    downloadBlob(result.blob, `${base}-${stamp}.${result.ext}`);
  }, [result, file]);

  const handleClear = useCallback(() => {
    tokenRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    releaseSource();
    releaseResult();
    setFile(null);
    setDuration(0);
    setDims({ w: 0, h: 0 });
    setFps(30);
    setPlaying(false);
    setInMs(0);
    setOutMs(0);
    setInDraft(null);
    setOutDraft(null);
    setProbe(null);
    setSupport(null);
    setContainer('');
    setBusy(false);
    setPct(0);
    setError('');
  }, [releaseSource, releaseResult]);

  const selectionPct = useMemo(() => {
    if (!totalMs) return { left: 0, width: 0 };
    return {
      left: (100 * inMs) / totalMs,
      width: (100 * Math.max(0, outMs - inMs)) / totalMs,
    };
  }, [inMs, outMs, totalMs]);

  const metaLabel = duration
    ? `${dims.w}x${dims.h} · ${formatFps(fps)} · ${formatTimestamp(totalMs, '.')}`
    : file
      ? formatBytes(file.size)
      : undefined;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Video Trimmer"
        subtitle="Trim video clips locally by keyframe packet copy or exact re-encoding via Mediabunny"
        icon="Scissors"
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
                hint="Supports MP4, MOV, WebM, MKV — trims locally in your browser"
              />
            ) : (
              <>
                <div className="border border-[var(--border)] bg-[var(--bg)]">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border)] bg-[var(--card)]">
                    <span className="font-mono text-xs font-semibold truncate text-[var(--fg)]">
                      {resultUrl ? 'Trimmed Clip Preview' : file.name}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-fg)] shrink-0 ml-2">
                      {result
                        ? `${result.ext.toUpperCase()} · ${formatBytes(result.blob.size)}`
                        : formatBytes(file.size)}
                    </span>
                  </div>
                  {resultUrl ? (
                    <video
                      key={resultUrl}
                      src={resultUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-[340px] bg-black block"
                    />
                  ) : (
                    <video
                      ref={videoRef}
                      src={sourceUrl}
                      controls
                      playsInline
                      preload="auto"
                      onLoadedMetadata={handleLoadedMetadata}
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onError={() => setError('Failed to load video in browser player.')}
                      className="w-full max-h-[340px] bg-black block"
                    />
                  )}
                </div>

                {!resultUrl && duration > 0 && (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-3">
                    <div className="relative h-2.5 bg-[var(--muted)] border border-[var(--border)]">
                      <div
                        className="absolute top-0 bottom-0 bg-[var(--primary)]"
                        style={{
                          left: `${selectionPct.left.toFixed(3)}%`,
                          width: `${selectionPct.width.toFixed(3)}%`,
                        }}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                          <span>Scrub In</span>
                          <span className="tabular-nums">{formatTimestamp(inMs, '.')}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={totalMs}
                          step={50}
                          value={inMs}
                          disabled={busy}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setInMs(Math.min(val, Math.max(0, outMs - 100)));
                            if (videoRef.current) videoRef.current.currentTime = val / 1000;
                          }}
                          className="app-slider"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                          <span>Scrub Out</span>
                          <span className="tabular-nums">{formatTimestamp(outMs, '.')}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={totalMs}
                          step={50}
                          value={outMs}
                          disabled={busy}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setOutMs(Math.max(val, Math.min(totalMs, inMs + 100)));
                            if (videoRef.current) videoRef.current.currentTime = val / 1000;
                          }}
                          className="app-slider"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => jumpBy(-5)}
                        className="wb-btn px-2.5 py-1.5 text-xs"
                        title="Back 5 seconds"
                      >
                        <Rewind className="w-3.5 h-3.5" />
                        5s
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpBy(-1)}
                        className="wb-btn px-2.5 py-1.5 text-xs"
                        title="Back 1 second"
                      >
                        <ChevronsLeft className="w-3.5 h-3.5" />
                        1s
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpBy(-1 / fps)}
                        className="wb-btn px-2.5 py-1.5 text-xs"
                        title="Back 1 frame"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Frame
                      </button>
                      <button
                        type="button"
                        onClick={togglePlayback}
                        className="wb-btn-primary px-3 py-1.5 text-xs"
                      >
                        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        {playing ? 'Pause' : 'Play'}
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpBy(1 / fps)}
                        className="wb-btn px-2.5 py-1.5 text-xs"
                        title="Forward 1 frame"
                      >
                        Frame
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpBy(1)}
                        className="wb-btn px-2.5 py-1.5 text-xs"
                        title="Forward 1 second"
                      >
                        1s
                        <ChevronsRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpBy(5)}
                        className="wb-btn px-2.5 py-1.5 text-xs"
                        title="Forward 5 seconds"
                      >
                        5s
                        <FastForward className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {busy && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between font-mono text-[11px] text-[var(--muted-fg)]">
                      <span>Trimming video...</span>
                      <span className="tabular-nums">{pct}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-[var(--muted)] border border-[var(--border)]">
                      <div
                        className="h-full bg-[var(--primary)] transition-all duration-100"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )}
              </>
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
            <WorkbenchSection title="In / Out Range & Mode">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                      In Timestamp
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        spellCheck={false}
                        value={inDraft ?? formatTimestamp(inMs, '.')}
                        disabled={!duration || busy}
                        onChange={(e) => setInDraft(e.target.value)}
                        onBlur={(e) => commitTimestamp('in', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitTimestamp('in', e.currentTarget.value);
                        }}
                        className="wb-input font-mono text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={!duration || busy}
                        onClick={() => markAtPlayhead('in')}
                        className="wb-btn px-2.5 text-xs shrink-0"
                      >
                        Mark
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                      Out Timestamp
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        spellCheck={false}
                        value={outDraft ?? formatTimestamp(outMs, '.')}
                        disabled={!duration || busy}
                        onChange={(e) => setOutDraft(e.target.value)}
                        onBlur={(e) => commitTimestamp('out', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitTimestamp('out', e.currentTarget.value);
                        }}
                        className="wb-input font-mono text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={!duration || busy}
                        onClick={() => markAtPlayhead('out')}
                        className="wb-btn px-2.5 text-xs shrink-0"
                      >
                        Mark
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs">
                  <span className="text-[var(--muted-fg)]">Clip Length</span>
                  <span className="text-[var(--fg)] font-semibold tabular-nums">
                    {formatTimestamp(Math.max(0, outMs - inMs), '.')}
                  </span>
                </div>

                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1.5">
                    Cut Mode
                  </label>
                  <Segmented
                    value={mode}
                    onChange={(m) => {
                      setMode(m);
                      releaseResult();
                    }}
                    columns={2}
                    options={[
                      { value: 'keyframe', label: 'Keyframe (Fast)' },
                      { value: 'exact', label: 'Exact (Re-encode)' },
                    ]}
                  />
                </div>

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
                      const ok = support?.[c.id] ?? false;
                      return (
                        <option key={c.id} value={c.id} disabled={!!support && !ok}>
                          {c.label}
                          {support && !ok ? ' (codec incompatible)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleTrim}
                  disabled={!file || busy || !duration || outMs <= inMs || (!!support && !containerSupported)}
                  className="wb-btn-primary w-full py-2.5"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Trimming ({pct}%)
                    </>
                  ) : (
                    <>
                      <Scissors className="w-4 h-4" />
                      Trim Video
                    </>
                  )}
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Trimmed Clip">
              {result ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="text-[var(--success)] font-semibold">Clip Ready</span>
                    <span className="text-[var(--muted-fg)] tabular-nums">
                      {result.ext.toUpperCase()} · {formatBytes(result.blob.size)}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    Range: {formatTimestamp(result.start * 1000, '.')} to{' '}
                    {formatTimestamp(result.end * 1000, '.')}
                  </div>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="wb-btn-primary w-full"
                  >
                    <Download className="w-4 h-4" />
                    Download Trimmed .{result.ext}
                  </button>
                  {resultUrl && (
                    <button
                      type="button"
                      onClick={() => releaseResult()}
                      className="wb-btn w-full text-xs"
                    >
                      Back to Timeline Editor
                    </button>
                  )}
                </div>
              ) : (
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Set In and Out timestamps using the timeline scrubbers or Mark buttons, then click Trim Video.
                </p>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
