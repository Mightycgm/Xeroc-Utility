'use client';

import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckSquare,
  Copy,
  Download,
  FilePlus2,
  RefreshCw,
  Scissors,
  Square,
  Trash2,
} from 'lucide-react';
import {
  DropZone,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { downloadBlob, formatBytes } from '@/lib/download';
import {
  buildPdfFromPageRefs,
  pdfBytesToBlob,
  renderPdfPages,
  type PageSourceRef,
} from '@/lib/engines/pdf';

interface OrganiserPageItem {
  uid: string;
  sourceId: string;
  fileName: string;
  pageIndex: number; // 0-based
  originalPageNum: number; // 1-based
  thumbnailUrl: string;
  selected: boolean;
}

export default function PdfOrganiserTool() {
  const sourcesRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const uidCounter = useRef(0);

  const [pages, setPages] = useState<OrganiserPageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState('');
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const [rangeFrom, setRangeFrom] = useState(1);
  const [rangeTo, setRangeTo] = useState(1);
  const [lastOutputInfo, setLastOutputInfo] = useState<{ label: string; size: number } | null>(null);

  const addPdfFiles = async (incoming: File[]) => {
    const pdfs = incoming.filter(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'
    );
    if (pdfs.length === 0) {
      setError('Please select valid PDF files.');
      return;
    }

    setError('');
    setLoading(true);
    setLastOutputInfo(null);

    try {
      const appended: OrganiserPageItem[] = [];
      for (const file of pdfs) {
        const sourceId = `src-${++uidCounter.current}-${Date.now()}`;
        const bytes = await file.arrayBuffer();
        sourcesRef.current.set(sourceId, bytes);

        const rendered = await renderPdfPages(
          bytes,
          { maxWidth: 260, format: 'image/jpeg', quality: 0.8 },
          (cur, total) => {
            setLoadProgress(`Rendering ${file.name} (${cur}/${total})`);
          }
        );

        for (const r of rendered) {
          appended.push({
            uid: `pg-${++uidCounter.current}`,
            sourceId,
            fileName: file.name,
            pageIndex: r.pageNumber - 1,
            originalPageNum: r.pageNumber,
            thumbnailUrl: r.dataUrl,
            selected: false,
          });
        }
      }

      setPages((prev) => {
        const next = [...prev, ...appended];
        setRangeFrom(1);
        setRangeTo(next.length);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF pages.');
    } finally {
      setLoading(false);
      setLoadProgress('');
    }
  };

  const movePage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const duplicatePage = (index: number) => {
    setPages((prev) => {
      const copy = [...prev];
      const src = copy[index];
      copy.splice(index + 1, 0, {
        ...src,
        uid: `pg-${++uidCounter.current}`,
        selected: false,
      });
      return copy;
    });
  };

  const deletePage = (index: number) => {
    setPages((prev) => prev.filter((_, i) => i !== index));
  };

  const toggleSelect = (index: number) => {
    setPages((prev) =>
      prev.map((p, i) => (i === index ? { ...p, selected: !p.selected } : p))
    );
  };

  const selectRange = () => {
    const from = Math.max(1, Math.min(rangeFrom, pages.length));
    const to = Math.max(from, Math.min(rangeTo, pages.length));
    setPages((prev) =>
      prev.map((p, idx) => ({
        ...p,
        selected: idx + 1 >= from && idx + 1 <= to,
      }))
    );
  };

  const clearSelection = () => {
    setPages((prev) => prev.map((p) => ({ ...p, selected: false })));
  };

  const exportPages = async (targetPages: OrganiserPageItem[], filename: string, label: string) => {
    if (targetPages.length === 0) return;
    setBuilding(true);
    setError('');
    try {
      const refs: PageSourceRef[] = targetPages.map((p) => ({
        sourceId: p.sourceId,
        fileName: p.fileName,
        pageIndex: p.pageIndex,
      }));
      const outBytes = await buildPdfFromPageRefs(sourcesRef.current, refs);
      const blob = pdfBytesToBlob(outBytes);
      downloadBlob(blob, filename);
      setLastOutputInfo({ label: `${label} (${targetPages.length} pages)`, size: outBytes.byteLength });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build PDF.');
    } finally {
      setBuilding(false);
    }
  };

  const selectedPages = pages.filter((p) => p.selected);

  const handleReset = () => {
    sourcesRef.current.clear();
    setPages([]);
    setLastOutputInfo(null);
    setError('');
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="PDF Organiser"
        subtitle="Combine multiple PDFs, reorder, duplicate, delete, or split selected pages visually"
        icon="Files"
        meta={pages.length > 0 ? `${pages.length} pages · ${selectedPages.length} selected` : 'READY'}
        actions={
          pages.length > 0 ? (
            <>
              <button
                type="button"
                disabled={building || selectedPages.length === 0}
                onClick={() => void exportPages(selectedPages, 'split-pages.pdf', 'Split PDF')}
                className="wb-btn-ghost px-3 py-2 text-xs"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Split Selected ({selectedPages.length})</span>
              </button>
              <button
                type="button"
                disabled={building}
                onClick={() => void exportPages(pages, 'merged-organised.pdf', 'Merged PDF')}
                className="wb-btn-primary px-3.5 py-2 text-xs border-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{building ? 'Building...' : 'Merge & Download PDF'}</span>
              </button>
            </>
          ) : undefined
        }
      />

      <div className="divide-y divide-[var(--border)]">
        <WorkbenchSection>
          <DropZone
            accept=".pdf,application/pdf"
            multiple
            onFiles={(f) => void addPdfFiles(f)}
            label={
              pages.length > 0
                ? 'Drop additional PDF files to append pages'
                : 'Drop one or more PDF files here, or click to browse'
            }
            hint="Supports multi-file upload · Thumbnails render locally in browser"
          />
          {loading && (
            <div className="mt-3 flex items-center gap-2 font-mono text-xs text-[var(--muted-fg)]">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
              <span>{loadProgress || 'Loading PDF thumbnails...'}</span>
            </div>
          )}
          {error && (
            <div className="mt-3 border border-[var(--danger)] bg-[var(--danger)]/10 px-3 py-2 font-mono text-xs text-[var(--danger)]">
              {error}
            </div>
          )}
          {lastOutputInfo && (
            <div className="mt-3 border border-[var(--success)]/40 bg-[var(--success)]/10 px-3 py-2 font-mono text-xs text-[var(--success)]">
              Exported {lastOutputInfo.label} · {formatBytes(lastOutputInfo.size)}
            </div>
          )}
        </WorkbenchSection>

        {pages.length > 0 && (
          <WorkbenchSection
            title="Page Grid & Range Selection"
            right={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 font-mono text-xs">
                  <span className="text-[var(--muted-fg)]">Range</span>
                  <input
                    type="number"
                    min={1}
                    max={pages.length}
                    value={rangeFrom}
                    onChange={(e) => setRangeFrom(Math.max(1, Number(e.target.value) || 1))}
                    className="wb-input w-16 py-1 px-2 text-xs tabular-nums"
                  />
                  <span className="text-[var(--muted-fg)]">to</span>
                  <input
                    type="number"
                    min={1}
                    max={pages.length}
                    value={rangeTo}
                    onChange={(e) => setRangeTo(Math.max(1, Number(e.target.value) || 1))}
                    className="wb-input w-16 py-1 px-2 text-xs tabular-nums"
                  />
                  <button type="button" onClick={selectRange} className="wb-btn text-xs py-1 px-2.5">
                    Select Range
                  </button>
                </div>
                {selectedPages.length > 0 && (
                  <>
                    <button type="button" onClick={clearSelection} className="wb-btn text-xs py-1 px-2.5">
                      Clear Selection
                    </button>
                    <button
                      type="button"
                      onClick={() => setPages((prev) => prev.filter((p) => !p.selected))}
                      className="wb-btn text-xs py-1 px-2.5 text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Selected</span>
                    </button>
                  </>
                )}
                <button type="button" onClick={handleReset} className="wb-btn text-xs py-1 px-2.5">
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            }
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {pages.map((item, idx) => (
                <div
                  key={item.uid}
                  className={`border transition-colors bg-[var(--bg)] flex flex-col ${
                    item.selected
                      ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]'
                      : 'border-[var(--border)]'
                  }`}
                >
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--border)] bg-[var(--card)]">
                    <button
                      type="button"
                      onClick={() => toggleSelect(idx)}
                      className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--fg)] cursor-pointer"
                    >
                      {item.selected ? (
                        <CheckSquare className="w-3.5 h-3.5 text-[var(--primary)]" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-[var(--muted-fg)]" />
                      )}
                      <span className="tabular-nums">#{idx + 1}</span>
                    </button>
                    <span
                      className="font-mono text-[10px] text-[var(--muted-fg)] truncate max-w-[110px]"
                      title={`${item.fileName} (p.${item.originalPageNum})`}
                    >
                      p.{item.originalPageNum} · {item.fileName}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleSelect(idx)}
                    className="p-2 flex-1 flex items-center justify-center bg-[var(--muted)]/40 cursor-pointer"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.thumbnailUrl}
                      alt={`${item.fileName} page ${item.originalPageNum}`}
                      className="max-h-48 w-auto object-contain border border-[var(--border)] bg-white"
                    />
                  </button>

                  <div className="grid grid-cols-4 divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[var(--card)]">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePage(idx, -1)}
                      title="Move left"
                      className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      onClick={() => movePage(idx, 1)}
                      title="Move right"
                      className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicatePage(idx)}
                      title="Duplicate page"
                      className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--fg)] hover:bg-[var(--muted)] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePage(idx)}
                      title="Delete page"
                      className="py-1.5 flex items-center justify-center text-[var(--muted-fg)] hover:text-[var(--danger)] hover:bg-[var(--muted)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </WorkbenchSection>
        )}
      </div>
    </WorkbenchFrame>
  );
}
