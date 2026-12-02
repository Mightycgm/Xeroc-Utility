'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileAudio, Loader2, RefreshCw, Trash2, Volume2 } from 'lucide-react';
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
  channelsOf,
  decodeAudioFromFile,
  drawWaveform,
  encodeWav,
  extractPeaks,
  formatTimestamp,
  resampleAudioBuffer,
} from '@/lib/engines/media';

type SampleRateOption = '44100' | '48000';
type ChannelOption = '1' | '2';

export default function AudioExtractor() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [decodedBuffer, setDecodedBuffer] = useState<AudioBuffer | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const [sampleRate, setSampleRate] = useState<SampleRateOption>('48000');
  const [channels, setChannels] = useState<ChannelOption>('2');

  const [wavBlob, setWavBlob] = useState<Blob | null>(null);
  const [wavUrl, setWavUrl] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadTokenRef = useRef(0);
  const videoUrlRef = useRef('');
  const wavUrlRef = useRef('');

  const releaseVideoUrl = useCallback(() => {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = '';
    }
    setVideoUrl('');
  }, []);

  const releaseWav = useCallback(() => {
    if (wavUrlRef.current) {
      URL.revokeObjectURL(wavUrlRef.current);
      wavUrlRef.current = '';
    }
    setWavUrl('');
    setWavBlob(null);
  }, []);

  useEffect(() => {
    const tokenObj = loadTokenRef;
    return () => {
      tokenObj.current++;
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      if (wavUrlRef.current) URL.revokeObjectURL(wavUrlRef.current);
    };
  }, []);

  const handleFiles = useCallback(
    async (files: File[]) => {
      const picked = files[0];
      if (!picked) return;

      const looksMedia =
        picked.type.startsWith('video/') ||
        picked.type.startsWith('audio/') ||
        /\.(mp4|mov|webm|mkv|avi|m4v|mp3|wav|ogg|m4a|flac)$/i.test(picked.name);
      if (!looksMedia) {
        setError('Please select a video file (MP4, MOV, WebM, MKV).');
        return;
      }

      const token = ++loadTokenRef.current;
      releaseVideoUrl();
      releaseWav();
      setFile(picked);
      setDecodedBuffer(null);
      setError('');
      setDecoding(true);

      const nextVideoUrl = URL.createObjectURL(picked);
      videoUrlRef.current = nextVideoUrl;
      setVideoUrl(nextVideoUrl);

      try {
        const buffer = await decodeAudioFromFile(picked);
        if (token !== loadTokenRef.current) return;
        setDecodedBuffer(buffer);
        setSampleRate(buffer.sampleRate === 44100 ? '44100' : '48000');
        setChannels(buffer.numberOfChannels === 1 ? '1' : '2');
      } catch (err) {
        if (token !== loadTokenRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Could not decode an audio track from this video file.',
        );
      } finally {
        if (token === loadTokenRef.current) setDecoding(false);
      }
    },
    [releaseVideoUrl, releaseWav],
  );

  const peaks = useMemo(() => {
    if (!decodedBuffer) return null;
    return extractPeaks(channelsOf(decodedBuffer), 180);
  }, [decodedBuffer]);

  const paintWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks) return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width || 600));
    const h = Math.max(80, Math.floor(rect.height || 120));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    const styles = getComputedStyle(document.documentElement);
    const primary = styles.getPropertyValue('--primary').trim() || '#e11d2e';
    const border = styles.getPropertyValue('--border').trim() || '#272730';
    drawWaveform(ctx, peaks, w, h, {
      color: primary,
      centerLineColor: border,
    });
    ctx.restore();
  }, [peaks]);

  useEffect(() => {
    paintWaveform();
    if (typeof ResizeObserver === 'undefined' || !canvasRef.current) return;
    const obs = new ResizeObserver(() => paintWaveform());
    obs.observe(canvasRef.current);
    return () => obs.disconnect();
  }, [paintWaveform]);

  const handleExtract = useCallback(async () => {
    if (!decodedBuffer || exporting) return;
    setExporting(true);
    setError('');
    releaseWav();

    try {
      const targetRate = Number(sampleRate);
      const targetCh = Number(channels) as 1 | 2;
      const rendered = await resampleAudioBuffer(decodedBuffer, targetRate, targetCh);
      const wavBytes = encodeWav(channelsOf(rendered), rendered.sampleRate);
      const blob = new Blob([wavBytes], { type: 'audio/wav' });
      const nextWavUrl = URL.createObjectURL(blob);
      wavUrlRef.current = nextWavUrl;
      setWavBlob(blob);
      setWavUrl(nextWavUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to encode WAV audio.');
    } finally {
      setExporting(false);
    }
  }, [decodedBuffer, exporting, sampleRate, channels, releaseWav]);

  const handleDownload = useCallback(() => {
    if (!wavBlob || !file) return;
    const base = file.name.replace(/\.[^.]+$/, '') || 'extracted-audio';
    downloadBlob(wavBlob, `${base}.wav`);
  }, [wavBlob, file]);

  const handleClear = useCallback(() => {
    loadTokenRef.current++;
    releaseVideoUrl();
    releaseWav();
    setFile(null);
    setDecodedBuffer(null);
    setDecoding(false);
    setExporting(false);
    setError('');
  }, [releaseVideoUrl, releaseWav]);

  const metaLabel = decodedBuffer
    ? `${formatTimestamp(decodedBuffer.duration * 1000, '.')} · ${decodedBuffer.sampleRate} Hz · ${decodedBuffer.numberOfChannels}ch`
    : file
      ? formatBytes(file.size)
      : undefined;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Audio Extractor"
        subtitle="Extract lossless 16-bit PCM WAV audio from video files locally in your browser"
        icon="FileAudio"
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
                hint="Supports MP4, MOV, WebM, MKV — processed 100% locally"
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
                  {videoUrl && (
                    <video
                      src={videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-[300px] bg-black block"
                    />
                  )}
                </div>

                <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                      Audio Waveform Preview
                    </span>
                    {decoding && (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--primary)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Decoding audio...
                      </span>
                    )}
                  </div>
                  {decodedBuffer ? (
                    <canvas ref={canvasRef} className="w-full h-28 block bg-[var(--card)] border border-[var(--border)]" />
                  ) : (
                    <div className="h-28 flex items-center justify-center bg-[var(--card)] border border-[var(--border)] font-mono text-xs text-[var(--muted-fg)]">
                      {decoding ? 'Analyzing audio stream...' : 'No waveform available'}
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
            <WorkbenchSection title="WAV Output Format">
              <div className="space-y-4">
                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1.5">
                    Sample Rate
                  </label>
                  <Segmented
                    value={sampleRate}
                    onChange={(val) => {
                      setSampleRate(val);
                      releaseWav();
                    }}
                    columns={2}
                    options={[
                      { value: '44100', label: '44.1 kHz' },
                      { value: '48000', label: '48 kHz' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1.5">
                    Channels
                  </label>
                  <Segmented
                    value={channels}
                    onChange={(val) => {
                      setChannels(val);
                      releaseWav();
                    }}
                    columns={2}
                    options={[
                      { value: '2', label: 'Stereo (2ch)' },
                      { value: '1', label: 'Mono (1ch)' },
                    ]}
                  />
                </div>

                <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5 font-mono text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--muted-fg)]">Encoding</span>
                    <span className="text-[var(--fg)] font-semibold">16-bit PCM WAV</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--muted-fg)]">Source Rate</span>
                    <span className="text-[var(--fg)] tabular-nums">
                      {decodedBuffer ? `${decodedBuffer.sampleRate} Hz` : '--'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--muted-fg)]">Source Channels</span>
                    <span className="text-[var(--fg)] tabular-nums">
                      {decodedBuffer ? `${decodedBuffer.numberOfChannels} ch` : '--'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--muted-fg)]">Est. WAV Size</span>
                    <span className="text-[var(--fg)] tabular-nums">
                      {decodedBuffer
                        ? formatBytes(
                            44 +
                              Math.round(decodedBuffer.duration * Number(sampleRate)) *
                                Number(channels) *
                                2,
                          )
                        : '--'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExtract}
                  disabled={!decodedBuffer || decoding || exporting}
                  className="wb-btn-primary w-full py-2.5"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Encoding WAV...
                    </>
                  ) : (
                    <>
                      <FileAudio className="w-4 h-4" />
                      Extract 16-bit WAV
                    </>
                  )}
                </button>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Extracted Result">
              {wavBlob && wavUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--success)] font-semibold">
                      <Volume2 className="w-3.5 h-3.5" />
                      WAV Ready
                    </span>
                    <span className="text-[var(--muted-fg)] tabular-nums">
                      {formatBytes(wavBlob.size)}
                    </span>
                  </div>
                  <audio src={wavUrl} controls className="w-full" />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="wb-btn-primary flex-1"
                    >
                      <Download className="w-4 h-4" />
                      Download .wav
                    </button>
                    <button type="button" onClick={handleExtract} className="wb-btn" title="Re-encode">
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Drop a video file and click Extract 16-bit WAV to preview and download the audio track.
                </p>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
