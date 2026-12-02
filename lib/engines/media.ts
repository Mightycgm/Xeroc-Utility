export type Container = 'mp4' | 'mov' | 'webm' | 'mkv';

export const CONTAINERS: { id: Container; label: string }[] = [
  { id: 'mp4', label: 'MP4' },
  { id: 'mov', label: 'MOV' },
  { id: 'webm', label: 'WebM' },
  { id: 'mkv', label: 'MKV' },
];

export interface VideoProbe {
  container: Container;
  fps: number | null;
  width: number;
  height: number;
  codec: string | null;
  audioTracks: number;
  duration: number;
}

export interface AudioProbe {
  sampleRate: number;
  channels: number;
  codec: string | null;
  duration: number;
}

export interface ConvertControls {
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export interface ConvertResult {
  blob: Blob;
  ext: string;
}

export interface MuteResult extends ConvertResult {
  method: 'mediabunny' | 'mediarecorder';
}

export interface TrimOptions extends ConvertControls {
  start: number;
  end: number;
  mode: 'keyframe' | 'exact';
  container: Container;
}

export interface TrimResult extends ConvertResult {
  start: number;
  end: number;
}

export interface WaveformPeaks {
  min: Float32Array;
  max: Float32Array;
}

export interface AudioAnalysis {
  peakLinear: number;
  peakDb: number;
  rmsLinear: number;
  rmsDb: number;
  lufs: number;
  duration: number;
  sampleRate: number;
  channels: number;
}

// ---------------------------------------------------------------------------
// Mediabunny loader & helpers (never touches browser globals at module load)
// ---------------------------------------------------------------------------

export function loadMediabunny() {
  return import('mediabunny');
}

type Mediabunny = Awaited<ReturnType<typeof loadMediabunny>>;

export function openInput(m: Mediabunny, file: File) {
  return new m.Input({
    source: new m.BlobSource(file),
    formats: m.ALL_FORMATS,
  });
}

async function outputFormat(id: Container) {
  const m = await loadMediabunny();
  switch (id) {
    case 'mp4':
      return new m.Mp4OutputFormat();
    case 'mov':
      return new m.MovOutputFormat();
    case 'webm':
      return new m.WebMOutputFormat();
    case 'mkv':
      return new m.MkvOutputFormat();
  }
}

export function formatFps(fps: number): string {
  return `${fps.toFixed(3).replace(/\.?0+$/, '')} fps`;
}

function pad2(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

export function formatTimestamp(ms: number, separator: ',' | '.' = '.'): string {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  const min = Math.floor(t / 60_000) % 60;
  const s = Math.floor(t / 1000) % 60;
  return `${pad2(h)}:${pad2(min)}:${pad2(s)}${separator}${pad2(t % 1000, 3)}`;
}

const TIMESTAMP_RE = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/;

export function parseTimestamp(value: string): number | null {
  const m = TIMESTAMP_RE.exec(value.trim());
  if (!m) return null;
  const [, h, min, s, ms] = m;
  return (
    Number(h ?? 0) * 3_600_000 +
    Number(min) * 60_000 +
    Number(s) * 1000 +
    Number((ms ?? '0').padEnd(3, '0'))
  );
}

export function seekVideoTo(video: HTMLVideoElement, time: number): Promise<void> {
  const clamped = Math.max(0, Number.isFinite(video.duration) ? Math.min(video.duration, time) : time);
  if (Math.abs(video.currentTime - clamped) < 0.001 && video.readyState >= 2) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    };
    const timer = setTimeout(done, 2500);
    video.addEventListener('seeked', done, { once: true });
    video.currentTime = clamped;
  });
}

export function resolveVideoDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) {
    return Promise.resolve(video.duration);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('durationchange', onDuration);
      if (video.currentTime > 0) video.currentTime = 0;
      resolve(Number.isFinite(video.duration) ? video.duration : 0);
    };
    const onDuration = () => {
      if (Number.isFinite(video.duration)) finish();
    };
    const timer = setTimeout(finish, 2000);
    video.addEventListener('durationchange', onDuration);
    video.currentTime = 1e101;
  });
}

// ---------------------------------------------------------------------------
// Probing
// ---------------------------------------------------------------------------

export async function probeVideo(file: File): Promise<VideoProbe | null> {
  try {
    const m = await loadMediabunny();
    const input = openInput(m, file);
    const video = await input.getPrimaryVideoTrack();
    if (!video) return null;
    const [stats, audio, format, codec, width, height, duration] = await Promise.all([
      video.computePacketStats(200),
      input.getAudioTracks(),
      input.getFormat(),
      video.getCodec(),
      video.getDisplayWidth(),
      video.getDisplayHeight(),
      video.computeDuration().catch(() => 0),
    ]);
    const families = new Map<unknown, Container>([
      [m.WEBM, 'webm'],
      [m.MATROSKA, 'mkv'],
      [m.QTFF, 'mov'],
    ]);
    return {
      container: families.get(format) ?? 'mp4',
      fps: stats.averagePacketRate > 0 ? stats.averagePacketRate : null,
      width,
      height,
      codec,
      audioTracks: audio.length,
      duration,
    };
  } catch {
    return null;
  }
}

export async function probeAudio(file: File): Promise<AudioProbe | null> {
  try {
    const m = await loadMediabunny();
    const audio = await openInput(m, file).getPrimaryAudioTrack();
    if (!audio) return null;
    const [sampleRate, channels, codec, duration] = await Promise.all([
      audio.getSampleRate(),
      audio.getNumberOfChannels(),
      audio.getCodec(),
      audio.computeDuration().catch(() => 0),
    ]);
    return { sampleRate, channels, codec, duration };
  } catch {
    return null;
  }
}

export async function containerSupport(
  codec: string | null,
): Promise<Record<Container, boolean>> {
  const formats = await Promise.all(CONTAINERS.map(({ id }) => outputFormat(id)));
  const out = {} as Record<Container, boolean>;
  CONTAINERS.forEach(({ id }, i) => {
    out[id] =
      codec !== null &&
      (formats[i]!.getSupportedVideoCodecs() as string[]).includes(codec);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Audio decoding, resampling, waveform, loudness & WAV encoding
// ---------------------------------------------------------------------------

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (typeof window === 'undefined') {
    throw new Error('AudioContext is only available in the browser.');
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export async function decodeAudioFromFile(file: File): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  const arrayBuffer = await file.arrayBuffer();
  try {
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    // Fallback via Mediabunny WAV demux/transcode for containers like MKV
    const m = await loadMediabunny();
    const input = openInput(m, file);
    const audioTrack = await input.getPrimaryAudioTrack();
    if (!audioTrack) {
      throw new Error('No audio track found in this file.');
    }
    const format = new m.WavOutputFormat();
    const target = new m.BufferTarget();
    const output = new m.Output({ format, target });
    const conversion = await m.Conversion.init({
      input,
      output,
      video: { discard: true },
      audio: { codec: 'pcm-s16' },
      showWarnings: false,
    });
    if (!conversion.isValid) {
      throw new Error('Browser could not decode the audio codec in this file.');
    }
    await conversion.execute();
    if (!target.buffer) {
      throw new Error('Audio extraction produced an empty buffer.');
    }
    return await ctx.decodeAudioData(target.buffer.slice(0));
  }
}

export async function resampleAudioBuffer(
  buffer: AudioBuffer,
  targetSampleRate: number,
  targetChannels: 1 | 2,
): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetSampleRate && buffer.numberOfChannels === targetChannels) {
    return buffer;
  }
  if (typeof OfflineAudioContext === 'undefined') {
    throw new Error('OfflineAudioContext is not supported in this browser.');
  }
  const frameCount = Math.max(1, Math.round(buffer.duration * targetSampleRate));
  const offline = new OfflineAudioContext(targetChannels, frameCount, targetSampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return await offline.startRendering();
}

export function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
}

export function extractPeaks(channels: Float32Array[], buckets: number): WaveformPeaks {
  const length = channels[0]?.length ?? 0;
  const count = Math.max(1, Math.floor(buckets));
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  if (!length || count < 1) return { min, max };

  for (let b = 0; b < count; b++) {
    const from = Math.floor((b * length) / count);
    const to = Math.max(from + 1, Math.floor(((b + 1) * length) / count));
    let lo = Infinity;
    let hi = -Infinity;
    for (const channel of channels) {
      for (let i = from; i < to; i++) {
        const v = channel[i]!;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    min[b] = lo === Infinity ? 0 : lo;
    max[b] = hi === -Infinity ? 0 : hi;
  }
  return { min, max };
}

export function drawWaveform(
  ctx: CanvasRenderingContext2D,
  peaks: WaveformPeaks,
  width: number,
  height: number,
  options: {
    color: string;
    centerLineColor?: string;
    clipColor?: string;
    gain?: number;
  },
): void {
  const { color, centerLineColor, clipColor, gain = 1 } = options;
  ctx.clearRect(0, 0, width, height);

  const mid = height / 2;
  if (centerLineColor) {
    ctx.fillStyle = centerLineColor;
    ctx.fillRect(0, Math.floor(mid), width, 1);
  }

  const columns = peaks.min.length;
  if (columns === 0) return;

  for (let x = 0; x < columns; x++) {
    const px = (x * width) / columns;
    const w = Math.max(1, width / columns - 0.5);
    const rawHi = peaks.max[x]! * gain;
    const rawLo = peaks.min[x]! * gain;
    const clipped = rawHi > 1 || rawLo < -1;
    const hi = Math.max(-1, Math.min(1, rawHi));
    const lo = Math.max(-1, Math.min(1, rawLo));
    const top = mid - hi * (mid - 4);
    const bottom = mid - lo * (mid - 4);
    ctx.fillStyle = clipped && clipColor ? clipColor : color;
    ctx.fillRect(px, top, w, Math.max(1.5, bottom - top));
  }
}

export function encodeWav(
  channels: Float32Array[],
  sampleRate: number,
  gain = 1,
): Uint8Array<ArrayBuffer> {
  const channelCount = channels.length;
  const frames = channels[0]?.length ?? 0;
  const dataBytes = frames * channelCount * 2;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);

  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channelCount * 2, true);
  view.setUint16(32, channelCount * 2, true);
  view.setUint16(34, 16, true); // 16-bit
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      const s = Math.max(-1, Math.min(1, channel[i]! * gain));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(out);
}

export function peakDb(channels: Float32Array[]): { peakLinear: number; peakDb: number } {
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++) {
      const a = Math.abs(channel[i]!);
      if (a > peak) peak = a;
    }
  }
  return {
    peakLinear: peak,
    peakDb: peak === 0 ? -Infinity : 20 * Math.log10(peak),
  };
}

export function rmsDb(channels: Float32Array[]): { rmsLinear: number; rmsDb: number } {
  let sumSq = 0;
  let total = 0;
  for (const channel of channels) {
    total += channel.length;
    for (let i = 0; i < channel.length; i++) {
      const v = channel[i]!;
      sumSq += v * v;
    }
  }
  if (total === 0 || sumSq === 0) {
    return { rmsLinear: 0, rmsDb: -Infinity };
  }
  const rmsLinear = Math.sqrt(sumSq / total);
  return {
    rmsLinear,
    rmsDb: 20 * Math.log10(rmsLinear),
  };
}

interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function kWeighting(sampleRate: number): [Biquad, Biquad] {
  let f0 = 1681.974450955533;
  let Q = 0.7071752369554196;
  const gainDb = 3.999843853973347;
  let K = Math.tan((Math.PI * f0) / sampleRate);
  const Vh = Math.pow(10, gainDb / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };

  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / sampleRate);
  a0 = 1 + K / Q + K * K;
  const highpass: Biquad = {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };

  return [shelf, highpass];
}

function filterBiquad(samples: Float32Array, biquads: [Biquad, Biquad]): Float32Array {
  let current = samples;
  for (const { b0, b1, b2, a1, a2 } of biquads) {
    const next = new Float32Array(current.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < current.length; i++) {
      const x = current[i]!;
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      next[i] = y;
    }
    current = next;
  }
  return current;
}

export function integratedLufs(channels: Float32Array[], sampleRate: number): number {
  const frames = channels[0]?.length ?? 0;
  const blockFrames = Math.round(0.4 * sampleRate);
  const hopFrames = Math.round(0.1 * sampleRate);
  if (!frames || frames < blockFrames) return NaN;

  const biquads = kWeighting(sampleRate);
  const weighted = channels.map((channel) => filterBiquad(channel, biquads));

  const energies: number[] = [];
  for (let start = 0; start + blockFrames <= frames; start += hopFrames) {
    let sum = 0;
    for (const channel of weighted) {
      for (let i = start; i < start + blockFrames; i++) {
        sum += channel[i]! * channel[i]!;
      }
    }
    energies.push(sum / blockFrames);
  }

  const loudness = (energy: number) => -0.691 + 10 * Math.log10(energy);
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

  const aboveAbsolute = energies.filter((e) => loudness(e) > -70);
  if (aboveAbsolute.length === 0) return NaN;

  const relativeGate = loudness(mean(aboveAbsolute)) - 10;
  const gated = energies.filter((e) => loudness(e) > relativeGate);
  if (gated.length === 0) return NaN;

  return loudness(mean(gated));
}

export function analyzeAudio(buffer: AudioBuffer): AudioAnalysis {
  const channels = channelsOf(buffer);
  const peak = peakDb(channels);
  const rms = rmsDb(channels);
  const lufs = integratedLufs(channels, buffer.sampleRate);
  return {
    peakLinear: peak.peakLinear,
    peakDb: peak.peakDb,
    rmsLinear: rms.rmsLinear,
    rmsDb: rms.rmsDb,
    lufs,
    duration: buffer.duration,
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
  };
}

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

export function computePeakNormalizeGainDb(currentPeakDb: number, targetPeakDb: number): number {
  if (!Number.isFinite(currentPeakDb)) return 0;
  return targetPeakDb - currentPeakDb;
}

// ---------------------------------------------------------------------------
// Mediabunny Conversion / Muting / Trimming
// ---------------------------------------------------------------------------

interface ConversionLike {
  readonly isValid: boolean;
  readonly discardedTracks: readonly {
    track: { type: string };
    reason: string;
  }[];
  onProgress?: (progress: number, processedTime: number) => unknown;
  cancel(): Promise<void>;
  execute(): Promise<void>;
}

interface BufferOutput {
  target: { buffer: ArrayBuffer | null };
}

function abortError(): DOMException {
  return new DOMException('The operation was aborted', 'AbortError');
}

function outputBlob(output: BufferOutput, type: string): Blob {
  const buffer = output.target.buffer;
  if (!buffer) throw new Error('Conversion produced an empty output buffer.');
  return new Blob([buffer], { type });
}

async function runConversion(
  conversion: ConversionLike,
  output: BufferOutput,
  mime: string,
  controls: ConvertControls,
  label: string,
): Promise<Blob> {
  if (!conversion.isValid) {
    const reason = conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join(', ');
    throw new Error(`${label} failed (${reason || 'unsupported codec or container'}).`);
  }
  conversion.onProgress = (fraction) => controls.onProgress?.(fraction);
  controls.signal?.throwIfAborted();
  const onAbort = () => void conversion.cancel();
  controls.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    await conversion.execute();
  } catch (error) {
    if (controls.signal?.aborted) throw abortError();
    throw error;
  } finally {
    controls.signal?.removeEventListener('abort', onAbort);
  }
  if (controls.signal?.aborted) throw abortError();
  return outputBlob(output, mime);
}

function pickRecorderMime(): { mime: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder fallback is not supported in this browser.');
  }
  const candidates = [
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) return c;
  }
  return { mime: '', ext: 'webm' };
}

async function muteVideoViaMediaRecorder(
  file: File,
  controls: ConvertControls,
): Promise<MuteResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Browser video recording fallback is unavailable.');
  }
  controls.signal?.throwIfAborted();

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  const cleanup = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => resolve();
      const onError = () => reject(new Error('Failed to load video in browser fallback.'));
      video.addEventListener('loadedmetadata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
    });

    const duration = await resolveVideoDuration(video);
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 360;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context.');

    const stream = canvas.captureStream(30);
    const picked = pickRecorderMime();
    const recorder = picked.mime
      ? new MediaRecorder(stream, { mimeType: picked.mime })
      : new MediaRecorder(stream);

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const recorded = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const mime = recorder.mimeType || picked.mime || 'video/webm';
        resolve(new Blob(chunks, { type: mime }));
      };
      recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
    });

    let rafId = 0;
    const stopLoop = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const drawFrame = () => {
      if (controls.signal?.aborted) {
        stopLoop();
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      ctx.drawImage(video, 0, 0, width, height);
      if (duration > 0) {
        controls.onProgress?.(Math.min(0.99, video.currentTime / duration));
      }
      if (!video.paused && !video.ended) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const onAbort = () => {
      stopLoop();
      video.pause();
      if (recorder.state !== 'inactive') recorder.stop();
    };
    controls.signal?.addEventListener('abort', onAbort, { once: true });

    video.currentTime = 0;
    recorder.start(250);
    await video.play();
    rafId = requestAnimationFrame(drawFrame);

    await new Promise<void>((resolve) => {
      video.addEventListener(
        'ended',
        () => {
          stopLoop();
          ctx.drawImage(video, 0, 0, width, height);
          if (recorder.state !== 'inactive') recorder.stop();
          resolve();
        },
        { once: true },
      );
      if (controls.signal?.aborted) resolve();
    });

    controls.signal?.removeEventListener('abort', onAbort);
    controls.signal?.throwIfAborted();
    const blob = await recorded;
    controls.onProgress?.(1);
    return { blob, ext: picked.ext, method: 'mediarecorder' };
  } finally {
    cleanup();
  }
}

export async function muteVideo(
  file: File,
  container: Container,
  controls: ConvertControls = {},
): Promise<MuteResult> {
  try {
    const m = await loadMediabunny();
    const format = await outputFormat(container);
    const output = new m.Output({ format, target: new m.BufferTarget() });
    const conversion = await m.Conversion.init({
      input: openInput(m, file),
      output,
      audio: { discard: true },
      showWarnings: false,
    });
    const blob = await runConversion(conversion, output, format.mimeType, controls, 'Mute');
    return {
      blob,
      ext: format.fileExtension.replace(/^\./, ''),
      method: 'mediabunny',
    };
  } catch (error) {
    if ((error as Error).name === 'AbortError' || controls.signal?.aborted) {
      throw error;
    }
    return await muteVideoViaMediaRecorder(file, controls);
  }
}

export async function trimVideo(file: File, options: TrimOptions): Promise<TrimResult> {
  const m = await loadMediabunny();
  const input = openInput(m, file);
  const format = await outputFormat(options.container);
  const output = new m.Output({ format, target: new m.BufferTarget() });
  const ext = format.fileExtension.replace(/^\./, '');

  if (options.mode === 'exact') {
    const conversion = await m.Conversion.init({
      input,
      output,
      trim: { start: options.start, end: options.end },
      showWarnings: false,
    });
    const blob = await runConversion(conversion, output, format.mimeType, options, 'Trim');
    return { blob, ext, start: options.start, end: options.end };
  }

  const throwIfAborted = () => options.signal?.throwIfAborted();
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error('No video track found in this file.');
  const videoCodec = await video.getCodec();
  if (!videoCodec) throw new Error('Video codec is unsupported or unrecognized.');
  const rotation = await video.getRotation();

  const audio = await input.getPrimaryAudioTrack();
  const rawAudioCodec = audio ? await audio.getCodec() : null;
  const audioCodec =
    rawAudioCodec && (format.getSupportedAudioCodecs() as string[]).includes(rawAudioCodec)
      ? rawAudioCodec
      : null;

  const videoSink = new m.EncodedPacketSink(video);
  const key =
    (await videoSink.getKeyPacket(options.start)) ?? (await videoSink.getFirstPacket());
  if (!key) throw new Error('No encoded video packets found.');
  const from = key.timestamp;
  const to = options.end;
  if (to <= from) {
    throw new Error('Out point must be after the nearest preceding keyframe.');
  }

  const videoSource = new m.EncodedVideoPacketSource(videoCodec);
  output.addVideoTrack(videoSource, { rotation });

  const audioSink = audioCodec && audio ? new m.EncodedPacketSink(audio) : null;
  const audioSource = audioCodec ? new m.EncodedAudioPacketSource(audioCodec) : null;
  if (audioSource) output.addAudioTrack(audioSource);

  const [videoConfig, audioConfig, audioStart] = await Promise.all([
    video.getDecoderConfig(),
    audio ? audio.getDecoderConfig() : Promise.resolve(null),
    audioSink
      ? audioSink.getPacket(from).then((p) => p ?? audioSink.getFirstPacket())
      : Promise.resolve(null),
  ]);

  await output.start();

  const videoPackets = videoSink.packets(key);
  const audioPackets = audioSink && audioStart ? audioSink.packets(audioStart) : null;
  const vIter = videoPackets[Symbol.asyncIterator]();
  const aIter = audioPackets ? audioPackets[Symbol.asyncIterator]() : null;

  try {
    let v = await vIter.next();
    let a = aIter ? await aIter.next() : null;
    let firstVideo = true;
    let firstAudio = true;

    while (!v.done || (a && !a.done)) {
      throwIfAborted();
      const vTs = v.done ? Infinity : v.value.timestamp;
      const aTs = !a || a.done ? Infinity : a.value.timestamp;

      if (vTs <= aTs) {
        if (vTs >= to) {
          v = { done: true, value: undefined };
          continue;
        }
        if (vTs < from) {
          v = await vIter.next();
          continue;
        }
        await videoSource.add(
          v.value!.clone({ timestamp: vTs - from }),
          firstVideo && videoConfig ? { decoderConfig: videoConfig } : undefined,
        );
        firstVideo = false;
        options.onProgress?.(Math.min(1, (vTs - from) / Math.max(0.001, to - from)));
        v = await vIter.next();
      } else {
        if (aTs >= to) {
          a = { done: true, value: undefined };
          continue;
        }
        if (aTs >= from && audioSource && a?.value) {
          await audioSource.add(
            a.value.clone({ timestamp: aTs - from }),
            firstAudio && audioConfig ? { decoderConfig: audioConfig } : undefined,
          );
          firstAudio = false;
        }
        a = aIter ? await aIter.next() : null;
      }
    }

    await output.finalize();
    throwIfAborted();
    return {
      blob: outputBlob(output, format.mimeType),
      ext,
      start: from,
      end: to,
    };
  } finally {
    await vIter.return?.().catch(() => {});
    await aIter?.return?.().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// GIF Encoder (ported from Utilitytools/app/lib/gif.ts)
// ---------------------------------------------------------------------------

export type GifQuantisation = 'rgb565' | 'rgb444' | 'rgba4444';

const GIF_MASKS: Record<GifQuantisation, [number, number, number]> = {
  rgb565: [0xf8, 0xfc, 0xf8],
  rgb444: [0xf0, 0xf0, 0xf0],
  rgba4444: [0xf0, 0xf0, 0xf0],
};

const ALPHA_CUTOFF = 128;
const MAX_CODE = 4096;

interface Bucket {
  r: number;
  g: number;
  b: number;
  count: number;
}

class Bytes {
  #buf = new Uint8Array(4096);
  #len = 0;

  push(byte: number) {
    this.#grow(1);
    this.#buf[this.#len++] = byte;
  }

  pushAll(src: ArrayLike<number>) {
    this.#grow(src.length);
    this.#buf.set(src, this.#len);
    this.#len += src.length;
  }

  get bytes(): Uint8Array<ArrayBuffer> {
    return this.#buf.subarray(0, this.#len);
  }

  #grow(extra: number) {
    if (this.#len + extra <= this.#buf.length) return;
    let size = this.#buf.length * 2;
    while (size < this.#len + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.#buf.subarray(0, this.#len));
    this.#buf = next;
  }
}

function channelOf(bucket: Bucket, axis: number): number {
  return axis === 0 ? bucket.r : axis === 1 ? bucket.g : bucket.b;
}

function widestAxis(box: Bucket[]): [number, number] {
  let axis = 0;
  let widest = 0;
  for (let a = 0; a < 3; a++) {
    let lo = 255;
    let hi = 0;
    for (const bucket of box) {
      const v = channelOf(bucket, a);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (hi - lo > widest) {
      widest = hi - lo;
      axis = a;
    }
  }
  return [axis, widest];
}

function medianCut(buckets: Bucket[], target: number): Bucket[][] {
  const boxes: Bucket[][] = [buckets];

  while (boxes.length < target) {
    let chosen = -1;
    let chosenAxis = 0;
    let widest = 0;

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i]!;
      if (box.length < 2) continue;
      const [axis, spread] = widestAxis(box);
      if (spread > widest) {
        widest = spread;
        chosen = i;
        chosenAxis = axis;
      }
    }
    if (chosen < 0) break;

    const box = boxes[chosen]!;
    box.sort((a, b) => channelOf(a, chosenAxis) - channelOf(b, chosenAxis));

    const total = box.reduce((sum, bucket) => sum + bucket.count, 0);
    let seen = 0;
    let split = 1;
    for (let i = 0; i < box.length - 1; i++) {
      seen += box[i]!.count;
      if (seen * 2 >= total) {
        split = i + 1;
        break;
      }
    }

    boxes.splice(chosen, 1, box.slice(0, split), box.slice(split));
  }

  return boxes;
}

interface Quantised {
  palette: number[];
  indices: Uint8Array;
  transparentIndex: number | null;
  tableSize: number;
}

function quantise(
  rgba: Uint8ClampedArray,
  pixels: number,
  maxColours: number,
  mode: GifQuantisation,
): Quantised {
  const [mr, mg, mb] = GIF_MASKS[mode];
  const alphaAware = mode === 'rgba4444';

  const histogram = new Map<number, Bucket>();
  let anyTransparent = false;

  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    if (alphaAware && rgba[i + 3]! < ALPHA_CUTOFF) {
      anyTransparent = true;
      continue;
    }
    const r = rgba[i]! & mr;
    const g = rgba[i + 1]! & mg;
    const b = rgba[i + 2]! & mb;
    const key = (r << 16) | (g << 8) | b;
    const bucket = histogram.get(key);
    if (bucket) bucket.count++;
    else histogram.set(key, { r, g, b, count: 1 });
  }

  const wanted = Math.max(1, maxColours - (anyTransparent ? 1 : 0));
  const boxes =
    histogram.size === 0
      ? [[{ r: 0, g: 0, b: 0, count: 1 }]]
      : medianCut([...histogram.values()], wanted);

  const palette: number[] = [];
  const colourToIndex = new Map<number, number>();

  boxes.forEach((box, index) => {
    let weight = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (const bucket of box) {
      weight += bucket.count;
      r += bucket.r * bucket.count;
      g += bucket.g * bucket.count;
      b += bucket.b * bucket.count;
      colourToIndex.set((bucket.r << 16) | (bucket.g << 8) | bucket.b, index);
    }
    palette.push(Math.round(r / weight), Math.round(g / weight), Math.round(b / weight));
  });

  const transparentIndex = anyTransparent ? boxes.length : null;
  const needed = boxes.length + (anyTransparent ? 1 : 0);

  let tableSize = 4;
  while (tableSize < needed) tableSize *= 2;

  const indices = new Uint8Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    if (transparentIndex !== null && rgba[i + 3]! < ALPHA_CUTOFF) {
      indices[p] = transparentIndex;
      continue;
    }
    const key =
      ((rgba[i]! & mr) << 16) | ((rgba[i + 1]! & mg) << 8) | (rgba[i + 2]! & mb);
    indices[p] = colourToIndex.get(key) ?? 0;
  }

  return { palette, indices, transparentIndex, tableSize };
}

function lzw(indices: Uint8Array, minCodeSize: number): Uint8Array<ArrayBuffer> {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const out = new Bytes();

  let codeSize = minCodeSize + 1;
  let next = endCode + 1;
  let table = new Map<number, number>();

  let accumulator = 0;
  let bits = 0;

  const emit = (code: number) => {
    accumulator |= code << bits;
    bits += codeSize;
    while (bits >= 8) {
      out.push(accumulator & 0xff);
      accumulator >>= 8;
      bits -= 8;
    }
  };

  emit(clearCode);

  let prefix = indices[0]!;
  for (let i = 1; i < indices.length; i++) {
    const suffix = indices[i]!;
    const key = (prefix << 8) | suffix;
    const known = table.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    emit(prefix);
    if (next === MAX_CODE) {
      emit(clearCode);
      table = new Map();
      next = endCode + 1;
      codeSize = minCodeSize + 1;
    } else {
      table.set(key, next++);
      if (next > 1 << codeSize && codeSize < 12) codeSize++;
    }
    prefix = suffix;
  }

  emit(prefix);
  emit(endCode);
  if (bits > 0) out.push(accumulator & 0xff);

  return out.bytes;
}

function writePalette(out: Bytes, palette: number[], tableSize: number) {
  out.pushAll(palette);
  for (let i = palette.length; i < tableSize * 3; i++) out.push(0);
}

function writePixelData(out: Bytes, indices: Uint8Array, tableSize: number) {
  const minCodeSize = Math.log2(tableSize);
  out.push(minCodeSize);
  const data = lzw(indices, minCodeSize);
  for (let i = 0; i < data.length; i += 255) {
    const chunk = data.subarray(i, i + 255);
    out.push(chunk.length);
    out.pushAll(chunk);
  }
  out.push(0);
}

export class AnimatedGifEncoder {
  #out = new Bytes();
  #width: number;
  #height: number;
  #maxColours: number;
  #mode: GifQuantisation;

  constructor(
    width: number,
    height: number,
    maxColours = 256,
    mode: GifQuantisation = 'rgb565',
  ) {
    this.#width = width;
    this.#height = height;
    this.#maxColours = Math.max(2, Math.min(256, Math.round(maxColours)));
    this.#mode = mode;

    this.#out.pushAll([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // GIF89a
    this.#out.pushAll([
      width & 0xff,
      width >> 8,
      height & 0xff,
      height >> 8,
      7 << 4,
      0,
      0,
    ]);

    this.#out.pushAll([0x21, 0xff, 0x0b]);
    this.#out.pushAll([...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)));
    this.#out.pushAll([0x03, 0x01, 0, 0, 0]);
  }

  addFrame(rgba: Uint8ClampedArray, delayMs: number) {
    const { palette, indices, transparentIndex, tableSize } = quantise(
      rgba,
      this.#width * this.#height,
      this.#maxColours,
      this.#mode,
    );

    const delay = Math.max(2, Math.round(delayMs / 10));
    const disposal = transparentIndex === null ? 1 : 2;
    this.#out.pushAll([
      0x21,
      0xf9,
      0x04,
      (disposal << 2) | (transparentIndex === null ? 0 : 1),
      delay & 0xff,
      delay >> 8,
      transparentIndex ?? 0,
      0,
    ]);

    this.#out.pushAll([
      0x2c,
      0,
      0,
      0,
      0,
      this.#width & 0xff,
      this.#width >> 8,
      this.#height & 0xff,
      this.#height >> 8,
      0x80 | (Math.log2(tableSize) - 1),
    ]);
    writePalette(this.#out, palette, tableSize);
    writePixelData(this.#out, indices, tableSize);
  }

  finish(): Uint8Array<ArrayBuffer> {
    this.#out.push(0x3b);
    return this.#out.bytes;
  }
}
