'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import * as yaml from 'js-yaml';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { format as formatSql, type SqlLanguage } from 'sql-formatter';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  Database,
  Download,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadText, formatBytes } from '@/lib/download';

type WorkbenchTab = 'convert' | 'sql';
type DataFormat = 'json' | 'csv' | 'yaml' | 'xml';
type IndentMode = '2' | '4' | 'minify';
type SqlDialect = Extract<SqlLanguage, 'sql' | 'postgresql' | 'mysql' | 'sqlite' | 'transactsql'>;
type KeywordCase = 'upper' | 'lower' | 'preserve';

const FORMAT_META: Record<
  DataFormat,
  { label: string; ext: string; mime: string }
> = {
  json: { label: 'JSON', ext: 'json', mime: 'application/json;charset=utf-8' },
  csv: { label: 'CSV', ext: 'csv', mime: 'text/csv;charset=utf-8' },
  yaml: { label: 'YAML', ext: 'yaml', mime: 'text/yaml;charset=utf-8' },
  xml: { label: 'XML', ext: 'xml', mime: 'application/xml;charset=utf-8' },
};

const SAMPLE_BY_FORMAT: Record<DataFormat, string> = {
  json: `[
  {
    "id": 101,
    "service": "auth-edge",
    "region": "ap-southeast-1",
    "active": true,
    "latencyMs": 14.2
  },
  {
    "id": 102,
    "service": "media-worker",
    "region": "eu-west-1",
    "active": true,
    "latencyMs": 28.7
  },
  {
    "id": 103,
    "service": "legacy-sync",
    "region": "us-east-1",
    "active": false,
    "latencyMs": 91.5
  }
]`,
  csv: `id,service,region,active,latencyMs
101,auth-edge,ap-southeast-1,true,14.2
102,media-worker,eu-west-1,true,28.7
103,legacy-sync,us-east-1,false,91.5`,
  yaml: `- id: 101
  service: auth-edge
  region: ap-southeast-1
  active: true
  latencyMs: 14.2
- id: 102
  service: media-worker
  region: eu-west-1
  active: true
  latencyMs: 28.7`,
  xml: `<?xml version="1.0" encoding="UTF-8"?>
<root>
  <item>
    <id>101</id>
    <service>auth-edge</service>
    <region>ap-southeast-1</region>
    <active>true</active>
  </item>
  <item>
    <id>102</id>
    <service>media-worker</service>
    <region>eu-west-1</region>
    <active>true</active>
  </item>
</root>`,
};

const SAMPLE_SQL = `select u.id, u.email, count(o.id) as order_count, sum(o.total_cents) / 100.0 as total_spent from users u left join orders o on o.user_id = u.id and o.status in ('paid', 'shipped') where u.created_at >= '2026-01-01' and u.deleted_at is null group by u.id, u.email having count(o.id) > 0 order by total_spent desc limit 25;`;

const SQL_DIALECTS: { value: SqlDialect; label: string }[] = [
  { value: 'sql', label: 'Standard SQL' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'transactsql', label: 'T-SQL' },
];

function flattenRecord(obj: unknown, prefix = ''): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (obj === null || obj === undefined) {
    if (prefix) out[prefix] = null;
    return out;
  }
  if (typeof obj !== 'object') {
    out[prefix || 'value'] = obj as string | number | boolean;
    return out;
  }
  if (Array.isArray(obj)) {
    out[prefix || 'value'] = JSON.stringify(obj);
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenRecord(v, key));
    } else if (Array.isArray(v)) {
      out[key] = JSON.stringify(v);
    } else {
      out[key] = (v as string | number | boolean | null) ?? null;
    }
  }
  return out;
}

function detectFormat(text: string): DataFormat | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) return 'xml';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // fall through
    }
  }
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length >= 2) {
    const firstCommas = (lines[0]!.match(/,/g) || []).length;
    const secondCommas = (lines[1]!.match(/,/g) || []).length;
    if (firstCommas > 0 && firstCommas === secondCommas && !trimmed.includes(': ')) {
      return 'csv';
    }
  }
  if (/^[\w"-]+\s*:|^-\s+\w+\s*:/m.test(trimmed)) return 'yaml';
  return null;
}

function parseData(raw: string, format: DataFormat, csvDelimiter: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  switch (format) {
    case 'json':
      return JSON.parse(trimmed);
    case 'yaml':
      return yaml.load(trimmed);
    case 'csv': {
      const res = Papa.parse<Record<string, unknown>>(trimmed, {
        header: true,
        skipEmptyLines: true,
        dynamicTyping: true,
        delimiter: csvDelimiter === 'auto' ? '' : csvDelimiter,
      });
      if (res.errors.length > 0 && res.data.length === 0) {
        throw new Error(res.errors[0]?.message || 'CSV parse error');
      }
      return res.data;
    }
    case 'xml': {
      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        parseTagValue: true,
        trimValues: true,
      });
      return parser.parse(trimmed);
    }
  }
}

function serializeData(
  data: unknown,
  format: DataFormat,
  indentMode: IndentMode,
  csvDelimiter: string,
  xmlRoot: string
): string {
  const spaces = indentMode === '4' ? 4 : indentMode === '2' ? 2 : 0;

  switch (format) {
    case 'json':
      return spaces === 0 ? JSON.stringify(data) : JSON.stringify(data, null, spaces);
    case 'yaml':
      return yaml.dump(data, {
        indent: spaces === 0 ? 2 : spaces,
        lineWidth: 100,
        noRefs: true,
      });
    case 'csv': {
      let rows: unknown[];
      if (Array.isArray(data)) {
        rows = data;
      } else if (data && typeof data === 'object') {
        // Unwrap common XML single-root wrapper like { root: { item: [...] } }
        const values = Object.values(data as Record<string, unknown>);
        if (values.length === 1 && Array.isArray(values[0])) {
          rows = values[0];
        } else if (
          values.length === 1 &&
          values[0] &&
          typeof values[0] === 'object' &&
          !Array.isArray(values[0])
        ) {
          const innerValues = Object.values(values[0] as Record<string, unknown>);
          if (innerValues.length === 1 && Array.isArray(innerValues[0])) {
            rows = innerValues[0];
          } else {
            rows = [data];
          }
        } else {
          rows = [data];
        }
      } else {
        rows = [{ value: data }];
      }
      const flat = rows.map((r) => flattenRecord(r));
      return Papa.unparse(flat, {
        delimiter: csvDelimiter === 'auto' ? ',' : csvDelimiter,
      });
    }
    case 'xml': {
      const builder = new XMLBuilder({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        format: indentMode !== 'minify',
        indentBy: spaces === 4 ? '    ' : '  ',
        suppressEmptyNode: false,
      });
      const rootTag = xmlRoot.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'root';
      let payload: unknown = data;
      if (Array.isArray(data)) {
        payload = { [rootTag]: { item: data } };
      } else if (data && typeof data === 'object') {
        const keys = Object.keys(data as Record<string, unknown>);
        if (keys.length !== 1) {
          payload = { [rootTag]: data };
        }
      } else {
        payload = { [rootTag]: data };
      }
      return `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build(payload)}`;
    }
  }
}

export default function DataConverterTool() {
  const [tab, setTab] = useState<WorkbenchTab>('convert');

  // Data converter state
  const [sourceFormat, setSourceFormat] = useState<DataFormat>('json');
  const [targetFormat, setTargetFormat] = useState<DataFormat>('yaml');
  const [input, setInput] = useState(SAMPLE_BY_FORMAT.json);
  const [indentMode, setIndentMode] = useState<IndentMode>('2');
  const [csvDelimiter, setCsvDelimiter] = useState<string>('auto');
  const [xmlRoot, setXmlRoot] = useState<string>('root');

  // SQL formatter state
  const [sqlInput, setSqlInput] = useState(SAMPLE_SQL);
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>('postgresql');
  const [sqlKeywordCase, setSqlKeywordCase] = useState<KeywordCase>('upper');
  const [sqlTabWidth, setSqlTabWidth] = useState<'2' | '4'>('2');

  const [copiedId, setCopiedId] = useState('');
  const consumeText = useCarryStore((s) => s.consumeText);

  useEffect(() => {
    const carried = consumeText();
    if (carried) {
      const detected = detectFormat(carried);
      if (detected) {
        setSourceFormat(detected);
        if (detected === targetFormat) {
          setTargetFormat(detected === 'json' ? 'yaml' : 'json');
        }
      }
      setInput(carried);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const conversion = useMemo(() => {
    if (!input.trim()) {
      return { ok: true as const, output: '' };
    }
    try {
      const parsed = parseData(input, sourceFormat, csvDelimiter);
      const output = serializeData(parsed, targetFormat, indentMode, csvDelimiter, xmlRoot);
      return { ok: true as const, output };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [input, sourceFormat, targetFormat, indentMode, csvDelimiter, xmlRoot]);

  const sqlResult = useMemo(() => {
    if (!sqlInput.trim()) {
      return { ok: true as const, output: '' };
    }
    try {
      const formatted = formatSql(sqlInput, {
        language: sqlDialect,
        tabWidth: Number(sqlTabWidth),
        keywordCase: sqlKeywordCase,
      });
      return { ok: true as const, output: formatted };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [sqlInput, sqlDialect, sqlKeywordCase, sqlTabWidth]);

  const flashCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? '' : cur)), 1500);
  };

  const handleSwap = () => {
    const prevSource = sourceFormat;
    const prevTarget = targetFormat;
    setSourceFormat(prevTarget);
    setTargetFormat(prevSource);
    if (conversion.ok && conversion.output) {
      setInput(conversion.output);
    }
  };

  const handleAutoDetect = () => {
    const detected = detectFormat(input);
    if (detected) {
      setSourceFormat(detected);
      if (detected === targetFormat) {
        setTargetFormat(detected === 'json' ? 'yaml' : 'json');
      }
    }
  };

  const handleDataFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'json') setSourceFormat('json');
    else if (ext === 'csv' || ext === 'tsv') setSourceFormat('csv');
    else if (ext === 'yaml' || ext === 'yml') setSourceFormat('yaml');
    else if (ext === 'xml') setSourceFormat('xml');
    else {
      const detected = detectFormat(text);
      if (detected) setSourceFormat(detected);
    }
    setInput(text);
  };

  const activeOutput = tab === 'convert'
    ? conversion.ok ? conversion.output : ''
    : sqlResult.ok ? sqlResult.output : '';

  const activeDownloadMeta =
    tab === 'convert'
      ? {
          filename: `converted.${FORMAT_META[targetFormat].ext}`,
          mime: FORMAT_META[targetFormat].mime,
          label: `Download .${FORMAT_META[targetFormat].ext}`,
        }
      : {
          filename: `formatted-${sqlDialect}.sql`,
          mime: 'application/sql;charset=utf-8',
          label: 'Download .sql',
        };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Data Converter & SQL Formatter"
        subtitle="Convert JSON, CSV, YAML & XML locally in your browser, or format SQL across 5 dialects"
        icon="RefreshCw"
        meta={
          tab === 'convert'
            ? `${FORMAT_META[sourceFormat].label} -> ${FORMAT_META[targetFormat].label}`
            : SQL_DIALECTS.find((d) => d.value === sqlDialect)?.label || 'SQL'
        }
        actions={
          <>
            <button
              type="button"
              disabled={!activeOutput}
              onClick={() => flashCopy('out', activeOutput)}
              className="wb-btn-ghost px-3"
            >
              {copiedId === 'out' ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'out' ? 'Copied' : 'Copy Output'}
            </button>
            <button
              type="button"
              disabled={!activeOutput}
              onClick={() =>
                downloadText(activeOutput, activeDownloadMeta.filename, activeDownloadMeta.mime)
              }
              className="wb-btn-primary px-4"
            >
              <Download className="w-3.5 h-3.5" />
              {activeDownloadMeta.label}
            </button>
          </>
        }
      />

      {/* Top Mode Switch */}
      <div className="p-3.5 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] flex flex-wrap items-center justify-between gap-3">
        <div className="w-[340px] max-w-full">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'convert', label: 'JSON / CSV / YAML / XML' },
              { value: 'sql', label: 'SQL Formatter' },
            ]}
            columns={2}
          />
        </div>

        {tab === 'convert' ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleAutoDetect} className="wb-btn py-1.5 text-xs">
              <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
              Auto-Detect
            </button>
            <button type="button" onClick={handleSwap} className="wb-btn py-1.5 text-xs">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Swap
            </button>
            <button
              type="button"
              onClick={() => setInput(SAMPLE_BY_FORMAT[sourceFormat])}
              className="wb-btn-ghost py-1.5 text-xs"
            >
              Load Sample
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
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSqlInput(SAMPLE_SQL)}
              className="wb-btn-ghost py-1.5 text-xs"
            >
              Load Sample SQL
            </button>
            <button
              type="button"
              onClick={() => setSqlInput('')}
              className="wb-btn-ghost py-1.5 text-xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: Multi-Format Data Converter */}
      {tab === 'convert' && (
        <>
          {/* Format & Options Strip */}
          <div className="p-3.5 border-b border-[var(--border)] bg-[var(--card)] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4 space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                Source Format
              </span>
              <Segmented
                value={sourceFormat}
                onChange={setSourceFormat}
                options={[
                  { value: 'json', label: 'JSON' },
                  { value: 'csv', label: 'CSV' },
                  { value: 'yaml', label: 'YAML' },
                  { value: 'xml', label: 'XML' },
                ]}
                columns={4}
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                Target Format
              </span>
              <Segmented
                value={targetFormat}
                onChange={setTargetFormat}
                options={[
                  { value: 'json', label: 'JSON' },
                  { value: 'csv', label: 'CSV' },
                  { value: 'yaml', label: 'YAML' },
                  { value: 'xml', label: 'XML' },
                ]}
                columns={4}
              />
            </div>

            <div className="md:col-span-4 flex flex-wrap gap-2 items-end">
              <div className="flex-1 min-w-[120px] space-y-1.5">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                  Indent
                </span>
                <Segmented
                  value={indentMode}
                  onChange={setIndentMode}
                  options={[
                    { value: '2', label: '2 sp' },
                    { value: '4', label: '4 sp' },
                    { value: 'minify', label: 'Min' },
                  ]}
                  columns={3}
                />
              </div>

              {(sourceFormat === 'csv' || targetFormat === 'csv') && (
                <div className="w-28 space-y-1.5">
                  <label
                    htmlFor="csv-delim"
                    className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block"
                  >
                    Delimiter
                  </label>
                  <select
                    id="csv-delim"
                    value={csvDelimiter}
                    onChange={(e) => setCsvDelimiter(e.target.value)}
                    className="wb-select font-mono text-xs py-1.5"
                  >
                    <option value="auto">Auto (,)</option>
                    <option value=",">Comma (,)</option>
                    <option value=";">Semicolon (;)</option>
                    <option value={'\t'}>Tab (TSV)</option>
                    <option value="|">Pipe (|)</option>
                  </select>
                </div>
              )}

              {targetFormat === 'xml' && (
                <div className="w-28 space-y-1.5">
                  <label
                    htmlFor="xml-root"
                    className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block"
                  >
                    XML Root
                  </label>
                  <input
                    id="xml-root"
                    type="text"
                    value={xmlRoot}
                    onChange={(e) => setXmlRoot(e.target.value)}
                    className="wb-input font-mono text-xs py-1.5"
                    placeholder="root"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Editor Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-6 p-4 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)] space-y-3 min-w-0">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Input ({FORMAT_META[sourceFormat].label})
                </span>
                <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                  {formatBytes(new Blob([input]).size)}
                </span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                spellCheck={false}
                placeholder={`Paste ${FORMAT_META[sourceFormat].label} data here...`}
                className="wb-textarea font-mono text-xs min-h-[360px]"
              />
              <DropZone
                accept=".json,.csv,.tsv,.yaml,.yml,.xml,text/plain,application/json"
                onFiles={handleDataFiles}
                label="Drop .json, .csv, .yaml, or .xml file here"
                hint="Format is detected automatically from file extension or content"
                className="p-4"
              />
            </div>

            <div className="lg:col-span-6 p-4 space-y-3 min-w-0 bg-[var(--bg)]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Output ({FORMAT_META[targetFormat].label})
                </span>
                {conversion.ok && (
                  <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    {formatBytes(new Blob([conversion.output]).size)}
                  </span>
                )}
              </div>

              {!conversion.ok ? (
                <div className="border-2 border-[var(--danger)] bg-[var(--card)] p-4 space-y-2">
                  <div className="flex items-center gap-2 text-[var(--danger)] font-mono text-xs font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Conversion Error ({FORMAT_META[sourceFormat].label} -&gt; {FORMAT_META[targetFormat].label})</span>
                  </div>
                  <p className="font-mono text-xs text-[var(--fg)] whitespace-pre-wrap">
                    {conversion.error}
                  </p>
                </div>
              ) : (
                <pre className="border border-[var(--border)] bg-[var(--card)] p-3.5 font-mono text-xs text-[var(--fg)] overflow-auto min-h-[452px] max-h-[540px] scrollbar-thin whitespace-pre">
                  {conversion.output || 'Converted output will appear here...'}
                </pre>
              )}
            </div>
          </div>
        </>
      )}

      {/* TAB 2: SQL Formatter */}
      {tab === 'sql' && (
        <>
          <div className="p-3.5 border-b border-[var(--border)] bg-[var(--card)] flex flex-wrap items-end gap-3">
            <div className="w-full md:w-[460px] space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] flex items-center gap-1.5">
                <Database className="w-3 h-3 text-[var(--primary)]" />
                SQL Dialect
              </span>
              <Segmented
                value={sqlDialect}
                onChange={setSqlDialect}
                options={SQL_DIALECTS}
                columns={5}
              />
            </div>

            <div className="w-56 space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                Keyword Case
              </span>
              <Segmented
                value={sqlKeywordCase}
                onChange={setSqlKeywordCase}
                options={[
                  { value: 'upper', label: 'UPPER' },
                  { value: 'lower', label: 'lower' },
                  { value: 'preserve', label: 'Keep' },
                ]}
                columns={3}
              />
            </div>

            <div className="w-32 space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                Indent
              </span>
              <Segmented
                value={sqlTabWidth}
                onChange={setSqlTabWidth}
                options={[
                  { value: '2', label: '2 sp' },
                  { value: '4', label: '4 sp' },
                ]}
                columns={2}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-6 p-4 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)] space-y-3 min-w-0">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Raw SQL Query
                </span>
                <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                  {sqlInput.length.toLocaleString()} chars
                </span>
              </div>
              <textarea
                value={sqlInput}
                onChange={(e) => setSqlInput(e.target.value)}
                spellCheck={false}
                placeholder="SELECT * FROM users WHERE active = true;"
                className="wb-textarea font-mono text-xs min-h-[400px]"
              />
            </div>

            <div className="lg:col-span-6 p-4 space-y-3 min-w-0 bg-[var(--bg)]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Formatted SQL ({SQL_DIALECTS.find((d) => d.value === sqlDialect)?.label})
                </span>
                {sqlResult.ok && (
                  <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    {sqlResult.output.split('\n').length} lines
                  </span>
                )}
              </div>

              {!sqlResult.ok ? (
                <div className="border-2 border-[var(--danger)] bg-[var(--card)] p-4 space-y-2">
                  <div className="flex items-center gap-2 text-[var(--danger)] font-mono text-xs font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>SQL Format Error</span>
                  </div>
                  <p className="font-mono text-xs text-[var(--fg)] whitespace-pre-wrap">
                    {sqlResult.error}
                  </p>
                </div>
              ) : (
                <pre className="border border-[var(--border)] bg-[var(--card)] p-3.5 font-mono text-xs text-[var(--fg)] overflow-auto min-h-[400px] max-h-[540px] scrollbar-thin whitespace-pre">
                  {sqlResult.output || 'Formatted SQL will appear here...'}
                </pre>
              )}
            </div>
          </div>
        </>
      )}
    </WorkbenchFrame>
  );
}
