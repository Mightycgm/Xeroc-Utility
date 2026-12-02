'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bold,
  Check,
  Code,
  Copy,
  Download,
  FileUp,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  ListChecks,
  Quote,
  RotateCcw,
  Table,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadText } from '@/lib/download';
import { analyzeText, markdownToHtml } from '@/lib/engines/text';

const DRAFT_KEY = 'uh-text-editor-draft';

const DEFAULT_MD = `# Scratchpad & Markdown Writer

Write distraction-free notes with **GitHub Flavored Markdown** and automatic local draft persistence.

## Quick Features

- [x] Real-time split, write, or preview modes
- [x] Auto-saved to browser storage
- [x] Thai & English word counting via Intl.Segmenter
- [ ] Export directly to \`.md\` or standalone \`.html\`

| Shortcut | Syntax |
| --- | --- |
| Bold | \`**text**\` |
| Italic | \`*text*\` |
| Code | \`\\\`inline\\\`\` |

> Everything stays completely in your browser.
`;

type EditorMode = 'split' | 'write' | 'preview';

export default function TextEditorTool() {
  const [content, setContent] = useState<string>(DEFAULT_MD);
  const [mode, setMode] = useState<EditorMode>('split');
  const [saveState, setSaveState] = useState<'idle' | 'saved'>('idle');
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hydratedRef = useRef(false);

  const consumeText = useCarryStore((s) => s.consumeText);
  const consumeFile = useCarryStore((s) => s.consumeFile);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const carried = consumeText();
      if (carried) {
        setContent(carried);
        hydratedRef.current = true;
        return;
      }
      const carriedFile = consumeFile();
      if (carriedFile) {
        carriedFile.text().then((txt) => {
          if (!active) return;
          setContent(txt);
          hydratedRef.current = true;
        });
        return;
      }
      try {
        const saved = localStorage.getItem(DRAFT_KEY);
        if (saved !== null) {
          setContent(saved);
        }
      } catch {
        // ignore storage errors
      }
      hydratedRef.current = true;
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, content);
        setSaveState('saved');
      } catch {
        // ignore quota errors
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [content]);

  const stats = useMemo(() => analyzeText(content), [content]);

  const insertSnippet = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next = content.slice(0, start) + before + selected + after + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const txt = await file.text();
    setContent(txt);
    e.target.value = '';
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleExportMd = () => {
    downloadText(content, 'document.md', 'text/markdown;charset=utf-8');
  };

  const handleExportHtml = () => {
    const bodyHtml = markdownToHtml(content);
    const fullDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Markdown Export</title>
  <style>
    body { max-width: 780px; margin: 40px auto; padding: 0 20px; font-family: system-ui, -apple-system, sans-serif; line-height: 1.65; color: #18181b; }
    pre { background: #f4f4f5; padding: 14px; overflow-x: auto; }
    code { font-family: ui-monospace, monospace; background: #f4f4f5; padding: 2px 5px; }
    pre code { padding: 0; background: none; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; }
    th, td { border: 1px solid #d4d4d8; padding: 8px 12px; text-align: left; }
    th { background: #f4f4f5; }
    blockquote { border-left: 3px solid #e11d2e; margin: 16px 0; padding-left: 14px; color: #52525b; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
    downloadText(fullDoc, 'document.html', 'text/html;charset=utf-8');
  };

  const handleClear = () => {
    setContent('');
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {}
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Text Editor"
        subtitle="Distraction-free GFM Markdown writer with local auto-draft"
        icon="PenLine"
        meta={`${stats.words} words | ${stats.characters} chars | ${stats.readingTimeMinutes} min read`}
        actions={
          <>
            <label className="wb-btn-ghost cursor-pointer">
              <FileUp className="w-3.5 h-3.5" />
              <span>Open</span>
              <input
                type="file"
                accept=".md,.markdown,.txt"
                className="hidden"
                onChange={handleImport}
              />
            </label>
            <button type="button" className="wb-btn-ghost" onClick={handleCopy}>
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button type="button" className="wb-btn-ghost" onClick={handleExportMd}>
              <Download className="w-3.5 h-3.5" />
              <span>.md</span>
            </button>
            <button type="button" className="wb-btn-ghost" onClick={handleExportHtml}>
              <Download className="w-3.5 h-3.5" />
              <span>.html</span>
            </button>
          </>
        }
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Heading 1"
            onClick={() => insertSnippet('# ', '', 'Heading')}
            disabled={mode === 'preview'}
          >
            <Heading1 className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Heading 2"
            onClick={() => insertSnippet('## ', '', 'Section')}
            disabled={mode === 'preview'}
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Bold"
            onClick={() => insertSnippet('**', '**', 'bold')}
            disabled={mode === 'preview'}
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Italic"
            onClick={() => insertSnippet('*', '*', 'italic')}
            disabled={mode === 'preview'}
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Inline Code"
            onClick={() => insertSnippet('`', '`', 'code')}
            disabled={mode === 'preview'}
          >
            <Code className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Link"
            onClick={() => insertSnippet('[', '](https://example.com)', 'link text')}
            disabled={mode === 'preview'}
          >
            <Link2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Bullet List"
            onClick={() => insertSnippet('- ', '', 'list item')}
            disabled={mode === 'preview'}
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Task List"
            onClick={() => insertSnippet('- [ ] ', '', 'task')}
            disabled={mode === 'preview'}
          >
            <ListChecks className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Blockquote"
            onClick={() => insertSnippet('> ', '', 'quote')}
            disabled={mode === 'preview'}
          >
            <Quote className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="wb-btn-ghost p-1.5"
            title="Table"
            onClick={() =>
              insertSnippet('\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n')
            }
            disabled={mode === 'preview'}
          >
            <Table className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] text-[var(--muted-fg)]">
            {saveState === 'saved' ? 'Auto-saved locally' : 'Ready'}
          </span>
          <button
            type="button"
            className="wb-btn-ghost py-1 px-2 text-xs"
            onClick={handleClear}
            title="Clear draft"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
          <div className="w-56">
            <Segmented
              value={mode}
              onChange={setMode}
              columns={3}
              options={[
                { value: 'split', label: 'Split' },
                { value: 'write', label: 'Write' },
                { value: 'preview', label: 'Preview' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Editor & Preview Panes */}
      <div
        className={`grid ${
          mode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(mode === 'split' || mode === 'write') && (
          <div
            className={`p-4 ${
              mode === 'split' ? 'border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)]' : ''
            }`}
          >
            <textarea
              ref={textareaRef}
              className="wb-textarea font-mono text-sm leading-relaxed scrollbar-thin"
              style={{ minHeight: '540px' }}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Start writing Markdown..."
            />
          </div>
        )}

        {(mode === 'split' || mode === 'preview') && (
          <div
            className="p-5 md:p-6 bg-[var(--bg)] overflow-auto scrollbar-thin prose prose-sm md:prose-base max-w-none
              [--tw-prose-body:var(--fg)] [--tw-prose-headings:var(--fg)] [--tw-prose-bold:var(--fg)]
              [--tw-prose-links:var(--primary)] [--tw-prose-code:var(--fg)] [--tw-prose-pre-bg:var(--card)]
              [--tw-prose-pre-code:var(--fg)] [--tw-prose-th-borders:var(--border-strong)]
              [--tw-prose-td-borders:var(--border)] [--tw-prose-quotes:var(--muted-fg)]
              [--tw-prose-quote-borders:var(--primary)] [--tw-prose-hr:var(--border)]"
            style={{ minHeight: '540px', maxHeight: '680px' }}
          >
            {content.trim() ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
            ) : (
              <p className="font-mono text-xs text-[var(--muted-fg)]">
                Nothing to preview yet.
              </p>
            )}
          </div>
        )}
      </div>
    </WorkbenchFrame>
  );
}
