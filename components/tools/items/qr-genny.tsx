'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  QrCode,
  ScanLine,
  Trash2,
} from 'lucide-react';
import type QRCodeStyling from 'qr-code-styling';
import type {
  CornerDotType,
  CornerSquareType,
  DotType,
  ErrorCorrectionLevel,
  Options as QRStylingOptions,
} from 'qr-code-styling';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob } from '@/lib/download';
import { useCarryStore } from '@/lib/carry-store';

type MainTab = 'generate' | 'decode';
type PayloadMode = 'text' | 'wifi' | 'vcard' | 'batch';
type WifiAuth = 'WPA' | 'WEP' | 'nopass';

const DOT_STYLES: { value: DotType; label: string }[] = [
  { value: 'square', label: 'Square' },
  { value: 'rounded', label: 'Rounded' },
  { value: 'dots', label: 'Dots' },
  { value: 'classy', label: 'Classy' },
  { value: 'classy-rounded', label: 'Classy Rounded' },
  { value: 'extra-rounded', label: 'Extra Rounded' },
];

const CORNER_SQUARE_STYLES: { value: CornerSquareType; label: string }[] = [
  { value: 'square', label: 'Square' },
  { value: 'dot', label: 'Dot' },
  { value: 'extra-rounded', label: 'Extra Rounded' },
];

const CORNER_DOT_STYLES: { value: CornerDotType; label: string }[] = [
  { value: 'square', label: 'Square' },
  { value: 'dot', label: 'Dot' },
];

const EC_LEVELS: { value: ErrorCorrectionLevel; label: string }[] = [
  { value: 'L', label: 'L (7%)' },
  { value: 'M', label: 'M (15%)' },
  { value: 'Q', label: 'Q (25%)' },
  { value: 'H', label: 'H (30%)' },
];

function escapeWifiField(val: string): string {
  return val.replace(/([\\;,:"])/g, '\\$1');
}

function sanitizeFilename(raw: string, idx: number): string {
  const clean = raw
    .replace(/^https?:\/\//i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `${String(idx + 1).padStart(3, '0')}-${clean || 'qr'}`;
}

export default function QrGennyTool() {
  const [tab, setTab] = useState<MainTab>('generate');
  const [mode, setMode] = useState<PayloadMode>('text');

  // Text / URL
  const [textPayload, setTextPayload] = useState('https://mightycgm.github.io/Mightycgm-Utility');

  // Wi-Fi
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiAuth, setWifiAuth] = useState<WifiAuth>('WPA');
  const [wifiHidden, setWifiHidden] = useState(false);

  // vCard
  const [vcFirst, setVcFirst] = useState('');
  const [vcLast, setVcLast] = useState('');
  const [vcOrg, setVcOrg] = useState('');
  const [vcPhone, setVcPhone] = useState('');
  const [vcEmail, setVcEmail] = useState('');
  const [vcUrl, setVcUrl] = useState('');

  // Batch
  const [batchLines, setBatchLines] = useState(
    'https://example.com/item-1\nhttps://example.com/item-2\nhttps://example.com/item-3',
  );
  const [batchFormat, setBatchFormat] = useState<'png' | 'svg'>('png');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchStatus, setBatchStatus] = useState('');

  // Styling
  const [size, setSize] = useState(280);
  const [dotType, setDotType] = useState<DotType>('square');
  const [cornerSquareType, setCornerSquareType] = useState<CornerSquareType>('square');
  const [cornerDotType, setCornerDotType] = useState<CornerDotType>('square');
  const [fgColor, setFgColor] = useState('#09090b');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [ecLevel, setEcLevel] = useState<ErrorCorrectionLevel>('M');
  const [logoDataUrl, setLogoDataUrl] = useState<string>('');
  const [logoName, setLogoName] = useState<string>('');

  // Decode state
  const [decResult, setDecResult] = useState('');
  const [decError, setDecError] = useState('');
  const [decPreviewUrl, setDecPreviewUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const previewRef = useRef<HTMLDivElement>(null);
  const qrInstanceRef = useRef<QRCodeStyling | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const consumeText = useCarryStore((s) => s.consumeText);
  useEffect(() => {
    const carried = consumeText();
    if (!carried) return;
    const t = setTimeout(() => {
      setTextPayload(carried);
      setMode('text');
      setTab('generate');
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const computedPayload = useMemo(() => {
    if (mode === 'text') return textPayload;
    if (mode === 'wifi') {
      const s = escapeWifiField(wifiSsid);
      const p = wifiAuth === 'nopass' ? '' : escapeWifiField(wifiPassword);
      return `WIFI:T:${wifiAuth};S:${s};P:${p};H:${wifiHidden ? 'true' : 'false'};;`;
    }
    if (mode === 'vcard') {
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${vcLast};${vcFirst};;;`,
        `FN:${[vcFirst, vcLast].filter(Boolean).join(' ') || 'Contact'}`,
      ];
      if (vcOrg.trim()) lines.push(`ORG:${vcOrg.trim()}`);
      if (vcPhone.trim()) lines.push(`TEL;TYPE=CELL:${vcPhone.trim()}`);
      if (vcEmail.trim()) lines.push(`EMAIL:${vcEmail.trim()}`);
      if (vcUrl.trim()) lines.push(`URL:${vcUrl.trim()}`);
      lines.push('END:VCARD');
      return lines.join('\n');
    }
    const firstBatch = batchLines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    return firstBatch || 'https://example.com';
  }, [mode, textPayload, wifiSsid, wifiPassword, wifiAuth, wifiHidden, vcFirst, vcLast, vcOrg, vcPhone, vcEmail, vcUrl, batchLines]);

  const parsedBatchItems = useMemo(
    () =>
      batchLines
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
    [batchLines],
  );

  const buildQrOptions = useCallback(
    (data: string, overrideSize?: number): Partial<QRStylingOptions> => ({
      width: overrideSize ?? size,
      height: overrideSize ?? size,
      type: 'svg',
      data: data || ' ',
      image: logoDataUrl || undefined,
      margin: 8,
      qrOptions: {
        errorCorrectionLevel: logoDataUrl ? 'H' : ecLevel,
      },
      imageOptions: {
        hideBackgroundDots: true,
        imageSize: 0.35,
        margin: 4,
      },
      dotsOptions: {
        color: fgColor,
        type: dotType,
      },
      cornersSquareOptions: {
        color: fgColor,
        type: cornerSquareType,
      },
      cornersDotOptions: {
        color: fgColor,
        type: cornerDotType,
      },
      backgroundOptions: {
        color: bgColor,
      },
    }),
    [size, logoDataUrl, ecLevel, fgColor, dotType, cornerSquareType, cornerDotType, bgColor],
  );

  // Render live styled QR preview
  useEffect(() => {
    if (tab !== 'generate') return;
    let cancelled = false;

    const renderPreview = async () => {
      const { default: QRCodeStylingCtor } = await import('qr-code-styling');
      if (cancelled || !previewRef.current) return;

      const previewSize = Math.min(size, 320);
      const opts = buildQrOptions(computedPayload, previewSize);

      if (!qrInstanceRef.current) {
        const instance = new QRCodeStylingCtor(opts);
        qrInstanceRef.current = instance;
        previewRef.current.innerHTML = '';
        instance.append(previewRef.current);
      } else {
        qrInstanceRef.current.update(opts);
      }
    };

    renderPreview().catch((err) => console.error('QR render failed:', err));
    return () => {
      cancelled = true;
    };
  }, [tab, computedPayload, size, buildQrOptions]);

  // Clear instance ref when switching away from generate tab
  useEffect(() => {
    if (tab !== 'generate') {
      qrInstanceRef.current = null;
    }
  }, [tab]);

  const handleExport = async (ext: 'png' | 'svg') => {
    const { default: QRCodeStylingCtor } = await import('qr-code-styling');
    const exporter = new QRCodeStylingCtor({
      ...buildQrOptions(computedPayload, size),
      type: ext === 'svg' ? 'svg' : 'canvas',
    });
    const raw = await exporter.getRawData(ext);
    if (!raw) return;
    const blob =
      raw instanceof Blob
        ? raw
        : new Blob([new Uint8Array(raw)], {
            type: ext === 'svg' ? 'image/svg+xml' : 'image/png',
          });
    downloadBlob(blob, `qrcode-${size}px.${ext}`);
  };

  const handleBatchZip = async () => {
    if (parsedBatchItems.length === 0) return;
    setBatchBusy(true);
    setBatchStatus(`Generating ${parsedBatchItems.length} QR codes...`);
    try {
      const [{ default: QRCodeStylingCtor }, { default: JSZip }] = await Promise.all([
        import('qr-code-styling'),
        import('jszip'),
      ]);
      const zip = new JSZip();
      for (let i = 0; i < parsedBatchItems.length; i++) {
        const payload = parsedBatchItems[i];
        const instance = new QRCodeStylingCtor({
          ...buildQrOptions(payload, size),
          type: batchFormat === 'svg' ? 'svg' : 'canvas',
        });
        const raw = await instance.getRawData(batchFormat);
        if (raw) {
          const fname = `${sanitizeFilename(payload, i)}.${batchFormat}`;
          zip.file(fname, raw);
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, `qr-batch-${parsedBatchItems.length}.zip`);
      setBatchStatus(`Exported ${parsedBatchItems.length} files as .zip`);
    } catch (err) {
      setBatchStatus(`Batch failed: ${(err as Error).message}`);
    } finally {
      setBatchBusy(false);
    }
  };

  const handleLogoUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setLogoName(file.name);
        setEcLevel('H');
      }
    };
    reader.readAsDataURL(file);
  };

  const decodeFiles = useCallback((files: File[]) => {
    const file = files[0];
    if (!file) return;
    setDecResult('');
    setDecError('');

    const objectUrl = URL.createObjectURL(file);
    setDecPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return objectUrl;
    });

    const img = new Image();
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setDecError('Could not initialize 2D canvas context.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const { default: jsQR } = await import('jsqr');
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (code) {
          setDecResult(code.data);
          setTab('decode');
        } else {
          setDecError('No QR code detected in this image.');
        }
      } catch (err) {
        setDecError(`Decode failed: ${(err as Error).message}`);
      }
    };
    img.onerror = () => {
      setDecError('Failed to load image file.');
    };
    img.src = objectUrl;
  }, []);

  useEffect(() => {
    return () => {
      if (decPreviewUrl) URL.revokeObjectURL(decPreviewUrl);
    };
  }, [decPreviewUrl]);

  const copyDecoded = () => {
    if (!decResult) return;
    navigator.clipboard.writeText(decResult);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="QR Generator & Scanner"
        subtitle="Styled QR studio for URLs, Wi-Fi, vCard & batch ZIP export, plus local jsQR scanner"
        icon="QrCode"
        meta={tab === 'generate' ? `${size}x${size}px` : 'jsQR'}
        actions={
          <div className="flex items-center px-2 py-1">
            <Segmented<MainTab>
              value={tab}
              onChange={setTab}
              columns={2}
              options={[
                { value: 'generate', label: 'Generate' },
                { value: 'decode', label: 'Scan / Decode' },
              ]}
            />
          </div>
        }
      />

      {tab === 'generate' ? (
        <WorkbenchSplit
          left={
            <div className="space-y-5">
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                  Payload Mode
                </div>
                <Segmented<PayloadMode>
                  value={mode}
                  onChange={setMode}
                  columns={4}
                  options={[
                    { value: 'text', label: 'URL / Text' },
                    { value: 'wifi', label: 'Wi-Fi' },
                    { value: 'vcard', label: 'vCard' },
                    { value: 'batch', label: 'Batch ZIP' },
                  ]}
                />
              </div>

              {mode === 'text' && (
                <div className="space-y-2">
                  <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] block">
                    Text or URL Content
                  </label>
                  <textarea
                    className="wb-textarea"
                    rows={5}
                    value={textPayload}
                    onChange={(e) => setTextPayload(e.target.value)}
                    placeholder="https://example.com or arbitrary text..."
                  />
                </div>
              )}

              {mode === 'wifi' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Network SSID
                    </label>
                    <input
                      className="wb-input"
                      value={wifiSsid}
                      onChange={(e) => setWifiSsid(e.target.value)}
                      placeholder="MyOfficeWiFi"
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Security
                    </label>
                    <select
                      className="wb-select"
                      value={wifiAuth}
                      onChange={(e) => setWifiAuth(e.target.value as WifiAuth)}
                    >
                      <option value="WPA">WPA / WPA2 / WPA3</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">None (Open)</option>
                    </select>
                  </div>
                  {wifiAuth !== 'nopass' && (
                    <div className="sm:col-span-2">
                      <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                        Password
                      </label>
                      <input
                        className="wb-input font-mono"
                        value={wifiPassword}
                        onChange={(e) => setWifiPassword(e.target.value)}
                        placeholder="Network passphrase"
                      />
                    </div>
                  )}
                  <label className="sm:col-span-2 flex items-center gap-2 font-mono text-xs text-[var(--fg)] cursor-pointer select-none pt-1">
                    <input
                      type="checkbox"
                      checked={wifiHidden}
                      onChange={(e) => setWifiHidden(e.target.checked)}
                    />
                    Hidden SSID
                  </label>
                </div>
              )}

              {mode === 'vcard' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      First Name
                    </label>
                    <input
                      className="wb-input"
                      value={vcFirst}
                      onChange={(e) => setVcFirst(e.target.value)}
                      placeholder="Ada"
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Last Name
                    </label>
                    <input
                      className="wb-input"
                      value={vcLast}
                      onChange={(e) => setVcLast(e.target.value)}
                      placeholder="Lovelace"
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Organization
                    </label>
                    <input
                      className="wb-input"
                      value={vcOrg}
                      onChange={(e) => setVcOrg(e.target.value)}
                      placeholder="Analytical Engines Ltd."
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Phone
                    </label>
                    <input
                      className="wb-input font-mono"
                      value={vcPhone}
                      onChange={(e) => setVcPhone(e.target.value)}
                      placeholder="+66 80 000 0000"
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Email
                    </label>
                    <input
                      className="wb-input"
                      value={vcEmail}
                      onChange={(e) => setVcEmail(e.target.value)}
                      placeholder="ada@example.com"
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                      Website
                    </label>
                    <input
                      className="wb-input"
                      value={vcUrl}
                      onChange={(e) => setVcUrl(e.target.value)}
                      placeholder="https://example.com"
                    />
                  </div>
                </div>
              )}

              {mode === 'batch' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                      Lines to Encode ({parsedBatchItems.length})
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[var(--muted-fg)]">Format</span>
                      <select
                        className="wb-select py-1 px-2 text-xs w-auto"
                        value={batchFormat}
                        onChange={(e) => setBatchFormat(e.target.value as 'png' | 'svg')}
                      >
                        <option value="png">PNG</option>
                        <option value="svg">SVG</option>
                      </select>
                    </div>
                  </div>
                  <textarea
                    className="wb-textarea"
                    rows={6}
                    value={batchLines}
                    onChange={(e) => setBatchLines(e.target.value)}
                    placeholder="One URL or payload per line..."
                  />
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      className="wb-btn-primary"
                      disabled={batchBusy || parsedBatchItems.length === 0}
                      onClick={handleBatchZip}
                    >
                      <Archive className="w-4 h-4" />
                      {batchBusy ? 'Building ZIP...' : `Export ${parsedBatchItems.length} QR Codes (.zip)`}
                    </button>
                    {batchStatus && (
                      <span className="font-mono text-xs text-[var(--muted-fg)]">{batchStatus}</span>
                    )}
                  </div>
                </div>
              )}

              {/* Style Controls */}
              <div className="border-t border-[var(--border)] pt-4 space-y-4">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Geometry & Style
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                      Dot Style
                    </label>
                    <select
                      className="wb-select text-xs"
                      value={dotType}
                      onChange={(e) => setDotType(e.target.value as DotType)}
                    >
                      {DOT_STYLES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                      Corner Frame
                    </label>
                    <select
                      className="wb-select text-xs"
                      value={cornerSquareType}
                      onChange={(e) => setCornerSquareType(e.target.value as CornerSquareType)}
                    >
                      {CORNER_SQUARE_STYLES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                      Corner Dot
                    </label>
                    <select
                      className="wb-select text-xs"
                      value={cornerDotType}
                      onChange={(e) => setCornerDotType(e.target.value as CornerDotType)}
                    >
                      {CORNER_DOT_STYLES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                      Foreground
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={fgColor}
                        onChange={(e) => setFgColor(e.target.value)}
                        className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] cursor-pointer shrink-0 p-0.5"
                      />
                      <input
                        className="wb-input font-mono text-xs"
                        value={fgColor}
                        onChange={(e) => setFgColor(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                      Background
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="w-9 h-9 border border-[var(--border)] bg-[var(--bg)] cursor-pointer shrink-0 p-0.5"
                      />
                      <input
                        className="wb-input font-mono text-xs"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-mono text-[11px] text-[var(--muted-fg)] block mb-1">
                      Error Correction
                    </label>
                    <select
                      className="wb-select text-xs"
                      value={logoDataUrl ? 'H' : ecLevel}
                      disabled={Boolean(logoDataUrl)}
                      onChange={(e) => setEcLevel(e.target.value as ErrorCorrectionLevel)}
                    >
                      {EC_LEVELS.map((lv) => (
                        <option key={lv.value} value={lv.value}>
                          {lv.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-1">
                  <div>
                    <div className="flex justify-between font-mono text-xs mb-1.5">
                      <span className="text-[var(--muted-fg)]">Export Size</span>
                      <span className="tabular-nums font-semibold">{size} px</span>
                    </div>
                    <input
                      type="range"
                      min={160}
                      max={1024}
                      step={32}
                      value={size}
                      onChange={(e) => setSize(Number(e.target.value))}
                      className="app-slider"
                    />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handleLogoUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      className="wb-btn text-xs"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {logoDataUrl ? 'Replace Logo' : 'Add Center Logo'}
                    </button>
                    {logoDataUrl && (
                      <button
                        type="button"
                        className="wb-btn-ghost text-xs text-[var(--danger)]"
                        onClick={() => {
                          setLogoDataUrl('');
                          setLogoName('');
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove ({logoName.slice(0, 12)})
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          }
          right={
            <>
              <WorkbenchSection title="Live Preview">
                <div className="checker-bg border border-[var(--border)] p-6 flex items-center justify-center min-h-[340px]">
                  <div
                    ref={previewRef}
                    className="inline-flex items-center justify-center border border-[var(--border)] bg-white"
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="wb-btn-primary flex-1"
                    onClick={() => handleExport('png')}
                  >
                    <Download className="w-4 h-4" />
                    Download PNG
                  </button>
                  <button
                    type="button"
                    className="wb-btn flex-1"
                    onClick={() => handleExport('svg')}
                  >
                    <Download className="w-4 h-4" />
                    Download SVG
                  </button>
                </div>
              </WorkbenchSection>

              <WorkbenchSection title="Encoded Payload">
                <pre className="font-mono text-xs bg-[var(--bg)] border border-[var(--border)] p-3 whitespace-pre-wrap break-all text-[var(--muted-fg)] max-h-36 overflow-auto scrollbar-thin">
                  {computedPayload}
                </pre>
              </WorkbenchSection>
            </>
          }
        />
      ) : (
        <div className="p-4 md:p-6 space-y-5">
          <DropZone
            accept="image/*"
            onFiles={decodeFiles}
            label="Drop QR code image here, click to browse, or press Ctrl+V to paste"
            hint="Supports PNG, JPG, WebP, GIF, SVG"
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {decPreviewUrl && (
              <div className="lg:col-span-5 border border-[var(--border)] bg-[var(--bg)] p-4 flex flex-col items-center justify-center">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-3 self-start">
                  Scanned Image
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={decPreviewUrl}
                  alt="Uploaded QR code"
                  className="max-h-64 object-contain border border-[var(--border)]"
                />
              </div>
            )}

            <div className={decPreviewUrl ? 'lg:col-span-7' : 'lg:col-span-12'}>
              {decResult && (
                <div className="border border-[var(--border-strong)] bg-[var(--bg)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--success)]">
                      <ScanLine className="w-4 h-4" />
                      QR Code Decoded
                    </span>
                    <div className="flex items-center gap-2">
                      <button type="button" className="wb-btn text-xs py-1 px-2.5" onClick={copyDecoded}>
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                      {/^https?:\/\//i.test(decResult) && (
                        <a
                          href={decResult}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="wb-btn-primary text-xs py-1 px-2.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open URL
                        </a>
                      )}
                    </div>
                  </div>
                  <pre className="font-mono text-xs bg-[var(--card)] border border-[var(--border)] p-3 whitespace-pre-wrap break-all text-[var(--fg)]">
                    {decResult}
                  </pre>
                </div>
              )}

              {decError && (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--danger)] flex items-center gap-2">
                  <QrCode className="w-4 h-4 shrink-0" />
                  {decError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </WorkbenchFrame>
  );
}
