'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  History,
  Info,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';
import {
  analyzeLinkSafety,
  checkWorkerHealth,
  decodeQrFromImageFile,
  getStoredWorkerUrl,
  setStoredWorkerUrl,
  type CheckStatus,
  type LinkAnalysisResult,
  type QrDecodeResult,
  type VerdictLevel,
  type WorkerCapabilities,
} from '@/lib/engines/link-checker';

const SAMPLES = [
  { label: 'Safe (GitHub)', url: 'https://github.com/Mightycgm/Xeroc-Utility' },
  { label: 'Redirect (HTTP -> HTTPS)', url: 'http://github.com' },
  { label: 'Phishing Pattern', url: 'http://paypa1-secure-login.xyz/verify/account' },
  { label: 'Malware DNS Test', url: 'http://malware.testcategory.com' },
];

const VERDICT_STYLES: Record<
  VerdictLevel,
  {
    border: string;
    bg: string;
    badge: string;
    text: string;
    bar: string;
    label: string;
  }
> = {
  safe: {
    border: 'border-emerald-500/60',
    bg: 'bg-emerald-500/10',
    badge: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50',
    text: 'text-emerald-400',
    bar: 'bg-emerald-500',
    label: 'LIKELY SAFE',
  },
  caution: {
    border: 'border-amber-500/60',
    bg: 'bg-amber-500/10',
    badge: 'bg-amber-500/20 text-amber-400 border-amber-500/50',
    text: 'text-amber-400',
    bar: 'bg-amber-500',
    label: 'SUSPICIOUS',
  },
  dangerous: {
    border: 'border-red-500/70',
    bg: 'bg-red-500/10',
    badge: 'bg-red-500/20 text-red-400 border-red-500/50',
    text: 'text-red-400',
    bar: 'bg-red-500',
    label: 'HIGH RISK',
  },
  unknown: {
    border: 'border-[var(--border-strong)]',
    bg: 'bg-[var(--card)]',
    badge: 'bg-[var(--bg)] text-[var(--muted-fg)] border-[var(--border)]',
    text: 'text-[var(--muted-fg)]',
    bar: 'bg-[var(--muted-fg)]',
    label: 'UNVERIFIED',
  },
};

function StatusIcon({ status }: { status: CheckStatus }) {
  if (status === 'pass') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />;
  if (status === 'warn') return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
  if (status === 'fail') return <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />;
  return <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />;
}

function VerdictIcon({ verdict }: { verdict: VerdictLevel }) {
  if (verdict === 'safe') return <ShieldCheck className="w-8 h-8 text-emerald-400 shrink-0" />;
  if (verdict === 'caution') return <AlertTriangle className="w-8 h-8 text-amber-400 shrink-0" />;
  if (verdict === 'dangerous') return <ShieldAlert className="w-8 h-8 text-red-400 shrink-0" />;
  return <ShieldQuestion className="w-8 h-8 text-[var(--muted-fg)] shrink-0" />;
}

export default function LinkCheckerTool() {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LinkAnalysisResult | null>(null);
  const [history, setHistory] = useState<LinkAnalysisResult[]>([]);
  const [qrInfo, setQrInfo] = useState<{
    result: QrDecodeResult;
    previewUrl: string;
    fileName: string;
  } | null>(null);
  const [revealRiskyPreview, setRevealRiskyPreview] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Cloudflare Worker backend state
  const [workerUrl, setWorkerUrl] = useState('');
  const [workerDraft, setWorkerDraft] = useState('');
  const [workerPanelOpen, setWorkerPanelOpen] = useState(false);
  const [workerTesting, setWorkerTesting] = useState(false);
  const [workerStatus, setWorkerStatus] = useState<'idle' | 'connected' | 'error'>('idle');
  const [workerCaps, setWorkerCaps] = useState<WorkerCapabilities | null>(null);
  const [workerMsg, setWorkerMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const consumeText = useCarryStore((s) => s.consumeText);
  const consumeFile = useCarryStore((s) => s.consumeFile);

  // Auto-detect built-in Cloudflare Pages /api/health first, then saved external Worker URL
  useEffect(() => {
    let cancelled = false;
    const initBackend = async () => {
      try {
        const localHealth = await checkWorkerHealth('/api');
        if (!cancelled && localHealth.ok) {
          setWorkerUrl('/api');
          setWorkerDraft('/api');
          setWorkerStatus('connected');
          setWorkerCaps(localHealth.capabilities || null);
          return;
        }
      } catch {
        // Not running on Cloudflare Pages with Functions — fall back to saved Worker URL
      }

      const saved = getStoredWorkerUrl();
      if (!cancelled && saved) {
        setWorkerUrl(saved);
        setWorkerDraft(saved);
        try {
          const res = await checkWorkerHealth(saved);
          if (!cancelled) {
            if (res.ok) {
              setWorkerStatus('connected');
              setWorkerCaps(res.capabilities || null);
            } else {
              setWorkerStatus('error');
            }
          }
        } catch {
          if (!cancelled) setWorkerStatus('error');
        }
      }
    };
    void initBackend();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveWorker = async () => {
    const trimmed = workerDraft.trim().replace(/\/+$/, '');
    if (!trimmed) {
      setStoredWorkerUrl('');
      setWorkerUrl('');
      setWorkerStatus('idle');
      setWorkerCaps(null);
      setWorkerMsg('Disconnected — switched back to client-only mode.');
      return;
    }
    setWorkerTesting(true);
    setWorkerMsg(null);
    try {
      const health = await checkWorkerHealth(trimmed);
      if (health.ok) {
        setStoredWorkerUrl(trimmed);
        setWorkerUrl(trimmed);
        setWorkerStatus('connected');
        setWorkerCaps(health.capabilities || null);
        setWorkerMsg('Connected to Cloudflare Worker backend!');
      } else {
        setWorkerStatus('error');
        setWorkerMsg('Worker reachable but /health did not return ok: true.');
      }
    } catch {
      setWorkerStatus('error');
      setWorkerMsg('Could not reach Worker URL. Check the URL and CORS headers.');
    } finally {
      setWorkerTesting(false);
    }
  };

  const runScan = useCallback(
    async (target: string) => {
      const trimmed = target.trim();
      if (!trimmed) {
        setError('Enter a URL or upload a QR code image to inspect.');
        return;
      }
      setLoading(true);
      setError(null);
      setRevealRiskyPreview(false);
      try {
        const res = await analyzeLinkSafety(trimmed, workerUrl || getStoredWorkerUrl());
        setResult(res);
        setHistory((prev) => {
          const filtered = prev.filter((item) => item.normalizedUrl !== res.normalizedUrl);
          return [res, ...filtered].slice(0, 8);
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to scan URL.');
      } finally {
        setLoading(false);
      }
    },
    [workerUrl]
  );

  const handleQrFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setError('Please upload an image file (PNG, JPG, WebP) containing a QR code.');
        return;
      }
      setQrLoading(true);
      setError(null);
      try {
        const decoded = await decodeQrFromImageFile(file);
        const previewUrl = URL.createObjectURL(file);
        setQrInfo((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return { result: decoded, previewUrl, fileName: file.name };
        });
        if (decoded.extractedUrl) {
          setUrlInput(decoded.extractedUrl);
          await runScan(decoded.extractedUrl);
        } else {
          setResult(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not decode QR code from image.');
      } finally {
        setQrLoading(false);
      }
    },
    [runScan]
  );

  // Consume carried URL text or QR image from Omnibox
  useEffect(() => {
    const carriedText = consumeText();
    if (carriedText) {
      setUrlInput(carriedText);
      void runScan(carriedText);
      return;
    }
    const carriedFile = consumeFile();
    if (carriedFile && carriedFile.type.startsWith('image/')) {
      void handleQrFile(carriedFile);
    }
  }, [consumeText, consumeFile, runScan, handleQrFile]);

  // Global paste support for QR images
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleQrFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleQrFile]);

  // Cleanup QR object URL on unmount
  useEffect(() => {
    return () => {
      if (qrInfo?.previewUrl) URL.revokeObjectURL(qrInfo.previewUrl);
    };
  }, [qrInfo]);

  const handleCopyFinal = () => {
    if (!result) return;
    navigator.clipboard.writeText(result.finalUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1500);
  };

  const activeIntel = result?.finalIntel || result?.initialIntel || null;
  const verdictStyle = result ? VERDICT_STYLES[result.verdict] : null;
  const shouldBlurPreview =
    result && (result.verdict === 'dangerous' || result.verdict === 'caution') && !revealRiskyPreview;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Is This Link Safe?"
        subtitle="Link safety checker — threat DNS, multi-hop redirect tracer, VirusTotal, urlscan.io preview & QR code scanner"
        icon="ShieldCheck"
        meta={
          result
            ? `Score ${result.score}/100${result.workerUsed ? ' · Worker' : ''}`
            : workerStatus === 'connected'
            ? 'Worker Connected'
            : 'Client-Only Mode'
        }
        actions={
          <button
            type="button"
            onClick={() => setWorkerPanelOpen((v) => !v)}
            className="px-3 py-2 font-mono text-xs inline-flex items-center gap-2 hover:bg-[var(--bg)] transition-colors"
            title="Configure Cloudflare Worker backend for multi-hop redirects, urlscan.io & VirusTotal"
          >
            <Server
              className={`w-3.5 h-3.5 ${
                workerStatus === 'connected'
                  ? 'text-emerald-400'
                  : workerStatus === 'error'
                  ? 'text-red-400'
                  : 'text-[var(--muted-fg)]'
              }`}
            />
            <span>
              {workerStatus === 'connected'
                ? workerUrl === '/api'
                  ? 'CF API: ON'
                  : 'Worker: ON'
                : 'Connect Worker'}
            </span>
            <Settings className="w-3.5 h-3.5 text-[var(--muted-fg)]" />
          </button>
        }
      />

      {/* Collapsible Cloudflare Worker Backend Settings */}
      {workerPanelOpen && (
        <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--card)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-mono text-xs font-bold text-[var(--fg)] flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[var(--primary)]" />
                Cloudflare Worker Deep-Scan Backend (Optional · Free)
              </h2>
              <p className="text-[11px] text-[var(--muted-fg)] mt-0.5">
                Unlocks multi-hop redirect unwrapping (HTTP 302 + meta refresh), abuse.ch URLhaus,
                live urlscan.io screenshots, and VirusTotal 70+ AV engine checks.
              </p>
            </div>
            <a
              href="https://github.com/Mightycgm/Xeroc-Utility/blob/main/cloudflare-worker/link-checker-worker.js"
              target="_blank"
              rel="noopener noreferrer"
              className="wb-btn px-2.5 py-1 text-[11px] font-mono inline-flex items-center gap-1"
            >
              Get Worker Code <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={workerDraft}
              onChange={(e) => setWorkerDraft(e.target.value)}
              placeholder="https://xeroc-link-checker.your-subdomain.workers.dev"
              className="wb-input flex-1 h-9 px-3 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => void handleSaveWorker()}
              disabled={workerTesting}
              className="wb-btn-primary h-9 px-4 font-mono text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              {workerTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Test &amp; Save
            </button>
          </div>

          {workerMsg && (
            <div
              className={`font-mono text-[11px] ${
                workerStatus === 'connected'
                  ? 'text-emerald-400'
                  : workerStatus === 'error'
                  ? 'text-red-400'
                  : 'text-[var(--muted-fg)]'
              }`}
            >
              {workerMsg}
            </div>
          )}

          {workerCaps && workerStatus === 'connected' && (
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
              <span className="px-2 py-0.5 border border-emerald-500/50 bg-emerald-500/10 text-emerald-400">
                Redirect Unwrapper ✓
              </span>
              <span className="px-2 py-0.5 border border-emerald-500/50 bg-emerald-500/10 text-emerald-400">
                URLhaus Feed ✓
              </span>
              <span
                className={`px-2 py-0.5 border ${
                  workerCaps.urlscanSubmit
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted-fg)]'
                }`}
              >
                urlscan.io {workerCaps.urlscanSubmit ? 'Live Scan ✓' : 'Public Cache Only'}
              </span>
              <span
                className={`px-2 py-0.5 border ${
                  workerCaps.virustotal
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted-fg)]'
                }`}
              >
                VirusTotal 70+ {workerCaps.virustotal ? '✓' : '(Add Key in CF)'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Top URL + QR Input Bar */}
      <div
        className={`p-4 md:p-5 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-3 transition-colors ${
          dragActive ? 'bg-[var(--primary)]/10' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void handleQrFile(file);
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runScan(urlInput);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--muted-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste a suspicious link (e.g. https://bit.ly/... or domain.com) or paste/drop a QR image..."
              className="wb-input pl-9 pr-3 w-full h-10 font-mono text-xs sm:text-sm"
              spellCheck={false}
              autoComplete="off"
            />
          </div>

          <div className="flex gap-2 shrink-0">
            <button
              type="submit"
              disabled={loading || qrLoading}
              className="wb-btn-primary h-10 px-4 inline-flex items-center gap-2 font-mono text-xs font-bold"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Check Link
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={qrLoading || loading}
              className="wb-btn h-10 px-3 inline-flex items-center gap-2 font-mono text-xs"
              title="Upload a QR code image to decode and scan"
            >
              {qrLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <QrCode className="w-4 h-4 text-[var(--primary)]" />
              )}
              <span className="hidden md:inline">Scan QR Image</span>
              <span className="md:hidden">QR</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleQrFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </form>

        {/* Quick samples + QR hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--muted-fg)]">Try sample:</span>
            {SAMPLES.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setUrlInput(s.url);
                  void runScan(s.url);
                }}
                className="px-2 py-0.5 border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] text-[var(--fg)] transition-colors"
              >
                {s.label}
              </button>
            ))}
          </div>
          <span className="text-[var(--muted-fg)] flex items-center gap-1">
            <Upload className="w-3 h-3" />
            Drop or Ctrl+V a QR code image anywhere
          </span>
        </div>

        {error && (
          <div className="p-3 border border-red-500/50 bg-red-500/10 text-red-400 font-mono text-xs flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* QR Code Decoded Strip */}
        {qrInfo && (
          <div className="p-3 border border-[var(--border-strong)] bg-[var(--card)] flex flex-wrap items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrInfo.previewUrl}
              alt="Uploaded QR code"
              className="w-12 h-12 object-contain border border-[var(--border)] bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="px-1.5 py-0.5 border border-[var(--primary)]/50 bg-[var(--primary)]/10 text-[var(--primary)] uppercase font-bold">
                  QR Decoded · {qrInfo.result.payloadType}
                </span>
                <span className="text-[var(--muted-fg)] truncate">{qrInfo.fileName}</span>
              </div>
              <p className="font-mono text-xs text-[var(--fg)] break-all">
                {qrInfo.result.rawText}
              </p>
              {!qrInfo.result.extractedUrl && (
                <p className="text-[11px] text-amber-400 font-mono">
                  This QR code does not contain a web URL (payload type: {qrInfo.result.payloadType}). Inspect the raw text above before acting on it.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setQrInfo(null)}
              className="wb-btn px-2 py-1 text-[11px] font-mono"
            >
              Clear QR
            </button>
          </div>
        )}
      </div>

      {/* Main Content Split */}
      <WorkbenchSplit
        left={
          <div className="space-y-5">
            {!result && !loading && (
              <div className="border-2 border-dashed border-[var(--border-strong)] bg-[var(--card)] p-8 text-center space-y-3">
                <ShieldCheck className="w-10 h-10 text-[var(--primary)] mx-auto" />
                <h2 className="font-mono text-sm font-bold text-[var(--fg)]">
                  Inspect any link or QR code before clicking
                </h2>
                <p className="text-xs text-[var(--muted-fg)] max-w-md mx-auto leading-relaxed">
                  Checks Cloudflare Security Threat Intelligence (1.1.1.2), phishing &amp; brand
                  typosquatting heuristics, domain age via RDAP, redirect destination tracing, and
                  renders a sandboxed page preview safely.
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-2 font-mono text-[11px] text-[var(--muted-fg)]">
                  <span className="px-2 py-1 border border-[var(--border)] bg-[var(--bg)]">
                    Threat DNS (1.1.1.2)
                  </span>
                  <span className="px-2 py-1 border border-[var(--border)] bg-[var(--bg)]">
                    Redirect Tracer
                  </span>
                  <span className="px-2 py-1 border border-[var(--border)] bg-[var(--bg)]">
                    Sandboxed Preview
                  </span>
                  <span className="px-2 py-1 border border-[var(--border)] bg-[var(--bg)]">
                    Local QR Decoder
                  </span>
                </div>
              </div>
            )}

            {loading && (
              <div className="border-2 border-[var(--border-strong)] bg-[var(--card)] p-8 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-[var(--primary)]" />
                <div className="font-mono text-xs text-[var(--fg)] font-bold">
                  Running multi-layer safety inspection...
                </div>
                <div className="font-mono text-[11px] text-[var(--muted-fg)] text-center">
                  Checking Cloudflare Security DNS · Tracing redirects · Querying RDAP age · Capturing safe preview
                </div>
              </div>
            )}

            {result && verdictStyle && !loading && (
              <>
                {/* Verdict Hero Card */}
                <div className={`border-2 ${verdictStyle.border} ${verdictStyle.bg} p-4 md:p-5 space-y-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <VerdictIcon verdict={result.verdict} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 text-[11px] font-mono font-bold border ${verdictStyle.badge}`}
                          >
                            {verdictStyle.label}
                          </span>
                          <span className="font-mono text-xs text-[var(--muted-fg)]">
                            Safety Score: <strong className={verdictStyle.text}>{result.score}/100</strong>
                          </span>
                        </div>
                        <h2 className="font-mono text-base font-bold text-[var(--fg)] mt-1">
                          {result.headline}
                        </h2>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void runScan(result.inputUrl)}
                      className="wb-btn px-2.5 py-1.5 text-xs font-mono inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Re-scan
                    </button>
                  </div>

                  {/* Score Progress Bar */}
                  <div className="w-full h-2 bg-[var(--bg)] border border-[var(--border)] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${verdictStyle.bar}`}
                      style={{ width: `${result.score}%` }}
                    />
                  </div>

                  <p className="text-xs text-[var(--fg)] leading-relaxed">{result.summary}</p>

                  {result.cloakingDetected && (
                    <div className="p-3 border border-amber-500/50 bg-amber-500/10 text-amber-300 font-mono text-[11px] space-y-2">
                      <div className="flex items-start gap-2">
                        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>Anti-Bot Cloaking / Hidden Destination:</strong> This page returned
                          an Access Denied or empty metadata response to the preview scanner. Malicious
                          redirectors often hide their real target from automated checkers.
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2 pl-6">
                        <a
                          href="https://nordvpn.com/link-checker/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="wb-btn px-2 py-1 text-[11px] inline-flex items-center gap-1"
                        >
                          Verify on NordVPN <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={`https://www.virustotal.com/gui/search/${encodeURIComponent(result.finalUrl)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="wb-btn px-2 py-1 text-[11px] inline-flex items-center gap-1"
                        >
                          Verify on VirusTotal <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Final URL Action Row */}
                  <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 font-mono text-xs text-[var(--muted-fg)] truncate">
                      Final URL: <span className="text-[var(--fg)]">{result.finalUrl}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyFinal}
                        className="wb-btn px-2.5 py-1 text-[11px] font-mono inline-flex items-center gap-1.5"
                      >
                        {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedUrl ? 'Copied' : 'Copy URL'}
                      </button>
                      {result.verdict === 'safe' && /^https?:\/\//i.test(result.finalUrl) && (
                        <a
                          href={result.finalUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="wb-btn-primary px-2.5 py-1 text-[11px] font-mono inline-flex items-center gap-1.5"
                        >
                          Open Link
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Redirect Chain Card */}
                {result.redirects.length > 0 && (
                  <div className="border-2 border-[var(--border-strong)] bg-[var(--card)]">
                    <div className="px-4 py-2.5 border-b border-[var(--border)] flex items-center justify-between">
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                        Redirect Path ({result.redirects.length}{' '}
                        {result.redirects.length === 1 ? 'hop' : 'hops'})
                      </span>
                      {result.redirects.some((r) => r.crossDomain) && (
                        <span className="px-1.5 py-0.5 text-[10px] font-mono border border-amber-500/50 bg-amber-500/10 text-amber-400">
                          Cross-Domain Redirect
                        </span>
                      )}
                    </div>
                    <div className="p-4 space-y-2.5">
                      {result.redirects.map((hop, idx) => (
                        <div key={`${hop.step}-${hop.url}`} className="flex items-start gap-2.5">
                          <div className="w-6 h-6 border border-[var(--border-strong)] bg-[var(--bg)] font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                            {hop.step}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-[var(--fg)]">
                                {hop.host}
                              </span>
                              {hop.type && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono border border-[var(--border-strong)] bg-[var(--bg)] text-[var(--primary)]">
                                  {hop.type}
                                </span>
                              )}
                              <span className="text-[11px] font-mono text-[var(--muted-fg)]">
                                — {hop.note}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-[var(--muted-fg)] break-all mt-0.5">
                              {hop.url}
                            </div>
                          </div>
                          {idx < result.redirects.length - 1 && (
                            <ArrowRight className="w-4 h-4 text-[var(--primary)] shrink-0 mt-1" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Safe Sandboxed Page Preview */}
                <div className="border-2 border-[var(--border-strong)] bg-[var(--card)]">
                  <div className="px-4 py-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                      <Globe className="w-3.5 h-3.5 text-[var(--primary)]" />
                      Safe Page Preview
                    </div>
                    <div className="flex items-center gap-2">
                      {result.preview.statusCode && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 border border-[var(--border)] bg-[var(--bg)] text-[var(--muted-fg)]">
                          HTTP {result.preview.statusCode}
                        </span>
                      )}
                      {(result.verdict === 'dangerous' || result.verdict === 'caution') &&
                        (result.preview.screenshotUrl || result.preview.imageUrl) && (
                          <button
                            type="button"
                            onClick={() => setRevealRiskyPreview((v) => !v)}
                            className="wb-btn px-2 py-0.5 text-[11px] font-mono inline-flex items-center gap-1"
                          >
                            {revealRiskyPreview ? (
                              <>
                                <EyeOff className="w-3 h-3" /> Hide
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" /> Reveal Screenshot
                              </>
                            )}
                          </button>
                        )}
                    </div>
                  </div>

                  {result.preview.source !== 'none' ? (
                    <div className="p-4 space-y-3">
                      {(result.preview.screenshotUrl || result.preview.imageUrl) && (
                        <div className="relative border border-[var(--border)] bg-[var(--bg)] overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={result.preview.screenshotUrl || result.preview.imageUrl}
                            alt={result.preview.title || 'Sandboxed page preview'}
                            className={`w-full max-h-[340px] object-cover object-top transition-all ${
                              shouldBlurPreview ? 'blur-xl scale-105 opacity-40' : ''
                            }`}
                          />
                          {shouldBlurPreview && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 p-4 text-center gap-2">
                              <ShieldAlert className="w-7 h-7 text-amber-400" />
                              <p className="font-mono text-xs text-white font-bold">
                                Preview blurred for safety ({verdictStyle.label})
                              </p>
                              <button
                                type="button"
                                onClick={() => setRevealRiskyPreview(true)}
                                className="wb-btn px-3 py-1 text-xs font-mono"
                              >
                                Reveal Safe Screenshot
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-start gap-3">
                        {result.preview.logoUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={result.preview.logoUrl}
                            alt=""
                            className="w-8 h-8 object-contain border border-[var(--border)] bg-white p-0.5 shrink-0"
                          />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="font-mono text-sm font-bold text-[var(--fg)]">
                            {result.preview.title || activeIntel?.hostname || 'Untitled Page'}
                          </div>
                          {result.preview.description && (
                            <p className="text-xs text-[var(--muted-fg)] leading-relaxed">
                              {result.preview.description}
                            </p>
                          )}
                          <div className="font-mono text-[11px] text-[var(--muted-fg)]">
                            {result.preview.publisher ? `${result.preview.publisher} · ` : ''}
                            {result.preview.source === 'urlscan'
                              ? 'Rendered remotely via urlscan.io sandbox — your device never visited the page.'
                              : result.preview.source === 'worker-html'
                              ? 'Metadata extracted safely via Cloudflare Worker.'
                              : 'Rendered remotely via Microlink headless browser — your device never visited the page.'}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 font-mono text-xs text-[var(--muted-fg)]">
                      {result.preview.error || 'No live visual preview available for this link.'}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        }
        right={
          <>
            {/* Security Checks Breakdown */}
            <div className="p-4 md:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                  Security Signals
                </h3>
                {result && (
                  <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                    {result.checks.length} checks
                  </span>
                )}
              </div>

              {result ? (
                <div className="space-y-2">
                  {result.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="p-2.5 border border-[var(--border)] bg-[var(--bg)] flex items-start gap-2.5"
                    >
                      <StatusIcon status={chk.status} />
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-[var(--fg)]">
                          {chk.label}
                        </div>
                        <div className="text-[11px] text-[var(--muted-fg)] mt-0.5 leading-snug">
                          {chk.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="font-mono text-xs text-[var(--muted-fg)]">
                  Run a scan to view threat intelligence, phishing heuristics, TLS, and domain age checks.
                </p>
              )}
            </div>

            {/* VirusTotal Multi-Engine Summary (from Cloudflare Worker) */}
            {result?.virustotal && (
              <div className="p-4 md:p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                    VirusTotal ({result.virustotal.total} Engines)
                  </h3>
                  <a
                    href={result.virustotal.reportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[11px] text-[var(--primary)] hover:underline inline-flex items-center gap-1"
                  >
                    Full Report <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                    <div className="text-[10px] text-[var(--muted-fg)] uppercase">Malicious</div>
                    <div
                      className={`font-bold mt-0.5 ${
                        result.virustotal.malicious > 0 ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {result.virustotal.malicious}
                    </div>
                  </div>
                  <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                    <div className="text-[10px] text-[var(--muted-fg)] uppercase">Suspicious</div>
                    <div
                      className={`font-bold mt-0.5 ${
                        result.virustotal.suspicious > 0 ? 'text-amber-400' : 'text-[var(--fg)]'
                      }`}
                    >
                      {result.virustotal.suspicious}
                    </div>
                  </div>
                  <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                    <div className="text-[10px] text-[var(--muted-fg)] uppercase">Clean</div>
                    <div className="font-bold text-emerald-400 mt-0.5">
                      {result.virustotal.harmless + result.virustotal.undetected}
                    </div>
                  </div>
                </div>
                {result.virustotal.flaggedBy.length > 0 && (
                  <div className="p-2 border border-red-500/40 bg-red-500/10 font-mono text-[11px] text-red-300">
                    Flagged by: {result.virustotal.flaggedBy.join(', ')}
                  </div>
                )}
              </div>
            )}

            {/* urlscan.io Sandbox Telemetry (from Cloudflare Worker) */}
            {result?.urlscan && (
              <div className="p-4 md:p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                    urlscan.io Telemetry
                  </h3>
                  <a
                    href={result.urlscan.resultUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[11px] text-[var(--primary)] hover:underline inline-flex items-center gap-1"
                  >
                    Open Scan <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <dl className="grid grid-cols-2 gap-2 font-mono text-xs">
                  {result.urlscan.country && (
                    <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                      <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Server Country</dt>
                      <dd className="text-[var(--fg)] font-bold mt-0.5">{result.urlscan.country}</dd>
                    </div>
                  )}
                  {result.urlscan.ip && (
                    <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                      <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Main IP</dt>
                      <dd className="text-[var(--fg)] font-bold truncate mt-0.5">{result.urlscan.ip}</dd>
                    </div>
                  )}
                  {result.urlscan.asnname && (
                    <div className="col-span-2 p-2 border border-[var(--border)] bg-[var(--bg)]">
                      <dt className="text-[10px] text-[var(--muted-fg)] uppercase">ASN / Network</dt>
                      <dd className="text-[var(--fg)] truncate mt-0.5">
                        {result.urlscan.asn ? `${result.urlscan.asn} · ` : ''}
                        {result.urlscan.asnname}
                      </dd>
                    </div>
                  )}
                  {result.urlscan.tlsIssuer && (
                    <div className="col-span-2 p-2 border border-[var(--border)] bg-[var(--bg)]">
                      <dt className="text-[10px] text-[var(--muted-fg)] uppercase">TLS Certificate</dt>
                      <dd className="text-[var(--fg)] truncate mt-0.5">{result.urlscan.tlsIssuer}</dd>
                    </div>
                  )}
                  {result.urlscan.stats && (
                    <div className="col-span-2 p-2 border border-[var(--border)] bg-[var(--bg)] text-[11px] text-[var(--muted-fg)]">
                      Contacted <strong className="text-[var(--fg)]">{result.urlscan.stats.ips}</strong> IPs across{' '}
                      <strong className="text-[var(--fg)]">{result.urlscan.stats.domains}</strong> domains (
                      <strong className="text-[var(--fg)]">{result.urlscan.stats.requests}</strong> HTTP requests)
                    </div>
                  )}
                </dl>
              </div>
            )}

            {/* Domain Infrastructure */}
            {activeIntel && (
              <div className="p-4 md:p-5 space-y-3">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Domain Intelligence
                </h3>
                <dl className="grid grid-cols-2 gap-2 font-mono text-xs">
                  <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                    <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Root Domain</dt>
                    <dd className="text-[var(--fg)] font-bold truncate mt-0.5">
                      {activeIntel.registrableDomain}
                    </dd>
                  </div>
                  <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                    <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Protocol</dt>
                    <dd
                      className={`font-bold mt-0.5 ${
                        activeIntel.isHttps ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {activeIntel.isHttps ? 'HTTPS (TLS)' : 'HTTP (Plain)'}
                    </dd>
                  </div>
                  <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                    <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Cloudflare 1.1.1.2</dt>
                    <dd
                      className={`font-bold mt-0.5 ${
                        activeIntel.cloudflareSecurity === 'blocked'
                          ? 'text-red-400'
                          : activeIntel.cloudflareSecurity === 'clean'
                          ? 'text-emerald-400'
                          : 'text-[var(--muted-fg)]'
                      }`}
                    >
                      {activeIntel.cloudflareSecurity === 'blocked'
                        ? 'BLOCKED'
                        : activeIntel.cloudflareSecurity === 'clean'
                        ? 'Clean'
                        : 'Unknown'}
                    </dd>
                  </div>
                  <div className="p-2 border border-[var(--border)] bg-[var(--bg)]">
                    <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Domain Age</dt>
                    <dd className="text-[var(--fg)] font-bold mt-0.5">
                      {typeof activeIntel.domainAgeDays === 'number'
                        ? activeIntel.domainAgeDays >= 365
                          ? `${(activeIntel.domainAgeDays / 365).toFixed(1)} yrs`
                          : `${activeIntel.domainAgeDays} days`
                        : 'N/A'}
                    </dd>
                  </div>
                  {activeIntel.ips.length > 0 && (
                    <div className="col-span-2 p-2 border border-[var(--border)] bg-[var(--bg)]">
                      <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Resolved IP(s)</dt>
                      <dd className="text-[var(--fg)] truncate mt-0.5">
                        {activeIntel.ips.join(', ')}
                      </dd>
                    </div>
                  )}
                  {activeIntel.registrar && (
                    <div className="col-span-2 p-2 border border-[var(--border)] bg-[var(--bg)]">
                      <dt className="text-[10px] text-[var(--muted-fg)] uppercase">Registrar</dt>
                      <dd className="text-[var(--fg)] truncate mt-0.5">{activeIntel.registrar}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            {/* External Second-Opinion Scanners */}
            {result && (
              <div className="p-4 md:p-5 space-y-2.5">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                  Cross-Check Engines
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href="https://nordvpn.com/link-checker/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wb-btn px-2.5 py-2 text-[11px] font-mono inline-flex items-center justify-between"
                  >
                    <span>NordVPN Checker</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://www.virustotal.com/gui/search/${encodeURIComponent(result.finalUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wb-btn px-2.5 py-2 text-[11px] font-mono inline-flex items-center justify-between"
                  >
                    <span>VirusTotal</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://transparencyreport.google.com/safe-browsing/search?url=${encodeURIComponent(result.finalUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wb-btn px-2.5 py-2 text-[11px] font-mono inline-flex items-center justify-between"
                  >
                    <span>Google Safe Browsing</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://urlscan.io/search/#${encodeURIComponent(activeIntel?.hostname || result.finalUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wb-btn px-2.5 py-2 text-[11px] font-mono inline-flex items-center justify-between"
                  >
                    <span>URLScan.io</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-[10px] font-mono text-[var(--muted-fg)] leading-relaxed">
                  Client-side scan uses Cloudflare 1.1.1.2, RDAP, heuristics &amp; cloaking detection
                  (not proprietary vendor databases). Always cross-check suspicious links.
                </p>
              </div>
            )}

            {/* Session Scan History */}
            {history.length > 0 && (
              <div className="p-4 md:p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--fg)] flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-[var(--primary)]" />
                    Recent Scans
                  </h3>
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="text-[11px] font-mono text-[var(--muted-fg)] hover:text-red-400 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Clear
                  </button>
                </div>
                <div className="space-y-1.5">
                  {history.map((item) => {
                    const st = VERDICT_STYLES[item.verdict];
                    return (
                      <button
                        key={item.normalizedUrl}
                        type="button"
                        onClick={() => {
                          setUrlInput(item.inputUrl);
                          setResult(item);
                          setRevealRiskyPreview(false);
                        }}
                        className="w-full text-left p-2 border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--primary)] flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="font-mono text-[11px] text-[var(--fg)] truncate">
                          {item.finalUrl}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-mono font-bold border shrink-0 ${st.badge}`}
                        >
                          {item.score}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        }
      />
    </WorkbenchFrame>
  );
}
