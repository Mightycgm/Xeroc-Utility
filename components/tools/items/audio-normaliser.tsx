'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FastForward,
  Gauge,
  Loader2,
  Repeat,
  Scissors,
  Trash2,
  Volume2,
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
  analyzeAudio,
  channelsOf,
  computePeakNormalizeGainDb,
  dbToGain,
  decodeAudioFromFile,
  drawWaveform,
  encodeWav,
  extractPeaks,
  formatTimestamp,
  peakDb,
  rmsDb,
  type AudioAnalysis,
} from '@/lib/engines/media';

type TargetPeak = '-0.1' | '-1' | '-3';

interface DspOptions {
  enableNormalize: boolean;
  targetPeakDb: number;
  removeSilence: boolean;
  silenceThresholdDb: number;
  reverseAudio: boolean;
  playbackRate: number;
}

interface DspResult {
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
  removedSilenceSec: number;
  peakDb: number;
  rmsDb: number;
  appliedGainDb: number;
}

function formatDb(value: number, unit = 'dBFS'): string {
  if (!Number.isFinite(value)) return `-inf ${unit}`;
  return `${value.toFixed(1)} ${unit}`;
}

function formatSignedDb(value: number): string {
  if (!Number.isFinite(value)) return '0.0 dB';
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)} dB`;
}

function stripSilenceChannels(
  channels: Float32Array[],
  sampleRate: number,
  thresholdDb: number,
): { channels: Float32Array[]; removedSec: number } {
  const totalFrames = channels[0]?.length ?? 0;
  if (totalFrames === 0) return { channels, removedSec: 0 };

  const thresholdLin = dbToGain(thresholdDb);
  const windowFrames = Math.max(1, Math.floor(sampleRate * 0.01)); // 10 ms analysis window
  const windowCount = Math.ceil(totalFrames / windowFrames);
  const active = new Uint8Array(windowCount);

  for (let w = 0; w < windowCount; w++) {
    const start = w * windowFrames;
    const end = Math.min(totalFrames, start + windowFrames);
    let maxAbs = 0;
    for (const ch of channels) {
      for (let i = start; i < end; i++) {
        const a = Math.abs(ch[i]!);
        if (a > maxAbs) maxAbs = a;
      }
    }
    if (maxAbs >= thresholdLin) {
      active[w] = 1;
    }
  }

  // Keep 60 ms padding around active audio and bridge short gaps < 200 ms
  const padWindows = 6;
  const minSilenceWindows = 20;
  const keep = new Uint8Array(windowCount);

  for (let w = 0; w < windowCount; w++) {
    if (active[w]) {
      const lo = Math.max(0, w - padWindows);
      const hi = Math.min(windowCount - 1, w + padWindows);
      for (let k = lo; k <= hi; k++) keep[k] = 1;
    }
  }

  // Bridge brief silent gaps shorter than minSilenceWindows
  let gapStart = -1;
  for (let w = 0; w <= windowCount; w++) {
    const isKeep = w < windowCount ? keep[w] === 1 : true;
    if (!isKeep && gapStart === -1) {
      gapStart = w;
    } else if (isKeep && gapStart !== -1) {
      if (w - gapStart < minSilenceWindows) {
        for (let k = gapStart; k < w; k++) keep[k] = 1;
      }
      gapStart = -1;
    }
  }

  // Count kept frames
  let keptFrames = 0;
  for (let w = 0; w < windowCount; w++) {
    if (keep[w]) {
      const start = w * windowFrames;
      keptFrames += Math.min(totalFrames, start + windowFrames) - start;
    }
  }

  // If everything was below threshold, avoid returning an empty 0-frame clip
  if (keptFrames === 0 || keptFrames === totalFrames) {
    return { channels, removedSec: 0 };
  }

  const fadeFrames = Math.min(Math.floor(sampleRate * 0.005), 256); // 5 ms edge de-click
  const outChannels = channels.map(() => new Float32Array(keptFrames));
  let writePos = 0;
  let w = 0;

  while (w < windowCount) {
    if (!keep[w]) {
      w++;
      continue;
    }
    const segStartWin = w;
    while (w < windowCount && keep[w]) w++;
    const segStart = segStartWin * windowFrames;
    const segEnd = Math.min(totalFrames, w * windowFrames);
    const segLen = segEnd - segStart;

    for (let c = 0; c < channels.length; c++) {
      const src = channels[c]!;
      const dst = outChannels[c]!;
      dst.set(src.subarray(segStart, segEnd), writePos);

      // Gentle edge fade at cut boundaries
      if (segStart > 0) {
        const fLen = Math.min(fadeFrames, segLen);
        for (let i = 0; i < fLen; i++) {
          dst[writePos + i] = dst[writePos + i]! * (i / fLen);
        }
      }
      if (segEnd < totalFrames) {
        const fLen = Math.min(fadeFrames, segLen);
        for (let i = 0; i < fLen; i++) {
          dst[writePos + segLen - 1 - i] = dst[writePos + segLen - 1 - i]! * (i / fLen);
        }
      }
    }
    writePos += segLen;
  }

  return {
    channels: outChannels,
    removedSec: (totalFrames - keptFrames) / sampleRate,
  };
}

function reverseChannels(channels: Float32Array[]): Float32Array[] {
  return channels.map((ch) => {
    const out = new Float32Array(ch.length);
    const last = ch.length - 1;
    for (let i = 0; i < ch.length; i++) {
      out[i] = ch[last - i]!;
    }
    return out;
  });
}

function resampleRateChannels(channels: Float32Array[], rate: number): Float32Array[] {
  if (Math.abs(rate - 1) < 0.001) return channels;
  const inLen = channels[0]?.length ?? 0;
  if (inLen === 0) return channels;
  const outLen = Math.max(1, Math.round(inLen / rate));

  return channels.map((src) => {
    const dst = new Float32Array(outLen);
    const maxIdx = inLen - 1;
    for (let i = 0; i < outLen; i++) {
      const pos = i * rate;
      const i0 = Math.min(maxIdx, Math.floor(pos));
      const i1 = Math.min(maxIdx, i0 + 1);
      const frac = pos - i0;
      dst[i] = src[i0]! + (src[i1]! - src[i0]!) * frac;
    }
    return dst;
  });
}

function processAudioDsp(buffer: AudioBuffer, opts: DspOptions): DspResult {
  let working: Float32Array[] = channelsOf(buffer).map((ch) => new Float32Array(ch));
  let removedSilenceSec = 0;

  if (opts.removeSilence) {
    const stripped = stripSilenceChannels(working, buffer.sampleRate, opts.silenceThresholdDb);
    working = stripped.channels;
    removedSilenceSec = stripped.removedSec;
  }

  if (opts.reverseAudio) {
    working = reverseChannels(working);
  }

  if (Math.abs(opts.playbackRate - 1) >= 0.001) {
    working = resampleRateChannels(working, opts.playbackRate);
  }

  const prePeak = peakDb(working);
  const appliedGainDb = opts.enableNormalize
    ? computePeakNormalizeGainDb(prePeak.peakDb, opts.targetPeakDb)
    : 0;
  const gainLin = dbToGain(appliedGainDb);

  if (Math.abs(gainLin - 1) >= 0.0001) {
    working = working.map((ch) => {
      const out = new Float32Array(ch.length);
      for (let i = 0; i < ch.length; i++) {
        out[i] = Math.max(-1, Math.min(1, ch[i]! * gainLin));
      }
      return out;
    });
  }

  const postPeak = peakDb(working);
  const postRms = rmsDb(working);
  const frames = working[0]?.length ?? 0;

  return {
    channels: working,
    sampleRate: buffer.sampleRate,
    duration: frames / buffer.sampleRate,
    removedSilenceSec,
    peakDb: postPeak.peakDb,
    rmsDb: postRms.rmsDb,
    appliedGainDb,
  };
}

export default function AudioNormaliser() {
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  // Normalization + Web Audio DSP controls
  const [enableNormalize, setEnableNormalize] = useState(true);
  const [targetPeak, setTargetPeak] = useState<TargetPeak>('-1');
  const [removeSilence, setRemoveSilence] = useState(false);
  const [silenceThresholdDb, setSilenceThresholdDb] = useState(-42);
  const [reverseAudio, setReverseAudio] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);

  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultUrl, setResultUrl] = useState<string>('');
  const [resultStats, setResultStats] = useState<{
    peakDb: number;
    rmsDb: number;
    duration: number;
    removedSilenceSec: number;
  } | null>(null);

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
    setResultStats(null);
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

  // Live DSP preview computation
  const dspPreview = useMemo(() => {
    if (!buffer) return null;
    return processAudioDsp(buffer, {
      enableNormalize,
      targetPeakDb: Number(targetPeak),
      removeSilence,
      silenceThresholdDb,
      reverseAudio,
      playbackRate,
    });
  }, [buffer, enableNormalize, targetPeak, removeSilence, silenceThresholdDb, reverseAudio, playbackRate]);

  const beforePeaks = useMemo(() => {
    if (!buffer) return null;
    return extractPeaks(channelsOf(buffer), 200);
  }, [buffer]);

  const afterPeaks = useMemo(() => {
    if (!dspPreview) return null;
    return extractPeaks(dspPreview.channels, 200);
  }, [dspPreview]);

  const paintCanvases = useCallback(() => {
    if (!beforePeaks || !afterPeaks) return;
    const styles = getComputedStyle(document.documentElement);
    const mutedFg = styles.getPropertyValue('--muted-fg').trim() || '#a1a1aa';
    const primary = styles.getPropertyValue('--primary').trim() || '#e11d2e';
    const border = styles.getPropertyValue('--border').trim() || '#272730';
    const warning = styles.getPropertyValue('--warning').trim() || '#f59e0b';
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    const render = (canvas: HTMLCanvasElement | null, peaks: typeof beforePeaks, color: string) => {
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
        gain: 1,
      });
      ctx.restore();
    };

    render(beforeCanvasRef.current, beforePeaks, mutedFg);
    render(afterCanvasRef.current, afterPeaks, primary);
  }, [beforePeaks, afterPeaks]);

  useEffect(() => {
    paintCanvases();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => paintCanvases());
    if (beforeCanvasRef.current) obs.observe(beforeCanvasRef.current);
    if (afterCanvasRef.current) obs.observe(afterCanvasRef.current);
    return () => obs.disconnect();
  }, [paintCanvases]);

  const handleRender = useCallback(async () => {
    if (!dspPreview || processing) return;
    setProcessing(true);
    setError('');
    releaseResult();

    try {
      await new Promise((r) => setTimeout(r, 0));
      const wav = encodeWav(dspPreview.channels, dspPreview.sampleRate, 1);
      const blob = new Blob([wav], { type: 'audio/wav' });
      const nextResUrl = URL.createObjectURL(blob);
      resultUrlRef.current = nextResUrl;
      setResultBlob(blob);
      setResultUrl(nextResUrl);
      setResultStats({
        peakDb: dspPreview.peakDb,
        rmsDb: dspPreview.rmsDb,
        duration: dspPreview.duration,
        removedSilenceSec: dspPreview.removedSilenceSec,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to render processed audio.');
    } finally {
      setProcessing(false);
    }
  }, [dspPreview, processing, releaseResult]);

  const handleDownload = useCallback(() => {
    if (!resultBlob || !file) return;
    const base = file.name.replace(/\.[^.]+$/, '') || 'audio';
    const tags: string[] = [];
    if (enableNormalize) tags.push('norm');
    if (removeSilence) tags.push('trimmed');
    if (reverseAudio) tags.push('rev');
    if (Math.abs(playbackRate - 1) >= 0.01) tags.push(`${playbackRate.toFixed(2)}x`);
    const suffix = tags.length > 0 ? tags.join('-') : 'processed';
    downloadBlob(resultBlob, `${base}-${suffix}.wav`);
  }, [resultBlob, file, enableNormalize, removeSilence, reverseAudio, playbackRate]);

  const handleClear = useCallback(() => {
    tokenRef.current++;
    releaseSource();
    releaseResult();
    setFile(null);
    setBuffer(null);
    setAnalysis(null);
    setDecoding(false);
    setProcessing(false);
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
        title="Audio Normaliser & DSP"
        subtitle="Peak normalization, silence removal, reverse audio, playback speed DSP & live waveform canvas"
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
                hint="Supports MP3, WAV, M4A, OGG, FLAC — Web Audio DSP processed locally"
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                      Before Waveform
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                      {analysis
                        ? `${formatTimestamp(analysis.duration * 1000, '.')} · Peak ${formatDb(analysis.peakDb)}`
                        : decoding
                          ? 'Analysing...'
                          : ''}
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

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
                      After DSP Preview
                      {enableNormalize ? ` (${targetPeak} dBFS)` : ''}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--fg)] tabular-nums">
                      {dspPreview
                        ? `${formatTimestamp(dspPreview.duration * 1000, '.')} · Gain ${formatSignedDb(dspPreview.appliedGainDb)}`
                        : ''}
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

                  {dspPreview && removeSilence && dspPreview.removedSilenceSec > 0 && (
                    <div className="font-mono text-[11px] text-[var(--success)]">
                      Silence trimmer removed {dspPreview.removedSilenceSec.toFixed(2)}s of dead air (below {silenceThresholdDb} dBFS).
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
            <WorkbenchSection
              title="Peak Normalization"
              right={
                <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--fg)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableNormalize}
                    onChange={(e) => {
                      setEnableNormalize(e.target.checked);
                      releaseResult();
                    }}
                    className="accent-[var(--primary)]"
                  />
                  Enabled
                </label>
              }
            >
              <div className="space-y-3">
                <Segmented
                  value={targetPeak}
                  onChange={(val) => {
                    setTargetPeak(val);
                    setEnableNormalize(true);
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
                      {dspPreview ? formatSignedDb(dspPreview.appliedGainDb) : '--'}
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
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Web Audio DSP Effects">
              <div className="space-y-4">
                {/* Remove Silence */}
                <div className="space-y-2 border border-[var(--border)] bg-[var(--bg)] p-3">
                  <label className="flex items-center justify-between font-mono text-xs font-semibold text-[var(--fg)] cursor-pointer">
                    <span className="inline-flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-[var(--primary)]" />
                      Remove Silence
                    </span>
                    <input
                      type="checkbox"
                      checked={removeSilence}
                      onChange={(e) => {
                        setRemoveSilence(e.target.checked);
                        releaseResult();
                      }}
                      className="accent-[var(--primary)]"
                    />
                  </label>
                  {removeSilence && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-[var(--muted-fg)]">Silence Threshold</span>
                        <span className="tabular-nums text-[var(--fg)]">{silenceThresholdDb} dB</span>
                      </div>
                      <input
                        type="range"
                        min={-60}
                        max={-20}
                        step={1}
                        value={silenceThresholdDb}
                        onChange={(e) => {
                          setSilenceThresholdDb(Number(e.target.value));
                          releaseResult();
                        }}
                        className="app-slider"
                      />
                    </div>
                  )}
                </div>

                {/* Reverse Audio */}
                <label className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs font-semibold text-[var(--fg)] cursor-pointer">
                  <span className="inline-flex items-center gap-1.5">
                    <Repeat className="w-3.5 h-3.5 text-[var(--primary)]" />
                    Reverse Audio
                  </span>
                  <input
                    type="checkbox"
                    checked={reverseAudio}
                    onChange={(e) => {
                      setReverseAudio(e.target.checked);
                      releaseResult();
                    }}
                    className="accent-[var(--primary)]"
                  />
                </label>

                {/* Speed / Playback Rate */}
                <div className="space-y-2 border border-[var(--border)] bg-[var(--bg)] p-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                      <FastForward className="w-3.5 h-3.5 text-[var(--primary)]" />
                      Speed / Playback Rate
                    </span>
                    <span className="tabular-nums font-semibold text-[var(--primary)]">
                      {playbackRate.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={playbackRate}
                    onChange={(e) => {
                      setPlaybackRate(Number(e.target.value));
                      releaseResult();
                    }}
                    className="app-slider"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {[0.75, 1.0, 1.25, 1.5, 2.0].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setPlaybackRate(preset);
                          releaseResult();
                        }}
                        className={`px-2 py-0.5 font-mono text-[11px] border cursor-pointer ${
                          Math.abs(playbackRate - preset) < 0.01
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                            : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-fg)] hover:text-[var(--fg)]'
                        }`}
                      >
                        {preset}x
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRender}
                  disabled={!buffer || !analysis || decoding || processing}
                  className="wb-btn-primary w-full py-2.5"
                >
                  {processing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Rendering DSP WAV...
                    </>
                  ) : (
                    <>
                      <Gauge className="w-4 h-4" />
                      Apply DSP &amp; Render WAV
                    </>
                  )}
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Processed Output">
              {resultBlob && resultUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--success)] font-semibold">
                      <Volume2 className="w-3.5 h-3.5" />
                      Processed WAV
                    </span>
                    <span className="text-[var(--muted-fg)] tabular-nums">
                      {formatBytes(resultBlob.size)}
                    </span>
                  </div>
                  {resultStats && (
                    <div className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums space-y-0.5">
                      <div>
                        Peak: {formatDb(resultStats.peakDb)} · RMS: {formatDb(resultStats.rmsDb)}
                      </div>
                      <div>
                        Duration: {formatTimestamp(resultStats.duration * 1000, '.')}
                        {resultStats.removedSilenceSec > 0
                          ? ` (-${resultStats.removedSilenceSec.toFixed(2)}s silence)`
                          : ''}
                      </div>
                    </div>
                  )}
                  <audio src={resultUrl} controls className="w-full" />
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="wb-btn-primary w-full"
                  >
                    <Download className="w-4 h-4" />
                    Download Processed .wav
                  </button>
                </div>
              ) : (
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Configure normalization and Web Audio DSP effects, then click Apply DSP &amp; Render WAV to audition and export.
                </p>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
