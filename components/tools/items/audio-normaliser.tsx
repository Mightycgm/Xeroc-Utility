'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Gauge, Loader2, Trash2, Volume2 } from 'lucide-react';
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
  analyzeAudio,
  channelsOf,
  computePeakNormalizeGainDb,
  dbToGain,
  decodeAudioFromFile,
  drawWaveform,
  encodeWav,
  extractPeaks,
  formatTimestamp,
  type AudioAnalysis,
} from '@/lib/engines/media';

type TargetPeak = '-0.1' | '-1' | '-3';

function formatDb(value: number, unit = 'dBFS'): string {
  if (!Number.isFinite(value)) return `-inf ${unit}`;
  return `${value.toFixed(1)} ${unit}`;
}

function formatSignedDb(value: number): string {
  if (!Number.isFinite(value)) return '0.0 dB';
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)} dB`;
}

export default function AudioNormaliser() {
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [normalising, setNormalising] = useState(false);
  const [error, setError] = useState('');

  const [targetPeak, setTargetPeak] = useState<TargetPeak>('-1');
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultUrl, setResultUrl] = useState<string>('');
  const [resultAnalysis, setResultAnalysis] = useState<{ peakDb: number; rmsDb: number } | null>(
    null,
  );

  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tokenRef = useRef(0);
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
    setResultBlob(null);
    setResultAnalysis(null);
  }, []);

  useEffect(() => {
    const tokenObj = tokenRef;
    return () => {
      tokenObj.current++;
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const handleFiles = useCallback(
    async (files: File[]) => {
      const picked = files[0];
      if (!picked) return;

      const looksAudio =
        picked.type.startsWith('audio/') ||
        /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i.test(picked.name);
      if (!looksAudio) {
        setError('Please select an audio file (MP3, WAV, M4A, OGG, FLAC).');
        return;
      }

      const token = ++tokenRef.current;
      releaseSource();
      releaseResult();
      setFile(picked);
      setBuffer(null);
      setAnalysis(null);
      setError('');
      setDecoding(true);
      const nextSrc = URL.createObjectURL(picked);
      sourceUrlRef.current = nextSrc;
      setSourceUrl(nextSrc);

      try {
        const decoded = await decodeAudioFromFile(picked);
        if (token !== tokenRef.current) return;
        const stats = analyzeAudio(decoded);
        if (token !== tokenRef.current) return;
        setBuffer(decoded);
        setAnalysis(stats);
      } catch (err) {
        if (token !== tokenRef.current) return;
        setError(err instanceof Error ? err.message : 'Failed to decode audio file.');
      } finally {
        if (token === tokenRef.current) setDecoding(false);
      }
    },
    [releaseSource, releaseResult],
  );

  const gainDb = useMemo(() => {
    if (!analysis) return 0;
    return computePeakNormalizeGainDb(analysis.peakDb, Number(targetPeak));
  }, [analysis, targetPeak]);

  const gainLinear = useMemo(() => dbToGain(gainDb), [gainDb]);

  const peaks = useMemo(() => {
    if (!buffer) return null;
    return extractPeaks(channelsOf(buffer), 160);
  }, [buffer]);

  const paintCanvases = useCallback(() => {
    if (!peaks) return;
    const styles = getComputedStyle(document.documentElement);
    const mutedFg = styles.getPropertyValue('--muted-fg').trim() || '#a1a1aa';
    const primary = styles.getPropertyValue('--primary').trim() || '#e11d2e';
    const border = styles.getPropertyValue('--border').trim() || '#272730';
    const warning = styles.getPropertyValue('--warning').trim() || '#f59e0b';
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    const render = (canvas: HTMLCanvasElement | null, color: string, gain: number) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width || 560));
      const h = Math.max(72, Math.floor(rect.height || 96));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      drawWaveform(ctx, peaks, w, h, {
        color,
        centerLineColor: border,
        clipColor: warning,
        gain,
      });
      ctx.restore();
    };

    render(beforeCanvasRef.current, mutedFg, 1);
    render(afterCanvasRef.current, primary, gainLinear);
  }, [peaks, gainLinear]);

  useEffect(() => {
    paintCanvases();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => paintCanvases());
    if (beforeCanvasRef.current) obs.observe(beforeCanvasRef.current);
    if (afterCanvasRef.current) obs.observe(afterCanvasRef.current);
    return () => obs.disconnect();
  }, [paintCanvases]);

  const handleNormalise = useCallback(async () => {
    if (!buffer || !analysis || normalising) return;
    setNormalising(true);
    setError('');
    releaseResult();

    try {
      await new Promise((r) => setTimeout(r, 0));
      const wav = encodeWav(channelsOf(buffer), buffer.sampleRate, gainLinear);
      const blob = new Blob([wav], { type: 'audio/wav' });
      const nextResUrl = URL.createObjectURL(blob);
      resultUrlRef.current = nextResUrl;
      setResultBlob(blob);
      setResultUrl(nextResUrl);
      setResultAnalysis({
        peakDb: Number.isFinite(analysis.peakDb) ? analysis.peakDb + gainDb : -Infinity,
        rmsDb: Number.isFinite(analysis.rmsDb) ? analysis.rmsDb + gainDb : -Infinity,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to normalise audio.');
    } finally {
      setNormalising(false);
    }
  }, [buffer, analysis, normalising, gainLinear, gainDb, releaseResult]);

  const handleDownload = useCallback(() => {
    if (!resultBlob || !file) return;
    const base = file.name.replace(/\.[^.]+$/, '') || 'audio';
    downloadBlob(resultBlob, `${base}-normalised.wav`);
  }, [resultBlob, file]);

  const handleClear = useCallback(() => {
    tokenRef.current++;
    releaseSource();
    releaseResult();
    setFile(null);
    setBuffer(null);
    setAnalysis(null);
    setDecoding(false);
    setNormalising(false);
    setError('');
  }, [releaseSource, releaseResult]);

  const metaLabel = analysis
    ? `${formatTimestamp(analysis.duration * 1000, '.')} · ${analysis.sampleRate} Hz · ${analysis.channels}ch`
    : file
      ? formatBytes(file.size)
      : undefined;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Audio Normaliser"
        subtitle="Inspect peak dBFS & RMS loudness, preview gain-adjusted waveform, and export 16-bit WAV"
        icon="Gauge"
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
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
                onFiles={handleFiles}
                label="Drop an audio file here, click to browse, or paste (Ctrl+V)"
                hint="Supports MP3, WAV, M4A, OGG, FLAC — peak-normalised locally"
              />
            ) : (
              <>
                <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="font-semibold truncate text-[var(--fg)]">{file.name}</span>
                    <span className="text-[var(--muted-fg)] shrink-0 ml-2">
                      {formatBytes(file.size)}
                    </span>
                  </div>
                  {sourceUrl && <audio src={sourceUrl} controls className="w-full" />}
                </div>

                <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                      Before Waveform
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                      {analysis ? `Peak ${formatDb(analysis.peakDb)} · RMS ${formatDb(analysis.rmsDb)}` : decoding ? 'Analysing...' : ''}
                    </span>
                  </div>
                  {buffer ? (
                    <canvas
                      ref={beforeCanvasRef}
                      className="w-full h-24 block bg-[var(--card)] border border-[var(--border)]"
                    />
                  ) : (
                    <div className="h-24 flex items-center justify-center bg-[var(--card)] border border-[var(--border)] font-mono text-xs text-[var(--muted-fg)]">
                      {decoding ? (
                        <span className="inline-flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Decoding audio...
                        </span>
                      ) : (
                        'No waveform'
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
                      After Normalization ({targetPeak} dBFS)
                    </span>
                    <span className="font-mono text-[11px] text-[var(--fg)] tabular-nums">
                      {analysis ? `Gain ${formatSignedDb(gainDb)}` : ''}
                    </span>
                  </div>
                  {buffer ? (
                    <canvas
                      ref={afterCanvasRef}
                      className="w-full h-24 block bg-[var(--card)] border border-[var(--border)]"
                    />
                  ) : (
                    <div className="h-24 flex items-center justify-center bg-[var(--card)] border border-[var(--border)] font-mono text-xs text-[var(--muted-fg)]">
                      Waiting for audio decode
                    </div>
                  )}
                </div>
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
            <WorkbenchSection title="Target Peak Ceiling">
              <div className="space-y-4">
                <Segmented
                  value={targetPeak}
                  onChange={(val) => {
                    setTargetPeak(val);
                    releaseResult();
                  }}
                  columns={3}
                  options={[
                    { value: '-0.1', label: '-0.1 dBFS' },
                    { value: '-1', label: '-1 dBFS' },
                    { value: '-3', label: '-3 dBFS' },
                  ]}
                />

                <div className="grid grid-cols-2 gap-px bg-[var(--border)] border border-[var(--border)]">
                  <div className="bg-[var(--bg)] p-2.5">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      Input Peak
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                      {analysis ? formatDb(analysis.peakDb) : '--'}
                    </div>
                  </div>
                  <div className="bg-[var(--bg)] p-2.5">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      RMS Loudness
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                      {analysis ? formatDb(analysis.rmsDb) : '--'}
                    </div>
                  </div>
                  <div className="bg-[var(--bg)] p-2.5">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      Applied Gain
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums text-[var(--primary)] mt-0.5">
                      {analysis ? formatSignedDb(gainDb) : '--'}
                    </div>
                  </div>
                  <div className="bg-[var(--bg)] p-2.5">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      Integrated LUFS
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                      {analysis && Number.isFinite(analysis.lufs)
                        ? `${analysis.lufs.toFixed(1)} LUFS`
                        : '--'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleNormalise}
                  disabled={!buffer || !analysis || decoding || normalising}
                  className="wb-btn-primary w-full py-2.5"
                >
                  {normalising ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Normalising...
                    </>
                  ) : (
                    <>
                      <Gauge className="w-4 h-4" />
                      Normalise &amp; Render WAV
                    </>
                  )}
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Normalised Output">
              {resultBlob && resultUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--success)] font-semibold">
                      <Volume2 className="w-3.5 h-3.5" />
                      Normalised WAV
                    </span>
                    <span className="text-[var(--muted-fg)] tabular-nums">
                      {formatBytes(resultBlob.size)}
                    </span>
                  </div>
                  {resultAnalysis && (
                    <div className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                      Output Peak: {formatDb(resultAnalysis.peakDb)} · Output RMS:{' '}
                      {formatDb(resultAnalysis.rmsDb)}
                    </div>
                  )}
                  <audio src={resultUrl} controls className="w-full" />
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="wb-btn-primary w-full"
                  >
                    <Download className="w-4 h-4" />
                    Download Normalised .wav
                  </button>
                </div>
              ) : (
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Select a target peak level and click Normalise &amp; Render WAV to audition and export.
                </p>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
