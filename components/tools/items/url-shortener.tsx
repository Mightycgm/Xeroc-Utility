'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  QrCode,
  Rocket,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { decodeShortUrlParam, encodeShortUrlParam } from '@/lib/engines/calc-other';
import { downloadDataUrl } from '@/lib/download';
import { checkKvHealth, createKvShortUrl } from '@/lib/cf-kv-client';

interface ShortHistoryItem {
  id: string;
  originalUrl: string;
  shortUrl: string;
  mode: string;
  createdAt: string;
}

const HISTORY_STORAGE_KEY = 'self_shortener_history';

export default function UrlShortenerTool() {
  const [url, setUrl] = useState('');
  const [alias, setAlias] = useState('');
  const [shortUrl, setShortUrl] = useState('');
  const [shortMode, setShortMode] = useState<'short' | 'kv' | 'self'>('short');
  const [workerAvailable, setWorkerAvailable] = useState(true);
  const [kvAvailable, setKvAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<ShortHistoryItem[]>([]);
  const [qrModalUrl, setQrModalUrl] = useState<string | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');

  // Redirect State (preserves ?to=, ?go=, ?url=, ?r=, and ?id= behavior)
  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(2);
  const [isRedirecting, setIsRedirecting] = useState(false);

  // Check URL parameters for redirect on mount
  useEffect(() => {
    void checkKvHealth().then((h) => {
      setWorkerAvailable(h.workerAvailable);
      setKvAvailable(h.kvAvailable);
      if (!h.workerAvailable) {
        setShortMode('self');
      }
    });

    const params = new URLSearchParams(window.location.search);
    const toParam = params.get('to') || params.get('go') || params.get('url') || params.get('r');

    if (toParam) {
      const target = decodeShortUrlParam(toParam);
      if (target && /^https?:\/\//i.test(target)) {
        setTimeout(() => {
          setRedirectTarget(target);
          setIsRedirecting(true);
        }, 0);
      }
    }
  }, []);

  // Countdown timer for automatic redirect
  useEffect(() => {
    if (!isRedirecting || !redirectTarget) return;

    if (countdown <= 0) {
      window.location.replace(redirectTarget);
      return;
    }

    const timer = setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [isRedirecting, redirectTarget, countdown]);

  // Load history from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setTimeout(() => setHistory(parsed), 0);
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  const saveToHistory = (originalUrl: string, short: string, mode: string) => {
    const newItem: ShortHistoryItem = {
      id: Math.random().toString(36).substring(2, 9),
      originalUrl,
      shortUrl: short,
      mode,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const updated = [newItem, ...history.slice(0, 19)];
    setHistory(updated);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore
    }
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const shortenUrl = async () => {
    if (!url.trim()) return;

    let targetUrl = url.trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = 'https://' + targetUrl;
    }

    setLoading(true);
    setError('');
    setShortUrl('');
    setCopied(false);

    try {
      const origin = window.location.origin;
      const pathname = window.location.pathname;
      const baseUrl = `${origin}${pathname}`;

      if (shortMode === 'self') {
        const encoded = encodeShortUrlParam(targetUrl);
        let finalUrl = `${baseUrl}?to=${encoded}`;
        if (alias.trim()) {
          finalUrl += `&alias=${encodeURIComponent(alias.trim())}`;
        }
        setShortUrl(finalUrl);
        saveToHistory(targetUrl, finalUrl, 'Encoded Local (?to=)');
      } else if (shortMode === 'short') {
        if (!workerAvailable) {
          setError(
            'Ultra-Short mode requires the Cloudflare Worker backend (/api/shorten). Switch to Encoded Local or open UtilityHub on Cloudflare.'
          );
          setLoading(false);
          return;
        }
        const created = await createKvShortUrl({
          url: targetUrl,
          provider: 'isgd',
          alias: alias.trim() || undefined,
        });
        setShortUrl(created.shortUrl);
        saveToHistory(
          targetUrl,
          created.shortUrl,
          created.provider === 'tinyurl' ? 'TinyURL' : 'is.gd (Ultra-Short)'
        );
      } else {
        if (!kvAvailable) {
          setError(
            'Safe Preview (/s/) requires Cloudflare KV (SHARE_KV) binding on your Worker. Use Ultra-Short (is.gd) or bind SHARE_KV in Cloudflare Settings.'
          );
          setLoading(false);
          return;
        }
        const created = await createKvShortUrl({
          url: targetUrl,
          provider: 'kv',
          alias: alias.trim() || undefined,
          ttl: 604800,
        });
        setShortUrl(created.shortUrl);
        saveToHistory(targetUrl, created.shortUrl, 'Cloudflare KV (/s/)');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate link. Please check your URL.');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const generateQR = async (link: string) => {
    setQrModalUrl(link);
    setQrCodeDataUrl('');
    try {
      const { default: QRCode } = await import('qrcode');
      const dataUrl = await QRCode.toDataURL(link, {
        width: 320,
        margin: 2,
        color: { dark: '#000000', light: '#FFFFFF' },
      });
      setQrCodeDataUrl(dataUrl);
    } catch (e) {
      console.error('Failed to generate QR code', e);
    }
  };

  // Redirect Gateway Screen
  if (redirectTarget) {
    const progressPct = Math.round(((2 - Math.max(0, countdown)) / 2) * 100);
    return (
      <WorkbenchFrame>
        <WorkbenchHeader
          title="Redirecting..."
          subtitle="Self-Hosted Link Gateway"
          icon="Link2"
          meta={`${Math.max(0, countdown)}s`}
        />
        <div className="p-6 md:p-10 max-w-xl mx-auto space-y-6 text-center">
          <div className="w-12 h-12 border border-[var(--border-strong)] bg-[var(--bg)] flex items-center justify-center mx-auto">
            <Rocket className="w-5 h-5 text-[var(--primary)]" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-mono text-base font-bold text-[var(--fg)]">
              Redirecting to external destination
            </h2>
            <p className="text-xs text-[var(--muted-fg)]">
              This short link is resolved locally via UtilityHub
            </p>
          </div>

          <div className="p-4 bg-[var(--bg)] border border-[var(--border)] text-left space-y-1">
            <span className="font-mono text-[10px] uppercase font-semibold text-[var(--muted-fg)] block tracking-wider">
              Destination URL
            </span>
            <a
              href={redirectTarget}
              className="font-mono text-xs md:text-sm text-[var(--fg)] hover:underline break-all block"
            >
              {redirectTarget}
            </a>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between font-mono text-xs text-[var(--muted-fg)]">
              <span>Redirecting in {Math.max(0, countdown)}s...</span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>
            <div className="w-full bg-[var(--bg)] border border-[var(--border)] h-2 overflow-hidden">
              <div
                className="bg-[var(--primary)] h-full transition-all duration-1000 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 justify-center pt-1">
            <a href={redirectTarget} className="wb-btn-primary">
              <ExternalLink className="w-4 h-4" />
              Go Immediately
            </a>
            <button
              type="button"
              onClick={() => {
                setIsRedirecting(false);
                setRedirectTarget(null);
                window.history.replaceState({}, '', window.location.pathname);
              }}
              className="wb-btn"
            >
              Cancel &amp; Stay on Site
            </button>
          </div>
        </div>
      </WorkbenchFrame>
    );
  }

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="URL Shortener"
        subtitle="Create ultra-short links (is.gd / TinyURL), safe preview links (/s/) or stateless encoded links with QR"
        icon="Link2"
        meta={
          shortMode === 'short'
            ? 'Ultra-Short (is.gd)'
            : shortMode === 'kv'
            ? 'Cloudflare KV (/s/)'
            : 'Encoded Local'
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-5">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Shortening Engine
              </div>
              <Segmented<'short' | 'kv' | 'self'>
                value={shortMode}
                onChange={setShortMode}
                columns={3}
                options={[
                  { value: 'short', label: 'Ultra-Short (is.gd)' },
                  { value: 'kv', label: 'Safe Preview (/s/)' },
                  { value: 'self', label: 'Encoded Local (?to=)' },
                ]}
              />
            </div>

            <div className="space-y-2">
              <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] block">
                Destination URL
              </label>
              <input
                type="url"
                className="wb-input font-mono"
                placeholder="https://example.com/any/long/path/to/share"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') shortenUrl();
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Custom Label / Alias (Optional)
                </label>
                <input
                  type="text"
                  className="wb-input font-mono text-xs"
                  placeholder="project-docs"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={shortenUrl}
                disabled={!url.trim() || loading}
                className="wb-btn-primary w-full"
              >
                {shortMode === 'self' ? <Zap className="w-4 h-4" /> : <Cloud className="w-4 h-4" />}
                {loading ? 'Generating...' : 'Generate Short Link'}
              </button>
            </div>

            {error && (
              <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--danger)]">
                {error}
              </div>
            )}

            {shortUrl && (
              <div className="border border-[var(--border-strong)] bg-[var(--bg)] p-4 space-y-3">
                <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider">
                  <span className="text-[var(--muted-fg)]">
                    Generated Short Link ({shortUrl.length} chars)
                  </span>
                  <span className="text-[var(--success)] font-semibold">Ready to share</span>
                </div>
                <input
                  type="text"
                  readOnly
                  value={shortUrl}
                  className="wb-input font-mono text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(shortUrl)}
                    className="wb-btn-primary text-xs"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => generateQR(shortUrl)}
                    className="wb-btn text-xs"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Show QR
                  </button>
                  <a
                    href={shortUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="wb-btn text-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Test Redirect
                  </a>
                </div>
              </div>
            )}
          </div>
        }
        right={
          <WorkbenchSection
            title={`Created Links (${history.length})`}
            right={
              history.length > 0 ? (
                <button
                  type="button"
                  onClick={clearHistory}
                  className="wb-btn-ghost text-xs py-1 px-2 text-[var(--danger)]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All
                </button>
              ) : undefined
            }
          >
            {history.length === 0 ? (
              <div className="border border-dashed border-[var(--border)] bg-[var(--bg)] p-6 text-center font-mono text-xs text-[var(--muted-fg)]">
                Your generated short links will appear here.
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-auto scrollbar-thin">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-[var(--fg)] truncate">
                        {item.shortUrl}
                      </p>
                      <p className="font-mono text-[11px] text-[var(--muted-fg)] truncate mt-0.5">
                        {item.originalUrl}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-mono text-[10px] text-[var(--muted-fg)] border border-[var(--border)] px-1.5 py-0.5">
                        {item.mode} · {item.createdAt}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyToClipboard(item.shortUrl)}
                          className="wb-btn text-[11px] py-1 px-2"
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => generateQR(item.shortUrl)}
                          className="wb-btn text-[11px] py-1 px-2"
                        >
                          QR
                        </button>
                        <a
                          href={item.shortUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="wb-btn text-[11px] py-1 px-2"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </WorkbenchSection>
        }
      />

      {/* QR Modal */}
      {qrModalUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setQrModalUrl(null)}
        >
          <div
            className="wb-frame max-w-sm w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-mono text-sm font-bold text-[var(--fg)]">QR Code for Link</h3>
              <button
                type="button"
                onClick={() => setQrModalUrl(null)}
                className="wb-btn-ghost p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="checker-bg border border-[var(--border)] p-4 flex items-center justify-center">
              {qrCodeDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={qrCodeDataUrl} alt="QR Code" className="w-56 h-56 bg-white p-2" />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center font-mono text-xs text-[var(--muted-fg)]">
                  Generating QR...
                </div>
              )}
            </div>
            <p className="font-mono text-[11px] text-[var(--muted-fg)] break-all">{qrModalUrl}</p>
            <div className="flex gap-2">
              {qrCodeDataUrl && (
                <button
                  type="button"
                  onClick={() => downloadDataUrl(qrCodeDataUrl, 'short-link-qr.png')}
                  className="wb-btn-primary flex-1 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PNG
                </button>
              )}
              <button
                type="button"
                onClick={() => setQrModalUrl(null)}
                className="wb-btn flex-1 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </WorkbenchFrame>
  );
}
