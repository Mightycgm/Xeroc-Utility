'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Info,
  KeyRound,
  Link2,
  RotateCcw,
  Share2,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import { downloadText } from '@/lib/download';
import {
  decodePayloadFromHash,
  encodePayloadToHash,
  type SharedPayload,
} from '@/lib/hash-share';
import { checkKvHealth, createKvPaste, fetchKvPaste } from '@/lib/cf-kv-client';

const JSONBIN_URL = 'https://api.jsonbin.io/v3/b';

type ShareMode = 'instant' | 'cloud';
type CloudSubTab = 'share' | 'retrieve';

export default function TextShareTool() {
  const [mode, setMode] = useState<ShareMode>('instant');

  // Instant Link state
  const [instantTitle, setInstantTitle] = useState('');
  const [instantContent, setInstantContent] = useState('');
  const [instantUrl, setInstantUrl] = useState('');
  const [instantEncoding, setInstantEncoding] = useState(false);
  const [instantError, setInstantError] = useState('');
  const [decodedShare, setDecodedShare] = useState<SharedPayload | null>(null);

  // Cloud (JSONBin) state
  const [cloudTab, setCloudTab] = useState<CloudSubTab>('share');
  const [cloudTitle, setCloudTitle] = useState('');
  const [cloudText, setCloudText] = useState('');
  const [cloudShareUrl, setCloudShareUrl] = useState('');
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiKeySaved, setApiKeySaved] = useState(false);
  const [kvAvailable, setKvAvailable] = useState(false);
  const [kvTtl, setKvTtl] = useState<3600 | 86400 | 604800>(86400);
  const [kvBurn, setKvBurn] = useState(false);

  const [retrieveId, setRetrieveId] = useState('');
  const [retrieved, setRetrieved] = useState<{
    title?: string;
    text: string;
    createdAt?: string;
  } | null>(null);
  const [retrieving, setRetrieving] = useState(false);

  const [copiedKey, setCopiedKey] = useState('');

  const consumeText = useCarryStore((s) => s.consumeText);

  const copyText = async (value: string, key: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1500);
  };

  const retrieveFromJsonBin = async (idToFetch?: string, preferKv = false) => {
    const raw = idToFetch ?? retrieveId;
    const isKvQuery = preferKv || raw.includes('?kv=');
    const id = raw.includes('?kv=')
      ? raw.split('?kv=')[1].split('&')[0]
      : raw.includes('?id=')
      ? raw.split('?id=')[1].split('&')[0]
      : raw.trim();
    if (!id) return;

    setRetrieving(true);
    setCloudError('');
    try {
      if (isKvQuery || /^[a-z0-9]{8}$/i.test(id)) {
        const kvRec = await fetchKvPaste(id);
        if (kvRec) {
          setRetrieved({
            title: kvRec.title || 'Shared Text',
            text: kvRec.content,
            createdAt: kvRec.createdAt,
          });
          return;
        }
        if (isKvQuery) {
          setCloudError('Paste not found, expired, or already burned after reading.');
          return;
        }
      }
      const res = await axios.get(`${JSONBIN_URL}/${id}/latest`);
      setRetrieved(res.data.record);
    } catch {
      setCloudError('Could not retrieve text. The link might be invalid or deleted.');
    } finally {
      setRetrieving(false);
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (typeof window === 'undefined' || !active) return;

      try {
        const key = localStorage.getItem('jsonbin_api_key') || '';
        if (active && key) setApiKeyInput(key);
      } catch {}

      void checkKvHealth().then((h) => {
        if (active) setKvAvailable(h.kvAvailable);
      });

      const hash = window.location.hash;
      if (hash && (hash.startsWith('#z=') || hash.startsWith('#b='))) {
        const payload = await decodePayloadFromHash(hash);
        if (payload && active) {
          setMode('instant');
          setDecodedShare(payload);
          return;
        }
      }

      const params = new URLSearchParams(window.location.search);
      const kvId = params.get('kv');
      if (kvId && active) {
        setMode('cloud');
        setCloudTab('retrieve');
        setRetrieveId(kvId);
        void retrieveFromJsonBin(kvId, true);
        return;
      }
      const id = params.get('id');
      if (id && active) {
        setMode('cloud');
        setCloudTab('retrieve');
        setRetrieveId(id);
        void retrieveFromJsonBin(id, false);
        return;
      }

      const carried = consumeText();
      if (carried && active) {
        setInstantContent(carried);
        setCloudText(carried);
      }
    };

    queueMicrotask(() => {
      void init();
    });

    const onHashChange = async () => {
      const hash = window.location.hash;
      if (hash && (hash.startsWith('#z=') || hash.startsWith('#b='))) {
        const payload = await decodePayloadFromHash(hash);
        if (payload) {
          setMode('instant');
          setDecodedShare(payload);
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      active = false;
      window.removeEventListener('hashchange', onHashChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createInstantLink = async () => {
    if (!instantContent.trim()) {
      setInstantError('Please enter some text to generate a share link.');
      return;
    }
    setInstantEncoding(true);
    setInstantError('');
    try {
      const hash = await encodePayloadToHash({
        title: instantTitle.trim() || undefined,
        content: instantContent,
        createdAt: new Date().toISOString(),
      });
      const url = `${window.location.origin}${window.location.pathname}#${hash}`;
      setInstantUrl(url);
    } catch {
      setInstantError('Failed to compress payload into shareable hash.');
    } finally {
      setInstantEncoding(false);
    }
  };

  const saveLocalApiKey = () => {
    try {
      localStorage.setItem('jsonbin_api_key', apiKeyInput.trim());
      setApiKeySaved(true);
      setTimeout(() => setApiKeySaved(false), 1500);
    } catch {}
  };

  const shareToJsonBin = async () => {
    if (!cloudText.trim()) {
      setCloudError('Please enter some text.');
      return;
    }

    // Prefer built-in Cloudflare KV when bound (zero API key, TTL + burn-after-read)
    if (kvAvailable) {
      setCloudLoading(true);
      setCloudError('');
      try {
        const created = await createKvPaste({
          title: cloudTitle.trim() || 'Untitled',
          content: cloudText,
          lang: 'text',
          ttl: kvTtl,
          burnAfterRead: kvBurn,
        });
        const url = `${window.location.origin}${window.location.pathname}?kv=${created.id}`;
        setCloudShareUrl(url);
      } catch (err) {
        setCloudError(err instanceof Error ? err.message : 'Failed to create Cloudflare KV paste.');
      } finally {
        setCloudLoading(false);
      }
      return;
    }

    const storedKey =
      apiKeyInput.trim() ||
      (typeof window !== 'undefined' ? localStorage.getItem('jsonbin_api_key') || '' : '');
    if (!storedKey) {
      setCloudError(
        'Cloudflare KV (SHARE_KV) is not bound and no JSONBin API key is set. Bind SHARE_KV on Cloudflare or enter a JSONBin key below.'
      );
      return;
    }

    setCloudLoading(true);
    setCloudError('');
    try {
      const payload = {
        title: cloudTitle.trim() || 'Untitled',
        text: cloudText,
        createdAt: new Date().toISOString(),
      };
      const res = await axios.post(JSONBIN_URL, payload, {
        headers: {
          'X-Master-Key': storedKey,
          'X-Bin-Name': cloudTitle.trim() || 'text-share',
          'Content-Type': 'application/json',
          'X-Bin-Private': 'false',
        },
      });
      const binId = res.data.metadata.id;
      const url = `${window.location.origin}${window.location.pathname}?id=${binId}`;
      setCloudShareUrl(url);
    } catch {
      setCloudError('Failed to create JSONBin paste. Check your API key.');
    } finally {
      setCloudLoading(false);
    }
  };

  const resetDecodedView = () => {
    setDecodedShare(null);
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Text Share"
        subtitle="Create self-contained compressed #hash links or Cloudflare KV cloud pastes"
        icon="Share2"
        meta={
          mode === 'instant'
            ? 'Zero-Server Hash'
            : kvAvailable
            ? 'Cloudflare KV'
            : 'Cloud Paste'
        }
      />

      {/* Mode Switcher */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)]">
        <div className="max-w-lg">
          <Segmented
            value={mode}
            onChange={setMode}
            columns={2}
            options={[
              { value: 'instant', label: 'Instant Link (No API Key)' },
              { value: 'cloud', label: kvAvailable ? 'Cloud (Cloudflare KV)' : 'Cloud (KV / JSONBin)' },
            ]}
          />
        </div>
      </div>

      {/* Mode 1: Instant Compressed Link */}
      {mode === 'instant' && (
        <div className="divide-y divide-[var(--border)]">
          {decodedShare && (
            <WorkbenchSection
              title="Opened Shared Note"
              right={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="wb-btn py-1 px-2.5 text-xs"
                    onClick={() => copyText(decodedShare.content, 'decoded-content')}
                  >
                    {copiedKey === 'decoded-content' ? (
                      <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'decoded-content' ? 'Copied' : 'Copy Text'}</span>
                  </button>
                  <button
                    type="button"
                    className="wb-btn py-1 px-2.5 text-xs"
                    onClick={() =>
                      downloadText(
                        decodedShare.content,
                        `${(decodedShare.title || 'shared-note').replace(/[^a-z0-9_-]+/gi, '-')}.txt`
                      )
                    }
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.txt</span>
                  </button>
                  <button
                    type="button"
                    className="wb-btn py-1 px-2.5 text-xs"
                    onClick={() => {
                      setInstantTitle(decodedShare.title || '');
                      setInstantContent(decodedShare.content);
                      resetDecodedView();
                    }}
                  >
                    <span>Edit as New</span>
                  </button>
                  <button
                    type="button"
                    className="wb-btn-ghost py-1 px-2 text-xs"
                    onClick={resetDecodedView}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              }
            >
              <div className="border border-[var(--primary)] bg-[var(--bg)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                  <h2 className="font-mono text-sm font-bold text-[var(--fg)]">
                    {decodedShare.title || 'Untitled Shared Text'}
                  </h2>
                  {decodedShare.createdAt && (
                    <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                      {new Date(decodedShare.createdAt).toLocaleString()}
                    </span>
                  )}
                </div>
                <pre className="font-mono text-xs md:text-sm text-[var(--fg)] whitespace-pre-wrap break-words max-h-[420px] overflow-auto scrollbar-thin">
                  {decodedShare.content}
                </pre>
              </div>
            </WorkbenchSection>
          )}

          <WorkbenchSection title="Create Instant Compressed Link">
            <div className="space-y-4">
              <div>
                <label className="font-mono text-xs text-[var(--muted-fg)] block mb-1.5">
                  Title (optional)
                </label>
                <input
                  type="text"
                  className="wb-input text-sm"
                  value={instantTitle}
                  onChange={(e) => setInstantTitle(e.target.value)}
                  placeholder="My Note or Snippet..."
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-mono text-xs text-[var(--muted-fg)]">
                    Text Content
                  </label>
                  <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    {instantContent.length.toLocaleString()} characters
                  </span>
                </div>
                <textarea
                  className="wb-textarea text-sm scrollbar-thin"
                  style={{ minHeight: '280px' }}
                  value={instantContent}
                  onChange={(e) => setInstantContent(e.target.value)}
                  placeholder="Paste text to compress directly into a shareable URL hash..."
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="wb-btn-primary"
                  onClick={createInstantLink}
                  disabled={instantEncoding}
                >
                  <Link2 className="w-4 h-4" />
                  <span>{instantEncoding ? 'Compressing...' : 'Generate Instant Link'}</span>
                </button>
                {instantContent && (
                  <button
                    type="button"
                    className="wb-btn"
                    onClick={() => {
                      setInstantContent('');
                      setInstantTitle('');
                      setInstantUrl('');
                      setInstantError('');
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {instantError && (
                <p className="font-mono text-xs text-[var(--danger)]">{instantError}</p>
              )}

              {instantUrl && (
                <div className="border border-[var(--success)] bg-[var(--bg)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="text-[var(--success)] font-semibold flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" /> Instant Link Ready
                    </span>
                    <span className="text-[var(--muted-fg)] tabular-nums">
                      URL length: {instantUrl.length.toLocaleString()} chars
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="wb-input font-mono text-xs flex-1"
                      value={instantUrl}
                      readOnly
                    />
                    <button
                      type="button"
                      className="wb-btn"
                      onClick={() => copyText(instantUrl, 'instant-url')}
                    >
                      {copiedKey === 'instant-url' ? (
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'instant-url' ? 'Copied' : 'Copy'}</span>
                    </button>
                    <a
                      href={instantUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="wb-btn"
                      title="Open link in new tab"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}

              <div className="border border-[var(--border)] bg-[var(--bg)] p-3 flex items-start gap-2.5 text-xs text-[var(--muted-fg)]">
                <Info className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                <span>
                  Instant links compress your text with deflate-raw inside the URL `#hash`. Nothing is sent to any server and no API key is needed.
                </span>
              </div>
            </div>
          </WorkbenchSection>
        </div>
      )}

      {/* Mode 2: Cloud (JSONBin) */}
      {mode === 'cloud' && (
        <WorkbenchSection
          title={kvAvailable ? 'Cloudflare KV Paste' : 'Cloud Paste (KV / JSONBin)'}
          right={
            <div className="w-56">
              <Segmented
                value={cloudTab}
                onChange={setCloudTab}
                columns={2}
                options={[
                  { value: 'share', label: 'Create Bin' },
                  { value: 'retrieve', label: 'Retrieve Bin' },
                ]}
              />
            </div>
          }
        >
          {cloudTab === 'share' ? (
            <div className="space-y-4">
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--fg)] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[var(--primary)]" />
                    JSONBin Master Key (`jsonbin_api_key`)
                  </span>
                  <Link
                    href="/settings"
                    className="font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--primary)] underline"
                  >
                    Manage in Settings
                  </Link>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    className="wb-input font-mono text-xs flex-1"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="$2a$10$..."
                  />
                  <button
                    type="button"
                    className="wb-btn text-xs"
                    onClick={saveLocalApiKey}
                  >
                    {apiKeySaved ? (
                      <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                    ) : null}
                    <span>{apiKeySaved ? 'Saved' : 'Save Key'}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="font-mono text-xs text-[var(--muted-fg)] block mb-1.5">
                  Title (optional)
                </label>
                <input
                  type="text"
                  className="wb-input text-sm"
                  value={cloudTitle}
                  onChange={(e) => setCloudTitle(e.target.value)}
                  placeholder="My Note..."
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-mono text-xs text-[var(--muted-fg)]">
                    Text Content
                  </label>
                  <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    {cloudText.length.toLocaleString()} characters
                  </span>
                </div>
                <textarea
                  className="wb-textarea text-sm scrollbar-thin"
                  style={{ minHeight: '260px' }}
                  value={cloudText}
                  onChange={(e) => setCloudText(e.target.value)}
                  placeholder="Paste long text for JSONBin cloud storage..."
                />
              </div>

              {kvAvailable && (
                <div className="flex flex-wrap items-center gap-3 p-3 border border-emerald-500/40 bg-emerald-500/10 font-mono text-xs">
                  <span className="text-emerald-400 font-bold">Cloudflare KV Active</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--muted-fg)]">Expires:</span>
                    {([
                      [3600, '1h'],
                      [86400, '24h'],
                      [604800, '7d'],
                    ] as const).map(([sec, lbl]) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setKvTtl(sec)}
                        className={`px-2 py-0.5 border cursor-pointer ${
                          kvTtl === sec
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-white font-bold'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[var(--fg)]">
                    <input
                      type="checkbox"
                      checked={kvBurn}
                      onChange={(e) => setKvBurn(e.target.checked)}
                    />
                    <span>Burn after reading</span>
                  </label>
                </div>
              )}

              <button
                type="button"
                className="wb-btn-primary"
                onClick={shareToJsonBin}
                disabled={cloudLoading}
              >
                <Cloud className="w-4 h-4" />
                <span>
                  {cloudLoading
                    ? 'Uploading...'
                    : kvAvailable
                    ? 'Create Cloudflare KV Link'
                    : 'Create JSONBin Link'}
                </span>
              </button>

              {cloudError && (
                <p className="font-mono text-xs text-[var(--danger)]">{cloudError}</p>
              )}

              {cloudShareUrl && (
                <div className="border border-[var(--success)] bg-[var(--bg)] p-4 space-y-2.5">
                  <div className="font-mono text-xs text-[var(--success)] font-semibold flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" /> Cloud Link Created
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="wb-input font-mono text-xs flex-1"
                      value={cloudShareUrl}
                      readOnly
                    />
                    <button
                      type="button"
                      className="wb-btn"
                      onClick={() => copyText(cloudShareUrl, 'cloud-url')}
                    >
                      {copiedKey === 'cloud-url' ? (
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'cloud-url' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="font-mono text-xs text-[var(--muted-fg)] block mb-1.5">
                  Share Link or JSONBin ID
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="wb-input font-mono text-xs flex-1"
                    value={retrieveId}
                    onChange={(e) => setRetrieveId(e.target.value)}
                    placeholder="Paste ?id=... link or bin ID"
                  />
                  <button
                    type="button"
                    className="wb-btn-primary"
                    onClick={() => retrieveFromJsonBin()}
                    disabled={retrieving}
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{retrieving ? 'Loading...' : 'Retrieve'}</span>
                  </button>
                </div>
              </div>

              {cloudError && (
                <p className="font-mono text-xs text-[var(--danger)]">{cloudError}</p>
              )}

              {retrieved && (
                <div className="border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                    <h3 className="font-mono text-sm font-bold text-[var(--fg)]">
                      {retrieved.title || 'Untitled'}
                    </h3>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="wb-btn py-1 px-2.5 text-xs"
                        onClick={() => copyText(retrieved.text, 'cloud-retrieved')}
                      >
                        {copiedKey === 'cloud-retrieved' ? (
                          <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === 'cloud-retrieved' ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        className="wb-btn py-1 px-2.5 text-xs"
                        onClick={() =>
                          downloadText(
                            retrieved.text,
                            `${(retrieved.title || 'cloud-note').replace(/[^a-z0-9_-]+/gi, '-')}.txt`
                          )
                        }
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.txt</span>
                      </button>
                    </div>
                  </div>
                  <pre className="font-mono text-xs md:text-sm text-[var(--fg)] whitespace-pre-wrap break-words max-h-[400px] overflow-auto scrollbar-thin">
                    {retrieved.text}
                  </pre>
                </div>
              )}
            </div>
          )}
        </WorkbenchSection>
      )}
    </WorkbenchFrame>
  );
}
