'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Cpu,
  Download,
  Eraser,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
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
import { refineCutoutAlpha } from '@/lib/engines/image';

type ViewMode = 'slider' | 'cutout' | 'original';
type EngineMode = 'open_weights' | 'cloud';
type BackdropMode = 'transparent' | 'white' | 'black' | 'custom';

export default function BackgroundRemoverTool() {
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [imageName, setImageName] = useState('cutout');
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);

  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [engineReady, setEngineReady] = useState(false);

  const [engineMode, setEngineMode] = useState<EngineMode>('open_weights');
  const [withoutBgKey, setWithoutBgKey] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem('withoutbg_api_key') || '';
    } catch {
      return '';
    }
  });
  const [withoutBgEndpoint, setWithoutBgEndpoint] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem('withoutbg_endpoint') || '';
    } catch {
      return '';
    }
  });

  const [viewMode, setViewMode] = useState<ViewMode>('slider');
  const [sliderPosition, setSliderPosition] = useState(50);
  const [backdrop, setBackdrop] = useState<BackdropMode>('transparent');
  const [customColor, setCustomColor] = useState('#18181b');
  const [refineTolerance, setRefineTolerance] = useState(5);
  const [copied, setCopied] = useState(false);

  const sliderContainerRef = useRef<HTMLDivElement | null>(null);
  const originalUrlRef = useRef('');

  useEffect(() => {
    let mounted = true;
    const warmUp = async () => {
      try {
        const { preload } = await import('@imgly/background-removal');
        if (preload) {
          await preload({ model: 'isnet_quint8' });
        }
      } catch {
        // preload is best-effort
      } finally {
        if (mounted) setEngineReady(true);
      }
    };
    void warmUp();
    return () => {
      mounted = false;
      if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
    };
  }, []);

  const updateKey = (val: string) => {
    setWithoutBgKey(val);
    try {
      if (val) localStorage.setItem('withoutbg_api_key', val);
      else localStorage.removeItem('withoutbg_api_key');
    } catch {
      // ignore
    }
  };

  const updateEndpoint = (val: string) => {
    setWithoutBgEndpoint(val);
    try {
      if (val) localStorage.setItem('withoutbg_endpoint', val);
      else localStorage.removeItem('withoutbg_endpoint');
    } catch {
      // ignore
    }
  };

  const processImage = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setErrorMessage('Please select a valid image file (PNG, JPG, WebP).');
        return;
      }

      if (originalUrlRef.current) {
        URL.revokeObjectURL(originalUrlRef.current);
      }

      const previewUrl = URL.createObjectURL(file);
      originalUrlRef.current = previewUrl;
      setCurrentFile(file);
      setOriginalUrl(previewUrl);
      setResultUrl('');
      setResultBlob(null);
      setErrorMessage('');
      setLoading(true);
      setProgressPercent(10);
      setStatusText('Loading source image...');
      setImageName(file.name.replace(/\.[^/.]+$/, '') || 'cutout');

      const sourceImg = new Image();
      const sourceLoaded = new Promise<HTMLImageElement>((resolve) => {
        sourceImg.onload = () => {
          setDimensions({ w: sourceImg.naturalWidth, h: sourceImg.naturalHeight });
          resolve(sourceImg);
        };
        sourceImg.onerror = () => resolve(sourceImg);
        sourceImg.src = previewUrl;
      });

      const finalizeCutout = async (rawBlob: Blob) => {
        const rawUrl = URL.createObjectURL(rawBlob);
        try {
          const loadedSource = await sourceLoaded;
          const rawImg = new Image();
          await new Promise<void>((res, rej) => {
            rawImg.onload = () => res();
            rawImg.onerror = () => rej(new Error('Cutout decode failed'));
            rawImg.src = rawUrl;
          });

          let finalBlob = rawBlob;
          let finalUrl = rawUrl;

          if (loadedSource.naturalWidth > 0 && refineTolerance > 0) {
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = rawImg.naturalWidth;
            tempCanvas.height = rawImg.naturalHeight;
            const ctx = tempCanvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(rawImg, 0, 0);
              const refined = await refineCutoutAlpha(tempCanvas, loadedSource, refineTolerance);
              finalBlob = refined.blob;
              finalUrl = refined.dataUrl;
              URL.revokeObjectURL(rawUrl);
            }
          }

          setResultBlob(finalBlob);
          setResultUrl(finalUrl);
          setProgressPercent(100);
          setStatusText('');
          setLoading(false);
        } catch (err) {
          URL.revokeObjectURL(rawUrl);
          throw err;
        }
      };

      if (engineMode === 'cloud' && (withoutBgKey.trim() || withoutBgEndpoint.trim())) {
        try {
          setStatusText('Sending to withoutBG endpoint...');
          setProgressPercent(40);
          const endpoint = withoutBgEndpoint.trim() || 'https://api.withoutbg.com/v1/removebg';
          const formData = new FormData();
          formData.append('image_file', file);
          const headers: Record<string, string> = {};
          if (withoutBgKey.trim()) {
            headers.Authorization = `Bearer ${withoutBgKey.trim()}`;
          }
          const res = await fetch(endpoint, { method: 'POST', headers, body: formData });
          if (res.ok) {
            const blob = await res.blob();
            await finalizeCutout(blob);
            return;
          }
        } catch {
          // fall back to local open-weights inference
        }
      }

      try {
        setStatusText('Initialising local ISNet engine...');
        setProgressPercent(20);
        const { removeBackground } = await import('@imgly/background-removal');

        const progressCb = (key: string, current: number, total: number) => {
          if (total > 0) {
            const pct = Math.min(95, Math.round((current / total) * 100));
            setProgressPercent(pct);
            if (key.includes('fetch') || key.includes('download')) {
              setStatusText(`Fetching neural weights: ${pct}%`);
            } else {
              setStatusText(`Segmenting foreground: ${pct}%`);
            }
          }
        };

        let blob: Blob;
        try {
          blob = await removeBackground(file, {
            model: 'isnet_quint8',
            rescale: true,
            device: 'gpu',
            progress: progressCb,
            debug: false,
          });
        } catch {
          setStatusText('Running CPU inference fallback...');
          blob = await removeBackground(file, {
            model: 'isnet_quint8',
            rescale: true,
            device: 'cpu',
            progress: progressCb,
            debug: false,
          });
        }

        await finalizeCutout(blob);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? `Inference failed: ${err.message}` : 'Background removal failed.'
        );
        setLoading(false);
      }
    },
    [engineMode, refineTolerance, withoutBgEndpoint, withoutBgKey]
  );

  const handleSliderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = sliderContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const update = (clientX: number) => {
      const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      setSliderPosition(pct);
    };

    update(e.clientX);

    const onMove = (ev: PointerEvent) => update(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const copyCutout = async () => {
    if (!resultBlob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': resultBlob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      if (resultUrl) {
        await navigator.clipboard.writeText(resultUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    }
  };

  const downloadCutout = async (flattenBackdrop: boolean) => {
    if (!resultBlob || !resultUrl) return;
    if (!flattenBackdrop || backdrop === 'transparent') {
      downloadBlob(resultBlob, `${imageName}-removed-bg.png`);
      return;
    }
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej();
      img.src = resultUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = backdrop === 'white' ? '#ffffff' : backdrop === 'black' ? '#000000' : customColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    canvas.toBlob((b) => {
      if (b) downloadBlob(b, `${imageName}-backdrop.png`);
    }, 'image/png');
  };

  const resetAll = () => {
    setCurrentFile(null);
    setOriginalUrl('');
    setResultUrl('');
    setResultBlob(null);
    setDimensions(null);
    setErrorMessage('');
  };

  const backdropStyle: React.CSSProperties | undefined =
    backdrop === 'transparent'
      ? undefined
      : {
          backgroundColor:
            backdrop === 'white' ? '#ffffff' : backdrop === 'black' ? '#000000' : customColor,
        };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Background Remover"
        subtitle="Remove image backgrounds locally with ISNet neural segmentation or custom withoutBG endpoint"
        icon="Eraser"
        meta={
          dimensions
            ? `${dimensions.w} x ${dimensions.h} px`
            : engineReady
              ? 'ENGINE READY'
              : 'WARMING UP'
        }
        actions={
          currentFile && (
            <>
              <button
                type="button"
                onClick={() => void processImage(currentFile)}
                disabled={loading}
                className="wb-btn border-0"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Re-run
              </button>
              <button type="button" onClick={resetAll} className="wb-btn border-0">
                <RotateCcw className="w-3.5 h-3.5" /> Clear
              </button>
            </>
          )
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {!currentFile ? (
              <DropZone
                accept="image/*"
                onFiles={(files) => {
                  if (files[0]) void processImage(files[0]);
                }}
                label="Drop an image, click to browse, or press Ctrl+V"
                hint="PNG, JPEG, WebP · Processed 100% in-browser by default"
              />
            ) : loading ? (
              <div className="border border-[var(--border)] bg-[var(--bg)] min-h-[420px] flex flex-col items-center justify-center p-8 text-center gap-4">
                <Loader2 className="w-8 h-8 text-[var(--primary)] animate-spin" />
                <div className="space-y-1">
                  <p className="font-mono text-xs font-semibold text-[var(--fg)]">{statusText}</p>
                  <p className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    {progressPercent}% complete
                  </p>
                </div>
                <div className="w-full max-w-xs h-1.5 bg-[var(--border)]">
                  <div
                    className="h-full bg-[var(--primary)] transition-all duration-200"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            ) : errorMessage ? (
              <div className="border border-[var(--danger)] bg-[var(--bg)] p-6 text-center space-y-3">
                <p className="font-mono text-xs text-[var(--danger)]">{errorMessage}</p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void processImage(currentFile)}
                    className="wb-btn-primary text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Retry
                  </button>
                  <button type="button" onClick={resetAll} className="wb-btn text-xs">
                    Choose Another
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Segmented
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: 'slider', label: 'Split Slider' },
                      { value: 'cutout', label: 'Cutout' },
                      { value: 'original', label: 'Original' },
                    ]}
                  />
                  {viewMode === 'slider' && (
                    <div className="flex items-center gap-1">
                      {[0, 25, 50, 75, 100].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setSliderPosition(v)}
                          className={`px-2 py-1 font-mono text-[11px] border cursor-pointer ${
                            Math.round(sliderPosition) === v
                              ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                              : 'bg-[var(--bg)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                          }`}
                        >
                          {v}%
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className={`border border-[var(--border)] min-h-[420px] flex items-center justify-center p-4 overflow-hidden select-none ${
                    backdrop === 'transparent' ? 'checker-bg' : ''
                  }`}
                  style={backdropStyle}
                >
                  {viewMode === 'slider' && resultUrl && (
                    <div
                      ref={sliderContainerRef}
                      onPointerDown={handleSliderPointerDown}
                      className="relative inline-block max-h-[480px] cursor-ew-resize touch-none"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resultUrl}
                        alt="Cutout result"
                        className="max-h-[460px] w-auto object-contain block pointer-events-none select-none"
                      />
                      <div
                        className="absolute inset-0 pointer-events-none overflow-hidden"
                        style={{
                          clipPath: `polygon(0 0, ${sliderPosition}% 0, ${sliderPosition}% 100%, 0 100%)`,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={originalUrl}
                          alt="Original source"
                          className="max-h-[460px] w-auto object-contain block select-none"
                        />
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[var(--primary)] pointer-events-none"
                        style={{ left: `${sliderPosition}%` }}
                      >
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center font-mono text-[10px] font-bold border border-[var(--bg)]">
                          ||
                        </div>
                      </div>
                    </div>
                  )}

                  {viewMode === 'cutout' && resultUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={resultUrl}
                      alt="Cutout"
                      className="max-h-[460px] w-auto object-contain block select-none"
                    />
                  )}

                  {viewMode === 'original' && originalUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={originalUrl}
                      alt="Original"
                      className="max-h-[460px] w-auto object-contain block select-none"
                    />
                  )}
                </div>

                {resultBlob && (
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--muted-fg)]">
                    <span>
                      {currentFile.name} · {formatBytes(currentFile.size)} -&gt;{' '}
                      {formatBytes(resultBlob.size)} PNG
                    </span>
                    <span>Drag divider to inspect edge separation</span>
                  </div>
                )}
              </>
            )}
          </div>
        }
        right={
          <>
            <WorkbenchSection
              title="Inference Engine"
              right={
                <span className="font-mono text-[11px] text-[var(--muted-fg)] flex items-center gap-1">
                  {engineMode === 'open_weights' ? (
                    <>
                      <Cpu className="w-3 h-3 text-[var(--primary)]" /> Local WebGPU/WASM
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3 h-3 text-[var(--primary)]" /> Endpoint
                    </>
                  )}
                </span>
              }
            >
              <div className="space-y-3">
                <Segmented
                  value={engineMode}
                  onChange={setEngineMode}
                  options={[
                    { value: 'open_weights', label: 'Open-Weights AI' },
                    { value: 'cloud', label: 'withoutBG Server' },
                  ]}
                />

                {engineMode === 'cloud' && (
                  <div className="space-y-2 pt-1">
                    <div>
                      <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                        Endpoint URL (localStorage: withoutbg_endpoint)
                      </label>
                      <input
                        type="url"
                        value={withoutBgEndpoint}
                        onChange={(e) => updateEndpoint(e.target.value)}
                        placeholder="https://api.withoutbg.com/v1/removebg"
                        className="wb-input font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[11px] text-[var(--muted-fg)] mb-1">
                        API Key (localStorage: withoutbg_api_key)
                      </label>
                      <input
                        type="password"
                        value={withoutBgKey}
                        onChange={(e) => updateKey(e.target.value)}
                        placeholder="Optional bearer token"
                        className="wb-input font-mono text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Preview Backdrop"
              right={<Layers className="w-3.5 h-3.5 text-[var(--muted-fg)]" />}
            >
              <div className="space-y-3">
                <Segmented
                  value={backdrop}
                  onChange={setBackdrop}
                  options={[
                    { value: 'transparent', label: 'Checker' },
                    { value: 'white', label: 'White' },
                    { value: 'black', label: 'Black' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                />
                {backdrop === 'custom' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={customColor}
                      onChange={(e) => setCustomColor(e.target.value)}
                      className="w-10 h-9 border border-[var(--border)] bg-[var(--bg)] cursor-pointer p-0.5"
                    />
                    <input
                      type="text"
                      value={customColor}
                      onChange={(e) => setCustomColor(e.target.value)}
                      className="wb-input font-mono text-xs"
                    />
                  </div>
                )}
              </div>
            </WorkbenchSection>

            <WorkbenchSection
              title="Edge Refinement"
              right={
                <span className="font-mono text-xs tabular-nums text-[var(--fg)] flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3 text-[var(--muted-fg)]" /> {refineTolerance}%
                </span>
              }
            >
              <div className="space-y-2">
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={1}
                  value={refineTolerance}
                  onChange={(e) => setRefineTolerance(Number(e.target.value))}
                  className="app-slider"
                />
                <p className="font-mono text-[11px] text-[var(--muted-fg)]">
                  Protects foreground edges and clears faint background halo (0 disables pass).
                </p>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Export Cutout">
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!resultBlob || loading}
                    onClick={() => void downloadCutout(false)}
                    className="wb-btn-primary flex-1 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PNG
                  </button>
                  <button
                    type="button"
                    disabled={!resultBlob || loading}
                    onClick={() => void copyCutout()}
                    className="wb-btn text-xs"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy PNG'}
                  </button>
                </div>
                {backdrop !== 'transparent' && resultBlob && (
                  <button
                    type="button"
                    onClick={() => void downloadCutout(true)}
                    className="wb-btn w-full text-xs"
                  >
                    <Eraser className="w-3.5 h-3.5" /> Download Flattened ({backdrop})
                  </button>
                )}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
