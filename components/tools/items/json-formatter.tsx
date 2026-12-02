'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownAZ,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  FolderTree,
  Minimize2,
  Trash2,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadText, formatBytes } from '@/lib/download';
import {
  buildTree,
  collectJsonStats,
  flattenTree,
  formatJson,
  INDENT_OPTIONS,
  parseJson,
  type IndentId,
} from '@/lib/engines/dev';

const SAMPLE_JSON = `{
  "service": "utilityhub-api",
  "version": "2.4.0",
  "healthy": true,
  "limits": {
    "ratePerMinute": 120,
    "maxPayloadBytes": 1048576
  },
  "endpoints": [
    { "method": "GET", "path": "/v1/status", "auth": false },
    { "method": "POST", "path": "/v1/share", "auth": true }
  ],
  "deprecatedAt": null
}`;

type ViewTab = 'formatted' | 'tree' | 'paths';

export default function JsonFormatterTool() {
  const [input, setInput] = useState(SAMPLE_JSON);
  const [indent, setIndent] = useState<IndentId>('2');
  const [sortKeys, setSortKeys] = useState(false);
  const [viewTab, setViewTab] = useState<ViewTab>('formatted');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [copiedFlag, setCopiedFlag] = useState('');
  const [pathFilter, setPathFilter] = useState('');

  const consumeText = useCarryStore((s) => s.consumeText);

  useEffect(() => {
    const carried = consumeText();
    if (carried) {
      setInput(carried);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parsed = useMemo(() => {
    if (!input.trim()) return null;
    return parseJson(input);
  }, [input]);

  const formattedOutput = useMemo(() => {
    if (!parsed || !parsed.ok) return '';
    return formatJson(parsed.value, indent, sortKeys);
  }, [parsed, indent, sortKeys]);

  const stats = useMemo(() => {
    if (!parsed || !parsed.ok) return null;
    return collectJsonStats(parsed.value);
  }, [parsed]);

  const treeRows = useMemo(() => {
    if (!parsed || !parsed.ok) return [];
    const root = buildTree(parsed.value);
    return flattenTree(root, collapsed);
  }, [parsed, collapsed]);

  const filteredPaths = useMemo(() => {
    if (!stats) return [];
    const q = pathFilter.trim().toLowerCase();
    if (!q) return stats.paths;
    return stats.paths.filter(
      (p) => p.path.toLowerCase().includes(q) || p.preview.toLowerCase().includes(q)
    );
  }, [stats, pathFilter]);

  const flashCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedFlag(id);
    setTimeout(() => setCopiedFlag((c) => (c === id ? '' : c)), 1500);
  };

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    setInput(text);
  };

  const applyFormatToInput = (nextIndent: IndentId, nextSort: boolean) => {
    setIndent(nextIndent);
    setSortKeys(nextSort);
    if (parsed && parsed.ok) {
      setInput(formatJson(parsed.value, nextIndent, nextSort));
    }
  };

  const toggleNode = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const collapseAll = () => {
    if (!parsed || !parsed.ok) return;
    const root = buildTree(parsed.value);
    const paths = new Set<string>();
    const walk = (n: ReturnType<typeof buildTree>) => {
      if (n.children && n.path !== 'root') paths.add(n.path);
      n.children?.forEach(walk);
    };
    walk(root);
    setCollapsed(paths);
  };

  const expandAll = () => {
    setCollapsed(new Set());
  };

  const inputBytes = new Blob([input]).size;
  const outputBytes = new Blob([formattedOutput]).size;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="JSON Formatter & Inspector"
        subtitle="Format, minify, sort keys, inspect JSONPath stats & interactive tree with line/column error pointer"
        icon="Braces"
        meta={
          parsed?.ok
            ? `Valid JSON | ${formatBytes(inputBytes)}`
            : parsed
              ? `Syntax Error L${parsed.error.line}:C${parsed.error.column}`
              : 'Empty'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => applyFormatToInput(indent, !sortKeys)}
              className={`wb-btn-ghost px-3 ${sortKeys ? 'text-[var(--primary)]' : ''}`}
              title="Toggle recursive alphabetical key sorting"
            >
              <ArrowDownAZ className="w-3.5 h-3.5" />
              Sort Keys: {sortKeys ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              disabled={!formattedOutput}
              onClick={() => flashCopy('out', formattedOutput)}
              className="wb-btn-ghost px-3"
            >
              {copiedFlag === 'out' ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedFlag === 'out' ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              disabled={!formattedOutput}
              onClick={() =>
                downloadText(formattedOutput, 'formatted.json', 'application/json;charset=utf-8')
              }
              className="wb-btn-primary px-4"
            >
              <Download className="w-3.5 h-3.5" />
              Download .json
            </button>
          </>
        }
      />

      {/* Toolbar */}
      <div className="p-3.5 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-[340px] max-w-full">
            <Segmented
              value={indent}
              onChange={(val) => setIndent(val)}
              options={INDENT_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
              columns={4}
            />
          </div>
          <button
            type="button"
            disabled={!parsed?.ok}
            onClick={() => applyFormatToInput(indent === 'minify' ? '2' : indent, sortKeys)}
            className="wb-btn py-1.5 text-xs"
          >
            <FileJson className="w-3.5 h-3.5" />
            Apply to Input
          </button>
          <button
            type="button"
            disabled={!parsed?.ok}
            onClick={() => applyFormatToInput('minify', sortKeys)}
            className="wb-btn py-1.5 text-xs"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            Minify Input
          </button>
          <button
            type="button"
            onClick={() => setInput('')}
            className="wb-btn-ghost py-1.5 text-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>

        <div className="w-[290px] max-w-full">
          <Segmented
            value={viewTab}
            onChange={setViewTab}
            options={[
              { value: 'formatted', label: 'Formatted' },
              { value: 'tree', label: 'Tree View' },
              { value: 'paths', label: 'JSONPath' },
            ]}
            columns={3}
          />
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Input + DropZone */}
        <div className="lg:col-span-6 p-4 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)] space-y-3 min-w-0">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
              Input JSON
            </span>
            <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
              {input.split('\n').length} lines | {formatBytes(inputBytes)}
            </span>
          </div>

          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            placeholder='{"key": "value"}'
            className="wb-textarea font-mono text-xs min-h-[380px]"
          />

          <DropZone
            accept=".json,application/json,text/plain"
            onFiles={handleFiles}
            label="Drop .json file here, click to browse, or paste"
            hint="Also receives carried text/files from other tools automatically"
            className="p-4"
          />
        </div>

        {/* Right: Output / Tree / JSONPath / Error Pointer */}
        <div className="lg:col-span-6 p-4 space-y-3 min-w-0 bg-[var(--bg)]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
              {viewTab === 'formatted'
                ? 'Formatted Output'
                : viewTab === 'tree'
                  ? 'Interactive Tree'
                  : 'JSONPath Explorer'}
            </span>
            {stats && (
              <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                {stats.totalKeys} keys ({stats.uniqueKeys} unique) | depth {stats.maxDepth} |{' '}
                {formatBytes(outputBytes)}
              </span>
            )}
          </div>

          {/* Exact line/column parse error pointer */}
          {parsed && !parsed.ok && (
            <div className="border-2 border-[var(--danger)] bg-[var(--card)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[var(--danger)] font-mono text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>JSON Parse Error</span>
                </div>
                <span className="font-mono text-xs px-2 py-0.5 border border-[var(--danger)] text-[var(--danger)] tabular-nums">
                  Line {parsed.error.line}, Column {parsed.error.column}
                </span>
              </div>

              <p className="font-mono text-xs text-[var(--fg)]">{parsed.error.message}</p>

              <div className="border border-[var(--border)] bg-[var(--bg)] p-3 overflow-x-auto font-mono text-xs">
                <div className="text-[var(--muted-fg)] whitespace-pre">
                  <span className="select-none mr-3 opacity-60">
                    {String(parsed.error.line).padStart(3)} |
                  </span>
                  <span className="text-[var(--fg)]">
                    {parsed.error.lineText || '(empty line)'}
                  </span>
                </div>
                <div className="text-[var(--danger)] font-bold whitespace-pre">
                  <span className="select-none mr-3 opacity-0">000 |</span>
                  {' '.repeat(parsed.error.caretOffset)}^
                </div>
              </div>
            </div>
          )}

          {!parsed && (
            <div className="border border-[var(--border)] bg-[var(--card)] p-8 text-center font-mono text-xs text-[var(--muted-fg)]">
              Paste JSON or drop a .json file to validate, format, and inspect.
            </div>
          )}

          {parsed?.ok && viewTab === 'formatted' && (
            <pre className="border border-[var(--border)] bg-[var(--card)] p-3.5 font-mono text-xs text-[var(--fg)] overflow-auto max-h-[500px] min-h-[380px] scrollbar-thin whitespace-pre">
              {formattedOutput}
            </pre>
          )}

          {parsed?.ok && viewTab === 'tree' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--muted-fg)]">
                  <FolderTree className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Click nodes to collapse/expand, or click copy icon for JSONPath
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={expandAll} className="wb-btn px-2 py-1 text-[11px]">
                    Expand All
                  </button>
                  <button
                    type="button"
                    onClick={collapseAll}
                    className="wb-btn px-2 py-1 text-[11px]"
                  >
                    Collapse All
                  </button>
                </div>
              </div>

              <div className="border border-[var(--border)] bg-[var(--card)] p-2 overflow-auto max-h-[470px] min-h-[350px] scrollbar-thin font-mono text-xs">
                {treeRows.map(({ node, depth, collapsed: isCollapsed, display }) => {
                  const hasChildren = node.children !== null;
                  const bracket =
                    node.kind === 'array'
                      ? `[${node.entryCount}]`
                      : node.kind === 'object'
                        ? `{${node.entryCount}}`
                        : '';
                  const valueColor =
                    node.kind === 'string'
                      ? 'text-emerald-400'
                      : node.kind === 'number'
                        ? 'text-sky-400'
                        : node.kind === 'boolean'
                          ? 'text-amber-400'
                          : 'text-[var(--muted-fg)]';

                  return (
                    <div
                      key={node.path}
                      style={{ paddingLeft: `${depth * 16 + 6}px` }}
                      className="group flex items-center justify-between py-0.5 pr-2 hover:bg-[var(--muted)]"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={() => toggleNode(node.path)}
                            className="text-[var(--muted-fg)] hover:text-[var(--fg)] cursor-pointer shrink-0"
                            aria-label={isCollapsed ? 'Expand node' : 'Collapse node'}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="w-3.5 shrink-0" />
                        )}

                        {node.key !== null && (
                          <span className="text-[var(--fg)] font-semibold shrink-0">
                            {node.key}:
                          </span>
                        )}
                        {node.key === null && (
                          <span className="text-[var(--muted-fg)] font-semibold shrink-0">$</span>
                        )}

                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={() => toggleNode(node.path)}
                            className="text-[var(--muted-fg)] hover:text-[var(--fg)] cursor-pointer"
                          >
                            {bracket}
                          </button>
                        ) : (
                          <span className={`${valueColor} truncate`}>{display}</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => flashCopy(node.path, node.jsonPath)}
                        title={`Copy JSONPath: ${node.jsonPath}`}
                        className="opacity-0 group-hover:opacity-100 text-[10px] text-[var(--muted-fg)] hover:text-[var(--fg)] px-1.5 py-0.5 border border-[var(--border)] bg-[var(--bg)] shrink-0 cursor-pointer"
                      >
                        {copiedFlag === node.path ? 'Copied' : node.jsonPath}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {parsed?.ok && viewTab === 'paths' && stats && (
            <div className="space-y-3">
              {/* Stats Grid */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[
                  ['Keys', stats.totalKeys],
                  ['Unique', stats.uniqueKeys],
                  ['Depth', stats.maxDepth],
                  ['Objects', stats.objects],
                  ['Arrays', stats.arrays],
                  ['Values', stats.primitives],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="border border-[var(--border)] bg-[var(--card)] p-2 text-center"
                  >
                    <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums">
                      {val}
                    </div>
                    <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                      {label}
                    </div>
                  </div>
                ))}
              </div>

              <input
                type="text"
                value={pathFilter}
                onChange={(e) => setPathFilter(e.target.value)}
                placeholder="Filter JSONPaths or values (e.g. $.endpoints, auth)..."
                className="wb-input font-mono text-xs"
              />

              <div className="border border-[var(--border)] bg-[var(--card)] divide-y divide-[var(--border)] overflow-auto max-h-[370px] scrollbar-thin">
                {filteredPaths.map((entry) => (
                  <div
                    key={entry.path}
                    className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-[var(--muted)]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-[var(--fg)] truncate">
                        {entry.path}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--muted-fg)] truncate">
                        <span className="text-[var(--primary)] mr-2">{entry.type}</span>
                        {entry.preview}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => flashCopy(`jp-${entry.path}`, entry.path)}
                      className="wb-btn px-2 py-1 text-[11px] shrink-0"
                    >
                      {copiedFlag === `jp-${entry.path}` ? (
                        <Check className="w-3 h-3 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Path
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </WorkbenchFrame>
  );
}
