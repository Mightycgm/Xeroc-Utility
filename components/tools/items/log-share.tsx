'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import { Highlight, Prism, themes } from 'prism-react-renderer';
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  Send,
  Settings,
  Terminal,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadText } from '@/lib/download';
import { JSONBIN_API_URL, LOG_LANGUAGES, type LogLanguage } from '@/lib/engines/dev';
import { decodePayloadFromHash, encodePayloadToHash } from '@/lib/hash-share';
import { checkKvHealth, createKvPaste, fetchKvPaste } from '@/lib/cf-kv-client';

type ShareMode = 'instant' | 'cloud';
type ViewTab = 'share' | 'view';

function ensurePrismLanguages() {
  if (!Prism.languages.log) {
    Prism.languages.log = {
      string: {
        pattern: /"(?:[^"\\\r\n]|\\.)*"|'(?![st] | \w)(?:[^'\\\r\n]|\\.)*'/,
        greedy: true,
      },
      level: [
        {
          pattern: /\b(?:ALERT|CRIT|CRITICAL|EMERG|EMERGENCY|ERR|ERROR|FAILURE|FATAL|SEVERE)\b/,
          alias: ['error', 'important'],
        },
        {
          pattern: /\b(?:WARN|WARNING|WRN)\b/,
          alias: ['warning', 'important'],
        },
        {
          pattern: /\b(?:DISPLAY|INF|INFO|NOTICE|STATUS|OK|SUCCESS)\b/,
          alias: ['info', 'keyword'],
        },
        {
          pattern: /\b(?:DBG|DEBUG|FINE|TRACE|VERBOSE)\b/,
          alias: ['debug', 'comment'],
        },
      ],
      url: /\b(?:https?|ftp|file):\/\/[^\s|,;'"]+/,
      'ip-address': {
        pattern: /\b(?:\d{1,3}(?:\.\d{1,3}){3})\b/,
        alias: 'constant',
      },
      date: {
        pattern: /\b\d{4}[-/]\d{2}[-/]\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/,
        alias: 'number',
      },
      time: {
        pattern: /\b\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?\b/,
        alias: 'number',
      },
      boolean: /\b(?:false|null|true)\b/i,
      number: /\b\d+(?:\.\d+)?\b/,
      punctuation: /[\[\].,:]/,
    };
  }

  if (!Prism.languages.bash) {
    Prism.languages.bash = {
      comment: { pattern: /(^|[^"{\\$])#.*/, lookbehind: true },
      string: [
        { pattern: /"(?:\\[\s\S]|[^"\\])*"/, greedy: true },
        { pattern: /'(?:\\[\s\S]|[^'\\])*'/, greedy: true },
      ],
      variable: /\$[a-zA-Z_]\w*|\$\{[^}]+\}/,
      keyword:
        /\b(?:if|then|else|elif|fi|for|while|in|do|done|case|esac|function|export|local|return|exit|set|unset|echo|printf|cd|pwd|ls|grep|rg|sed|awk|curl|git|npm|pnpm|yarn|npx|node|python|docker|kubectl|systemctl)\b/,
      operator: /&&|\|\||[|&;<>]=?/,
      number: /\b\d+\b/,
      punctuation: /[(){}[\]]/,
    };
  }
}

ensurePrismLanguages();

function inferLanguageFromFilename(name: string): LogLanguage {
  const lower = name.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.sh') || lower.endsWith('.bash') || lower.endsWith('.zsh')) return 'bash';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  return 'log';
}

export default function LogShareTool() {
  const [tab, setTab] = useState<ViewTab>('share');
  const [mode, setMode] = useState<ShareMode>('instant');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<LogLanguage>('log');
  const [code, setCode] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [kvAvailable, setKvAvailable] = useState(false);

  // Retrieval state
  const [retrieveInput, setRetrieveInput] = useState('');
  const [retrieving, setRetrieving] = useState(false);
  const [retrieved, setRetrieved] = useState<{
    title: string;
    content: string;
    language: string;
    createdAt?: string;
    source: 'hash' | 'jsonbin';
  } | null>(null);

  const consumeText = useCarryStore((s) => s.consumeText);

  const getApiKey = () =>
    typeof window !== 'undefined' ? localStorage.getItem('jsonbin_api_key') || '' : '';

  const retrieveById = async (rawId: string, preferKv = false) => {
    const isKvQuery = preferKv || rawId.includes('?kv=');
    const clean = rawId.includes('?kv=')
      ? rawId.split('?kv=')[1]?.split('#')[0]?.trim() || ''
      : rawId.includes('?id=')
      ? rawId.split('?id=')[1]?.split('#')[0]?.trim() || ''
      : rawId.trim();
    if (!clean) return;

    setRetrieving(true);
    setError('');
    try {
      if (isKvQuery || /^[a-z0-9]{8}$/i.test(clean)) {
        const kvRec = await fetchKvPaste(clean);
        if (kvRec) {
          setRetrieved({
            title: kvRec.title || 'Shared Log',
            content: kvRec.content,
            language: kvRec.lang || 'log',
            createdAt: kvRec.createdAt,
            source: 'jsonbin',
          });
          return;
        }
        if (isKvQuery) {
          setError('Log paste not found, expired, or already burned after reading.');
          return;
        }
      }
      const res = await axios.get(`${JSONBIN_API_URL}/${clean}/latest`);
      const rec = res.data?.record as {
        title?: string;
        code?: string;
        content?: string;
        language?: string;
        lang?: string;
        createdAt?: string;
      };
      setRetrieved({
        title: rec.title || 'Shared Log',
        content: rec.content ?? rec.code ?? '',
        language: rec.language || rec.lang || 'log',
        createdAt: rec.createdAt,
        source: 'jsonbin',
      });
    } catch {
      setError('Could not retrieve JSONBin log. The link may be invalid, private, or deleted.');
    } finally {
      setRetrieving(false);
    }
  };

  useEffect(() => {
    const carried = consumeText();
    if (carried) {
      setCode(carried);
    }

    void checkKvHealth().then((h) => setKvAvailable(h.kvAvailable));

    const loadInitial = async () => {
      const hash = window.location.hash;
      if (hash && (hash.startsWith('#z=') || hash.startsWith('#b='))) {
        const decoded = await decodePayloadFromHash(hash);
        if (decoded) {
          setTab('view');
          setRetrieved({
            title: decoded.title || 'Shared Log',
            content: decoded.content,
            language: decoded.lang || 'log',
            createdAt: decoded.createdAt,
            source: 'hash',
          });
          return;
        }
      }

      const params = new URLSearchParams(window.location.search);
      const kvId = params.get('kv');
      if (kvId) {
        setTab('view');
        setMode('cloud');
        setRetrieveInput(kvId);
        await retrieveById(kvId, true);
        return;
      }
      const id = params.get('id');
      if (id) {
        setTab('view');
        setMode('cloud');
        setRetrieveInput(id);
        await retrieveById(id, false);
      }
    };

    void loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flashCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((c) => (c === key ? '' : c)), 1500);
  };

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    setCode(text);
    if (!title) setTitle(file.name);
    setLanguage(inferLanguageFromFilename(file.name));
  };

  const handleCreateLink = async () => {
    if (!code.trim()) {
      setError('Please enter some code or log output first.');
      return;
    }
    setLoading(true);
    setError('');
    setShareUrl('');

    try {
      if (mode === 'instant') {
        const hashFragment = await encodePayloadToHash({
          title: title.trim() || 'Log Share',
          content: code,
          lang: language,
          createdAt: new Date().toISOString(),
        });
        const fullUrl = `${window.location.origin}${window.location.pathname}#${hashFragment}`;
        window.history.replaceState(null, '', `#${hashFragment}`);
        setShareUrl(fullUrl);
      } else if (kvAvailable) {
        const created = await createKvPaste({
          title: title.trim() || 'Log Share',
          content: code,
          lang: language,
          ttl: 86400,
        });
        setShareUrl(`${window.location.origin}${window.location.pathname}?kv=${created.id}`);
      } else {
        const apiKey = getApiKey();
        if (!apiKey) {
          setError('Cloudflare KV (SHARE_KV) is not bound and no JSONBin API key is set. Switch to Instant Link or bind SHARE_KV.');
          setLoading(false);
          return;
        }
        const payload = {
          title: title.trim() || 'Log Share',
          code,
          content: code,
          language,
          createdAt: new Date().toISOString(),
        };
        const res = await axios.post(JSONBIN_API_URL, payload, {
          headers: {
            'X-Master-Key': apiKey,
            'X-Bin-Name': (title.trim() || 'log-share').slice(0, 128),
            'Content-Type': 'application/json',
            'X-Bin-Private': 'false',
          },
        });
        const binId = res.data.metadata.id as string;
        setShareUrl(`${window.location.origin}${window.location.pathname}?id=${binId}`);
      }
    } catch {
      setError('Failed to create share link. Verify your API key or payload size.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadInput = async () => {
    const raw = retrieveInput.trim();
    if (!raw) return;
    setError('');

    const hashIdx = raw.indexOf('#');
    if (hashIdx !== -1) {
      const frag = raw.slice(hashIdx);
      if (frag.startsWith('#z=') || frag.startsWith('#b=')) {
        const decoded = await decodePayloadFromHash(frag);
        if (decoded) {
          setRetrieved({
            title: decoded.title || 'Shared Log',
            content: decoded.content,
            language: decoded.lang || 'log',
            createdAt: decoded.createdAt,
            source: 'hash',
          });
          return;
        }
      }
    }
    await retrieveById(raw);
  };

  const prismLanguage = (lang: string) => {
    if (lang === 'html') return 'markup';
    return lang;
  };

  const renderHighlighted = (source: string, lang: string, maxHeightClass: string) => (
    <Highlight
      prism={Prism}
      theme={themes.vsDark}
      code={source}
      language={prismLanguage(lang) as Parameters<typeof Highlight>[0]['language']}
    >
      {({ style, tokens, getLineProps, getTokenProps }) => (
        <pre
          className={`font-mono text-xs overflow-auto ${maxHeightClass} scrollbar-thin p-4 border border-[var(--border)]`}
          style={{ ...style, margin: 0 }}
        >
          {tokens.map((line, i) => (
            <div key={i} {...getLineProps({ line })}>
              <span className="select-none text-[var(--muted-fg)] mr-4 inline-block w-8 text-right tabular-nums opacity-60">
                {i + 1}
              </span>
              {line.map((token, j) => (
                <span key={j} {...getTokenProps({ token })} />
              ))}
            </div>
          ))}
        </pre>
      )}
    </Highlight>
  );

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Log & Code Share"
        subtitle="Syntax-highlighted logs and code snippets via instant compressed #hash links or Cloudflare KV cloud"
        icon="Terminal"
        meta={
          mode === 'instant'
            ? 'Instant Link (No API Key)'
            : kvAvailable
            ? 'Cloudflare KV'
            : 'Cloud Paste'
        }
        actions={
          <div className="w-[220px]">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'share', label: 'Create Share' },
                { value: 'view', label: 'View / Load' },
              ]}
              columns={2}
            />
          </div>
        }
      />

      {tab === 'share' && (
        <div className="divide-y divide-[var(--border)]">
          {/* Mode + Metadata */}
          <WorkbenchSection
            title="Sharing Mode & Metadata"
            right={
              mode === 'cloud' && !kvAvailable ? (
                <Link
                  href="/settings"
                  className="inline-flex items-center gap-1 font-mono text-xs text-[var(--primary)] hover:underline"
                >
                  <Settings className="w-3.5 h-3.5" />
                  JSONBin Key Settings
                </Link>
              ) : null
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Delivery Mode
                </label>
                <Segmented
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'instant', label: 'Instant Link (No API Key)' },
                    { value: 'cloud', label: kvAvailable ? 'Cloud (Cloudflare KV)' : 'Cloud (KV / JSONBin)' },
                  ]}
                  columns={2}
                />
              </div>

              <div className="md:col-span-4">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Title (Optional)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="build-error.log or api-handler.ts"
                  className="wb-input text-xs"
                />
              </div>

              <div className="md:col-span-3">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Syntax Highlight
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LogLanguage)}
                  className="wb-select font-mono text-xs"
                >
                  {LOG_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </WorkbenchSection>

          {/* Code Input + Dropzone */}
          <WorkbenchSection
            title="Code / Log Content"
            right={
              <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                {code ? `${code.split('\n').length} lines` : 'Empty'}
              </span>
            }
          >
            <div className="space-y-3">
              <textarea
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                placeholder="Paste stack trace, server log, or source code here..."
                className="wb-textarea font-mono text-xs min-h-[280px]"
              />
              <DropZone
                accept=".log,.txt,.ts,.tsx,.js,.jsx,.json,.py,.sh,.sql,.css,.html"
                onFiles={handleFiles}
                label="Drop a log or source file here to load & auto-detect language"
                className="p-4"
              />
            </div>
          </WorkbenchSection>

          {/* Live Highlighted Preview */}
          {code.trim() && (
            <WorkbenchSection
              title={`Syntax Preview (${language})`}
              right={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => flashCopy('preview', code)}
                    className="wb-btn px-2.5 py-1 text-xs"
                  >
                    {copiedKey === 'preview' ? (
                      <Check className="w-3 h-3 text-[var(--success)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Copy Code
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadText(code, `${title.trim() || 'snippet'}.${language}`)
                    }
                    className="wb-btn px-2.5 py-1 text-xs"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </button>
                </div>
              }
            >
              {renderHighlighted(code, language, 'max-h-72')}
            </WorkbenchSection>
          )}

          {/* Share Action */}
          <WorkbenchSection>
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleCreateLink}
                disabled={loading}
                className="wb-btn-primary w-full py-3"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : mode === 'instant' ? (
                  <Link2 className="w-4 h-4" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
                {loading
                  ? 'Generating Share Link...'
                  : mode === 'instant'
                    ? 'Generate Instant Compressed Link'
                    : kvAvailable
                    ? 'Upload to Cloudflare KV & Create Link'
                    : 'Upload to Cloud & Create Link'}
              </button>

              {error && (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 flex items-center gap-2 font-mono text-xs text-[var(--danger)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {shareUrl && (
                <div className="border border-[var(--success)] bg-[var(--bg)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[var(--success)] flex items-center gap-1.5">
                      <Check className="w-4 h-4" />
                      Shareable Link Ready ({mode === 'instant' ? 'Compressed #hash' : 'JSONBin Cloud'})
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                      {shareUrl.length} chars
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={shareUrl}
                      readOnly
                      className="wb-input font-mono text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => flashCopy('url', shareUrl)}
                      className="wb-btn-primary px-4"
                    >
                      {copiedKey === 'url' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === 'url' ? 'Copied' : 'Copy Link'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </WorkbenchSection>
        </div>
      )}

      {tab === 'view' && (
        <div className="divide-y divide-[var(--border)]">
          <WorkbenchSection title="Load Shared Log or Link">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={retrieveInput}
                onChange={(e) => setRetrieveInput(e.target.value)}
                placeholder="Paste #z= / #b= share URL or JSONBin ID / ?id=..."
                className="wb-input font-mono text-xs flex-1"
              />
              <button
                type="button"
                onClick={handleLoadInput}
                disabled={retrieving}
                className="wb-btn-primary px-5"
              >
                {retrieving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {retrieving ? 'Loading...' : 'Load Log'}
              </button>
            </div>
            {error && (
              <div className="mt-3 border border-[var(--danger)] bg-[var(--bg)] p-3 flex items-center gap-2 font-mono text-xs text-[var(--danger)]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </WorkbenchSection>

          {retrieved ? (
            <WorkbenchSection
              title={retrieved.title}
              right={
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[11px] px-2 py-0.5 border border-[var(--border)] bg-[var(--bg)] text-[var(--muted-fg)]">
                    {retrieved.language}
                  </span>
                  <span className="font-mono text-[11px] px-2 py-0.5 border border-[var(--border)] bg-[var(--bg)] text-[var(--muted-fg)]">
                    {retrieved.source === 'hash' ? 'Instant Link' : 'JSONBin Cloud'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCode(retrieved.content);
                      setTitle(retrieved.title);
                      if (
                        LOG_LANGUAGES.includes(retrieved.language as LogLanguage)
                      ) {
                        setLanguage(retrieved.language as LogLanguage);
                      }
                      setTab('share');
                    }}
                    className="wb-btn px-2.5 py-1 text-xs"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Fork to Editor
                  </button>
                  <button
                    type="button"
                    onClick={() => flashCopy('retrieved', retrieved.content)}
                    className="wb-btn px-2.5 py-1 text-xs"
                  >
                    {copiedKey === 'retrieved' ? (
                      <Check className="w-3 h-3 text-[var(--success)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Copy Code
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadText(
                        retrieved.content,
                        `${retrieved.title || 'log'}.${retrieved.language || 'txt'}`
                      )
                    }
                    className="wb-btn-primary px-2.5 py-1 text-xs"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </button>
                </div>
              }
            >
              {retrieved.createdAt && (
                <p className="font-mono text-[11px] text-[var(--muted-fg)] mb-2">
                  Created: {new Date(retrieved.createdAt).toLocaleString()}
                </p>
              )}
              {renderHighlighted(retrieved.content, retrieved.language, 'max-h-[65vh]')}
            </WorkbenchSection>
          ) : (
            <WorkbenchSection>
              <div className="p-8 text-center space-y-2 border border-[var(--border)] bg-[var(--bg)]">
                <Terminal className="w-6 h-6 mx-auto text-[var(--muted-fg)]" />
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Open a URL containing `#z=`, `#b=`, or `?id=`, or paste a link above to view syntax-highlighted logs.
                </p>
              </div>
            </WorkbenchSection>
          )}
        </div>
      )}
    </WorkbenchFrame>
  );
}
