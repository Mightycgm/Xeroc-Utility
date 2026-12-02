'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadText, formatBytes } from '@/lib/download';
import { loadImageFromFile } from '@/lib/engines/image';

type SnippetKind = 'dataUrl' | 'raw' | 'css' | 'html';

export default function Base64ImageEncoderTool() {
  const [file, setFile] = useState<File | null>(null);
  const [dataUrl, setDataUrl] = useState('');
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [activeTab, setActiveTab] = useState<SnippetKind>('dataUrl');
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [error, setError] = useState('');

  const encodeFile = useCallback(async (nextFile: File) => {
    setError('');
    try {
      const reader = new FileReader();
      const url = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(nextFile);
      });

      let imgDims: { w: number; h: number } | null = null;
      try {
        const img = await loadImageFromFile(nextFile);
        imgDims = { w: img.naturalWidth, h: img.naturalHeight };
      } catch {
        // non-raster or SVG without natural dimensions
      }

      setFile(nextFile);
      setDataUrl(url);
      setDims(imgDims);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encoding failed.');
    }
  }, []);

  const rawBase64 = useMemo(() => {
    const idx = dataUrl.indexOf(',');
    return idx >= 0 ? dataUrl.slice(idx + 1) : '';
  }, [dataUrl]);

  const snippets = useMemo(() => {
    if (!dataUrl || !file) {
      return { dataUrl: '', raw: '', css: '', html: '' };
    }
    const alt = file.name.replace(/\.[^/.]+$/, '').replace(/"/g, '&quot;');
    const dimAttrs = dims ? ` width="${dims.w}" height="${dims.h}"` : '';
    return {
      dataUrl,
      raw: rawBase64,
      css: `background-image: url('${dataUrl}');`,
      html: `<img src="${dataUrl}" alt="${alt}"${dimAttrs} />`,
    };
  }, [dataUrl, rawBase64, file, dims]);

  const copyText = async (key: SnippetKind) => {
    const val = snippets[key];
    if (!val) return;
    await navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const clear = () => {
    setFile(null);
    setDataUrl('');
    setDims(null);
    setError('');
  };

  const encodedBytes = new Blob([dataUrl]).size;
  const overheadPct =
    file && file.size > 0 ? Math.round(((encodedBytes - file.size) / file.size) * 100) : 0;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Base64 Image Encoder"
        subtitle="Convert images into Raw Base64, Data URLs, CSS background-image, or HTML img snippets"
        icon="FileCode"
        meta={file ? `${formatBytes(file.size)} -> ${formatBytes(encodedBytes)}` : 'RFC 2397 DATA URI'}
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
                  if (files[0]) void encodeFile(files[0]);
                }}
                label="Drop any image here, click to browse, or press Ctrl+V"
                hint="PNG, JPEG, WebP, SVG, GIF, ICO"
              />
            ) : (
              <>
                <div className="border border-[var(--border)] checker-bg p-4 flex items-center justify-center min-h-[300px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dataUrl}
                    alt={file.name}
                    className="max-h-[360px] max-w-full w-auto object-contain block"
                  />
                </div>

                <div className="grid grid-cols-3 gap-px bg-[var(--border)] border border-[var(--border)]">
                  <div className="bg-[var(--bg)] p-3">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Binary Size</div>
                    <div className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums mt-0.5">
                      {formatBytes(file.size)}
                    </div>
                  </div>
                  <div className="bg-[var(--bg)] p-3">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Data URL Size</div>
                    <div className="font-mono text-xs font-bold text-[var(--fg)] tabular-nums mt-0.5">
                      {formatBytes(encodedBytes)}
                    </div>
                  </div>
                  <div className="bg-[var(--bg)] p-3">
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">Base64 Overhead</div>
                    <div className="font-mono text-xs font-bold text-[var(--warning)] tabular-nums mt-0.5">
                      +{overheadPct}%
                    </div>
                  </div>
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
            <WorkbenchSection title="Output Format">
              <div className="space-y-3">
                <Segmented
                  columns={4}
                  value={activeTab}
                  onChange={setActiveTab}
                  options={[
                    { value: 'dataUrl', label: 'Data URL' },
                    { value: 'raw', label: 'Raw B64' },
                    { value: 'css', label: 'CSS' },
                    { value: 'html', label: 'HTML' },
                  ]}
                />

                <textarea
                  readOnly
                  value={snippets[activeTab]}
                  placeholder="Encoded string will appear here..."
                  className="wb-textarea min-h-[220px] text-xs break-all"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!dataUrl}
                    onClick={() => void copyText(activeTab)}
                    className="wb-btn-primary flex-1 text-xs"
                  >
                    {copiedKey === activeTab ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === activeTab ? 'Copied!' : 'Copy Selected'}
                  </button>
                  <button
                    type="button"
                    disabled={!dataUrl || !file}
                    onClick={() => {
                      if (!file) return;
                      const base = file.name.replace(/\.[^/.]+$/, '') || 'image';
                      downloadText(snippets[activeTab], `${base}-${activeTab}.txt`);
                    }}
                    className="wb-btn text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> .txt
                  </button>
                </div>
              </div>
            </WorkbenchSection>

            <WorkbenchSection title="Quick Copy Snippets">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: 'raw', label: 'Raw Base64' },
                    { key: 'dataUrl', label: 'Data URL' },
                    { key: 'css', label: 'CSS Background' },
                    { key: 'html', label: 'HTML <img>' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    disabled={!dataUrl}
                    onClick={() => void copyText(item.key)}
                    className="wb-btn text-xs justify-between"
                  >
                    <span>{item.label}</span>
                    {copiedKey === item.key ? (
                      <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[var(--muted-fg)]" />
                    )}
                  </button>
                ))}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
