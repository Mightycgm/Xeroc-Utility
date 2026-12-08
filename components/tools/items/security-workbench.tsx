'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileLock2,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import {
  DropZone,
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadBlob, downloadDataUrl, downloadText, formatBytes } from '@/lib/download';
import {
  buildOtpAuthUri,
  createSampleJwt,
  decryptFile,
  decryptText,
  encryptFile,
  encryptText,
  generateAsymmetricKeyPair,
  generateBase32Secret,
  generateTotp,
  inspectJwt,
  isEd25519Supported,
  PBKDF2_DEFAULT_ITERATIONS,
  PII_CATEGORIES,
  redactPii,
  verifyJwtHmac,
  type GeneratedKeyPair,
  type JwtVerifyResult,
  type KeyPairAlgorithm,
  type PiiCategory,
  type RedactionMode,
  type TotpAlgorithm,
  type TotpResult,
} from '@/lib/engines/security-crypto';

type MainTab = 'crypto' | 'keys' | 'jwt' | 'totp' | 'pii';

const SAMPLE_PII_TEXT = `[2026-12-08T10:15:22Z] INFO AuthService: User alice.johnson@acme-corp.io logged in from 203.0.113.42 (IPv6: 2001:0db8:85a3::8a2e:0370:7334)
Contact phone: +66 81-234-5678 / backup (415) 555-0199
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFsaWNlIiwiaWF0IjoxNzE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c
AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
GITHUB_TOKEN=ghp_1234567890abcdef1234567890abcdef1234
Billing card on file: 4532-0151-1283-0366`;

const DEFAULT_PII_ENABLED: Record<PiiCategory, boolean> = {
  email: true,
  phone: true,
  ipv4: true,
  ipv6: true,
  creditCard: true,
  jwt: true,
  apiToken: true,
};

function generateRandomPassphrase(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-';
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes)
    .map((b) => alphabet[b % alphabet.length])
    .join('');
}

export default function SecurityWorkbenchTool() {
  const [tab, setTab] = useState<MainTab>('crypto');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = useCallback((value: string, key: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  }, []);

  // =========================================================================
  // Tab 1: AES-256-GCM Encrypt / Decrypt
  // =========================================================================
  const [cryptoTarget, setCryptoTarget] = useState<'text' | 'file'>('text');
  const [cryptoDir, setCryptoDir] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [textOutput, setTextOutput] = useState('');
  const [cryptoMeta, setCryptoMeta] = useState<string>('');
  const [cryptoError, setCryptoError] = useState<string>('');
  const [cryptoBusy, setCryptoBusy] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileResultInfo, setFileResultInfo] = useState<string>('');

  const handleRunTextCrypto = async () => {
    setCryptoError('');
    setCryptoMeta('');
    if (!textInput.trim()) {
      setCryptoError(cryptoDir === 'encrypt' ? 'Enter plaintext to encrypt.' : 'Paste an XENC1 envelope to decrypt.');
      return;
    }
    if (!passphrase) {
      setCryptoError('Enter a passphrase.');
      return;
    }

    setCryptoBusy(true);
    try {
      if (cryptoDir === 'encrypt') {
        const res = await encryptText(textInput, passphrase, PBKDF2_DEFAULT_ITERATIONS);
        setTextOutput(res.envelope);
        setCryptoMeta(
          `AES-256-GCM · PBKDF2-SHA256 (${res.iterations.toLocaleString()} iter) · Salt ${res.saltHex.slice(0, 12)}… · IV ${res.ivHex}`
        );
      } else {
        const res = await decryptText(textInput, passphrase);
        setTextOutput(res.plaintext);
        setCryptoMeta(`Verified & decrypted · PBKDF2-SHA256 (${res.iterations.toLocaleString()} iter)`);
      }
    } catch (err) {
      setTextOutput('');
      setCryptoError((err as Error).message || 'Operation failed.');
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleRunFileCrypto = async () => {
    setCryptoError('');
    setFileResultInfo('');
    if (!selectedFile) {
      setCryptoError('Select or drop a file first.');
      return;
    }
    if (!passphrase) {
      setCryptoError('Enter a passphrase.');
      return;
    }

    setCryptoBusy(true);
    try {
      if (cryptoDir === 'encrypt') {
        const res = await encryptFile(selectedFile, passphrase, PBKDF2_DEFAULT_ITERATIONS);
        downloadBlob(res.blob, res.filename);
        setFileResultInfo(
          `Encrypted "${selectedFile.name}" (${formatBytes(res.originalSize)}) → "${res.filename}" (${formatBytes(res.encryptedSize)}) · ${res.iterations.toLocaleString()} PBKDF2 iterations.`
        );
      } else {
        const res = await decryptFile(selectedFile, passphrase);
        downloadBlob(res.blob, res.filename);
        setFileResultInfo(
          `Decrypted "${selectedFile.name}" → "${res.filename}" (${formatBytes(res.decryptedSize)}, ${res.mimeType}) · ${res.iterations.toLocaleString()} PBKDF2 iterations.`
        );
      }
    } catch (err) {
      setCryptoError((err as Error).message || 'File operation failed.');
    } finally {
      setCryptoBusy(false);
    }
  };

  // =========================================================================
  // Tab 2: Asymmetric Key Pair Generator
  // =========================================================================
  const [keyAlg, setKeyAlg] = useState<KeyPairAlgorithm>('ECDSA-P256');
  const [keyComment, setKeyComment] = useState('utilityhub@local');
  const [ed25519Supported, setEd25519Supported] = useState<boolean | null>(null);
  const [keyPair, setKeyPair] = useState<GeneratedKeyPair | null>(null);
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState('');

  useEffect(() => {
    let active = true;
    isEd25519Supported().then((ok) => {
      if (active) setEd25519Supported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleGenerateKeys = async () => {
    setKeyError('');
    setKeyBusy(true);
    try {
      const generated = await generateAsymmetricKeyPair(keyAlg, keyComment);
      setKeyPair(generated);
      setShowPrivateKey(false);
    } catch (err) {
      setKeyError((err as Error).message || 'Key generation failed.');
    } finally {
      setKeyBusy(false);
    }
  };

  // =========================================================================
  // Tab 3: JWT Inspector & HMAC Verifier
  // =========================================================================
  const [jwtInput, setJwtInput] = useState('');
  const [jwtSecret, setJwtSecret] = useState('');
  const [jwtSecretB64, setJwtSecretB64] = useState(false);
  const [jwtVerify, setJwtVerify] = useState<JwtVerifyResult | null>(null);

  const jwtInfo = useMemo(() => inspectJwt(jwtInput), [jwtInput]);

  useEffect(() => {
    if (!jwtInfo.validFormat || !jwtSecret) return;
    let cancelled = false;
    verifyJwtHmac(jwtInput, jwtSecret, jwtSecretB64).then((res) => {
      if (!cancelled) setJwtVerify(res);
    });
    return () => {
      cancelled = true;
    };
  }, [jwtInput, jwtSecret, jwtSecretB64, jwtInfo.validFormat]);

  const activeJwtVerify = jwtInfo.validFormat && jwtSecret ? jwtVerify : null;

  const handleLoadSampleJwt = async () => {
    const demoSecret = 'utilityhub-demo-secret';
    const token = await createSampleJwt(demoSecret);
    setJwtInput(token);
    setJwtSecret(demoSecret);
    setJwtSecretB64(false);
  };

  // =========================================================================
  // Tab 4: TOTP 2FA Generator
  // =========================================================================
  const [totpSecret, setTotpSecret] = useState<string>(() => generateBase32Secret(20));
  const [totpIssuer, setTotpIssuer] = useState('UtilityHub');
  const [totpAccount, setTotpAccount] = useState('security@example.com');
  const [totpAlg, setTotpAlg] = useState<TotpAlgorithm>('SHA-1');
  const [totpDigits, setTotpDigits] = useState<number>(6);
  const [totpPeriod, setTotpPeriod] = useState<number>(30);
  const [totpNow, setTotpNow] = useState<number>(() => Date.now());
  const [totpResult, setTotpResult] = useState<TotpResult | null>(null);
  const [totpError, setTotpError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const otpAuthUri = useMemo(
    () =>
      buildOtpAuthUri({
        secret: totpSecret,
        issuer: totpIssuer,
        account: totpAccount,
        digits: totpDigits,
        period: totpPeriod,
        algorithm: totpAlg,
      }),
    [totpSecret, totpIssuer, totpAccount, totpDigits, totpPeriod, totpAlg]
  );

  // Tick every second while TOTP tab is active
  useEffect(() => {
    if (tab !== 'totp') return;
    const id = setInterval(() => setTotpNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tab]);

  useEffect(() => {
    if (tab !== 'totp') return;
    let cancelled = false;
    generateTotp(totpSecret, {
      digits: totpDigits,
      period: totpPeriod,
      algorithm: totpAlg,
      timestampMs: totpNow,
    })
      .then((res) => {
        if (!cancelled) {
          setTotpResult(res);
          setTotpError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTotpResult(null);
          setTotpError((err as Error).message || 'Invalid Base32 secret.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, totpSecret, totpDigits, totpPeriod, totpAlg, totpNow]);

  useEffect(() => {
    if (tab !== 'totp' || !totpSecret.trim()) return;
    let cancelled = false;
    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(otpAuthUri, {
          width: 220,
          margin: 2,
          color: { dark: '#09090b', light: '#ffffff' },
        })
      )
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [tab, otpAuthUri, totpSecret]);

  const activeQrDataUrl = totpSecret.trim() ? qrDataUrl : '';

  // =========================================================================
  // Tab 5: PII Redactor
  // =========================================================================
  const [piiInput, setPiiInput] = useState(SAMPLE_PII_TEXT);
  const [piiEnabled, setPiiEnabled] = useState<Record<PiiCategory, boolean>>(DEFAULT_PII_ENABLED);
  const [piiMode, setPiiMode] = useState<RedactionMode>('tag');

  const piiResult = useMemo(
    () => redactPii(piiInput, piiEnabled, piiMode),
    [piiInput, piiEnabled, piiMode]
  );

  const togglePiiCategory = (cat: PiiCategory) => {
    setPiiEnabled((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Security & Crypto Workbench"
        subtitle="100% client-side Web Crypto API — keys, secrets, and files never leave your browser"
        icon="ShieldCheck"
        meta="LOCAL ONLY"
      />

      {/* Primary 5-Tab Bar */}
      <div className="p-3 md:p-4 border-b-2 border-[var(--border-strong)] bg-[var(--card)]">
        <Segmented<MainTab>
          columns={5}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'crypto', label: 'Encrypt / Decrypt' },
            { value: 'keys', label: 'Key Generator' },
            { value: 'jwt', label: 'JWT Inspector' },
            { value: 'totp', label: 'TOTP 2FA' },
            { value: 'pii', label: 'PII Redactor' },
          ]}
        />
      </div>

      {/* ================================================================= */}
      {/* TAB 1: AES-256-GCM ENCRYPT / DECRYPT                              */}
      {/* ================================================================= */}
      {tab === 'crypto' && (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Target
                  </label>
                  <Segmented<'text' | 'file'>
                    value={cryptoTarget}
                    onChange={(v) => {
                      setCryptoTarget(v);
                      setCryptoError('');
                    }}
                    options={[
                      { value: 'text', label: 'Text Envelope' },
                      { value: 'file', label: 'Binary File (.xenc)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Operation
                  </label>
                  <Segmented<'encrypt' | 'decrypt'>
                    value={cryptoDir}
                    onChange={(v) => {
                      setCryptoDir(v);
                      setCryptoError('');
                    }}
                    options={[
                      { value: 'encrypt', label: 'Encrypt' },
                      { value: 'decrypt', label: 'Decrypt' },
                    ]}
                  />
                </div>
              </div>

              {/* Passphrase */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Passphrase
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPassphrase(generateRandomPassphrase());
                      setShowPassphrase(true);
                    }}
                    className="font-mono text-[11px] text-[var(--primary)] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" /> Generate strong passphrase
                  </button>
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showPassphrase ? 'text' : 'password'}
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Enter encryption passphrase..."
                      className="wb-input font-mono pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassphrase((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-fg)] hover:text-[var(--fg)] cursor-pointer"
                      aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                    >
                      {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!passphrase}
                    onClick={() => copyText(passphrase, 'passphrase')}
                    className="wb-btn"
                  >
                    {copiedKey === 'passphrase' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {cryptoTarget === 'text' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                      {cryptoDir === 'encrypt' ? 'Plaintext Input' : 'Encrypted Envelope (XENC1)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setTextInput('');
                        setTextOutput('');
                        setCryptoError('');
                        setCryptoMeta('');
                      }}
                      className="wb-btn-ghost text-xs py-1 px-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear
                    </button>
                  </div>
                  <textarea
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder={
                      cryptoDir === 'encrypt'
                        ? 'Enter sensitive text, notes, or secrets to encrypt...'
                        : 'Paste XENC1.250000.<salt>.<iv>.<ciphertext>...'
                    }
                    className="wb-textarea min-h-[170px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={cryptoBusy}
                      onClick={handleRunTextCrypto}
                      className="wb-btn-primary"
                    >
                      {cryptoDir === 'encrypt' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                      {cryptoBusy
                        ? 'Deriving key (PBKDF2)...'
                        : cryptoDir === 'encrypt'
                          ? 'Encrypt Text'
                          : 'Decrypt Text'}
                    </button>
                    {textOutput && (
                      <button
                        type="button"
                        onClick={() => {
                          setTextInput(textOutput);
                          setTextOutput('');
                          setCryptoDir((d) => (d === 'encrypt' ? 'decrypt' : 'encrypt'));
                        }}
                        className="wb-btn"
                      >
                        Send Output to {cryptoDir === 'encrypt' ? 'Decrypt' : 'Encrypt'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <DropZone
                    consumeCarry={false}
                    onFiles={(files) => {
                      setSelectedFile(files[0] || null);
                      setCryptoError('');
                      setFileResultInfo('');
                    }}
                    label={
                      selectedFile
                        ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                        : cryptoDir === 'encrypt'
                          ? 'Drop any file to encrypt with AES-256-GCM'
                          : 'Drop an .xenc file to decrypt'
                    }
                    hint={
                      cryptoDir === 'encrypt'
                        ? 'Original filename & MIME type are encrypted inside the authenticated payload'
                        : 'Restores original filename and verifies GCM integrity tag'
                    }
                  />
                  <button
                    type="button"
                    disabled={cryptoBusy || !selectedFile}
                    onClick={handleRunFileCrypto}
                    className="wb-btn-primary"
                  >
                    <FileLock2 className="w-4 h-4" />
                    {cryptoBusy
                      ? 'Processing file...'
                      : cryptoDir === 'encrypt'
                        ? 'Encrypt & Download .xenc'
                        : 'Decrypt & Download Original'}
                  </button>
                </div>
              )}

              {cryptoError && (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--danger)] flex items-start gap-2">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{cryptoError}</span>
                </div>
              )}
            </div>
          }
          right={
            <>
              <WorkbenchSection
                title={cryptoTarget === 'text' ? 'Output' : 'File Operation Status'}
                right={
                  cryptoTarget === 'text' && textOutput ? (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyText(textOutput, 'crypto-out')}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        {copiedKey === 'crypto-out' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'crypto-out' ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadText(
                            textOutput,
                            cryptoDir === 'encrypt' ? 'encrypted.xenc.txt' : 'decrypted.txt'
                          )
                        }
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : null
                }
              >
                {cryptoTarget === 'text' ? (
                  <div className="space-y-2.5">
                    <textarea
                      readOnly
                      value={textOutput}
                      placeholder="Encrypted envelope or decrypted plaintext will appear here..."
                      className="wb-textarea min-h-[190px]"
                    />
                    {cryptoMeta && (
                      <p className="font-mono text-[11px] text-[var(--success)] break-all">{cryptoMeta}</p>
                    )}
                  </div>
                ) : (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--muted-fg)] min-h-[120px] flex items-center">
                    {fileResultInfo ? (
                      <span className="text-[var(--success)]">{fileResultInfo}</span>
                    ) : (
                      <span>Select a file, enter a passphrase, and run Encrypt or Decrypt.</span>
                    )}
                  </div>
                )}
              </WorkbenchSection>

              <WorkbenchSection title="Cryptographic Specification">
                <dl className="space-y-2 font-mono text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--muted-fg)]">Cipher</dt>
                    <dd className="text-[var(--fg)]">AES-256-GCM (AEAD)</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--muted-fg)]">Key Derivation</dt>
                    <dd className="text-[var(--fg)]">PBKDF2-HMAC-SHA256</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--muted-fg)]">Iterations</dt>
                    <dd className="text-[var(--fg)] tabular-nums">{PBKDF2_DEFAULT_ITERATIONS.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--muted-fg)]">Salt / IV</dt>
                    <dd className="text-[var(--fg)]">16-byte random / 12-byte random</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--muted-fg)]">Envelope</dt>
                    <dd className="text-[var(--fg)]">Versioned XENC1</dd>
                  </div>
                </dl>
              </WorkbenchSection>
            </>
          }
        />
      )}

      {/* ================================================================= */}
      {/* TAB 2: ASYMMETRIC KEY PAIR GENERATOR                              */}
      {/* ================================================================= */}
      {tab === 'keys' && (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Algorithm
                  </label>
                  <select
                    value={keyAlg}
                    onChange={(e) => setKeyAlg(e.target.value as KeyPairAlgorithm)}
                    className="wb-select font-mono"
                  >
                    <option value="ECDSA-P256">ECDSA — P-256 (NIST)</option>
                    <option value="ECDSA-P384">ECDSA — P-384 (NIST)</option>
                    <option value="Ed25519">
                      Ed25519 {ed25519Supported === false ? '(Unsupported in this browser)' : '(Modern SSH / Signing)'}
                    </option>
                    <option value="RSA-OAEP-2048">RSA-OAEP — 2048-bit (Encryption)</option>
                    <option value="RSA-OAEP-4096">RSA-OAEP — 4096-bit (Encryption)</option>
                    <option value="RSA-PSS-2048">RSA-PSS — 2048-bit (Signing)</option>
                    <option value="RSA-PSS-4096">RSA-PSS — 4096-bit (Signing)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    OpenSSH Key Comment
                  </label>
                  <input
                    type="text"
                    value={keyComment}
                    onChange={(e) => setKeyComment(e.target.value)}
                    placeholder="user@host"
                    className="wb-input font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={keyBusy}
                  onClick={handleGenerateKeys}
                  className="wb-btn-primary"
                >
                  <KeyRound className="w-4 h-4" />
                  {keyBusy ? 'Generating key pair...' : 'Generate Key Pair'}
                </button>
                {ed25519Supported !== null && (
                  <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                    Ed25519 Web Crypto: {ed25519Supported ? 'Supported' : 'Unavailable (use ECDSA/RSA)'}
                  </span>
                )}
              </div>

              {keyError && (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--danger)] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{keyError}</span>
                </div>
              )}

              {/* OpenSSH Public Key */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                    OpenSSH Public Key
                  </span>
                  {keyPair && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyText(keyPair.openSshPublicKey, 'ssh-pub')}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        {copiedKey === 'ssh-pub' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'ssh-pub' ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadText(keyPair.openSshPublicKey + '\n', `${keyPair.algorithm.toLowerCase()}.pub`)}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <textarea
                  readOnly
                  value={keyPair?.openSshPublicKey || ''}
                  placeholder="Click Generate Key Pair to export OpenSSH public key..."
                  className="wb-textarea min-h-[86px]"
                />
              </div>

              {/* Public Key PEM (SPKI) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Public Key PEM (SPKI)
                  </span>
                  {keyPair && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyText(keyPair.publicKeyPem, 'pem-pub')}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        {copiedKey === 'pem-pub' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'pem-pub' ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadText(keyPair.publicKeyPem + '\n', `${keyPair.algorithm.toLowerCase()}-public.pem`)}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <textarea
                  readOnly
                  value={keyPair?.publicKeyPem || ''}
                  placeholder="-----BEGIN PUBLIC KEY-----"
                  className="wb-textarea min-h-[140px]"
                />
              </div>
            </div>
          }
          right={
            <>
              <WorkbenchSection
                title="Private Key PEM (PKCS#8)"
                right={
                  keyPair ? (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowPrivateKey((s) => !s)}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        {showPrivateKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {showPrivateKey ? 'Hide' : 'Reveal'}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(keyPair.privateKeyPem, 'pem-priv')}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        {copiedKey === 'pem-priv' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadText(keyPair.privateKeyPem + '\n', `${keyPair.algorithm.toLowerCase()}-private.pem`)}
                        className="wb-btn py-1 px-2 text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : null
                }
              >
                {keyPair ? (
                  showPrivateKey ? (
                    <textarea
                      readOnly
                      value={keyPair.privateKeyPem}
                      className="wb-textarea min-h-[220px]"
                    />
                  ) : (
                    <div className="border border-[var(--border)] bg-[var(--bg)] p-6 text-center space-y-2">
                      <Lock className="w-5 h-5 mx-auto text-[var(--primary)]" />
                      <p className="font-mono text-xs text-[var(--fg)]">Private key hidden for shoulder-surf protection</p>
                      <p className="font-mono text-[11px] text-[var(--muted-fg)]">
                        Use Reveal, Copy, or Download above.
                      </p>
                    </div>
                  )
                ) : (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-6 font-mono text-xs text-[var(--muted-fg)]">
                    No key pair generated yet.
                  </div>
                )}
              </WorkbenchSection>

              <WorkbenchSection title="Key Metadata">
                {keyPair ? (
                  <dl className="space-y-2 font-mono text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--muted-fg)]">Algorithm</dt>
                      <dd className="text-[var(--fg)]">{keyPair.algorithm}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--muted-fg)]">Generation Time</dt>
                      <dd className="text-[var(--fg)] tabular-nums">{keyPair.generatedMs} ms</dd>
                    </div>
                    <div className="space-y-1 pt-1">
                      <dt className="text-[var(--muted-fg)]">SSH SHA-256 Fingerprint</dt>
                      <dd className="text-[var(--fg)] break-all border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-[11px]">
                        {keyPair.fingerprintSha256}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="font-mono text-xs text-[var(--muted-fg)]">
                    Keys are generated locally via <code>crypto.subtle.generateKey</code>.
                  </p>
                )}
              </WorkbenchSection>
            </>
          }
        />
      )}

      {/* ================================================================= */}
      {/* TAB 3: JWT INSPECTOR & HMAC VERIFIER                              */}
      {/* ================================================================= */}
      {tab === 'jwt' && (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                  Encoded JWT (Header.Payload.Signature)
                </label>
                <div className="flex gap-1.5">
                  <button type="button" onClick={handleLoadSampleJwt} className="wb-btn py-1 px-2.5 text-xs">
                    <Sparkles className="w-3.5 h-3.5" /> Load Sample JWT
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setJwtInput('');
                      setJwtSecret('');
                    }}
                    className="wb-btn-ghost py-1 px-2 text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={jwtInput}
                onChange={(e) => setJwtInput(e.target.value)}
                placeholder="Paste a JWT token (with or without 'Bearer ' prefix)..."
                className="wb-textarea min-h-[120px] break-all"
              />

              {/* Warnings */}
              {jwtInfo.warnings.length > 0 && (
                <div className="space-y-2">
                  {jwtInfo.warnings.map((w, idx) => (
                    <div
                      key={idx}
                      className={`border p-2.5 font-mono text-xs flex items-start gap-2 bg-[var(--bg)] ${
                        w.severity === 'critical'
                          ? 'border-[var(--danger)] text-[var(--danger)]'
                          : w.severity === 'warning'
                            ? 'border-[var(--warning)] text-[var(--warning)]'
                            : 'border-[var(--border)] text-[var(--muted-fg)]'
                      }`}
                    >
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{w.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {!jwtInfo.validFormat && jwtInput.trim() && (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--danger)]">
                  {jwtInfo.error}
                </div>
              )}

              {jwtInfo.validFormat && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                        Header
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(JSON.stringify(jwtInfo.header, null, 2), 'jwt-hdr')}
                        className="wb-btn py-0.5 px-2 text-[11px]"
                      >
                        {copiedKey === 'jwt-hdr' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                    <pre className="border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs overflow-x-auto max-h-[260px]">
                      {JSON.stringify(jwtInfo.header, null, 2)}
                    </pre>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                        Payload
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(JSON.stringify(jwtInfo.payload, null, 2), 'jwt-pay')}
                        className="wb-btn py-0.5 px-2 text-[11px]"
                      >
                        {copiedKey === 'jwt-pay' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                    <pre className="border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs overflow-x-auto max-h-[260px]">
                      {JSON.stringify(jwtInfo.payload, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          }
          right={
            <>
              <WorkbenchSection title="HMAC Signature Verification">
                <div className="space-y-3">
                  <p className="font-mono text-[11px] text-[var(--muted-fg)]">
                    Verifies HS256, HS384, and HS512 signatures locally using Web Crypto HMAC.
                  </p>
                  <input
                    type="text"
                    value={jwtSecret}
                    onChange={(e) => setJwtSecret(e.target.value)}
                    placeholder="Enter HMAC secret..."
                    className="wb-input font-mono"
                  />
                  <label className="inline-flex items-center gap-2 font-mono text-xs text-[var(--muted-fg)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={jwtSecretB64}
                      onChange={(e) => setJwtSecretB64(e.target.checked)}
                      className="accent-[var(--primary)]"
                    />
                    Secret is Base64-encoded
                  </label>

                  {activeJwtVerify && (
                    <div
                      className={`border p-3 font-mono text-xs flex items-center gap-2 bg-[var(--bg)] ${
                        activeJwtVerify.valid
                          ? 'border-[var(--success)] text-[var(--success)]'
                          : activeJwtVerify.supported
                            ? 'border-[var(--danger)] text-[var(--danger)]'
                            : 'border-[var(--warning)] text-[var(--warning)]'
                      }`}
                    >
                      {activeJwtVerify.valid ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{activeJwtVerify.message}</span>
                    </div>
                  )}
                </div>
              </WorkbenchSection>

              <WorkbenchSection title="Time Claims (exp / nbf / iat)">
                {jwtInfo.validFormat ? (
                  <div className="space-y-2.5 font-mono text-xs">
                    {(['exp', 'nbf', 'iat'] as const).map((claimKey) => {
                      const info = jwtInfo.claims[claimKey];
                      return (
                        <div key={claimKey} className="border border-[var(--border)] bg-[var(--bg)] p-2.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold uppercase text-[var(--fg)]">{claimKey}</span>
                            {info ? (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 border ${
                                  info.status === 'valid'
                                    ? 'border-[var(--success)] text-[var(--success)]'
                                    : info.status === 'expired' || info.status === 'not-yet-valid'
                                      ? 'border-[var(--danger)] text-[var(--danger)]'
                                      : 'border-[var(--border)] text-[var(--muted-fg)]'
                                }`}
                              >
                                {info.status.toUpperCase()}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[var(--muted-fg)]">Not present</span>
                            )}
                          </div>
                          {info && (
                            <div className="mt-1 space-y-0.5 text-[11px] text-[var(--muted-fg)]">
                              <div className="tabular-nums">{info.iso}</div>
                              <div>
                                Unix: {info.unix} ({info.relative})
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="font-mono text-xs text-[var(--muted-fg)]">
                    Decode a JWT to inspect standard time claims.
                  </p>
                )}
              </WorkbenchSection>
            </>
          }
        />
      )}

      {/* ================================================================= */}
      {/* TAB 4: TOTP 2FA GENERATOR (RFC 6238)                              */}
      {/* ================================================================= */}
      {tab === 'totp' && (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              {/* Live Code Display */}
              <div className="border-2 border-[var(--border-strong)] bg-[var(--bg)] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Current TOTP Code ({totpAlg} · {totpPeriod}s)
                  </span>
                  {totpResult && (
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        totpResult.remainingSeconds <= 5 ? 'text-[var(--danger)]' : 'text-[var(--primary)]'
                      }`}
                    >
                      {totpResult.remainingSeconds}s remaining
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <button
                    type="button"
                    disabled={!totpResult}
                    onClick={() => totpResult && copyText(totpResult.code, 'totp-code')}
                    className="font-mono text-4xl md:text-5xl font-bold tracking-[0.22em] text-[var(--fg)] tabular-nums hover:text-[var(--primary)] transition-colors cursor-pointer text-left"
                    title="Click to copy code"
                  >
                    {totpResult
                      ? totpResult.code.length === 6
                        ? `${totpResult.code.slice(0, 3)} ${totpResult.code.slice(3)}`
                        : `${totpResult.code.slice(0, 4)} ${totpResult.code.slice(4)}`
                      : '--- ---'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!totpResult}
                      onClick={() => totpResult && copyText(totpResult.code, 'totp-code')}
                      className="wb-btn-primary"
                    >
                      {copiedKey === 'totp-code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {copiedKey === 'totp-code' ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-1.5 w-full bg-[var(--muted)] overflow-hidden">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: totpResult ? `${(totpResult.remainingSeconds / totpResult.period) * 100}%` : '0%',
                      backgroundColor:
                        totpResult && totpResult.remainingSeconds <= 5 ? 'var(--danger)' : 'var(--primary)',
                    }}
                  />
                </div>

                {totpResult && (
                  <div className="flex items-center justify-between font-mono text-xs text-[var(--muted-fg)]">
                    <span>Next code: <strong className="text-[var(--fg)] tabular-nums">{totpResult.nextCode}</strong></span>
                    <span className="tabular-nums">Counter #{totpResult.counter}</span>
                  </div>
                )}
              </div>

              {totpError && (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--danger)]">
                  {totpError}
                </div>
              )}

              {/* Secret + Parameters */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Base32 Secret Key
                  </label>
                  <button
                    type="button"
                    onClick={() => setTotpSecret(generateBase32Secret(20))}
                    className="font-mono text-[11px] text-[var(--primary)] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" /> Generate new 160-bit secret
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={totpSecret}
                    onChange={(e) => setTotpSecret(e.target.value)}
                    placeholder="JBSWY3DPEHPK3PXP..."
                    className="wb-input font-mono uppercase tracking-wider"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(totpSecret, 'totp-secret')}
                    className="wb-btn"
                  >
                    {copiedKey === 'totp-secret' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Issuer
                  </label>
                  <input
                    type="text"
                    value={totpIssuer}
                    onChange={(e) => setTotpIssuer(e.target.value)}
                    className="wb-input font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Account / Email
                  </label>
                  <input
                    type="text"
                    value={totpAccount}
                    onChange={(e) => setTotpAccount(e.target.value)}
                    className="wb-input font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Hash
                  </label>
                  <select
                    value={totpAlg}
                    onChange={(e) => setTotpAlg(e.target.value as TotpAlgorithm)}
                    className="wb-select font-mono"
                  >
                    <option value="SHA-1">SHA-1</option>
                    <option value="SHA-256">SHA-256</option>
                    <option value="SHA-512">SHA-512</option>
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Digits
                  </label>
                  <select
                    value={totpDigits}
                    onChange={(e) => setTotpDigits(Number(e.target.value))}
                    className="wb-select font-mono"
                  >
                    <option value={6}>6 digits</option>
                    <option value={8}>8 digits</option>
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] mb-1.5">
                    Period
                  </label>
                  <select
                    value={totpPeriod}
                    onChange={(e) => setTotpPeriod(Number(e.target.value))}
                    className="wb-select font-mono"
                  >
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds</option>
                  </select>
                </div>
              </div>
            </div>
          }
          right={
            <>
              <WorkbenchSection
                title="Authenticator QR Code"
                right={
                  activeQrDataUrl ? (
                    <button
                      type="button"
                      onClick={() => downloadDataUrl(activeQrDataUrl, `totp-${totpIssuer.toLowerCase() || 'key'}.png`)}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" /> PNG
                    </button>
                  ) : null
                }
              >
                <div className="flex flex-col items-center gap-3">
                  {activeQrDataUrl ? (
                    <div className="border-2 border-[var(--border-strong)] bg-white p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={activeQrDataUrl} alt="TOTP otpauth QR code" className="w-[200px] h-[200px] block" />
                    </div>
                  ) : (
                    <div className="w-[200px] h-[200px] border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--muted-fg)]">
                      <QrCode className="w-8 h-8" />
                    </div>
                  )}
                  <p className="font-mono text-[11px] text-[var(--muted-fg)] text-center">
                    Scan with Google Authenticator, Authy, 1Password, or Bitwarden.
                  </p>
                </div>
              </WorkbenchSection>

              <WorkbenchSection
                title="otpauth:// URI"
                right={
                  <button
                    type="button"
                    onClick={() => copyText(otpAuthUri, 'otp-uri')}
                    className="wb-btn py-1 px-2 text-xs"
                  >
                    {copiedKey === 'otp-uri' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'otp-uri' ? 'Copied' : 'Copy'}
                  </button>
                }
              >
                <div className="border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-[11px] break-all text-[var(--muted-fg)]">
                  {otpAuthUri}
                </div>
              </WorkbenchSection>
            </>
          }
        />
      )}

      {/* ================================================================= */}
      {/* TAB 5: PII & SECRET REDACTOR                                      */}
      {/* ================================================================= */}
      {tab === 'pii' && (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                  Source Text / Logs
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPiiInput(SAMPLE_PII_TEXT)}
                    className="wb-btn py-1 px-2.5 text-xs"
                  >
                    Load Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => setPiiInput('')}
                    className="wb-btn-ghost py-1 px-2 text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                value={piiInput}
                onChange={(e) => setPiiInput(e.target.value)}
                placeholder="Paste logs, support tickets, JSON payloads, or emails to sanitize..."
                className="wb-textarea min-h-[180px]"
              />

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Redacted Output ({piiResult.totalMatches} match{piiResult.totalMatches === 1 ? '' : 'es'} scrubbed)
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={!piiResult.redacted}
                      onClick={() => copyText(piiResult.redacted, 'pii-out')}
                      className="wb-btn-primary py-1 px-2.5 text-xs"
                    >
                      {copiedKey === 'pii-out' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'pii-out' ? 'Copied' : 'Copy Redacted'}
                    </button>
                    <button
                      type="button"
                      disabled={!piiResult.redacted}
                      onClick={() => downloadText(piiResult.redacted, 'redacted.txt')}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  readOnly
                  value={piiResult.redacted}
                  placeholder="Sanitized output will appear here..."
                  className="wb-textarea min-h-[180px]"
                />
              </div>
            </div>
          }
          right={
            <>
              <WorkbenchSection title="Redaction Style">
                <Segmented<RedactionMode>
                  value={piiMode}
                  onChange={setPiiMode}
                  options={[
                    { value: 'tag', label: '[REDACTED]' },
                    { value: 'mask', label: '••••••••' },
                    { value: 'partial', label: 'Partial' },
                  ]}
                />
              </WorkbenchSection>

              <WorkbenchSection
                title="Detection Categories"
                right={
                  <div className="flex gap-2 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPiiEnabled(DEFAULT_PII_ENABLED)}
                      className="text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPiiEnabled({
                          email: false,
                          phone: false,
                          ipv4: false,
                          ipv6: false,
                          creditCard: false,
                          jwt: false,
                          apiToken: false,
                        })
                      }
                      className="text-[var(--muted-fg)] hover:underline cursor-pointer"
                    >
                      None
                    </button>
                  </div>
                }
              >
                <div className="space-y-1.5">
                  {PII_CATEGORIES.map((cat) => {
                    const count = piiResult.counts[cat.id];
                    const checked = piiEnabled[cat.id];
                    return (
                      <label
                        key={cat.id}
                        className="flex items-center justify-between gap-2 border border-[var(--border)] bg-[var(--bg)] px-3 py-2 cursor-pointer hover:border-[var(--border-strong)]"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePiiCategory(cat.id)}
                            className="accent-[var(--primary)]"
                          />
                          <span className="font-mono text-xs text-[var(--fg)] truncate">{cat.label}</span>
                        </span>
                        <span
                          className={`font-mono text-[11px] px-1.5 py-0.5 tabular-nums border ${
                            count > 0
                              ? 'border-[var(--primary)] text-[var(--primary)]'
                              : 'border-[var(--border)] text-[var(--muted-fg)]'
                          }`}
                        >
                          {count}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </WorkbenchSection>

              <WorkbenchSection title="Summary">
                <div className="flex items-center gap-2 font-mono text-xs">
                  <ShieldCheck className="w-4 h-4 text-[var(--success)] shrink-0" />
                  <span className="text-[var(--muted-fg)]">
                    Total redacted: <strong className="text-[var(--fg)] tabular-nums">{piiResult.totalMatches}</strong>{' '}
                    sensitive item{piiResult.totalMatches === 1 ? '' : 's'}.
                  </span>
                </div>
              </WorkbenchSection>
            </>
          }
        />
      )}
    </WorkbenchFrame>
  );
}
