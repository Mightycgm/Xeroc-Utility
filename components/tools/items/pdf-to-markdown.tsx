'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileText,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { downloadText, formatBytes } from '@/lib/download';
import {
  convertPdfToMarkdown,
  type MarkdownConversionOptions,
  type MarkdownConversionResult,
} from '@/lib/engines/pdf';

const DEFAULT_OPTIONS: MarkdownConversionOptions = {
  includePageDividers: true,
  detectHeadings: true,
  detectLists: true,
  detectTables: true,
  stripHeadersFooters: true,
  cleanHyphenation: true,
  wrapForAi: false,
};

export default function PdfToMarkdownTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<MarkdownConversionResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [options, setOptions] = useState<MarkdownConversionOptions>(DEFAULT_OPTIONS);
  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, fileIndex: 0 });
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<'raw' | 'preview'>('raw');
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const runConversion = async (targetFiles: File[], opts: MarkdownConversionOptions) => {
    const pdfs = targetFiles.filter(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'
    );
    if (pdfs.length === 0) {
      setError('Please select one or more valid PDF files.');
      return;
    }

    setFiles(pdfs);
    setError('');
    setIsConverting(true);
    setResults([]);
    setActiveIndex(0);

    const out: MarkdownConversionResult[] = [];
    try {
      for (let i = 0; i < pdfs.length; i++) {
        const file = pdfs[i];
        const bytes = await file.arrayBuffer();
        const res = await convertPdfToMarkdown(bytes, file.name, opts, (current, total) => {
          setProgress({ current, total, fileIndex: i + 1 });
        });
        out.push(res);
      }
      setResults(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert PDF to Markdown.');
    } finally {
      setIsConverting(false);
    }
  };

  const toggleOption = (key: keyof MarkdownConversionOptions) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeResult = results[activeIndex] ?? null;

  const copyText = async (text: string, isPrompt: boolean) => {
    try {
      await navigator.clipboard.writeText(text);
      if (isPrompt) {
        setCopiedPrompt(true);
        setTimeout(() => setCopiedPrompt(false), 1800);
      } else {
        setCopiedMd(true);
        setTimeout(() => setCopiedMd(false), 1800);
      }
    } catch {
      setError('Clipboard access was denied by the browser.');
    }
  };

  const handleCopyAiPrompt = (res: MarkdownConversionResult) => {
    const prompt = `Here is the content of the document "${res.fileName}" (${res.totalPages} pages) converted to clean Markdown format:\n\n${res.markdown}\n\n---\n\nPlease review and analyze the document content above.`;
    void copyText(prompt, true);
  };

  const handleDownloadOne = (res: MarkdownConversionResult) => {
    const base = res.fileName.replace(/\.pdf$/i, '') || 'document';
    downloadText(res.markdown, `${base}.md`, 'text/markdown;charset=utf-8');
  };

  const handleDownloadAll = () => {
    results.forEach((r) => handleDownloadOne(r));
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="PDF to Markdown"
        subtitle="Extract structured headings, tables, and lists into token-efficient Markdown for AI prompts"
        icon="FileText"
        meta={
          activeResult
            ? `${activeResult.totalPages}p · ~${activeResult.tokenSavingsPercent}% token savings`
            : 'LOCAL-FIRST'
        }
        actions={
          activeResult ? (
            <>
              <button
                type="button"
                onClick={() => void copyText(activeResult.markdown, false)}
                className="wb-btn-ghost px-3 py-2 text-xs"
              >
                {copiedMd ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMd ? 'Copied' : 'Copy .md'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyAiPrompt(activeResult)}
                className="wb-btn-ghost px-3 py-2 text-xs"
              >
                {copiedPrompt ? (
                  <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
                )}
                <span>{copiedPrompt ? 'Copied Prompt' : 'Copy with AI Prompt'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadOne(activeResult)}
                className="wb-btn-primary px-3.5 py-2 text-xs border-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .md</span>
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
            onFiles={(dropped) => void runConversion(dropped, options)}
            label="Drop PDF files here, click to browse, or paste (Ctrl+V)"
            hint="Supports single or multiple multi-page PDFs · Processed 100% in browser"
          />
          {error && (
            <div className="mt-3 border border-[var(--danger)] bg-[var(--danger)]/10 px-3 py-2 font-mono text-xs text-[var(--danger)]">
              {error}
            </div>
          )}
        </WorkbenchSection>

        <WorkbenchSection
          title="Extraction & AI Optimization"
          right={
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--muted-fg)]" />
              {files.length > 0 && (
                <button
                  type="button"
                  disabled={isConverting}
                  onClick={() => void runConversion(files, options)}
                  className="wb-btn text-xs py-1 px-2.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isConverting ? 'animate-spin' : ''}`} />
                  <span>Apply & Re-convert</span>
                </button>
              )}
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono text-xs">
            {(
              [
                ['detectHeadings', 'Detect Headings (#, ##, ###)'],
                ['detectTables', 'Detect Tables (| col |)'],
                ['detectLists', 'Detect Bullet & Number Lists'],
                ['includePageDividers', 'Include Page Dividers'],
                ['stripHeadersFooters', 'Strip Header/Footer Numbers'],
                ['cleanHyphenation', 'Clean Hyphenated Breaks'],
                ['wrapForAi', 'Wrap in <document> AI Tags'],
              ] as [keyof MarkdownConversionOptions, string][]
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 cursor-pointer select-none hover:border-[var(--border-strong)]"
              >
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={() => toggleOption(key)}
                  className="accent-[var(--primary)]"
                />
                <span className="truncate text-[var(--fg)]">{label}</span>
              </label>
            ))}
          </div>
        </WorkbenchSection>

        {isConverting && (
          <WorkbenchSection>
            <div className="py-8 text-center space-y-2">
              <RefreshCw className="w-6 h-6 mx-auto animate-spin text-[var(--primary)]" />
              <p className="font-mono text-xs font-semibold text-[var(--fg)]">
                Extracting PDF {progress.fileIndex}/{files.length} · Page {progress.current} of{' '}
                {progress.total || '...'}
              </p>
            </div>
          </WorkbenchSection>
        )}

        {activeResult && !isConverting && (
          <>
            {results.length > 1 && (
              <WorkbenchSection
                title="Converted Documents"
                right={
                  <button type="button" onClick={handleDownloadAll} className="wb-btn text-xs py-1 px-2.5">
                    <Download className="w-3.5 h-3.5" />
                    <span>Download All ({results.length})</span>
                  </button>
                }
              >
                <div className="flex flex-wrap gap-2">
                  {results.map((r, idx) => (
                    <button
                      key={`${r.fileName}-${idx}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`px-3 py-1.5 font-mono text-xs border cursor-pointer flex items-center gap-1.5 ${
                        activeIndex === idx
                          ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)] font-semibold'
                          : 'bg-[var(--bg)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)]'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        {r.fileName} ({r.totalPages}p)
                      </span>
                    </button>
                  ))}
                </div>
              </WorkbenchSection>
            )}

            <WorkbenchSection>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Pages / Source Size
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums mt-1">
                    {activeResult.totalPages} pages · {formatBytes(activeResult.fileSize)}
                  </div>
                </div>
                <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Words / Characters
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums mt-1">
                    {activeResult.wordCount.toLocaleString()} w · {activeResult.charCount.toLocaleString()} c
                  </div>
                </div>
                <div className="border border-[var(--border)] bg-[var(--bg)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Est. Markdown Tokens
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums mt-1">
                    ~{activeResult.estMarkdownTokens.toLocaleString()} tokens
                  </div>
                </div>
                <div className="border border-[var(--success)]/40 bg-[var(--success)]/10 p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--success)]">
                    Est. AI Token Savings
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--success)] tabular-nums mt-1">
                    ~{activeResult.tokenSavingsPercent}% vs raw PDF
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="w-64">
                  <Segmented
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: 'raw', label: 'Raw Markdown' },
                      { value: 'preview', label: 'Rendered Preview' },
                    ]}
                  />
                </div>
                <div className="flex items-center gap-2 font-mono text-xs text-[var(--muted-fg)]">
                  {viewMode === 'raw' ? (
                    <>
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Editable Markdown output</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>GFM rendered preview</span>
                    </>
                  )}
                </div>
              </div>

              {viewMode === 'raw' ? (
                <textarea
                  value={activeResult.markdown}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setResults((prev) =>
                      prev.map((item, idx) => {
                        if (idx !== activeIndex) return item;
                        const charCount = nextVal.length;
                        const estMarkdownTokens = Math.ceil(charCount / 3.8);
                        const tokenSavingsPercent = Math.max(
                          0,
                          Math.min(
                            95,
                            Math.round((1 - estMarkdownTokens / item.estOriginalPdfTokens) * 100)
                          )
                        );
                        return {
                          ...item,
                          markdown: nextVal,
                          charCount,
                          wordCount: nextVal.trim().split(/\s+/).filter(Boolean).length,
                          estMarkdownTokens,
                          tokenSavingsPercent,
                        };
                      })
                    );
                  }}
                  className="wb-textarea min-h-[460px] text-xs"
                  placeholder="Converted Markdown will appear here..."
                />
              ) : (
                <div className="prose prose-invert max-w-none border border-[var(--border)] bg-[var(--bg)] p-5 min-h-[460px] max-h-[680px] overflow-y-auto scrollbar-thin">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeResult.markdown}</ReactMarkdown>
                </div>
              )}
            </WorkbenchSection>
          </>
        )}
      </div>
    </WorkbenchFrame>
  );
}
