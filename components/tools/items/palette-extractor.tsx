'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  ImagePlus,
  RefreshCw,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadBlob, downloadText } from '@/lib/download';
import {
  clusterOklabPixels,
  contrastText,
  EXTRACTION_STRATEGIES,
  getNearestColourName,
  rankExtractedClusters,
  sampleImagePixels,
  type ExtractedCluster,
  type ExtractionStrategy,
} from '@/lib/engines/colour';

export default function PaletteExtractorTool() {
  const router = useRouter();
  const setCarryColour = useCarryStore((s) => s.setColour);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [clusters, setClusters] = useState<ExtractedCluster[]>([]);
  const [strategy, setStrategy] = useState<ExtractionStrategy>('dominant');
  const [count, setCount] = useState<number>(6);
  const [exportTab, setExportTab] = useState<'css' | 'json'>('css');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [processing, setProcessing] = useState<boolean>(false);

  const pixelsRef = useRef<ReturnType<typeof sampleImagePixels>>([]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const runClustering = useCallback(() => {
    if (pixelsRef.current.length === 0) return;
    setProcessing(true);
    requestAnimationFrame(() => {
      const next = clusterOklabPixels(pixelsRef.current, 28);
      setClusters(next);
      setProcessing(false);
    });
  }, []);

  const handleFiles = useCallback(
    (files: File[]) => {
      const file = files.find((f) => f.type.startsWith('image/'));
      if (!file) return;
      const nextUrl = URL.createObjectURL(file);
      setImageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setImageName(file.name);
      setProcessing(true);

      const img = new Image();
      img.onload = () => {
        pixelsRef.current = sampleImagePixels(img, 150);
        runClustering();
      };
      img.onerror = () => {
        setProcessing(false);
      };
      img.src = nextUrl;
    },
    [runClustering]
  );

  const palette = useMemo(
    () => rankExtractedClusters(clusters, strategy, count),
    [clusters, strategy, count]
  );

  const strategyInfo = useMemo(
    () => EXTRACTION_STRATEGIES.find((s) => s.id === strategy) ?? EXTRACTION_STRATEGIES[0],
    [strategy]
  );

  const cssExport = useMemo(() => {
    const lines = palette.map((c, i) => `  --swatch-${i + 1}: ${c.hex}; /* ${c.percentage.toFixed(1)}% */`);
    return `:root {\n${lines.join('\n')}\n}`;
  }, [palette]);

  const jsonExport = useMemo(
    () =>
      JSON.stringify(
        palette.map((c) => ({
          hex: c.hex,
          name: getNearestColourName(c.hex),
          percentage: Number(c.percentage.toFixed(2)),
        })),
        null,
        2
      ),
    [palette]
  );

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {}
  };

  const exportPngStrip = () => {
    if (palette.length === 0) return;
    const width = 1200;
    const height = 280;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const colW = width / palette.length;
    palette.forEach((c, idx) => {
      const x = idx * colW;
      ctx.fillStyle = c.hex;
      ctx.fillRect(x, 0, Math.ceil(colW), height);

      ctx.fillStyle = contrastText(c.hex);
      ctx.font = 'bold 20px monospace';
      ctx.fillText(c.hex, x + 16, height - 42);
      ctx.font = '14px monospace';
      ctx.fillText(`${c.percentage.toFixed(1)}%`, x + 16, height - 18);
    });

    canvas.toBlob((blob) => {
      if (blob) {
        const stem = imageName.replace(/\.[^.]+$/, '') || 'extracted';
        downloadBlob(blob, `${stem}-palette.png`);
      }
    }, 'image/png');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Palette Extractor"
        subtitle="Quantize dominant colours from any image on Canvas using OKLab clustering"
        icon="Palette"
        meta={palette.length > 0 ? `${palette.length} COLOURS · ${strategyInfo.label.toUpperCase()}` : 'READY'}
        actions={
          imageUrl ? (
            <>
              <button
                type="button"
                onClick={runClustering}
                disabled={processing}
                className="wb-btn-ghost px-4 text-xs font-mono"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${processing ? 'animate-spin' : ''}`} />
                Re-sample
              </button>
              <button
                type="button"
                onClick={exportPngStrip}
                disabled={palette.length === 0}
                className="wb-btn-ghost px-4 text-xs font-mono"
              >
                <Download className="w-3.5 h-3.5" />
                PNG Strip
              </button>
            </>
          ) : undefined
        }
      />

      {!imageUrl ? (
        <div className="p-6 md:p-8">
          <DropZone
            accept="image/*"
            consumeCarry={true}
            onFiles={handleFiles}
            label="Drop an image here, click to browse, or paste (Ctrl+V)"
            hint="Supports PNG, JPEG, WebP, GIF, SVG — quantized locally in your browser"
          />
        </div>
      ) : (
        <WorkbenchSplit
          left={
            <div className="space-y-5">
              {/* Swatch Strip */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                    Extracted Palette ({palette.length} swatches)
                  </span>
                  <span className="font-mono text-[10px] text-[var(--muted-fg)]">
                    Click swatch to copy HEX
                  </span>
                </div>
                <div className="grid grid-flow-col auto-cols-fr border-2 border-[var(--border-strong)] divide-x divide-[var(--border-strong)] min-h-[140px]">
                  {palette.map((c, idx) => (
                    <button
                      key={`strip-${idx}`}
                      type="button"
                      onClick={() => copyText(c.hex, `strip-${idx}`)}
                      className="p-2.5 flex flex-col justify-between text-left cursor-pointer hover:opacity-95 transition-opacity"
                      style={{ backgroundColor: c.hex, color: contrastText(c.hex) }}
                    >
                      <span className="font-mono text-[10px] tabular-nums opacity-85">
                        {c.percentage.toFixed(1)}%
                      </span>
                      <div>
                        <div className="font-mono text-xs font-bold tabular-nums">
                          {copiedKey === `strip-${idx}` ? 'COPIED' : c.hex}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Detailed List with Percentages */}
              <div className="divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--bg)]">
                {palette.map((c, idx) => (
                  <div
                    key={`row-${idx}`}
                    className="p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className="w-9 h-9 shrink-0 border border-[var(--border-strong)]"
                        style={{ backgroundColor: c.hex }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums">
                            {c.hex}
                          </span>
                          <span className="font-mono text-xs text-[var(--muted-fg)] truncate">
                            {getNearestColourName(c.hex)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-[var(--muted)] overflow-hidden">
                            <div
                              className="h-full"
                              style={{
                                width: `${Math.min(100, c.percentage * 1.5)}%`,
                                backgroundColor: c.hex,
                              }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums w-12 text-right">
                            {c.percentage.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyText(c.hex, `row-${idx}`)}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        {copiedKey === `row-${idx}` ? (
                          <Check className="w-3 h-3 text-[var(--success)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCarryColour(c.hex);
                          router.push('/tools/colour-atlas');
                        }}
                        title="Open in Colour Atlas"
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          }
          right={
            <>
              {/* Source Image + Replace */}
              <WorkbenchSection
                title="Source Image"
                right={
                  <label className="wb-btn py-1 px-2.5 text-xs cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    Replace
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const list = Array.from(e.target.files || []);
                        if (list.length > 0) handleFiles(list);
                        e.target.value = '';
                      }}
                    />
                  </label>
                }
              >
                <div className="checker-bg border border-[var(--border)] p-2 flex items-center justify-center max-h-56 overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageUrl}
                    alt={imageName}
                    className="max-h-52 w-auto object-contain"
                  />
                </div>
                <div className="font-mono text-[11px] text-[var(--muted-fg)] mt-2 truncate">
                  {imageName}
                </div>
              </WorkbenchSection>

              {/* Controls */}
              <WorkbenchSection title="Quantization Settings">
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">Swatch Count</span>
                      <span className="tabular-nums font-bold text-[var(--fg)]">{count} colours</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={10}
                      value={count}
                      onChange={(e) => setCount(Number(e.target.value))}
                      className="app-slider"
                    />
                  </div>

                  <div>
                    <span className="block font-mono text-xs text-[var(--muted-fg)] mb-2">
                      Extraction Mode
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {EXTRACTION_STRATEGIES.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setStrategy(s.id)}
                          className={`px-2 py-1.5 font-mono text-[11px] font-semibold border cursor-pointer transition-colors ${
                            strategy === s.id
                              ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                              : 'bg-[var(--bg)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                    <p className="font-mono text-[11px] text-[var(--muted-fg)] mt-2">
                      {strategyInfo.description}
                    </p>
                  </div>
                </div>
              </WorkbenchSection>

              {/* Export */}
              <WorkbenchSection
                title="Export Extracted Palette"
                right={
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(exportTab === 'css' ? cssExport : jsonExport, 'export-code')
                      }
                      className="wb-btn py-1 px-2.5 text-xs"
                    >
                      {copiedKey === 'export-code' ? (
                        <Check className="w-3 h-3 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const content = exportTab === 'css' ? cssExport : jsonExport;
                        const ext = exportTab === 'css' ? 'css' : 'json';
                        downloadText(content, `palette.${ext}`);
                      }}
                      className="wb-btn py-1 px-2.5 text-xs"
                    >
                      <Download className="w-3 h-3" />
                      Save
                    </button>
                  </div>
                }
              >
                <div className="space-y-3">
                  <Segmented
                    value={exportTab}
                    onChange={setExportTab}
                    options={[
                      { value: 'css', label: 'CSS Variables' },
                      { value: 'json', label: 'JSON' },
                    ]}
                  />
                  <pre className="p-3 bg-[var(--bg)] border border-[var(--border)] font-mono text-xs text-[var(--fg)] overflow-x-auto leading-relaxed">
                    {exportTab === 'css' ? cssExport : jsonExport}
                  </pre>
                </div>
              </WorkbenchSection>
            </>
          }
        />
      )}
    </WorkbenchFrame>
  );
}
