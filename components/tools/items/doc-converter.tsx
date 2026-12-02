'use client';

import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  FileUp,
  RotateCcw,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadBlob, downloadText } from '@/lib/download';
import { convertDocument, type DocFormat } from '@/lib/engines/text';
import {
  PANDOC_FORMATS,
  runPandocConvert,
  type PandocFormatId,
} from '@/lib/engines/pandoc/client';

const FORMAT_OPTIONS: { value: DocFormat; label: string; ext: string; mime: string }[] = [
  { value: 'markdown', label: 'Markdown', ext: 'md', mime: 'text/markdown;charset=utf-8' },
  { value: 'html', label: 'HTML', ext: 'html', mime: 'text/html;charset=utf-8' },
  { value: 'text', label: 'Plain Text', ext: 'txt', mime: 'text/plain;charset=utf-8' },
  { value: 'csv', label: 'CSV', ext: 'csv', mime: 'text/csv;charset=utf-8' },
  { value: 'json', label: 'JSON', ext: 'json', mime: 'application/json;charset=utf-8' },
];

const SAMPLES: Record<DocFormat, string> = {
  markdown: `# Release Notes v2.4

Local-first document conversion with **GFM tables**, lists, and code blocks.

| Tool | Format | Status |
| --- | --- | --- |
| Document Converter | MD / HTML / CSV / JSON | Ready |
| Word Counter | Thai + English | Ready |
| Text Share | Compressed Hash | Ready |

- Zero server uploads
- Instant live conversion`,
  html: `<article>
  <h1>Quarterly Summary</h1>
  <p>Converted cleanly from <strong>HTML</strong> to <em>Markdown</em> or plain text.</p>
  <table>
    <thead>
      <tr><th>Metric</th><th>Q1</th><th>Q2</th></tr>
    </thead>
    <tbody>
      <tr><td>Active Tools</td><td>42</td><td>56</td></tr>
      <tr><td>Latency</td><td>12ms</td><td>8ms</td></tr>
    </tbody>
  </table>
</article>`,
  text: `UtilityHub Document Pipeline

Line one of plain text content.
Line two with structured notes and clean paragraphs.`,
  csv: `id,name,category,units
1,Inter,Sans,16px
2,JetBrains Mono,Monospace,14px
3,Noto Sans Thai,Thai Sans,16px`,
  json: `[
  { "id": 1, "name": "Inter", "category": "Sans", "units": "16px" },
  { "id": 2, "name": "JetBrains Mono", "category": "Monospace", "units": "14px" },
  { "id": 3, "name": "Noto Sans Thai", "category": "Thai Sans", "units": "16px" }
]`,
};

function detectFormatFromFilename(filename: string): DocFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.txt')) return 'text';
  return null;
}

export default function DocConverterTool() {
  const [engineMode, setEngineMode] = useState<'instant' | 'pandoc'>('instant');
  const [fromFormat, setFromFormat] = useState<DocFormat>('markdown');
  const [toFormat, setToFormat] = useState<DocFormat>('html');
  const [input, setInput] = useState<string>(SAMPLES.markdown);
  const [viewMode, setViewMode] = useState<'code' | 'preview'>('code');
  const [copied, setCopied] = useState(false);

  // Pandoc WASM state
  const [pandocFrom, setPandocFrom] = useState<PandocFormatId>('markdown');
  const [pandocTo, setPandocTo] = useState<PandocFormatId>('docx');
  const [pandocFile, setPandocFile] = useState<File | null>(null);
  const [pandocBusy, setPandocBusy] = useState(false);
  const [pandocProgress, setPandocProgress] = useState('');
  const [pandocResultText, setPandocResultText] = useState('');
  const [pandocResultBlob, setPandocResultBlob] = useState<{ blob: Blob; filename: string } | null>(null);
  const [pandocError, setPandocError] = useState('');

  const consumeText = useCarryStore((s) => s.consumeText);
  const consumeFile = useCarryStore((s) => s.consumeFile);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const carriedText = consumeText();
      if (carriedText) {
        setInput(carriedText);
        const trimmed = carriedText.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          setFromFormat('json');
          setToFormat('csv');
        } else if (trimmed.startsWith('<')) {
          setFromFormat('html');
          setToFormat('markdown');
        }
        return;
      }
      const carriedFile = consumeFile();
      if (carriedFile) {
        carriedFile.text().then((content) => {
          if (!active) return;
          setInput(content);
          const detected = detectFormatFromFilename(carriedFile.name);
          if (detected) {
            setFromFormat(detected);
            setToFormat(detected === 'html' ? 'markdown' : detected === 'csv' ? 'json' : 'html');
          }
        });
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const conversion = useMemo(() => {
    try {
      const output = convertDocument(input, fromFormat, toFormat);
      return { output, error: '' };
    } catch (err) {
      return {
        output: '',
        error: err instanceof Error ? err.message : 'Conversion failed for current input.',
      };
    }
  }, [input, fromFormat, toFormat]);

  const targetMeta = FORMAT_OPTIONS.find((f) => f.value === toFormat) || FORMAT_OPTIONS[0];

  const handleSwap = () => {
    const nextFrom = toFormat;
    const nextTo = fromFormat;
    if (conversion.output && !conversion.error) {
      setInput(conversion.output);
    }
    setFromFormat(nextFrom);
    setToFormat(nextTo);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setInput(text);
    const detected = detectFormatFromFilename(file.name);
    if (detected) {
      setFromFormat(detected);
    }
    e.target.value = '';
  };

  const handleCopy = async () => {
    if (!conversion.output) return;
    await navigator.clipboard.writeText(conversion.output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    if (!conversion.output) return;
    const content =
      toFormat === 'html' && !conversion.output.includes('<!DOCTYPE')
        ? `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <title>Converted Document</title>\n</head>\n<body>\n${conversion.output}\n</body>\n</html>`
        : conversion.output;
    downloadText(content, `converted.${targetMeta.ext}`, targetMeta.mime);
  };

  const loadSample = (fmt: DocFormat) => {
    setFromFormat(fmt);
    setInput(SAMPLES[fmt]);
    if (fmt === toFormat) {
      setToFormat(fmt === 'markdown' ? 'html' : fmt === 'csv' ? 'markdown' : 'markdown');
    }
  };

  const htmlPreviewDoc = useMemo(() => {
    if (toFormat !== 'html') return '';
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: system-ui, -apple-system, sans-serif; padding: 16px; margin: 0; line-height: 1.6; color: #18181b; background: #ffffff; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; }
  th, td { border: 1px solid #d4d4d8; padding: 6px 10px; text-align: left; font-size: 13px; }
  th { background: #f4f4f5; font-weight: 600; }
  pre, code { font-family: ui-monospace, monospace; background: #f4f4f5; padding: 2px 4px; font-size: 12px; }
  pre { padding: 10px; overflow-x: auto; }
  h1, h2, h3 { margin-top: 1em; margin-bottom: 0.4em; }
</style>
</head>
<body>${conversion.output}</body>
</html>`;
  }, [toFormat, conversion.output]);

  const handlePandocConvert = async () => {
    setPandocBusy(true);
    setPandocError('');
    setPandocResultText('');
    setPandocResultBlob(null);
    setPandocProgress('Initialising Pandoc WASM engine...');
    try {
      const res = await runPandocConvert({
        from: pandocFrom,
        to: pandocTo,
        textInput: pandocFile ? undefined : input,
        fileInput: pandocFile || undefined,
        onProgress: (pct, mb) => {
          setPandocProgress(
            pct !== null ? `Downloading Pandoc WASM: ${pct}% (${mb} MB)` : `Downloading Pandoc WASM: ${mb} MB`
          );
        },
      });
      if (res.blob) {
        setPandocResultBlob({ blob: res.blob, filename: res.filename });
      } else if (typeof res.text === 'string') {
        setPandocResultText(res.text);
      }
      setPandocProgress('');
    } catch (err) {
      setPandocError(err instanceof Error ? err.message : 'Pandoc conversion failed');
      setPandocProgress('');
    } finally {
      setPandocBusy(false);
    }
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Document Converter"
        subtitle="Instant MD/HTML/CSV/JSON + full Pandoc WASM for Word (.docx), LaTeX & EPUB"
        icon="FileType2"
        meta={
          engineMode === 'pandoc'
            ? `PANDOC WASM · ${pandocFrom.toUpperCase()} -> ${pandocTo.toUpperCase()}`
            : `${fromFormat.toUpperCase()} -> ${toFormat.toUpperCase()}`
        }
        actions={
          <>
            <label className="wb-btn-ghost cursor-pointer">
              <FileUp className="w-3.5 h-3.5" />
              <span>Import</span>
              <input
                type="file"
                accept=".md,.markdown,.html,.htm,.txt,.csv,.json"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>
            <button
              type="button"
              className="wb-btn-ghost"
              onClick={handleSwap}
              title="Swap source and target formats"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap</span>
            </button>
            <button
              type="button"
              className="wb-btn-ghost"
              onClick={() => setInput('')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </>
        }
      />

      {/* Engine Switcher */}
      <div className="border-b border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-auto sm:min-w-[360px]">
          <Segmented
            value={engineMode}
            onChange={setEngineMode}
            options={[
              { value: 'instant', label: 'Instant (MD/HTML/CSV/JSON)' },
              { value: 'pandoc', label: 'Pandoc WASM (DOCX/LaTeX/EPUB)' },
            ]}
          />
        </div>
        <span className="font-mono text-[11px] text-[var(--muted-fg)]">
          {engineMode === 'pandoc'
            ? 'Runs full Pandoc 3 WASM in-browser (fetches runtime once on first convert)'
            : 'Zero-latency local conversion'}
        </span>
      </div>

      {engineMode === 'pandoc' ? (
        <div className="p-4 md:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-mono text-[11px] uppercase text-[var(--muted-fg)] mb-1.5">
                Source Format
              </label>
              <select
                className="wb-select font-mono text-xs"
                value={pandocFrom}
                onChange={(e) => setPandocFrom(e.target.value as PandocFormatId)}
              >
                {PANDOC_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[var(--muted-fg)] mb-1.5">
                Target Format
              </label>
              <select
                className="wb-select font-mono text-xs"
                value={pandocTo}
                onChange={(e) => setPandocTo(e.target.value as PandocFormatId)}
              >
                {PANDOC_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="wb-btn text-xs cursor-pointer">
              <FileUp className="w-3.5 h-3.5" />
              <span>{pandocFile ? pandocFile.name : 'Upload DOCX / EPUB / TEX / MD file'}</span>
              <input
                type="file"
                accept=".docx,.epub,.tex,.md,.html,.rst,.org,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setPandocFile(f);
                  if (f) {
                    const lower = f.name.toLowerCase();
                    if (lower.endsWith('.docx')) setPandocFrom('docx');
                    else if (lower.endsWith('.epub')) setPandocFrom('epub');
                    else if (lower.endsWith('.tex')) setPandocFrom('latex');
                    else if (lower.endsWith('.rst')) setPandocFrom('rst');
                    else if (lower.endsWith('.org')) setPandocFrom('org');
                    else if (lower.endsWith('.html') || lower.endsWith('.htm')) setPandocFrom('html');
                    else if (lower.endsWith('.md')) setPandocFrom('markdown');
                  }
                  e.target.value = '';
                }}
              />
            </label>
            {pandocFile && (
              <button type="button" className="wb-btn-ghost text-xs" onClick={() => setPandocFile(null)}>
                Clear file (use text input)
              </button>
            )}
            <button
              type="button"
              className="wb-btn-primary text-xs ml-auto"
              disabled={pandocBusy || (!pandocFile && !input.trim())}
              onClick={() => void handlePandocConvert()}
            >
              {pandocBusy ? pandocProgress || 'Converting...' : `Convert with Pandoc (${pandocFrom} -> ${pandocTo})`}
            </button>
          </div>

          {!pandocFile && (
            <textarea
              className="wb-textarea min-h-[200px] font-mono text-xs"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste source document content here, or upload a binary file (.docx / .epub) above..."
            />
          )}

          {pandocError && (
            <div className="border border-[var(--danger)] bg-[var(--danger)]/10 p-3 font-mono text-xs text-[var(--danger)]">
              {pandocError}
            </div>
          )}

          {pandocResultBlob && (
            <div className="border border-[var(--success)]/40 bg-[var(--success)]/10 p-4 flex items-center justify-between gap-3">
              <span className="font-mono text-xs text-[var(--success)]">
                Ready: {pandocResultBlob.filename} ({(pandocResultBlob.blob.size / 1024).toFixed(1)} KB)
              </span>
              <button
                type="button"
                className="wb-btn-primary text-xs"
                onClick={() => downloadBlob(pandocResultBlob.blob, pandocResultBlob.filename)}
              >
                <Download className="w-3.5 h-3.5" /> Download {pandocResultBlob.filename}
              </button>
            </div>
          )}

          {pandocResultText && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase text-[var(--muted-fg)]">Pandoc Output</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="wb-btn text-xs"
                    onClick={() => void navigator.clipboard.writeText(pandocResultText)}
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </button>
                  <button
                    type="button"
                    className="wb-btn-primary text-xs"
                    onClick={() =>
                      downloadText(
                        pandocResultText,
                        `converted.${PANDOC_FORMATS.find((f) => f.id === pandocTo)?.ext || 'txt'}`
                      )
                    }
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                </div>
              </div>
              <textarea readOnly className="wb-textarea min-h-[240px] font-mono text-xs" value={pandocResultText} />
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Format selectors bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 border-b-2 border-[var(--border-strong)] bg-[var(--card)]">
        <div className="p-3 md:p-4 border-b lg:border-b-0 lg:border-r border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
              Source Format
            </span>
            <button
              type="button"
              className="font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--primary)] cursor-pointer"
              onClick={() => loadSample(fromFormat)}
            >
              Load {fromFormat.toUpperCase()} Sample
            </button>
          </div>
          <Segmented
            value={fromFormat}
            onChange={setFromFormat}
            columns={5}
            options={FORMAT_OPTIONS.map((f) => ({ value: f.value, label: f.label }))}
          />
        </div>

        <div className="p-3 md:p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
              Target Format
            </span>
            <span className="font-mono text-[11px] text-[var(--muted-fg)]">
              .{targetMeta.ext}
            </span>
          </div>
          <Segmented
            value={toFormat}
            onChange={setToFormat}
            columns={5}
            options={FORMAT_OPTIONS.map((f) => ({ value: f.value, label: f.label }))}
          />
        </div>
      </div>

      {/* Main Split Editor & Output */}
      <div className="grid grid-cols-1 lg:grid-cols-2">
        <WorkbenchSection
          title="Input"
          right={
            <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
              {input.length.toLocaleString()} chars
            </span>
          }
          className="border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)]"
        >
          <textarea
            className="wb-textarea font-mono text-xs scrollbar-thin"
            style={{ minHeight: '420px' }}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Paste ${fromFormat.toUpperCase()} content here...`}
            spellCheck={false}
          />
        </WorkbenchSection>

        <WorkbenchSection
          title="Output"
          right={
            <div className="flex items-center gap-2">
              <div className="w-40">
                <Segmented
                  value={viewMode}
                  onChange={setViewMode}
                  columns={2}
                  options={[
                    { value: 'code', label: 'Raw' },
                    { value: 'preview', label: 'Preview' },
                  ]}
                />
              </div>
              <button
                type="button"
                className="wb-btn py-1.5 px-2.5 text-xs"
                onClick={handleCopy}
                disabled={!conversion.output}
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                className="wb-btn-primary py-1.5 px-2.5 text-xs"
                onClick={handleDownload}
                disabled={!conversion.output}
              >
                <Download className="w-3.5 h-3.5" />
                <span>.{targetMeta.ext}</span>
              </button>
            </div>
          }
        >
          {conversion.error ? (
            <div className="border border-[var(--danger)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--danger)]">
              {conversion.error}
            </div>
          ) : viewMode === 'code' ? (
            <textarea
              className="wb-textarea font-mono text-xs scrollbar-thin"
              style={{ minHeight: '420px' }}
              value={conversion.output}
              readOnly
              placeholder="Converted output will appear here..."
            />
          ) : toFormat === 'html' ? (
            <iframe
              title="HTML Preview"
              sandbox=""
              srcDoc={htmlPreviewDoc}
              className="w-full border border-[var(--border)] bg-white"
              style={{ height: '420px' }}
            />
          ) : toFormat === 'markdown' ? (
            <div
              className="border border-[var(--border)] bg-[var(--bg)] p-4 overflow-auto scrollbar-thin prose prose-sm max-w-none
                [--tw-prose-body:var(--fg)] [--tw-prose-headings:var(--fg)] [--tw-prose-bold:var(--fg)]
                [--tw-prose-links:var(--primary)] [--tw-prose-code:var(--fg)] [--tw-prose-th-borders:var(--border-strong)]
                [--tw-prose-td-borders:var(--border)] [--tw-prose-quotes:var(--muted-fg)]"
              style={{ height: '420px' }}
            >
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{conversion.output}</ReactMarkdown>
            </div>
          ) : (
            <pre
              className="border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--fg)] whitespace-pre-wrap overflow-auto scrollbar-thin"
              style={{ height: '420px' }}
            >
              {conversion.output || 'Nothing to preview.'}
            </pre>
          )}
        </WorkbenchSection>
      </div>
      </>
      )}
    </WorkbenchFrame>
  );
}
