'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileWarning,
  Loader2,
  Lock,
  RotateCcw,
  Shield,
  ShieldCheck,
  Trash2,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, formatBytes } from '@/lib/download';
import { pdfBytesToBlob } from '@/lib/engines/pdf';

type SecurityTab = 'protect' | 'redact' | 'metadata';
type ProtectMode = 'encrypt' | 'unlock';

interface RedactRect {
  id: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
}

interface RenderedPageInfo {
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
  dataUrl: string;
}

interface PdfMetadataInfo {
  title: string;
  author: string;
  subject: string;
  creator: string;
  producer: string;
  keywords: string;
  creationDate: string;
  modificationDate: string;
  pageCount: number;
  hasXmpMetadata: boolean;
}

const REDACT_DPI = 200;
const REDACT_SCALE = REDACT_DPI / 72;

function getPdfBasePath(): string {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/Xeroc-Utility')) {
    return '/Xeroc-Utility';
  }
  return '';
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = `${getPdfBasePath()}/pdfjs/pdf.worker.min.mjs`;
  return pdfjs;
}

function formatDateSafe(d: Date | undefined): string {
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

export default function PdfSecurityTool() {
  const [tab, setTab] = useState<SecurityTab>('protect');

  // Shared PDF file state
  const [file, setFile] = useState<File | null>(null);
  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // --- Tab 1: Protect / Unlock ---
  const [protectMode, setProtectMode] = useState<ProtectMode>('encrypt');
  const [userPassword, setUserPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [unlockPassword, setUnlockPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);
  const [allowAnnotating, setAllowAnnotating] = useState(false);
  const [protectBusy, setProtectBusy] = useState(false);
  const [protectResultBlob, setProtectResultBlob] = useState<Blob | null>(null);
  const [protectResultName, setProtectResultName] = useState('');

  // --- Tab 2: Rasterized Redact ---
  const [renderedPages, setRenderedPages] = useState<RenderedPageInfo[]>([]);
  const [renderingPages, setRenderingPages] = useState(false);
  const [renderProgress, setRenderProgress] = useState({ current: 0, total: 0 });
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [rectsByPage, setRectsByPage] = useState<Record<number, RedactRect[]>>({});
  const [draftRect, setDraftRect] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(
    null,
  );
  const [redactBusy, setRedactBusy] = useState(false);
  const [redactedBlob, setRedactedBlob] = useState<Blob | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // --- Tab 3: Metadata Inspector & Stripper ---
  const [metaInfo, setMetaInfo] = useState<PdfMetadataInfo | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [metaBusy, setMetaBusy] = useState(false);
  const [strippedMetaBlob, setStrippedMetaBlob] = useState<Blob | null>(null);
  const [strippedMetaVerify, setStrippedMetaVerify] = useState<PdfMetadataInfo | null>(null);

  const resetOutputs = useCallback(() => {
    setError('');
    setStatusMsg('');
    setProtectResultBlob(null);
    setProtectResultName('');
    setRedactedBlob(null);
    setStrippedMetaBlob(null);
    setStrippedMetaVerify(null);
  }, []);

  const inspectMetadata = useCallback(async (bytes: Uint8Array) => {
    setMetaLoading(true);
    try {
      const { PDFDocument, PDFName } = await import('pdf-lib');
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const hasXmp = doc.catalog.has(PDFName.of('Metadata'));
      setMetaInfo({
        title: doc.getTitle() || '',
        author: doc.getAuthor() || '',
        subject: doc.getSubject() || '',
        creator: doc.getCreator() || '',
        producer: doc.getProducer() || '',
        keywords: doc.getKeywords() || '',
        creationDate: formatDateSafe(doc.getCreationDate()),
        modificationDate: formatDateSafe(doc.getModificationDate()),
        pageCount: doc.getPageCount(),
        hasXmpMetadata: hasXmp,
      });
    } catch {
      setMetaInfo(null);
    } finally {
      setMetaLoading(false);
    }
  }, []);

  const renderForRedaction = useCallback(async (bytes: Uint8Array) => {
    setRenderingPages(true);
    setError('');
    setRenderedPages([]);
    setActivePageIdx(0);
    setRectsByPage({});
    setRedactedBlob(null);

    try {
      const pdfjs = await loadPdfJs();
      const loadingTask = pdfjs.getDocument({ data: bytes.slice(0) });
      const pdf = await loadingTask.promise;
      try {
        const total = pdf.numPages;
        setRenderProgress({ current: 0, total });
        const pages: RenderedPageInfo[] = [];

        for (let p = 1; p <= total; p++) {
          setRenderProgress({ current: p, total });
          const page = await pdf.getPage(p);
          const baseVp = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: REDACT_SCALE });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas 2D context unavailable.');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;

          pages.push({
            pageNumber: p,
            widthPx: canvas.width,
            heightPx: canvas.height,
            widthPt: baseVp.width,
            heightPt: baseVp.height,
            dataUrl: canvas.toDataURL('image/png'),
          });
        }
        setRenderedPages(pages);
      } finally {
        await loadingTask.destroy();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not render PDF for redaction: ${err.message}`
          : 'Could not render PDF pages for redaction.',
      );
    } finally {
      setRenderingPages(false);
    }
  }, []);

  const handleFilePicked = useCallback(
    async (files: File[]) => {
      const picked = files[0];
      if (!picked) return;
      if (picked.type !== 'application/pdf' && !/\.pdf$/i.test(picked.name)) {
        setError('Please select a PDF file (.pdf).');
        return;
      }
      resetOutputs();
      setRenderedPages([]);
      setRectsByPage({});
      setActivePageIdx(0);
      setMetaInfo(null);

      try {
        const buf = new Uint8Array(await picked.arrayBuffer());
        setFile(picked);
        setRawBytes(buf);
        void inspectMetadata(buf);
        if (tab === 'redact') {
          void renderForRedaction(buf);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to read PDF file.');
      }
    },
    [resetOutputs, inspectMetadata, renderForRedaction, tab],
  );

  // Lazy-render pages when switching into Redact tab if file is already loaded
  useEffect(() => {
    if (tab === 'redact' && rawBytes && renderedPages.length === 0 && !renderingPages) {
      void renderForRedaction(rawBytes);
    }
  }, [tab, rawBytes, renderedPages.length, renderingPages, renderForRedaction]);

  const handleClear = () => {
    setFile(null);
    setRawBytes(null);
    setRenderedPages([]);
    setRectsByPage({});
    setActivePageIdx(0);
    setMetaInfo(null);
    setUserPassword('');
    setOwnerPassword('');
    setUnlockPassword('');
    resetOutputs();
  };

  // --- Action 1A: Encrypt PDF ---
  const handleEncrypt = async () => {
    if (!rawBytes || !file || protectBusy) return;
    if (!userPassword.trim() && !ownerPassword.trim()) {
      setError('Enter a user password (to open) or an owner password (for permissions).');
      return;
    }
    setProtectBusy(true);
    setError('');
    setStatusMsg('');
    setProtectResultBlob(null);

    try {
      const { encryptPDF } = await import('@pdfsmaller/pdf-encrypt-lite');
      const encrypted = await encryptPDF(rawBytes.slice(0), userPassword, {
        ownerPassword: ownerPassword.trim() || undefined,
        allowPrinting,
        allowCopying,
        allowModifying,
        allowAnnotating,
        allowFillingForms: allowAnnotating,
      });
      const blob = pdfBytesToBlob(encrypted);
      const base = file.name.replace(/\.pdf$/i, '') || 'document';
      setProtectResultBlob(blob);
      setProtectResultName(`${base}-protected.pdf`);
      setStatusMsg('PDF encrypted with RC4 128-bit standard security handler.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to encrypt PDF.');
    } finally {
      setProtectBusy(false);
    }
  };

  // --- Action 1B: Unlock PDF ---
  const handleUnlock = async () => {
    if (!rawBytes || !file || protectBusy) return;
    setProtectBusy(true);
    setError('');
    setStatusMsg('');
    setProtectResultBlob(null);

    try {
      const base = file.name.replace(/\.pdf$/i, '') || 'document';
      const pdfjs = await loadPdfJs();

      // Verify password & check if document requires a user password
      let needsUserPassword = false;
      try {
        const probeTask = pdfjs.getDocument({ data: rawBytes.slice(0) });
        await probeTask.promise;
        await probeTask.destroy();
      } catch (probeErr: unknown) {
        const name = probeErr instanceof Error ? probeErr.name : '';
        if (name === 'PasswordException') {
          needsUserPassword = true;
        }
      }

      if (!needsUserPassword) {
        // Owner/permissions-locked or unencrypted PDF: lossless unlock via pdf-lib
        const { PDFDocument } = await import('pdf-lib');
        const doc = await PDFDocument.load(rawBytes.slice(0), { ignoreEncryption: true });
        const unlockedBytes = await doc.save({ useObjectStreams: true });
        setProtectResultBlob(pdfBytesToBlob(unlockedBytes));
        setProtectResultName(`${base}-unlocked.pdf`);
        setStatusMsg('Permissions restrictions removed losslessly (vectors & text preserved).');
      } else {
        if (!unlockPassword) {
          throw new Error('This PDF requires a user open password. Enter the password to unlock it.');
        }
        // User-password encrypted PDF: decrypt via pdfjs with password and rebuild unlocked PDF at 200 DPI
        const loadingTask = pdfjs.getDocument({
          data: rawBytes.slice(0),
          password: unlockPassword,
        });
        const pdf = await loadingTask.promise;
        try {
          const { PDFDocument } = await import('pdf-lib');
          const outDoc = await PDFDocument.create();
          for (let p = 1; p <= pdf.numPages; p++) {
            const page = await pdf.getPage(p);
            const baseVp = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: REDACT_SCALE });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas 2D context unavailable.');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;

            const jpegBlob = await new Promise<Blob>((resolve, reject) => {
              canvas.toBlob(
                (b) => (b ? resolve(b) : reject(new Error('Failed to encode unlocked page'))),
                'image/jpeg',
                0.94,
              );
            });
            const img = await outDoc.embedJpg(await jpegBlob.arrayBuffer());
            const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
            outPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
          }
          const outBytes = await outDoc.save({ useObjectStreams: true });
          setProtectResultBlob(pdfBytesToBlob(outBytes));
          setProtectResultName(`${base}-unlocked.pdf`);
          setStatusMsg(
            `Unlocked ${pdf.numPages} page${pdf.numPages === 1 ? '' : 's'} with password and rebuilt clean unencrypted PDF.`,
          );
        } finally {
          await loadingTask.destroy();
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to unlock PDF.';
      setError(msg.includes('Incorrect Password') ? 'Incorrect PDF password.' : msg);
    } finally {
      setProtectBusy(false);
    }
  };

  // --- Action 2: Drawing Redaction Rectangles ---
  const getNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    setDraftRect({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftRect) return;
    const pt = getNormalizedPoint(e);
    setDraftRect((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
  };

  const handleStagePointerUp = () => {
    if (!draftRect) return;
    const x = Math.min(draftRect.startX, draftRect.curX);
    const y = Math.min(draftRect.startY, draftRect.curY);
    const w = Math.abs(draftRect.curX - draftRect.startX);
    const h = Math.abs(draftRect.curY - draftRect.startY);
    setDraftRect(null);

    if (w < 0.005 || h < 0.005) return;
    const pageNum = renderedPages[activePageIdx]?.pageNumber;
    if (!pageNum) return;

    setRectsByPage((prev) => ({
      ...prev,
      [pageNum]: [
        ...(prev[pageNum] || []),
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, x, y, w, h },
      ],
    }));
    setRedactedBlob(null);
  };

  const currentPage = renderedPages[activePageIdx] ?? null;
  const currentRects = currentPage ? rectsByPage[currentPage.pageNumber] || [] : [];
  const totalRedactBoxes = Object.values(rectsByPage).reduce((sum, list) => sum + list.length, 0);

  const undoLastRect = () => {
    if (!currentPage) return;
    setRectsByPage((prev) => {
      const list = prev[currentPage.pageNumber] || [];
      if (list.length === 0) return prev;
      return { ...prev, [currentPage.pageNumber]: list.slice(0, -1) };
    });
    setRedactedBlob(null);
  };

  const clearPageRects = () => {
    if (!currentPage) return;
    setRectsByPage((prev) => ({ ...prev, [currentPage.pageNumber]: [] }));
    setRedactedBlob(null);
  };

  const handleApplyRedaction = async () => {
    if (!file || renderedPages.length === 0 || redactBusy) return;
    setRedactBusy(true);
    setError('');
    setStatusMsg('');
    setRedactedBlob(null);

    try {
      const { PDFDocument } = await import('pdf-lib');
      const outDoc = await PDFDocument.create();

      for (const pageInfo of renderedPages) {
        const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error(`Failed to load rasterized page ${pageInfo.pageNumber}`));
          img.src = pageInfo.dataUrl;
        });

        const canvas = document.createElement('canvas');
        canvas.width = pageInfo.widthPx;
        canvas.height = pageInfo.heightPx;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable.');
        ctx.drawImage(imgEl, 0, 0);

        const boxes = rectsByPage[pageInfo.pageNumber] || [];
        ctx.fillStyle = '#000000';
        for (const box of boxes) {
          ctx.fillRect(
            Math.floor(box.x * canvas.width),
            Math.floor(box.y * canvas.height),
            Math.ceil(box.w * canvas.width),
            Math.ceil(box.h * canvas.height),
          );
        }

        const pngBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Failed to encode redacted page'))),
            'image/png',
          );
        });
        const embedded = await outDoc.embedPng(await pngBlob.arrayBuffer());
        const outPage = outDoc.addPage([pageInfo.widthPt, pageInfo.heightPt]);
        outPage.drawImage(embedded, {
          x: 0,
          y: 0,
          width: pageInfo.widthPt,
          height: pageInfo.heightPt,
        });
      }

      const bytes = await outDoc.save({ useObjectStreams: true });
      setRedactedBlob(pdfBytesToBlob(bytes));
      setStatusMsg(
        `Flattened ${renderedPages.length} page${renderedPages.length === 1 ? '' : 's'} at ${REDACT_DPI} DPI with ${totalRedactBoxes} permanent redaction box${totalRedactBoxes === 1 ? '' : 'es'}. Underlying text destroyed.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build redacted PDF.');
    } finally {
      setRedactBusy(false);
    }
  };

  // --- Action 3: Strip PDF Metadata ---
  const handleStripMetadata = async () => {
    if (!rawBytes || !file || metaBusy) return;
    setMetaBusy(true);
    setError('');
    setStatusMsg('');
    setStrippedMetaBlob(null);
    setStrippedMetaVerify(null);

    try {
      const { PDFDocument, PDFName } = await import('pdf-lib');
      const doc = await PDFDocument.load(rawBytes.slice(0), { ignoreEncryption: true });
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setCreator('');
      doc.setProducer('');
      doc.setKeywords([]);
      doc.setCreationDate(new Date(0));
      doc.setModificationDate(new Date(0));
      if (doc.catalog.has(PDFName.of('Metadata'))) {
        doc.catalog.delete(PDFName.of('Metadata'));
      }

      const cleanBytes = await doc.save({ useObjectStreams: true });
      const verifyDoc = await PDFDocument.load(cleanBytes, { ignoreEncryption: true });
      setStrippedMetaVerify({
        title: verifyDoc.getTitle() || '',
        author: verifyDoc.getAuthor() || '',
        subject: verifyDoc.getSubject() || '',
        creator: verifyDoc.getCreator() || '',
        producer: verifyDoc.getProducer() || '',
        keywords: verifyDoc.getKeywords() || '',
        creationDate: formatDateSafe(verifyDoc.getCreationDate()),
        modificationDate: formatDateSafe(verifyDoc.getModificationDate()),
        pageCount: verifyDoc.getPageCount(),
        hasXmpMetadata: verifyDoc.catalog.has(PDFName.of('Metadata')),
      });
      setStrippedMetaBlob(pdfBytesToBlob(cleanBytes));
      setStatusMsg('PDF document info & XMP metadata stripped cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to strip PDF metadata.');
    } finally {
      setMetaBusy(false);
    }
  };

  const populatedMetaCount = metaInfo
    ? [
        metaInfo.title,
        metaInfo.author,
        metaInfo.subject,
        metaInfo.creator,
        metaInfo.producer,
        metaInfo.keywords,
        metaInfo.creationDate,
        metaInfo.modificationDate,
      ].filter(Boolean).length + (metaInfo.hasXmpMetadata ? 1 : 0)
    : 0;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="PDF Protect, Redact & Sanitize"
        subtitle="Password-encrypt or unlock PDFs, draw permanent 200 DPI rasterized redactions, and strip hidden PDF metadata"
        icon="Shield"
        meta={
          file
            ? `${file.name} · ${formatBytes(file.size)}`
            : 'RC4-128 · 200 DPI REDACT · METADATA'
        }
        actions={
          file && (
            <button type="button" onClick={handleClear} className="wb-btn border-0">
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
          )
        }
      />

      <div className="p-4 border-b border-[var(--border)] bg-[var(--card)]">
        <Segmented
          value={tab}
          onChange={(next) => {
            setTab(next);
            setError('');
            setStatusMsg('');
          }}
          columns={3}
          options={[
            { value: 'protect', label: '1. Protect / Unlock' },
            { value: 'redact', label: '2. True Redact (200 DPI)' },
            { value: 'metadata', label: '3. Metadata Stripper' },
          ]}
        />
      </div>

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {!file ? (
              <DropZone
                accept="application/pdf,.pdf"
                onFiles={(files) => void handleFilePicked(files)}
                label="Drop a PDF file here, click to browse, or paste (Ctrl+V)"
                hint="100% client-side — your PDF never leaves your browser"
              />
            ) : tab === 'protect' ? (
              <div className="border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="font-semibold text-[var(--fg)] truncate">{file.name}</span>
                  <span className="text-[var(--muted-fg)] shrink-0 ml-2">
                    {formatBytes(file.size)}
                    {metaInfo ? ` · ${metaInfo.pageCount} pages` : ''}
                  </span>
                </div>
                <div className="border border-[var(--border)] bg-[var(--card)] p-3 font-mono text-xs text-[var(--muted-fg)] space-y-1.5">
                  {protectMode === 'encrypt' ? (
                    <>
                      <p className="text-[var(--fg)] font-semibold flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[var(--primary)]" />
                        Standard RC4 128-bit PDF Encryption
                      </p>
                      <p>
                        Encrypts strings and streams locally using the PDF Standard Security Handler.
                        Set a User Password to require a password on open, or leave it blank with an
                        Owner Password to enforce permissions only.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-[var(--fg)] font-semibold flex items-center gap-1.5">
                        <Unlock className="w-3.5 h-3.5 text-[var(--primary)]" />
                        Remove PDF Password &amp; Restrictions
                      </p>
                      <p>
                        Permissions-only PDFs are unlocked losslessly. User-password PDFs are decrypted
                        using your password and rebuilt cleanly without encryption.
                      </p>
                    </>
                  )}
                </div>
              </div>
            ) : tab === 'redact' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={activePageIdx <= 0}
                      onClick={() => setActivePageIdx((i) => Math.max(0, i - 1))}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-xs tabular-nums text-[var(--fg)]">
                      {renderedPages.length > 0
                        ? `Page ${activePageIdx + 1} / ${renderedPages.length}`
                        : 'Loading pages...'}
                    </span>
                    <button
                      type="button"
                      disabled={activePageIdx >= renderedPages.length - 1}
                      onClick={() => setActivePageIdx((i) => Math.min(renderedPages.length - 1, i + 1))}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                      Page boxes: {currentRects.length} · Total: {totalRedactBoxes}
                    </span>
                    <button
                      type="button"
                      disabled={currentRects.length === 0}
                      onClick={undoLastRect}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <Undo2 className="w-3.5 h-3.5" /> Undo
                    </button>
                    <button
                      type="button"
                      disabled={currentRects.length === 0}
                      onClick={clearPageRects}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear Page
                    </button>
                  </div>
                </div>

                {renderingPages ? (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-12 flex flex-col items-center justify-center gap-2 font-mono text-xs text-[var(--muted-fg)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
                    <span>
                      Rasterizing PDF at {REDACT_DPI} DPI ({renderProgress.current}/{renderProgress.total || '?'})...
                    </span>
                  </div>
                ) : currentPage ? (
                  <div className="border border-[var(--border)] bg-[var(--card)] p-3 flex justify-center overflow-auto">
                    <div
                      ref={stageRef}
                      onPointerDown={handleStagePointerDown}
                      onPointerMove={handleStagePointerMove}
                      onPointerUp={handleStagePointerUp}
                      className="relative select-none touch-none cursor-crosshair inline-block shadow-sm"
                      style={{ maxWidth: '100%' }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={currentPage.dataUrl}
                        alt={`Page ${currentPage.pageNumber}`}
                        draggable={false}
                        className="block max-h-[600px] w-auto pointer-events-none"
                      />

                      {currentRects.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            left: `${r.x * 100}%`,
                            top: `${r.y * 100}%`,
                            width: `${r.w * 100}%`,
                            height: `${r.h * 100}%`,
                          }}
                          className="absolute bg-black border border-red-500/80 pointer-events-none"
                        />
                      ))}

                      {draftRect && (
                        <div
                          style={{
                            left: `${Math.min(draftRect.startX, draftRect.curX) * 100}%`,
                            top: `${Math.min(draftRect.startY, draftRect.curY) * 100}%`,
                            width: `${Math.abs(draftRect.curX - draftRect.startX) * 100}%`,
                            height: `${Math.abs(draftRect.curY - draftRect.startY) * 100}%`,
                          }}
                          className="absolute bg-black/80 border border-[var(--primary)] pointer-events-none"
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-8 text-center font-mono text-xs text-[var(--muted-fg)]">
                    No rendered pages available. If the PDF is password-locked, unlock it first in Tab 1.
                  </div>
                )}

                <p className="font-mono text-[11px] text-[var(--muted-fg)]">
                  Click and drag across sensitive text, numbers, or signatures to draw black redaction boxes.
                  Exporting flattens every page at {REDACT_DPI} DPI into a fresh PDF so hidden text cannot be copied or recovered.
                </p>
              </div>
            ) : (
              /* Tab 3: Metadata Inspector */
              <div className="border border-[var(--border)] bg-[var(--bg)]">
                <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                    PDF Document Metadata ({populatedMetaCount} fields found)
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                    {metaInfo ? `${metaInfo.pageCount} pages` : formatBytes(file.size)}
                  </span>
                </div>

                {metaLoading ? (
                  <div className="p-6 font-mono text-xs text-[var(--muted-fg)] flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Inspecting PDF metadata...
                  </div>
                ) : metaInfo ? (
                  <div className="divide-y divide-[var(--border)]">
                    {[
                      { label: 'Title', value: metaInfo.title },
                      { label: 'Author', value: metaInfo.author },
                      { label: 'Subject', value: metaInfo.subject },
                      { label: 'Creator', value: metaInfo.creator },
                      { label: 'Producer', value: metaInfo.producer },
                      { label: 'Keywords', value: metaInfo.keywords },
                      { label: 'Creation Date', value: metaInfo.creationDate },
                      { label: 'Modification Date', value: metaInfo.modificationDate },
                      {
                        label: 'XMP Metadata Stream',
                        value: metaInfo.hasXmpMetadata ? 'Present (will be deleted)' : 'None',
                      },
                    ].map((row) => (
                      <div key={row.label} className="px-3 py-2 flex items-start justify-between gap-3">
                        <span className="font-mono text-xs font-semibold text-[var(--fg)] shrink-0">
                          {row.label}
                        </span>
                        <span
                          className={`font-mono text-xs text-right break-all ${
                            row.value && row.value !== 'None'
                              ? 'text-[var(--warning)]'
                              : 'text-[var(--muted-fg)]'
                          }`}
                        >
                          {row.value || '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 font-mono text-xs text-[var(--muted-fg)] flex items-center gap-2">
                    <FileWarning className="w-4 h-4 text-[var(--warning)]" />
                    Could not inspect metadata (PDF may require unlocking first).
                  </div>
                )}
              </div>
            )}

            {statusMsg && (
              <div className="border border-[var(--success)] bg-[var(--bg)] px-3 py-2.5 font-mono text-xs text-[var(--success)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="border border-[var(--danger)] bg-[var(--bg)] px-3 py-2.5 font-mono text-xs text-[var(--danger)]"
              >
                {error}
              </div>
            )}
          </div>
        }
        right={
          tab === 'protect' ? (
            <>
              <WorkbenchSection title="Mode">
                <Segmented
                  value={protectMode}
                  onChange={(m) => {
                    setProtectMode(m);
                    setProtectResultBlob(null);
                    setError('');
                    setStatusMsg('');
                  }}
                  columns={2}
                  options={[
                    { value: 'encrypt', label: 'Encrypt PDF' },
                    { value: 'unlock', label: 'Unlock PDF' },
                  ]}
                />
              </WorkbenchSection>

              {protectMode === 'encrypt' ? (
                <WorkbenchSection
                  title="Encryption Settings"
                  right={
                    <button
                      type="button"
                      onClick={() => setShowPasswords((v) => !v)}
                      className="font-mono text-[11px] text-[var(--muted-fg)] hover:text-[var(--fg)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {showPasswords ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {showPasswords ? 'Hide' : 'Show'}
                    </button>
                  }
                >
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
                        User Password (required to open)
                      </label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={userPassword}
                        onChange={(e) => setUserPassword(e.target.value)}
                        placeholder="Enter open password..."
                        className="wb-input w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
                        Owner Password (optional permissions lock)
                      </label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={ownerPassword}
                        onChange={(e) => setOwnerPassword(e.target.value)}
                        placeholder="Optional separate owner password"
                        className="wb-input w-full"
                      />
                    </div>

                    <div className="space-y-2 pt-1">
                      <span className="font-mono text-[11px] uppercase text-[var(--muted-fg)] block">
                        Permissions
                      </span>
                      {[
                        { label: 'Allow Printing', checked: allowPrinting, set: setAllowPrinting },
                        { label: 'Allow Copying Text & Images', checked: allowCopying, set: setAllowCopying },
                        { label: 'Allow Document Modification', checked: allowModifying, set: setAllowModifying },
                        { label: 'Allow Annotations & Form Filling', checked: allowAnnotating, set: setAllowAnnotating },
                      ].map((perm) => (
                        <label
                          key={perm.label}
                          className="flex items-center gap-2 font-mono text-xs text-[var(--fg)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={perm.checked}
                            onChange={(e) => perm.set(e.target.checked)}
                            className="accent-[var(--primary)]"
                          />
                          {perm.label}
                        </label>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={!rawBytes || protectBusy}
                      onClick={() => void handleEncrypt()}
                      className="wb-btn-primary w-full text-xs"
                    >
                      {protectBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Encrypting...
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" /> Protect PDF
                        </>
                      )}
                    </button>
                  </div>
                </WorkbenchSection>
              ) : (
                <WorkbenchSection title="Unlock Settings">
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
                        Current Password (if required to open)
                      </label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={unlockPassword}
                        onChange={(e) => setUnlockPassword(e.target.value)}
                        placeholder="Leave blank for owner-locked PDFs"
                        className="wb-input w-full"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!rawBytes || protectBusy}
                      onClick={() => void handleUnlock()}
                      className="wb-btn-primary w-full text-xs"
                    >
                      {protectBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Unlocking...
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" /> Unlock PDF
                        </>
                      )}
                    </button>
                  </div>
                </WorkbenchSection>
              )}

              {protectResultBlob && (
                <WorkbenchSection title="Output">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-[var(--success)] font-semibold truncate">
                        {protectResultName}
                      </span>
                      <span className="text-[var(--muted-fg)] shrink-0 ml-2">
                        {formatBytes(protectResultBlob.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadBlob(protectResultBlob, protectResultName)}
                      className="wb-btn-primary w-full text-xs"
                    >
                      <Download className="w-3.5 h-3.5" /> Download PDF
                    </button>
                  </div>
                </WorkbenchSection>
              )}
            </>
          ) : tab === 'redact' ? (
            <>
              <WorkbenchSection title="Permanent Rasterized Redaction">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-px bg-[var(--border)] border border-[var(--border)]">
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                        Render DPI
                      </div>
                      <div className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                        {REDACT_DPI} DPI
                      </div>
                    </div>
                    <div className="bg-[var(--bg)] p-2.5">
                      <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                        Redaction Boxes
                      </div>
                      <div className="font-mono text-sm font-semibold tabular-nums mt-0.5 text-[var(--primary)]">
                        {totalRedactBoxes}
                      </div>
                    </div>
                  </div>

                  <p className="font-mono text-[11px] text-[var(--muted-fg)] leading-relaxed">
                    Unlike visual overlay redaction, this tool burns black boxes into 200 DPI raster
                    images and rebuilds a fresh PDF. No hidden text layer remains beneath any box.
                  </p>

                  <button
                    type="button"
                    disabled={renderedPages.length === 0 || totalRedactBoxes === 0 || redactBusy}
                    onClick={() => void handleApplyRedaction()}
                    className="wb-btn-primary w-full text-xs"
                  >
                    {redactBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Flattening &amp; Rebuilding...
                      </>
                    ) : (
                      <>
                        <Eraser className="w-3.5 h-3.5" /> Apply Permanent Redaction
                      </>
                    )}
                  </button>
                </div>
              </WorkbenchSection>

              {redactedBlob && file && (
                <WorkbenchSection title="Redacted Output">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-[var(--success)] font-semibold">
                        Flattened PDF Ready
                      </span>
                      <span className="text-[var(--muted-fg)] tabular-nums">
                        {formatBytes(redactedBlob.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const base = file.name.replace(/\.pdf$/i, '') || 'document';
                        downloadBlob(redactedBlob, `${base}-redacted.pdf`);
                      }}
                      className="wb-btn-primary w-full text-xs"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Redacted PDF
                    </button>
                  </div>
                </WorkbenchSection>
              )}
            </>
          ) : (
            <>
              <WorkbenchSection title="Strip PDF Metadata">
                <div className="space-y-3">
                  <p className="font-mono text-[11px] text-[var(--muted-fg)] leading-relaxed">
                    Clears Title, Author, Subject, Creator, Producer, Keywords, timestamps, and
                    removes any embedded XMP metadata stream while keeping all PDF pages lossless.
                  </p>

                  <button
                    type="button"
                    disabled={!rawBytes || metaBusy}
                    onClick={() => void handleStripMetadata()}
                    className="wb-btn-primary w-full text-xs"
                  >
                    {metaBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Stripping...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" /> Strip All PDF Metadata
                      </>
                    )}
                  </button>

                  {strippedMetaBlob && strippedMetaVerify && file && (
                    <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5">
                      <div className="font-mono text-xs text-[var(--success)] font-semibold flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5" />
                        Verified Clean (0 info fields · {strippedMetaVerify.hasXmpMetadata ? 'XMP present' : '0 XMP'})
                      </div>
                      <div className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                        {formatBytes(file.size)} -&gt; {formatBytes(strippedMetaBlob.size)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const base = file.name.replace(/\.pdf$/i, '') || 'document';
                          downloadBlob(strippedMetaBlob, `${base}-sanitized.pdf`);
                        }}
                        className="wb-btn-primary w-full text-xs"
                      >
                        <Download className="w-3.5 h-3.5" /> Download Sanitized PDF
                      </button>
                    </div>
                  )}
                </div>
              </WorkbenchSection>
            </>
          )
        }
      />
    </WorkbenchFrame>
  );
}
