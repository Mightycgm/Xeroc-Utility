// 100% Client-Side Security & Cryptography Engine (Web Crypto API)
// Provides:
// 1. AES-256-GCM Text & File Encryption/Decryption (PBKDF2-SHA256, 250k iterations)
// 2. Asymmetric Key Pair Generator (RSA-OAEP, RSA-PSS, ECDSA P-256/P-384, Ed25519) -> PEM + OpenSSH
// 3. JWT Inspector, Claims Analyzer & HMAC (HS256/HS384/HS512) Verifier
// 4. TOTP 2FA Generator (RFC 6238 HMAC-SHA1/256/512, Base32, otpauth:// URI)
// 5. PII & Secret Redactor (Email, Phone, IPv4, IPv6, Luhn Credit Card, JWT, API/Bearer Tokens)

export const PBKDF2_DEFAULT_ITERATIONS = 250_000;
const TEXT_ENVELOPE_PREFIX = 'XENC1';
const FILE_MAGIC = new Uint8Array([0x58, 0x45, 0x4e, 0x43, 0x31]); // "XENC1"
const FILE_FORMAT_VERSION = 1;
const SALT_BYTES = 16;
const IV_BYTES = 12;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// ---------------------------------------------------------------------------
// Byte / Encoding Helpers
// ---------------------------------------------------------------------------

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  const pad = b64.length % 4;
  if (pad === 2) b64 += '==';
  else if (pad === 3) b64 += '=';
  else if (pad === 1) throw new Error('Invalid Base64URL string length.');
  return base64ToBytes(b64);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getSubtle(): SubtleCrypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) requires a secure context (HTTPS or localhost).');
  }
  return globalThis.crypto.subtle;
}

// ---------------------------------------------------------------------------
// 1. AES-256-GCM Text & File Encryption / Decryption (PBKDF2-SHA256)
// ---------------------------------------------------------------------------

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const keyMaterial = await subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export interface TextEncryptResult {
  envelope: string;
  saltHex: string;
  ivHex: string;
  iterations: number;
}

export interface TextDecryptResult {
  plaintext: string;
  iterations: number;
}

export async function encryptText(
  plaintext: string,
  passphrase: string,
  iterations = PBKDF2_DEFAULT_ITERATIONS
): Promise<TextEncryptResult> {
  if (!passphrase) throw new Error('Passphrase is required.');
  const subtle = getSubtle();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesGcmKey(passphrase, salt, iterations, ['encrypt']);

  const ctBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(textEncoder.encode(plaintext))
  );
  const ctBytes = new Uint8Array(ctBuffer);

  // Versioned compact envelope: XENC1.<iterations>.<saltB64Url>.<ivB64Url>.<ctB64Url>
  const envelope = [
    TEXT_ENVELOPE_PREFIX,
    String(iterations),
    bytesToBase64Url(salt),
    bytesToBase64Url(iv),
    bytesToBase64Url(ctBytes),
  ].join('.');

  return {
    envelope,
    saltHex: bytesToHex(salt),
    ivHex: bytesToHex(iv),
    iterations,
  };
}

export async function decryptText(
  envelope: string,
  passphrase: string
): Promise<TextDecryptResult> {
  if (!passphrase) throw new Error('Passphrase is required.');
  const trimmed = envelope.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 5 || parts[0] !== TEXT_ENVELOPE_PREFIX) {
    throw new Error(`Invalid ciphertext envelope. Expected ${TEXT_ENVELOPE_PREFIX}.<iter>.<salt>.<iv>.<ciphertext>.`);
  }

  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 5_000_000) {
    throw new Error('Invalid PBKDF2 iteration count in envelope.');
  }

  const salt = base64UrlToBytes(parts[2]);
  const iv = base64UrlToBytes(parts[3]);
  const ct = base64UrlToBytes(parts[4]);

  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ct.length < 16) {
    throw new Error('Corrupted envelope parameters (salt, IV, or auth tag length mismatch).');
  }

  const subtle = getSubtle();
  const key = await deriveAesGcmKey(passphrase, salt, iterations, ['decrypt']);

  try {
    const ptBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ct)
    );
    return {
      plaintext: textDecoder.decode(ptBuffer),
      iterations,
    };
  } catch {
    throw new Error('Decryption failed — wrong passphrase or tampered ciphertext.');
  }
}

export interface FileEncryptResult {
  blob: Blob;
  filename: string;
  originalSize: number;
  encryptedSize: number;
  iterations: number;
}

export interface FileDecryptResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  decryptedSize: number;
  iterations: number;
}

export async function encryptFile(
  file: File,
  passphrase: string,
  iterations = PBKDF2_DEFAULT_ITERATIONS
): Promise<FileEncryptResult> {
  if (!passphrase) throw new Error('Passphrase is required.');
  const subtle = getSubtle();

  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const metaJson = textEncoder.encode(
    JSON.stringify({ name: file.name || 'file.bin', type: file.type || 'application/octet-stream' })
  );

  // Inner plaintext: [4-byte metaLen BE][metaJson][rawFileBytes]
  const inner = new Uint8Array(4 + metaJson.length + fileBytes.length);
  const innerView = new DataView(inner.buffer);
  innerView.setUint32(0, metaJson.length, false);
  inner.set(metaJson, 4);
  inner.set(fileBytes, 4 + metaJson.length);

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesGcmKey(passphrase, salt, iterations, ['encrypt']);

  const ctBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(inner)
  );
  const ctBytes = new Uint8Array(ctBuffer);

  // Outer binary envelope:
  // [0..4] "XENC1" | [5] version(1) | [6..9] iterations uint32 BE | [10..25] salt | [26..37] iv | [38..] ct
  const headerLen = FILE_MAGIC.length + 1 + 4 + SALT_BYTES + IV_BYTES; // 38 bytes
  const out = new Uint8Array(headerLen + ctBytes.length);
  const outView = new DataView(out.buffer);
  out.set(FILE_MAGIC, 0);
  out[5] = FILE_FORMAT_VERSION;
  outView.setUint32(6, iterations, false);
  out.set(salt, 10);
  out.set(iv, 26);
  out.set(ctBytes, headerLen);

  const outFilename = file.name.endsWith('.xenc') ? file.name : `${file.name}.xenc`;
  const blob = new Blob([out], { type: 'application/octet-stream' });

  return {
    blob,
    filename: outFilename,
    originalSize: file.size,
    encryptedSize: out.byteLength,
    iterations,
  };
}

export async function decryptFile(file: File, passphrase: string): Promise<FileDecryptResult> {
  if (!passphrase) throw new Error('Passphrase is required.');
  const raw = new Uint8Array(await file.arrayBuffer());
  const headerLen = FILE_MAGIC.length + 1 + 4 + SALT_BYTES + IV_BYTES; // 38 bytes

  if (raw.byteLength < headerLen + 16) {
    throw new Error('File is too small to be a valid XENC1 encrypted archive.');
  }

  for (let i = 0; i < FILE_MAGIC.length; i++) {
    if (raw[i] !== FILE_MAGIC[i]) {
      throw new Error('Invalid file header — not an XENC1 encrypted file.');
    }
  }

  const version = raw[5];
  if (version !== FILE_FORMAT_VERSION) {
    throw new Error(`Unsupported XENC file version: ${version}.`);
  }

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const iterations = view.getUint32(6, false);
  if (iterations < 10_000 || iterations > 5_000_000) {
    throw new Error('Invalid PBKDF2 iteration count in file header.');
  }

  const salt = raw.subarray(10, 26);
  const iv = raw.subarray(26, 38);
  const ct = raw.subarray(38);

  const subtle = getSubtle();
  const key = await deriveAesGcmKey(passphrase, salt, iterations, ['decrypt']);

  let inner: Uint8Array;
  try {
    const ptBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ct)
    );
    inner = new Uint8Array(ptBuffer);
  } catch {
    throw new Error('Decryption failed — wrong passphrase or corrupted encrypted file.');
  }

  if (inner.byteLength < 4) {
    throw new Error('Decrypted payload is malformed.');
  }

  const innerView = new DataView(inner.buffer, inner.byteOffset, inner.byteLength);
  const metaLen = innerView.getUint32(0, false);
  if (4 + metaLen > inner.byteLength) {
    throw new Error('Decrypted metadata header is corrupted.');
  }

  let filename = file.name.replace(/\.xenc$/i, '') || 'decrypted.bin';
  let mimeType = 'application/octet-stream';
  try {
    const parsed = JSON.parse(textDecoder.decode(inner.subarray(4, 4 + metaLen))) as {
      name?: string;
      type?: string;
    };
    if (parsed.name) filename = parsed.name;
    if (parsed.type) mimeType = parsed.type;
  } catch {
    // Fallback to derived filename
  }

  const payload = inner.subarray(4 + metaLen);
  const blob = new Blob([toArrayBuffer(payload)], { type: mimeType });

  return {
    blob,
    filename,
    mimeType,
    decryptedSize: payload.byteLength,
    iterations,
  };
}

// ---------------------------------------------------------------------------
// 2. Asymmetric Key Pair Generator (PEM SPKI/PKCS8 + OpenSSH Public Key)
// ---------------------------------------------------------------------------

export type KeyPairAlgorithm =
  | 'RSA-OAEP-2048'
  | 'RSA-OAEP-4096'
  | 'RSA-PSS-2048'
  | 'RSA-PSS-4096'
  | 'ECDSA-P256'
  | 'ECDSA-P384'
  | 'Ed25519';

export interface GeneratedKeyPair {
  algorithm: KeyPairAlgorithm;
  publicKeyPem: string;
  privateKeyPem: string;
  openSshPublicKey: string;
  fingerprintSha256: string;
  generatedMs: number;
}

function formatPem(bytes: Uint8Array, label: 'PUBLIC KEY' | 'PRIVATE KEY'): string {
  const b64 = bytesToBase64(bytes);
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 64) {
    lines.push(b64.slice(i, i + 64));
  }
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----`;
}

function sshUint32(n: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n, false);
  return out;
}

function sshBytes(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + bytes.length);
  out.set(sshUint32(bytes.length), 0);
  out.set(bytes, 4);
  return out;
}

function sshString(str: string): Uint8Array {
  return sshBytes(textEncoder.encode(str));
}

function sshMpint(raw: Uint8Array): Uint8Array {
  let start = 0;
  while (start < raw.length && raw[start] === 0) start++;
  if (start === raw.length) {
    return sshUint32(0);
  }
  const trimmed = raw.subarray(start);
  if (trimmed[0] & 0x80) {
    const padded = new Uint8Array(trimmed.length + 1);
    padded[0] = 0;
    padded.set(trimmed, 1);
    return sshBytes(padded);
  }
  return sshBytes(trimmed);
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function padLeft(bytes: Uint8Array, targetLen: number): Uint8Array {
  if (bytes.length >= targetLen) return bytes.subarray(bytes.length - targetLen);
  const out = new Uint8Array(targetLen);
  out.set(bytes, targetLen - bytes.length);
  return out;
}

export async function isEd25519Supported(): Promise<boolean> {
  try {
    const subtle = getSubtle();
    const pair = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    return Boolean(pair && 'publicKey' in pair);
  } catch {
    return false;
  }
}

export async function generateAsymmetricKeyPair(
  algorithm: KeyPairAlgorithm,
  comment = 'utilityhub@local'
): Promise<GeneratedKeyPair> {
  const subtle = getSubtle();
  const start = performance.now();

  let keyPair: CryptoKeyPair;

  if (algorithm === 'RSA-OAEP-2048' || algorithm === 'RSA-OAEP-4096') {
    const modulusLength = algorithm === 'RSA-OAEP-4096' ? 4096 : 2048;
    keyPair = await subtle.generateKey(
      {
        name: 'RSA-OAEP',
        modulusLength,
        publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
        hash: 'SHA-256',
      },
      true,
      ['encrypt', 'decrypt']
    );
  } else if (algorithm === 'RSA-PSS-2048' || algorithm === 'RSA-PSS-4096') {
    const modulusLength = algorithm === 'RSA-PSS-4096' ? 4096 : 2048;
    keyPair = await subtle.generateKey(
      {
        name: 'RSA-PSS',
        modulusLength,
        publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify']
    );
  } else if (algorithm === 'ECDSA-P256' || algorithm === 'ECDSA-P384') {
    const namedCurve = algorithm === 'ECDSA-P384' ? 'P-384' : 'P-256';
    keyPair = await subtle.generateKey(
      {
        name: 'ECDSA',
        namedCurve,
      },
      true,
      ['sign', 'verify']
    );
  } else {
    // Ed25519 with explicit browser support check
    try {
      const generated = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
      if (!generated || !('publicKey' in generated)) {
        throw new Error('Ed25519 key generation did not return a key pair.');
      }
      keyPair = generated as CryptoKeyPair;
    } catch {
      throw new Error(
        'Ed25519 is not supported in this browser runtime. Please select ECDSA (P-256/P-384) or RSA instead.'
      );
    }
  }

  const [spkiBuf, pkcs8Buf] = await Promise.all([
    subtle.exportKey('spki', keyPair.publicKey),
    subtle.exportKey('pkcs8', keyPair.privateKey),
  ]);

  const spkiBytes = new Uint8Array(spkiBuf);
  const pkcs8Bytes = new Uint8Array(pkcs8Buf);

  // Build OpenSSH public key blob
  let sshKeyType = '';
  let sshBlob: Uint8Array;

  if (algorithm.startsWith('RSA-')) {
    const jwk = await subtle.exportKey('jwk', keyPair.publicKey);
    if (!jwk.e || !jwk.n) throw new Error('Failed to export RSA JWK components.');
    sshKeyType = 'ssh-rsa';
    sshBlob = concatBytes(
      sshString(sshKeyType),
      sshMpint(base64UrlToBytes(jwk.e)),
      sshMpint(base64UrlToBytes(jwk.n))
    );
  } else if (algorithm === 'ECDSA-P256' || algorithm === 'ECDSA-P384') {
    const jwk = await subtle.exportKey('jwk', keyPair.publicKey);
    if (!jwk.x || !jwk.y) throw new Error('Failed to export ECDSA JWK components.');
    const curveId = algorithm === 'ECDSA-P384' ? 'nistp384' : 'nistp256';
    const coordLen = algorithm === 'ECDSA-P384' ? 48 : 32;
    sshKeyType = `ecdsa-sha2-${curveId}`;
    const qPoint = concatBytes(
      new Uint8Array([0x04]),
      padLeft(base64UrlToBytes(jwk.x), coordLen),
      padLeft(base64UrlToBytes(jwk.y), coordLen)
    );
    sshBlob = concatBytes(sshString(sshKeyType), sshString(curveId), sshBytes(qPoint));
  } else {
    // Ed25519 raw 32-byte public key
    let rawPub: Uint8Array;
    try {
      rawPub = new Uint8Array(await subtle.exportKey('raw', keyPair.publicKey));
    } catch {
      // Fallback: last 32 bytes of SPKI DER encoding for Ed25519
      rawPub = spkiBytes.subarray(spkiBytes.length - 32);
    }
    sshKeyType = 'ssh-ed25519';
    sshBlob = concatBytes(sshString(sshKeyType), sshBytes(rawPub));
  }

  const fpHash = new Uint8Array(await subtle.digest('SHA-256', toArrayBuffer(sshBlob)));
  const fingerprintSha256 = `SHA256:${bytesToBase64(fpHash).replace(/=+$/g, '')}`;
  const cleanComment = comment.trim();
  const openSshPublicKey = `${sshKeyType} ${bytesToBase64(sshBlob)}${cleanComment ? ` ${cleanComment}` : ''}`;

  return {
    algorithm,
    publicKeyPem: formatPem(spkiBytes, 'PUBLIC KEY'),
    privateKeyPem: formatPem(pkcs8Bytes, 'PRIVATE KEY'),
    openSshPublicKey,
    fingerprintSha256,
    generatedMs: Math.round(performance.now() - start),
  };
}

// ---------------------------------------------------------------------------
// 3. JWT Inspector, Claims Analyzer & HMAC Signature Verifier
// ---------------------------------------------------------------------------

export interface JwtClaimTimeInfo {
  unix: number;
  iso: string;
  relative: string;
  status: 'valid' | 'expired' | 'not-yet-valid' | 'info';
}

export interface JwtWarning {
  severity: 'critical' | 'warning' | 'info';
  message: string;
}

export interface JwtInspectionResult {
  validFormat: boolean;
  error?: string;
  rawHeader: string;
  rawPayload: string;
  rawSignature: string;
  header: Record<string, unknown> | null;
  payload: Record<string, unknown> | null;
  algorithm: string;
  isHmac: boolean;
  claims: {
    exp?: JwtClaimTimeInfo;
    nbf?: JwtClaimTimeInfo;
    iat?: JwtClaimTimeInfo;
  };
  warnings: JwtWarning[];
}

export interface JwtVerifyResult {
  supported: boolean;
  valid: boolean;
  algorithm: string;
  message: string;
}

function formatRelativeSeconds(deltaSec: number): string {
  const abs = Math.abs(Math.round(deltaSec));
  const suffix = deltaSec >= 0 ? 'from now' : 'ago';
  if (abs < 60) return `${abs}s ${suffix}`;
  if (abs < 3600) return `${Math.floor(abs / 60)}m ${abs % 60}s ${suffix}`;
  if (abs < 86400) return `${Math.floor(abs / 3600)}h ${Math.floor((abs % 3600) / 60)}m ${suffix}`;
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  return `${days}d ${hours}h ${suffix}`;
}

export function inspectJwt(rawToken: string, nowMs = Date.now()): JwtInspectionResult {
  const cleaned = rawToken.trim().replace(/^Bearer\s+/i, '');
  const empty: JwtInspectionResult = {
    validFormat: false,
    rawHeader: '',
    rawPayload: '',
    rawSignature: '',
    header: null,
    payload: null,
    algorithm: '',
    isHmac: false,
    claims: {},
    warnings: [],
  };

  if (!cleaned) {
    return { ...empty, error: 'Paste a JWT token to inspect.' };
  }

  const parts = cleaned.split('.');
  if (parts.length !== 3) {
    return {
      ...empty,
      error: `Expected 3 dot-separated JWT segments (header.payload.signature), got ${parts.length}.`,
    };
  }

  const [rawHeader, rawPayload, rawSignature] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;

  try {
    header = JSON.parse(textDecoder.decode(base64UrlToBytes(rawHeader))) as Record<string, unknown>;
  } catch {
    return { ...empty, rawHeader, rawPayload, rawSignature, error: 'Failed to decode JWT header as valid JSON.' };
  }

  try {
    payload = JSON.parse(textDecoder.decode(base64UrlToBytes(rawPayload))) as Record<string, unknown>;
  } catch {
    return {
      ...empty,
      rawHeader,
      rawPayload,
      rawSignature,
      header,
      error: 'Failed to decode JWT payload as valid JSON.',
    };
  }

  const alg = typeof header.alg === 'string' ? header.alg : '';
  const isHmac = alg === 'HS256' || alg === 'HS384' || alg === 'HS512';
  const warnings: JwtWarning[] = [];

  if (!alg) {
    warnings.push({ severity: 'warning', message: 'Missing "alg" header parameter.' });
  } else if (alg.toLowerCase() === 'none') {
    warnings.push({
      severity: 'critical',
      message: 'CRITICAL: Token uses "alg: none" (unsigned JWT). Never trust unsigned tokens in production.',
    });
  }

  if (!rawSignature) {
    warnings.push({
      severity: 'critical',
      message: 'Token has an empty signature segment.',
    });
  }

  const nowSec = nowMs / 1000;
  const claims: JwtInspectionResult['claims'] = {};

  if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
    const delta = payload.exp - nowSec;
    const expired = delta < 0;
    claims.exp = {
      unix: payload.exp,
      iso: new Date(payload.exp * 1000).toISOString(),
      relative: formatRelativeSeconds(delta),
      status: expired ? 'expired' : 'valid',
    };
    if (expired) {
      warnings.push({
        severity: 'warning',
        message: `Token expired ${formatRelativeSeconds(delta)}.`,
      });
    }
  } else {
    warnings.push({
      severity: 'info',
      message: 'No "exp" (expiration) claim present — token does not expire automatically.',
    });
  }

  if (typeof payload.nbf === 'number' && Number.isFinite(payload.nbf)) {
    const delta = payload.nbf - nowSec;
    const notYetValid = delta > 0;
    claims.nbf = {
      unix: payload.nbf,
      iso: new Date(payload.nbf * 1000).toISOString(),
      relative: formatRelativeSeconds(delta),
      status: notYetValid ? 'not-yet-valid' : 'valid',
    };
    if (notYetValid) {
      warnings.push({
        severity: 'warning',
        message: `Token is not valid yet (nbf is ${formatRelativeSeconds(delta)}).`,
      });
    }
  }

  if (typeof payload.iat === 'number' && Number.isFinite(payload.iat)) {
    const delta = payload.iat - nowSec;
    claims.iat = {
      unix: payload.iat,
      iso: new Date(payload.iat * 1000).toISOString(),
      relative: formatRelativeSeconds(delta),
      status: 'info',
    };
  }

  return {
    validFormat: true,
    rawHeader,
    rawPayload,
    rawSignature,
    header,
    payload,
    algorithm: alg,
    isHmac,
    claims,
    warnings,
  };
}

const HMAC_HASH_MAP: Record<string, 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
  HS256: 'SHA-256',
  HS384: 'SHA-384',
  HS512: 'SHA-512',
};

export async function verifyJwtHmac(
  rawToken: string,
  secret: string,
  secretIsBase64 = false
): Promise<JwtVerifyResult> {
  const inspected = inspectJwt(rawToken);
  if (!inspected.validFormat) {
    return { supported: false, valid: false, algorithm: '', message: inspected.error || 'Invalid JWT.' };
  }

  const hash = HMAC_HASH_MAP[inspected.algorithm];
  if (!hash) {
    return {
      supported: false,
      valid: false,
      algorithm: inspected.algorithm || 'unknown',
      message: `HMAC verification supports HS256, HS384, and HS512 (token uses "${inspected.algorithm || 'none'}").`,
    };
  }

  if (!secret) {
    return {
      supported: true,
      valid: false,
      algorithm: inspected.algorithm,
      message: 'Enter an HMAC secret to verify the signature.',
    };
  }

  if (!inspected.rawSignature) {
    return {
      supported: true,
      valid: false,
      algorithm: inspected.algorithm,
      message: 'Signature segment is empty.',
    };
  }

  let secretBytes: Uint8Array;
  try {
    secretBytes = secretIsBase64 ? base64ToBytes(secret) : textEncoder.encode(secret);
  } catch {
    return {
      supported: true,
      valid: false,
      algorithm: inspected.algorithm,
      message: 'Secret is not valid Base64.',
    };
  }

  let sigBytes: Uint8Array;
  try {
    sigBytes = base64UrlToBytes(inspected.rawSignature);
  } catch {
    return {
      supported: true,
      valid: false,
      algorithm: inspected.algorithm,
      message: 'Signature segment is not valid Base64URL.',
    };
  }

  const subtle = getSubtle();
  const key = await subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
    { name: 'HMAC', hash },
    false,
    ['verify']
  );

  const signingInput = textEncoder.encode(`${inspected.rawHeader}.${inspected.rawPayload}`);
  const valid = await subtle.verify(
    'HMAC',
    key,
    toArrayBuffer(sigBytes),
    toArrayBuffer(signingInput)
  );

  return {
    supported: true,
    valid,
    algorithm: inspected.algorithm,
    message: valid
      ? `Signature verified (${inspected.algorithm} HMAC matches).`
      : `Invalid signature (${inspected.algorithm} HMAC mismatch).`,
  };
}

export async function createSampleJwt(secret = 'utilityhub-demo-secret'): Promise<string> {
  const subtle = getSubtle();
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    sub: 'usr_98421',
    name: 'Ada Lovelace',
    role: 'security-engineer',
    iss: 'utilityhub.local',
    iat: now - 120,
    nbf: now - 120,
    exp: now + 3600,
  };
  const h = bytesToBase64Url(textEncoder.encode(JSON.stringify(header)));
  const p = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const key = await subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await subtle.sign('HMAC', key, toArrayBuffer(textEncoder.encode(`${h}.${p}`)))
  );
  return `${h}.${p}.${bytesToBase64Url(sig)}`;
}

// ---------------------------------------------------------------------------
// 4. TOTP 2FA Generator (RFC 6238 HMAC-SHA1 / SHA-256 / SHA-512)
// ---------------------------------------------------------------------------

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, '');
  if (!clean) throw new Error('Base32 secret is empty.');

  const out: number[] = [];
  let bits = 0;
  let value = 0;

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character "${clean[i]}" at position ${i + 1}.`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function generateBase32Secret(byteLength = 20): string {
  const random = crypto.getRandomValues(new Uint8Array(byteLength));
  return base32Encode(random);
}

export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512';

export interface TotpResult {
  code: string;
  nextCode: string;
  remainingSeconds: number;
  period: number;
  counter: number;
}

async function computeHotp(
  secretBytes: Uint8Array,
  counter: number,
  digits: number,
  algorithm: TotpAlgorithm
): Promise<string> {
  const subtle = getSubtle();
  const key = await subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign']
  );

  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const hmac = new Uint8Array(await subtle.sign('HMAC', key, counterBuf));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, '0');
}

export async function generateTotp(
  secretBase32: string,
  options?: {
    digits?: number;
    period?: number;
    algorithm?: TotpAlgorithm;
    timestampMs?: number;
  }
): Promise<TotpResult> {
  const digits = options?.digits ?? 6;
  const period = options?.period ?? 30;
  const algorithm = options?.algorithm ?? 'SHA-1';
  const timestampMs = options?.timestampMs ?? Date.now();

  const secretBytes = base32Decode(secretBase32);
  if (secretBytes.length === 0) {
    throw new Error('Base32 secret decoded to 0 bytes.');
  }

  const epochSec = Math.floor(timestampMs / 1000);
  const counter = Math.floor(epochSec / period);
  const remainingSeconds = period - (epochSec % period);

  const [code, nextCode] = await Promise.all([
    computeHotp(secretBytes, counter, digits, algorithm),
    computeHotp(secretBytes, counter + 1, digits, algorithm),
  ]);

  return {
    code,
    nextCode,
    remainingSeconds,
    period,
    counter,
  };
}

export function buildOtpAuthUri(params: {
  secret: string;
  issuer: string;
  account: string;
  digits?: number;
  period?: number;
  algorithm?: TotpAlgorithm;
}): string {
  const cleanSecret = params.secret.toUpperCase().replace(/[\s=-]+/g, '');
  const issuer = params.issuer.trim() || 'UtilityHub';
  const account = params.account.trim() || 'user@example.com';
  const digits = params.digits ?? 6;
  const period = params.period ?? 30;
  const algParam = (params.algorithm ?? 'SHA-1').replace('-', ''); // SHA1, SHA256, SHA512

  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({
    secret: cleanSecret,
    issuer,
    algorithm: algParam,
    digits: String(digits),
    period: String(period),
  });

  return `otpauth://totp/${label}?${query.toString()}`;
}

// ---------------------------------------------------------------------------
// 5. PII & Secret Redactor
// ---------------------------------------------------------------------------

export type PiiCategory =
  | 'email'
  | 'phone'
  | 'ipv4'
  | 'ipv6'
  | 'creditCard'
  | 'jwt'
  | 'apiToken';

export type RedactionMode = 'tag' | 'mask' | 'partial';

export interface PiiCategoryMeta {
  id: PiiCategory;
  label: string;
  tag: string;
}

export const PII_CATEGORIES: PiiCategoryMeta[] = [
  { id: 'email', label: 'Email Addresses', tag: '[REDACTED:EMAIL]' },
  { id: 'phone', label: 'Phone Numbers', tag: '[REDACTED:PHONE]' },
  { id: 'ipv4', label: 'IPv4 Addresses', tag: '[REDACTED:IPV4]' },
  { id: 'ipv6', label: 'IPv6 Addresses', tag: '[REDACTED:IPV6]' },
  { id: 'creditCard', label: 'Credit Cards (Luhn)', tag: '[REDACTED:CARD]' },
  { id: 'jwt', label: 'JWT Tokens', tag: '[REDACTED:JWT]' },
  { id: 'apiToken', label: 'API / AWS / GitHub / Bearer Tokens', tag: '[REDACTED:TOKEN]' },
];

export interface PiiMatch {
  category: PiiCategory;
  start: number;
  end: number;
  original: string;
  replacement: string;
}

export interface PiiRedactionResult {
  redacted: string;
  totalMatches: number;
  counts: Record<PiiCategory, number>;
  matches: PiiMatch[];
}

function luhnCheck(digitsOnly: string): boolean {
  if (digitsOnly.length < 13 || digitsOnly.length > 19) return false;
  if (/^(\d)\1+$/.test(digitsOnly)) return false; // reject 0000000000000000
  let sum = 0;
  let shouldDouble = false;
  for (let i = digitsOnly.length - 1; i >= 0; i--) {
    let d = digitsOnly.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

const CATEGORY_PRIORITY: Record<PiiCategory, number> = {
  jwt: 7,
  apiToken: 6,
  email: 5,
  creditCard: 4,
  ipv6: 3,
  ipv4: 2,
  phone: 1,
};

interface RawSpan {
  category: PiiCategory;
  start: number;
  end: number;
  original: string;
}

function findCategorySpans(text: string, category: PiiCategory): RawSpan[] {
  const spans: RawSpan[] = [];
  let regex: RegExp;

  switch (category) {
    case 'jwt':
      regex = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{10,}\b/g;
      break;
    case 'apiToken':
      regex =
        /\b(?:AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,}|xox[baprs]-[A-Za-z0-9-]{10,}|(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{20,})\b|Bearer\s+[A-Za-z0-9._~+/=-]{16,}/g;
      break;
    case 'email':
      regex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
      break;
    case 'ipv4':
      regex =
        /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g;
      break;
    case 'ipv6':
      regex =
        /(?<![A-Za-z0-9:])(?:(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,7}:|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|:(?::[0-9a-fA-F]{1,4}){1,7}|::)(?![A-Za-z0-9:])/g;
      break;
    case 'creditCard':
      regex = /\b(?:\d[ -]*?){13,19}\b/g;
      break;
    case 'phone':
      // Matches international (+1 555-123-4567, +66 81-234-5678), US (555) 123-4567, and Thai 081-234-5678
      regex =
        /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?(?:\d[\s.-]?){7,12}\d|\(\d{2,4}\)[\s.-]?\d{3,4}[\s.-]?\d{3,4}|0[689]\d[\s.-]?\d{3}[\s.-]?\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b)(?!\d)/g;
      break;
  }

  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const original = m[0];
    if (category === 'creditCard') {
      const digits = original.replace(/\D/g, '');
      if (!luhnCheck(digits)) continue;
    }
    if (category === 'ipv6') {
      // Avoid matching bare "::" unless surrounded by whitespace/punctuation in an IP context
      if (original === '::') continue;
    }
    if (category === 'phone') {
      const digits = original.replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 15) continue;
    }
    spans.push({
      category,
      start: m.index,
      end: m.index + original.length,
      original,
    });
  }

  return spans;
}

function formatReplacement(original: string, category: PiiCategory, mode: RedactionMode): string {
  if (mode === 'tag') {
    return PII_CATEGORIES.find((c) => c.id === category)?.tag ?? '[REDACTED]';
  }
  if (mode === 'mask') {
    return '•'.repeat(Math.min(Math.max(original.length, 6), 16));
  }
  // Partial redaction
  if (category === 'email') {
    const [local, domain] = original.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (category === 'creditCard') {
    const digits = original.replace(/\D/g, '');
    return `****-****-****-${digits.slice(-4)}`;
  }
  if (category === 'phone') {
    return `${original.slice(0, 3)}***${original.slice(-2)}`;
  }
  if (original.length <= 8) return '••••••';
  return `${original.slice(0, 4)}…${original.slice(-4)}`;
}

export function redactPii(
  text: string,
  enabledCategories: Record<PiiCategory, boolean>,
  mode: RedactionMode = 'tag'
): PiiRedactionResult {
  const counts: Record<PiiCategory, number> = {
    email: 0,
    phone: 0,
    ipv4: 0,
    ipv6: 0,
    creditCard: 0,
    jwt: 0,
    apiToken: 0,
  };

  if (!text) {
    return { redacted: '', totalMatches: 0, counts, matches: [] };
  }

  const allSpans: RawSpan[] = [];
  for (const cat of PII_CATEGORIES) {
    if (enabledCategories[cat.id]) {
      allSpans.push(...findCategorySpans(text, cat.id));
    }
  }

  // Sort by start ascending; on tie, higher priority / longer span first
  allSpans.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    if (CATEGORY_PRIORITY[b.category] !== CATEGORY_PRIORITY[a.category]) {
      return CATEGORY_PRIORITY[b.category] - CATEGORY_PRIORITY[a.category];
    }
    return b.end - a.end;
  });

  // Resolve overlaps greedily
  const accepted: RawSpan[] = [];
  let cursor = 0;
  for (const span of allSpans) {
    if (span.start < cursor) continue;
    accepted.push(span);
    cursor = span.end;
  }

  const matches: PiiMatch[] = [];
  let out = '';
  let lastIdx = 0;

  for (const span of accepted) {
    const replacement = formatReplacement(span.original, span.category, mode);
    out += text.slice(lastIdx, span.start) + replacement;
    lastIdx = span.end;
    counts[span.category]++;
    matches.push({
      category: span.category,
      start: span.start,
      end: span.end,
      original: span.original,
      replacement,
    });
  }
  out += text.slice(lastIdx);

  return {
    redacted: out,
    totalMatches: matches.length,
    counts,
    matches,
  };
}
