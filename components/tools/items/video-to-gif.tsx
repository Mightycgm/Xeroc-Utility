'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Download, Loader2, Trash2 } from 'lucide-react';
import {
  DropZone,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, formatBytes } from '@/lib/download';
import {
  AnimatedGifEncoder,
  formatTimestamp,
  resolveVideoDuration,
  seekVideoTo,
} from '@/lib/engines/media';

const MAX_FRAMES = 300;
const DEFAULT_RANGE_S = 5;

export default function VideoToGif() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [duration, setDuration] = useState(0);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const [startS, setStartS] = useState(0);
  const [endS, setEndS] = useState(0);
  const [fps, setFps] = useState(12);
  const [width, setWidth] = useState(480);

  const [busy, setBusy] = useState(false);
  const [doneFrames, setDoneFrames] = useState(0);
  const [totalFrames, setTotalFrames] = useState(0);
  const [gifBlob, setGifBlob] = useState<Blob | null>(null);
  const [gifUrl, setGifUrl] = useState('');
  const [gifFrameCount, setGifFrameCount] = useState(0);
  const [error, setError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cancelRef = useRef(false);
  const videoUrlRef = useRef('');
  const gifUrlRef = useRef('');

  const releaseVideo = useCallback(() => {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = '';
    }
    setVideoUrl('');
  }, []);

  const releaseGif = useCallback(() => {
    if (gifUrlRef.current) {
      URL.revokeObjectURL(gifUrlRef.current);
      gifUrlRef.current = '';
    }
    setGifUrl('');
    setGifBlob(null);
    setGifFrameCount(0);
  }, []);

  useEffect(() => {
    const cancelObj = cancelRef;
    return () => {
      cancelObj.current = true;
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      if (gifUrlRef.current) URL.revokeObjectURL(gifUrlRef.current);
    };
  }, []);

  const handleFiles = useCallback(
    (files: File[]) => {
      const picked = files[0];
      if (!picked || busy) return;

      const looksVideo =
        picked.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(picked.name);
      if (!looksVideo) {
        setError('Please select a video file (MP4, MOV, WebM).');
        return;
      }

      cancelRef.current = false;
      releaseVideo();
      releaseGif();
      setFile(picked);
      setDuration(0);
      setVideoDims({ w: 0, h: 0 });
      setStartS(0);
      setEndS(0);
      setError('');
      const nextVid = URL.createObjectURL(picked);
      videoUrlRef.current = nextVid;
      setVideoUrl(nextVid);
    },
    [busy, releaseVideo, releaseGif],
  );

  const handleLoadedMetadata = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    const dur = await resolveVideoDuration(video);
    setDuration(dur);
    setVideoDims({ w: video.videoWidth, h: video.videoHeight });
    setStartS(0);
    setEndS(Math.round(Math.min(dur, DEFAULT_RANGE_S) * 10) / 10);
    if (video.videoWidth > 0 && video.videoWidth < width) {
      setWidth(Math.max(240, Math.min(720, video.videoWidth)));
    }
  }, [width]);

  const plannedFrames = useMemo(() => {
    const s = Math.min(startS, endS);
    const e = Math.max(startS, endS);
    if (e <= s) return 0;
    return Math.max(1, Math.round((e - s) * fps));
  }, [startS, endS, fps]);

  const outputHeight = useMemo(() => {
    if (!videoDims.w || !videoDims.h) return 0;
    const outW = Math.min(width, videoDims.w);
    return Math.max(1, Math.round((outW * videoDims.h) / videoDims.w));
  }, [width, videoDims]);

  const handleEncode = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !duration || busy) return;

    const start = Math.min(startS, endS);
    const end = Math.max(startS, endS);
    if (end <= start) {
      setError('End time must be greater than start time.');
      return;
    }

    const frames = Math.max(1, Math.round((end - start) * fps));
    if (frames > MAX_FRAMES) {
      setError(`Clip requires ${frames} frames (max ${MAX_FRAMES}). Shorten the range or lower FPS.`);
      return;
    }

    const outW = Math.max(16, Math.min(width, video.videoWidth || width));
    const outH = Math.max(
      16,
      Math.round((outW * (video.videoHeight || 360)) / (video.videoWidth || 640)),
    );

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      setError('Could not initialize 2D canvas for GIF frame capture.');
      return;
    }

    cancelRef.current = false;
    setError('');
    setBusy(true);
    setDoneFrames(0);
    setTotalFrames(frames);
    releaseGif();

    video.pause();
    const returnTo = video.currentTime;

    try {
      const encoder = new AnimatedGifEncoder(outW, outH, 256, 'rgb565');
      const delayMs = 1000 / fps;

      for (let i = 0; i < frames; i++) {
        if (cancelRef.current) return;
        await seekVideoTo(video, start + i / fps);
        if (cancelRef.current) return;
        ctx.drawImage(video, 0, 0, outW, outH);
        const frameData = ctx.getImageData(0, 0, outW, outH).data;
        encoder.addFrame(frameData, delayMs);
        setDoneFrames(i + 1);
      }

      const bytes = encoder.finish();
      await seekVideoTo(video, returnTo);
      if (cancelRef.current) return;

      const blob = new Blob([bytes], { type: 'image/gif' });
      const nextGif = URL.createObjectURL(blob);
      gifUrlRef.current = nextGif;
      setGifBlob(blob);
      setGifUrl(nextGif);
      setGifFrameCount(frames);
    } catch (err) {
      if (!cancelRef.current) {
        setError(err instanceof Error ? err.message : 'GIF encoding failed.');
      }
    } finally {
      if (!cancelRef.current) setBusy(false);
    }
  }, [duration, busy, startS, endS, fps, width, releaseGif]);

  const handleDownload = useCallback(() => {
    if (!gifBlob || !file) return;
    const base = file.name.replace(/\.[^.]+$/, '') || 'clip';
    downloadBlob(gifBlob, `${base}.gif`);
  }, [gifBlob, file]);

  const handleClear = useCallback(() => {
    cancelRef.current = true;
    releaseVideo();
    releaseGif();
    setFile(null);
    setDuration(0);
    setVideoDims({ w: 0, h: 0 });
    setStartS(0);
    setEndS(0);
    setBusy(false);
    setDoneFrames(0);
    setTotalFrames(0);
    setError('');
  }, [releaseVideo, releaseGif]);

  const pct = totalFrames > 0 ? Math.round((doneFrames / totalFrames) * 100) : 0;

  const metaLabel = duration
    ? `${videoDims.w}x${videoDims.h} · ${formatTimestamp(duration * 1000, '.')}`
    : file
      ? formatBytes(file.size)
      : undefined;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Video to GIF"
        subtitle="Capture video frames to canvas and encode looping quantized GIFs in your browser"
        icon="Clapperboard"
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
                accept="video/*,.mp4,.mov,.webm"
                onFiles={handleFiles}
                label="Drop a video file here, click to browse, or paste (Ctrl+V)"
                hint="Supports MP4, MOV, WebM — median-cut quantized GIF89a"
              />
            ) : (
              <>
                <div className="border border-[var(--border)] bg-[var(--bg)]">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border)] bg-[var(--card)]">
                    <span className="font-mono text-xs font-semibold truncate text-[var(--fg)]">
                      {file.name}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-fg)] shrink-0 ml-2">
                      {formatBytes(file.size)}
                    </span>
                  </div>
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={handleLoadedMetadata}
                    onError={() => setError('Failed to load video in browser player.')}
                    className="w-full max-h-[340px] bg-black block"
                  />
                </div>

                {busy && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between font-mono text-[11px] text-[var(--muted-fg)]">
                      <span>Encoding GIF frames...</span>
                      <span className="tabular-nums">
                        {doneFrames}/{totalFrames} ({pct}%)
                      </span>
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
            <WorkbenchSection title="GIF Range & Quality">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-mono text-[11px] text-[var(--muted-fg)]">
                        Start (s)
                      </label>
                      <button
                        type="button"
                        disabled={!duration || busy}
                        onClick={() => {
                          if (videoRef.current) {
                            setStartS(Math.round(videoRef.current.currentTime * 10) / 10);
                          }
                        }}
                        className="font-mono text-[10px] text-[var(--primary)] hover:underline cursor-pointer disabled:opacity-40"
                      >
                        Use playhead
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={duration || undefined}
                      step={0.1}
                      value={startS}
                      disabled={!duration || busy}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v)) {
                          setStartS(Math.max(0, Math.min(duration || v, v)));
                        }
                      }}
                      className="wb-input font-mono text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-mono text-[11px] text-[var(--muted-fg)]">
                        End (s)
                      </label>
                      <button
                        type="button"
                        disabled={!duration || busy}
                        onClick={() => {
                          if (videoRef.current) {
                            setEndS(Math.round(videoRef.current.currentTime * 10) / 10);
                          }
                        }}
                        className="font-mono text-[10px] text-[var(--primary)] hover:underline cursor-pointer disabled:opacity-40"
                      >
                        Use playhead
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={duration || undefined}
                      step={0.1}
                      value={endS}
                      disabled={!duration || busy}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v)) {
                          setEndS(Math.max(0, Math.min(duration || v, v)));
                        }
                      }}
                      className="wb-input font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between font-mono text-[11px] mb-1.5">
                    <span className="text-[var(--muted-fg)]">Frame Rate (FPS)</span>
                    <span className="text-[var(--fg)] font-semibold tabular-nums">{fps} fps</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={20}
                    step={1}
                    value={fps}
                    disabled={busy}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-mono text-[11px] mb-1.5">
                    <span className="text-[var(--muted-fg)]">Output Width</span>
                    <span className="text-[var(--fg)] font-semibold tabular-nums">
                      {width} px{outputHeight ? ` (${Math.min(width, videoDims.w)}x${outputHeight})` : ''}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={240}
                    max={720}
                    step={20}
                    value={width}
                    disabled={busy}
                    onChange={(e) => setWidth(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                <div className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs">
                  <span className="text-[var(--muted-fg)]">Planned Frames</span>
                  <span
                    className={`tabular-nums font-semibold ${
                      plannedFrames > MAX_FRAMES ? 'text-[var(--danger)]' : 'text-[var(--fg)]'
                    }`}
                  >
                    {plannedFrames} / {MAX_FRAMES} max
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleEncode}
                  disabled={!duration || busy || plannedFrames === 0}
                  className="wb-btn-primary w-full py-2.5"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Encoding {doneFrames}/{totalFrames}
                    </>
                  ) : (
                    <>
                      <Clapperboard className="w-4 h-4" />
                      Encode GIF
                    </>
                  )}
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="GIF Preview">
              {gifBlob && gifUrl ? (
                <div className="space-y-3">
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-2 flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={gifUrl}
                      alt="Encoded GIF preview"
                      className="max-w-full max-h-[260px] object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-xs text-[var(--muted-fg)] tabular-nums">
                    <span>{gifFrameCount} frames</span>
                    <span>{formatBytes(gifBlob.size)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="wb-btn-primary w-full"
                  >
                    <Download className="w-4 h-4" />
                    Download .gif
                  </button>
                </div>
              ) : (
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Set start/end seconds, FPS, and width, then click Encode GIF to preview and download.
                </p>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
