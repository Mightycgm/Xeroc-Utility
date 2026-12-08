'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { strFromU8, unzipSync, zipSync, type UnzipFileInfo } from 'fflate';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  File as FileIcon,
  FileCode,
  FileImage,
  Folder,
  FolderArchive,
  Hash,
  PackagePlus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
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

type MainTab = 'zip' | 'hex';
type ZipSubMode = 'explore' | 'create';

interface ZipEntry {
  name: string;
  isDir: boolean;
  depth: number;
  baseName: string;
  compressedSize: number;
  originalSize: number;
  compression: number;
  data: Uint8Array;
}

interface PendingCreateFile {
  id: string;
  path: string;
  size: number;
  file: File;
}

interface MagicSignature {
  format: string;
  mime: string;
  extensions: string[];
  category: string;
  hexSignature: string;
  risk?: 'executable' | 'archive' | 'normal';
}

const HEX_WINDOW_SIZE = 4096; // 4 KB per page
const MAX_AUTO_HASH_BYTES = 150 * 1024 * 1024; // 150 MB safety cap

function bytesToHex(bytes: Uint8Array, limit = 16): string {
  const slice = bytes.subarray(0, limit);
  return Array.from(slice)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

function matchBytes(buf: Uint8Array, offset: number, expected: number[]): boolean {
  if (buf.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (buf[offset + i] !== expected[i]) return false;
  }
  return true;
}

function matchAscii(buf: Uint8Array, offset: number, str: string): boolean {
  if (buf.length < offset + str.length) return false;
  for (let i = 0; i < str.length; i++) {
    if (buf[offset + i] !== str.charCodeAt(i)) return false;
  }
  return true;
}

function detectMagicSignature(header: Uint8Array): MagicSignature | null {
  if (header.length === 0) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (matchBytes(header, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return {
      format: 'PNG Image',
      mime: 'image/png',
      extensions: ['png'],
      category: 'Image',
      hexSignature: '89 50 4E 47 0D 0A 1A 0A',
    };
  }
  // JPEG: FF D8 FF
  if (matchBytes(header, 0, [0xff, 0xd8, 0xff])) {
    return {
      format: 'JPEG Image',
      mime: 'image/jpeg',
      extensions: ['jpg', 'jpeg', 'jfif'],
      category: 'Image',
      hexSignature: 'FF D8 FF',
    };
  }
  // GIF: GIF87a / GIF89a
  if (matchAscii(header, 0, 'GIF87a') || matchAscii(header, 0, 'GIF89a')) {
    return {
      format: 'GIF Image',
      mime: 'image/gif',
      extensions: ['gif'],
      category: 'Image',
      hexSignature: bytesToHex(header, 6),
    };
  }
  // WebP: RIFF....WEBP
  if (matchAscii(header, 0, 'RIFF') && matchAscii(header, 8, 'WEBP')) {
    return {
      format: 'WebP Image',
      mime: 'image/webp',
      extensions: ['webp'],
      category: 'Image',
      hexSignature: '52 49 46 46 ... 57 45 42 50',
    };
  }
  // WAV: RIFF....WAVE
  if (matchAscii(header, 0, 'RIFF') && matchAscii(header, 8, 'WAVE')) {
    return {
      format: 'WAV Audio',
      mime: 'audio/wav',
      extensions: ['wav'],
      category: 'Audio',
      hexSignature: '52 49 46 46 ... 57 41 56 45',
    };
  }
  // AVI: RIFF....AVI
  if (matchAscii(header, 0, 'RIFF') && matchAscii(header, 8, 'AVI ')) {
    return {
      format: 'AVI Video',
      mime: 'video/x-msvideo',
      extensions: ['avi'],
      category: 'Video',
      hexSignature: '52 49 46 46 ... 41 56 49 20',
    };
  }
  // BMP: BM
  if (matchBytes(header, 0, [0x42, 0x4d])) {
    return {
      format: 'BMP Image',
      mime: 'image/bmp',
      extensions: ['bmp'],
      category: 'Image',
      hexSignature: '42 4D',
    };
  }
  // ICO: 00 00 01 00
  if (matchBytes(header, 0, [0x00, 0x00, 0x01, 0x00])) {
    return {
      format: 'ICO Icon',
      mime: 'image/x-icon',
      extensions: ['ico'],
      category: 'Image',
      hexSignature: '00 00 01 00',
    };
  }
  // PDF: %PDF-
  if (matchAscii(header, 0, '%PDF-')) {
    return {
      format: 'PDF Document',
      mime: 'application/pdf',
      extensions: ['pdf'],
      category: 'Document',
      hexSignature: '25 50 44 46 2D',
    };
  }
  // ZIP / Office / JAR / APK: PK\x03\x04 or PK\x05\x06
  if (
    matchBytes(header, 0, [0x50, 0x4b, 0x03, 0x04]) ||
    matchBytes(header, 0, [0x50, 0x4b, 0x05, 0x06])
  ) {
    return {
      format: 'ZIP Archive (or DOCX/XLSX/JAR/APK)',
      mime: 'application/zip',
      extensions: ['zip', 'docx', 'xlsx', 'pptx', 'jar', 'apk', 'epub', 'odt'],
      category: 'Archive',
      hexSignature: bytesToHex(header, 4),
      risk: 'archive',
    };
  }
  // GZIP: 1F 8B
  if (matchBytes(header, 0, [0x1f, 0x8b])) {
    return {
      format: 'GZIP Compressed Archive',
      mime: 'application/gzip',
      extensions: ['gz', 'gzip', 'tgz'],
      category: 'Archive',
      hexSignature: '1F 8B',
      risk: 'archive',
    };
  }
  // 7z: 37 7A BC AF 27 1C
  if (matchBytes(header, 0, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) {
    return {
      format: '7-Zip Archive',
      mime: 'application/x-7z-compressed',
      extensions: ['7z'],
      category: 'Archive',
      hexSignature: '37 7A BC AF 27 1C',
      risk: 'archive',
    };
  }
  // RAR: Rar!
  if (matchAscii(header, 0, 'Rar!')) {
    return {
      format: 'RAR Archive',
      mime: 'application/vnd.rar',
      extensions: ['rar'],
      category: 'Archive',
      hexSignature: '52 61 72 21',
      risk: 'archive',
    };
  }
  // WebAssembly: \0asm
  if (matchBytes(header, 0, [0x00, 0x61, 0x73, 0x6d])) {
    return {
      format: 'WebAssembly Binary (WASM)',
      mime: 'application/wasm',
      extensions: ['wasm'],
      category: 'Executable',
      hexSignature: '00 61 73 6D',
      risk: 'executable',
    };
  }
  // Windows PE / EXE / DLL: MZ
  if (matchBytes(header, 0, [0x4d, 0x5a])) {
    return {
      format: 'Windows Executable (PE / EXE / DLL)',
      mime: 'application/vnd.microsoft.portable-executable',
      extensions: ['exe', 'dll', 'sys', 'scr', 'ocx'],
      category: 'Executable',
      hexSignature: '4D 5A',
      risk: 'executable',
    };
  }
  // Linux ELF: 7F E L F
  if (matchBytes(header, 0, [0x7f, 0x45, 0x4c, 0x46])) {
    return {
      format: 'Linux ELF Executable / Shared Object',
      mime: 'application/x-elf',
      extensions: ['elf', 'so', 'bin', 'out', 'o'],
      category: 'Executable',
      hexSignature: '7F 45 4C 46',
      risk: 'executable',
    };
  }
  // Mach-O
  if (
    matchBytes(header, 0, [0xfe, 0xed, 0xfa, 0xce]) ||
    matchBytes(header, 0, [0xfe, 0xed, 0xfa, 0xcf]) ||
    matchBytes(header, 0, [0xcf, 0xfa, 0xed, 0xfe]) ||
    matchBytes(header, 0, [0xce, 0xfa, 0xed, 0xfe])
  ) {
    return {
      format: 'macOS Mach-O Binary',
      mime: 'application/x-mach-binary',
      extensions: ['dylib', 'bin', 'o', 'app'],
      category: 'Executable',
      hexSignature: bytesToHex(header, 4),
      risk: 'executable',
    };
  }
  // MP4 / MOV / M4A / AVIF / HEIC: ftyp at offset 4
  if (matchAscii(header, 4, 'ftyp')) {
    const brand = strFromU8(header.subarray(8, 12));
    if (brand === 'avif' || brand === 'avis') {
      return {
        format: 'AVIF Image',
        mime: 'image/avif',
        extensions: ['avif'],
        category: 'Image',
        hexSignature: '... 66 74 79 70 61 76 69 66',
      };
    }
    if (brand === 'heic' || brand === 'mif1') {
      return {
        format: 'HEIC / HEIF Image',
        mime: 'image/heic',
        extensions: ['heic', 'heif'],
        category: 'Image',
        hexSignature: '... 66 74 79 70',
      };
    }
    return {
      format: `ISO Media / MP4 (${brand.trim() || 'ftyp'})`,
      mime: 'video/mp4',
      extensions: ['mp4', 'm4v', 'm4a', 'mov', '3gp'],
      category: 'Media',
      hexSignature: '... 66 74 79 70',
    };
  }
  // WebM / Matroska: 1A 45 DF A3
  if (matchBytes(header, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    return {
      format: 'WebM / Matroska Media',
      mime: 'video/webm',
      extensions: ['webm', 'mkv', 'mka'],
      category: 'Media',
      hexSignature: '1A 45 DF A3',
    };
  }
  // OGG: OggS
  if (matchAscii(header, 0, 'OggS')) {
    return {
      format: 'OGG Media',
      mime: 'audio/ogg',
      extensions: ['ogg', 'oga', 'ogv', 'opus'],
      category: 'Media',
      hexSignature: '4F 67 67 53',
    };
  }
  // FLAC: fLaC
  if (matchAscii(header, 0, 'fLaC')) {
    return {
      format: 'FLAC Audio',
      mime: 'audio/flac',
      extensions: ['flac'],
      category: 'Audio',
      hexSignature: '66 4C 61 43',
    };
  }
  // MP3: ID3 or frame sync FF FB / FF F3 / FF F2
  if (
    matchAscii(header, 0, 'ID3') ||
    matchBytes(header, 0, [0xff, 0xfb]) ||
    matchBytes(header, 0, [0xff, 0xf3]) ||
    matchBytes(header, 0, [0xff, 0xf2])
  ) {
    return {
      format: 'MP3 Audio',
      mime: 'audio/mpeg',
      extensions: ['mp3'],
      category: 'Audio',
      hexSignature: bytesToHex(header, 3),
    };
  }
  // SQLite 3
  if (matchAscii(header, 0, 'SQLite format 3')) {
    return {
      format: 'SQLite 3 Database',
      mime: 'application/vnd.sqlite3',
      extensions: ['sqlite', 'sqlite3', 'db'],
      category: 'Database',
      hexSignature: '53 51 4C 69 74 65 20 66 ...',
    };
  }
  // Java Class: CA FE BA BE
  if (matchBytes(header, 0, [0xca, 0xfe, 0xba, 0xbe])) {
    return {
      format: 'Java Class / Universal Mach-O',
      mime: 'application/java-vm',
      extensions: ['class'],
      category: 'Executable',
      hexSignature: 'CA FE BA BE',
      risk: 'executable',
    };
  }
  // Heuristic: printable UTF-8 text (no NUL bytes in first 64 bytes)
  const sampleLen = Math.min(header.length, 64);
  let printable = 0;
  let hasNul = false;
  for (let i = 0; i < sampleLen; i++) {
    const b = header[i]!;
    if (b === 0) {
      hasNul = true;
      break;
    }
    if ((b >= 0x20 && b <= 0x7e) || b === 0x09 || b === 0x0a || b === 0x0d || b >= 0xc0) {
      printable++;
    }
  }
  if (!hasNul && sampleLen > 0 && printable / sampleLen > 0.85) {
    const preview = strFromU8(header.subarray(0, Math.min(header.length, 128))).trimStart();
    if (preview.startsWith('<svg') || preview.startsWith('<?xml')) {
      return {
        format: preview.includes('<svg') ? 'SVG / XML Vector' : 'XML Document',
        mime: preview.includes('<svg') ? 'image/svg+xml' : 'application/xml',
        extensions: ['svg', 'xml', 'html', 'xhtml', 'plist'],
        category: 'Text / Markup',
        hexSignature: bytesToHex(header, 4),
      };
    }
    return {
      format: 'Plain Text / UTF-8 Source',
      mime: 'text/plain',
      extensions: [
        'txt', 'md', 'json', 'csv', 'tsv', 'yaml', 'yml', 'toml', 'ini', 'env',
        'js', 'ts', 'tsx', 'jsx', 'css', 'html', 'sql', 'py', 'go', 'rs', 'sh', 'log', 'xml',
      ],
      category: 'Text',
      hexSignature: bytesToHex(header, 4),
    };
  }

  return null;
}

function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase();
}

function isPreviewableImage(name: string): boolean {
  const ext = getExtension(name);
  return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext);
}

function isPreviewableText(name: string, data: Uint8Array): boolean {
  const ext = getExtension(name);
  const textExts = new Set([
    'txt', 'md', 'json', 'csv', 'yaml', 'yml', 'xml', 'html', 'htm', 'css',
    'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'sql', 'py', 'go', 'rs', 'java',
    'c', 'h', 'cpp', 'sh', 'bat', 'ps1', 'ini', 'toml', 'env', 'log', 'svg',
    'gitignore', 'dockerfile', 'lock',
  ]);
  if (textExts.has(ext)) return true;
  if (data.length === 0) return true;
  const check = Math.min(data.length, 256);
  for (let i = 0; i < check; i++) {
    if (data[i] === 0) return false;
  }
  return true;
}

function mimeForEntry(name: string): string {
  const ext = getExtension(name);
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    json: 'application/json',
    txt: 'text/plain',
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    pdf: 'application/pdf',
  };
  return map[ext] || 'application/octet-stream';
}

export default function ZipInspectorTool() {
  const [mainTab, setMainTab] = useState<MainTab>('zip');

  // --- ZIP Explorer & Creator state ---
  const [zipMode, setZipMode] = useState<ZipSubMode>('explore');
  const [archiveName, setArchiveName] = useState('');
  const [archiveRawSize, setArchiveRawSize] = useState(0);
  const [zipEntries, setZipEntries] = useState<ZipEntry[]>([]);
  const [zipError, setZipError] = useState('');
  const [zipSearch, setZipSearch] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Create ZIP state
  const [pendingFiles, setPendingFiles] = useState<PendingCreateFile[]>([]);
  const [createName, setCreateName] = useState('archive.zip');
  const [compressionLevel, setCompressionLevel] = useState<number>(6);
  const [creatingZip, setCreatingZip] = useState(false);
  const [lastCreatedStats, setLastCreatedStats] = useState<{
    rawBytes: number;
    zipBytes: number;
    count: number;
  } | null>(null);

  // --- Hex & Magic-Byte Inspector state ---
  const [inspectedFile, setInspectedFile] = useState<File | null>(null);
  const [magicSig, setMagicSig] = useState<MagicSignature | null>(null);
  const [headerHex, setHeaderHex] = useState('');
  const [sha256, setSha256] = useState<string>('');
  const [hashing, setHashing] = useState(false);
  const [hexOffset, setHexOffset] = useState(0);
  const [hexChunk, setHexChunk] = useState<Uint8Array>(new Uint8Array(0));
  const [jumpInput, setJumpInput] = useState('0x0');
  const [copiedId, setCopiedId] = useState('');

  // Manage object URL for image preview inside ZIP
  const selectedEntry = useMemo(
    () => zipEntries.find((e) => e.name === selectedPath) || null,
    [zipEntries, selectedPath]
  );

  useEffect(() => {
    if (!selectedEntry || selectedEntry.isDir || !isPreviewableImage(selectedEntry.name)) {
      setPreviewUrl(null);
      return;
    }
    const blob = new Blob([new Uint8Array(selectedEntry.data)], {
      type: mimeForEntry(selectedEntry.name),
    });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedEntry]);

  // Load hex window whenever inspectedFile or hexOffset changes
  useEffect(() => {
    let cancelled = false;
    if (!inspectedFile) {
      setHexChunk(new Uint8Array(0));
      return;
    }
    const end = Math.min(inspectedFile.size, hexOffset + HEX_WINDOW_SIZE);
    inspectedFile
      .slice(hexOffset, end)
      .arrayBuffer()
      .then((buf) => {
        if (!cancelled) setHexChunk(new Uint8Array(buf));
      });
    return () => {
      cancelled = true;
    };
  }, [inspectedFile, hexOffset]);

  const flashCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? '' : cur)), 1500);
  };

  // --- ZIP Explorer handlers ---
  const handleInspectZip = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setZipError('');
    setSelectedPath(null);
    setArchiveName(file.name);
    setArchiveRawSize(file.size);

    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const metaMap = new Map<string, UnzipFileInfo>();
      const extracted = unzipSync(buf, {
        filter: (info) => {
          metaMap.set(info.name, info);
          return true;
        },
      });

      const entries: ZipEntry[] = Object.entries(extracted)
        .map(([name, data]) => {
          const info = metaMap.get(name);
          const isDir = name.endsWith('/');
          const clean = isDir ? name.slice(0, -1) : name;
          const parts = clean.split('/').filter(Boolean);
          return {
            name,
            isDir,
            depth: Math.max(0, parts.length - 1),
            baseName: parts[parts.length - 1] || name,
            compressedSize: info?.size ?? data.length,
            originalSize: info?.originalSize ?? data.length,
            compression: info?.compression ?? 0,
            data,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      setZipEntries(entries);
      const firstFile = entries.find((e) => !e.isDir);
      if (firstFile) setSelectedPath(firstFile.name);
    } catch (err) {
      setZipEntries([]);
      setZipError(
        err instanceof Error
          ? `Failed to read ZIP archive: ${err.message}`
          : 'Failed to read ZIP archive.'
      );
    }
  };

  const filteredZipEntries = useMemo(() => {
    const q = zipSearch.trim().toLowerCase();
    if (!q) return zipEntries;
    return zipEntries.filter((e) => e.name.toLowerCase().includes(q));
  }, [zipEntries, zipSearch]);

  const zipTotals = useMemo(() => {
    let files = 0;
    let dirs = 0;
    let original = 0;
    let compressed = 0;
    for (const e of zipEntries) {
      if (e.isDir) {
        dirs++;
      } else {
        files++;
        original += e.originalSize;
        compressed += e.compressedSize;
      }
    }
    const ratio = original > 0 ? Math.max(0, ((original - compressed) / original) * 100) : 0;
    return { files, dirs, original, compressed, ratio };
  }, [zipEntries]);

  const extractSingleEntry = (entry: ZipEntry) => {
    const blob = new Blob([new Uint8Array(entry.data)], { type: mimeForEntry(entry.name) });
    downloadBlob(blob, entry.baseName);
  };

  // --- ZIP Creator handlers ---
  const handleAddCreateFiles = (files: File[]) => {
    setLastCreatedStats(null);
    setPendingFiles((prev) => {
      const existingPaths = new Set(prev.map((p) => p.path));
      const added: PendingCreateFile[] = [];
      for (const f of files) {
        let path = f.name;
        let suffix = 1;
        while (existingPaths.has(path)) {
          const dot = f.name.lastIndexOf('.');
          path =
            dot > 0
              ? `${f.name.slice(0, dot)}-${suffix}${f.name.slice(dot)}`
              : `${f.name}-${suffix}`;
          suffix++;
        }
        existingPaths.add(path);
        added.push({
          id: `${path}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          path,
          size: f.size,
          file: f,
        });
      }
      return [...prev, ...added];
    });
  };

  const handleBuildZip = async () => {
    if (pendingFiles.length === 0) return;
    setCreatingZip(true);
    try {
      const inputMap: Record<string, Uint8Array> = {};
      let rawBytes = 0;
      for (const item of pendingFiles) {
        const bytes = new Uint8Array(await item.file.arrayBuffer());
        inputMap[item.path] = bytes;
        rawBytes += bytes.length;
      }
      const level = Math.min(9, Math.max(0, compressionLevel)) as
        | 0
        | 1
        | 2
        | 3
        | 4
        | 5
        | 6
        | 7
        | 8
        | 9;
      const zipped = zipSync(inputMap, { level });
      const finalName = createName.trim().endsWith('.zip')
        ? createName.trim()
        : `${createName.trim() || 'archive'}.zip`;
      downloadBlob(new Blob([new Uint8Array(zipped)], { type: 'application/zip' }), finalName);
      setLastCreatedStats({ rawBytes, zipBytes: zipped.length, count: pendingFiles.length });
    } finally {
      setCreatingZip(false);
    }
  };

  // --- Binary Hex & Magic-Byte Inspector handlers ---
  const computeSha256 = async (file: File) => {
    setHashing(true);
    try {
      const buf = await file.arrayBuffer();
      const hashBuf = await crypto.subtle.digest('SHA-256', buf);
      const hex = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      setSha256(hex);
    } catch {
      setSha256('Unavailable (requires secure context)');
    } finally {
      setHashing(false);
    }
  };

  const handleInspectBinary = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setInspectedFile(file);
    setHexOffset(0);
    setJumpInput('0x0');
    setSha256('');

    const headBuf = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    setHeaderHex(bytesToHex(headBuf, 16));
    setMagicSig(detectMagicSignature(headBuf));

    if (file.size <= MAX_AUTO_HASH_BYTES) {
      await computeSha256(file);
    }
  };

  const extensionCheck = useMemo(() => {
    if (!inspectedFile || !magicSig) return null;
    const ext = getExtension(inspectedFile.name);
    if (!ext) {
      return {
        status: 'no-ext' as const,
        ext: '(none)',
        expected: magicSig.extensions,
      };
    }
    const matched = magicSig.extensions.includes(ext);
    return {
      status: matched ? ('match' as const) : ('spoofed' as const),
      ext: `.${ext}`,
      expected: magicSig.extensions,
    };
  }, [inspectedFile, magicSig]);

  const totalHexPages = inspectedFile
    ? Math.max(1, Math.ceil(inspectedFile.size / HEX_WINDOW_SIZE))
    : 1;
  const currentHexPage = Math.floor(hexOffset / HEX_WINDOW_SIZE) + 1;

  const goToOffset = (nextOffset: number) => {
    if (!inspectedFile) return;
    const maxStart = Math.max(0, Math.floor((inspectedFile.size - 1) / 16) * 16);
    const aligned = Math.max(0, Math.min(maxStart, Math.floor(nextOffset / 16) * 16));
    setHexOffset(aligned);
    setJumpInput(`0x${aligned.toString(16).toUpperCase()}`);
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = jumpInput.trim();
    const parsed = raw.toLowerCase().startsWith('0x')
      ? parseInt(raw.slice(2), 16)
      : parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      goToOffset(parsed);
    }
  };

  const hexRows = useMemo(() => {
    const rows: { offset: string; hexLeft: string; hexRight: string; ascii: string }[] = [];
    for (let i = 0; i < hexChunk.length; i += 16) {
      const slice = hexChunk.subarray(i, Math.min(i + 16, hexChunk.length));
      const left: string[] = [];
      const right: string[] = [];
      let ascii = '';
      for (let j = 0; j < 16; j++) {
        if (j < slice.length) {
          const b = slice[j]!;
          const h = b.toString(16).padStart(2, '0').toUpperCase();
          if (j < 8) left.push(h);
          else right.push(h);
          ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
        } else {
          if (j < 8) left.push('  ');
          else right.push('  ');
          ascii += ' ';
        }
      }
      rows.push({
        offset: (hexOffset + i).toString(16).padStart(8, '0').toUpperCase(),
        hexLeft: left.join(' '),
        hexRight: right.join(' '),
        ascii,
      });
    }
    return rows;
  }, [hexChunk, hexOffset]);

  const textPreview = useMemo(() => {
    if (!selectedEntry || selectedEntry.isDir || isPreviewableImage(selectedEntry.name)) return null;
    if (!isPreviewableText(selectedEntry.name, selectedEntry.data)) return null;
    const cap = 64 * 1024;
    const truncated = selectedEntry.data.length > cap;
    const slice = truncated ? selectedEntry.data.subarray(0, cap) : selectedEntry.data;
    return { text: strFromU8(slice), truncated };
  }, [selectedEntry]);

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="ZIP Archive & Binary Hex Inspector"
        subtitle="Explore or create .zip archives locally, verify real Magic-Byte file signatures, compute SHA-256 & inspect windowed Hex dumps"
        icon="Binary"
        meta={
          mainTab === 'zip'
            ? zipMode === 'explore'
              ? archiveName
                ? `${zipTotals.files} files | ${formatBytes(archiveRawSize)}`
                : 'ZIP Explorer'
              : `${pendingFiles.length} queued`
            : inspectedFile
              ? `${inspectedFile.name} | ${formatBytes(inspectedFile.size)}`
              : 'Hex & Magic-Byte'
        }
      />

      {/* Main 2-Tab Bar */}
      <div className="p-3.5 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] flex flex-wrap items-center justify-between gap-3">
        <div className="w-[460px] max-w-full">
          <Segmented
            value={mainTab}
            onChange={setMainTab}
            options={[
              { value: 'zip', label: 'ZIP Explorer & Creator' },
              { value: 'hex', label: 'Hex Viewer & Magic-Byte' },
            ]}
            columns={2}
          />
        </div>

        {mainTab === 'zip' && (
          <div className="w-[260px] max-w-full">
            <Segmented
              value={zipMode}
              onChange={setZipMode}
              options={[
                { value: 'explore', label: 'Explore .zip' },
                { value: 'create', label: 'Create .zip' },
              ]}
              columns={2}
            />
          </div>
        )}
      </div>

      {/* TAB A: ZIP Archive Explorer & Creator */}
      {mainTab === 'zip' && zipMode === 'explore' && (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              <DropZone
                accept=".zip,application/zip,application/x-zip-compressed"
                onFiles={handleInspectZip}
                label="Drop any .zip archive here or click to browse"
                hint="100% client-side via fflate — files never leave your browser"
                className="p-5"
              />

              {zipError && (
                <div className="border-2 border-[var(--danger)] bg-[var(--bg)] p-3.5 flex items-center gap-2 font-mono text-xs text-[var(--danger)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{zipError}</span>
                </div>
              )}

              {zipEntries.length > 0 && (
                <>
                  {/* Archive Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      ['Files', `${zipTotals.files}`],
                      ['Uncompressed', formatBytes(zipTotals.original)],
                      ['Compressed', formatBytes(zipTotals.compressed)],
                      ['Saved', `${zipTotals.ratio.toFixed(1)}%`],
                    ].map(([label, val]) => (
                      <div
                        key={label}
                        className="border border-[var(--border)] bg-[var(--bg)] p-2.5"
                      >
                        <div className="font-mono text-[10px] uppercase text-[var(--muted-fg)]">
                          {label}
                        </div>
                        <div className="font-mono text-sm font-bold text-[var(--fg)] tabular-nums mt-0.5">
                          {val}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Search Filter */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--muted-fg)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={zipSearch}
                      onChange={(e) => setZipSearch(e.target.value)}
                      placeholder="Filter archive entries by path..."
                      className="wb-input font-mono text-xs pl-8"
                    />
                  </div>

                  {/* File Tree Table */}
                  <div className="border border-[var(--border)] bg-[var(--bg)] divide-y divide-[var(--border)] max-h-[420px] overflow-auto scrollbar-thin">
                    {filteredZipEntries.map((entry) => {
                      const active = selectedPath === entry.name;
                      const ratio =
                        !entry.isDir && entry.originalSize > 0
                          ? Math.max(
                              0,
                              ((entry.originalSize - entry.compressedSize) / entry.originalSize) *
                                100
                            )
                          : 0;
                      return (
                        <div
                          key={entry.name}
                          onClick={() => !entry.isDir && setSelectedPath(entry.name)}
                          style={{ paddingLeft: `${entry.depth * 16 + 10}px` }}
                          className={`pr-2.5 py-2 flex items-center justify-between gap-2 transition-colors ${
                            entry.isDir
                              ? 'text-[var(--muted-fg)] bg-[var(--card)]'
                              : active
                                ? 'bg-[var(--muted)] border-l-2 border-l-[var(--primary)] cursor-pointer'
                                : 'hover:bg-[var(--muted)] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {entry.isDir ? (
                              <Folder className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                            ) : isPreviewableImage(entry.name) ? (
                              <FileImage className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            ) : (
                              <FileCode className="w-3.5 h-3.5 text-[var(--muted-fg)] shrink-0" />
                            )}
                            <span
                              className="font-mono text-xs text-[var(--fg)] truncate"
                              title={entry.name}
                            >
                              {entry.baseName}
                            </span>
                          </div>

                          {!entry.isDir && (
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums hidden sm:inline">
                                {formatBytes(entry.originalSize)}
                                {entry.compression === 8 && (
                                  <span className="text-[var(--success)] ml-1">
                                    (-{ratio.toFixed(0)}%)
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  extractSingleEntry(entry);
                                }}
                                title={`Extract ${entry.baseName}`}
                                className="wb-btn px-2 py-1 text-[11px]"
                              >
                                <Download className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          }
          right={
            <WorkbenchSection
              title="Entry Preview & Details"
              right={
                selectedEntry && !selectedEntry.isDir ? (
                  <button
                    type="button"
                    onClick={() => extractSingleEntry(selectedEntry)}
                    className="wb-btn-primary py-1 px-2.5 text-xs"
                  >
                    <Download className="w-3 h-3" />
                    Extract File
                  </button>
                ) : null
              }
            >
              {!selectedEntry ? (
                <div className="border border-[var(--border)] bg-[var(--bg)] p-8 text-center space-y-2">
                  <FolderArchive className="w-7 h-7 mx-auto text-[var(--muted-fg)]" />
                  <p className="font-mono text-xs text-[var(--muted-fg)]">
                    Drop a .zip archive and click any file entry to inspect metadata or preview its
                    contents.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5 font-mono text-xs">
                    <div className="font-bold text-[var(--fg)] break-all">{selectedEntry.name}</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--muted-fg)] tabular-nums">
                      <span>Uncompressed: {formatBytes(selectedEntry.originalSize)}</span>
                      <span>Compressed: {formatBytes(selectedEntry.compressedSize)}</span>
                      <span>
                        Method: {selectedEntry.compression === 8 ? 'DEFLATE' : selectedEntry.compression === 0 ? 'STORE' : `#${selectedEntry.compression}`}
                      </span>
                    </div>
                  </div>

                  {previewUrl && (
                    <div className="border border-[var(--border)] checker-bg p-4 flex items-center justify-center max-h-[340px] overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt={selectedEntry.baseName}
                        className="max-w-full max-h-[300px] object-contain"
                      />
                    </div>
                  )}

                  {textPreview && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] text-[var(--muted-fg)]">
                          Text Preview{textPreview.truncated ? ' (first 64 KB)' : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => flashCopy('zip-text', textPreview.text)}
                          className="wb-btn py-1 px-2 text-[11px]"
                        >
                          {copiedId === 'zip-text' ? (
                            <Check className="w-3 h-3 text-[var(--success)]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Copy
                        </button>
                      </div>
                      <pre className="border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--fg)] overflow-auto max-h-[340px] scrollbar-thin whitespace-pre-wrap break-all">
                        {textPreview.text}
                      </pre>
                    </div>
                  )}

                  {!previewUrl && !textPreview && (
                    <div className="border border-[var(--border)] bg-[var(--bg)] p-5 space-y-2 font-mono text-xs">
                      <div className="text-[var(--muted-fg)]">
                        Binary file preview (first 32 bytes):
                      </div>
                      <code className="block text-[var(--primary)] break-all">
                        {bytesToHex(selectedEntry.data, 32) || '(empty file)'}
                      </code>
                    </div>
                  )}
                </div>
              )}
            </WorkbenchSection>
          }
        />
      )}

      {/* TAB A (Sub-mode 2): Create ZIP */}
      {mainTab === 'zip' && zipMode === 'create' && (
        <WorkbenchSplit
          left={
            <div className="space-y-4">
              <DropZone
                multiple
                onFiles={handleAddCreateFiles}
                label="Drop multiple files here to add them to a new .zip archive"
                hint="You can drop files in batches — all compression happens locally via fflate"
                className="p-6"
              />

              {pendingFiles.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                      Queued Files ({pendingFiles.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingFiles([]);
                        setLastCreatedStats(null);
                      }}
                      className="wb-btn-ghost py-1 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear All
                    </button>
                  </div>

                  <div className="border border-[var(--border)] bg-[var(--bg)] divide-y divide-[var(--border)] max-h-[340px] overflow-auto scrollbar-thin">
                    {pendingFiles.map((item) => (
                      <div
                        key={item.id}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <FileIcon className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                          <input
                            type="text"
                            value={item.path}
                            onChange={(e) =>
                              setPendingFiles((prev) =>
                                prev.map((p) =>
                                  p.id === item.id ? { ...p, path: e.target.value } : p
                                )
                              )
                            }
                            aria-label="Archive entry path"
                            className="wb-input font-mono text-xs py-1"
                          />
                        </div>
                        <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums shrink-0">
                          {formatBytes(item.size)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingFiles((prev) => prev.filter((p) => p.id !== item.id))
                          }
                          className="wb-btn-ghost p-1.5 text-[var(--danger)]"
                          aria-label={`Remove ${item.path}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          }
          right={
            <WorkbenchSection title="Archive Build Settings">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="zip-out-name"
                    className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block"
                  >
                    Archive Filename
                  </label>
                  <input
                    id="zip-out-name"
                    type="text"
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="archive.zip"
                    className="wb-input font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="uppercase tracking-wider text-[var(--muted-fg)]">
                      DEFLATE Compression Level
                    </span>
                    <span className="font-bold text-[var(--primary)] tabular-nums">
                      {compressionLevel === 0
                        ? '0 (Store / No Compression)'
                        : compressionLevel === 9
                          ? '9 (Maximum)'
                          : `${compressionLevel} (Balanced)`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={9}
                    value={compressionLevel}
                    onChange={(e) => setCompressionLevel(Number(e.target.value))}
                    className="app-slider"
                  />
                </div>

                <div className="border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs flex items-center justify-between">
                  <span className="text-[var(--muted-fg)]">Total Input Size</span>
                  <span className="font-bold tabular-nums">
                    {formatBytes(pendingFiles.reduce((acc, f) => acc + f.size, 0))}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={pendingFiles.length === 0 || creatingZip}
                  onClick={handleBuildZip}
                  className="wb-btn-primary w-full py-2.5"
                >
                  <PackagePlus className="w-4 h-4" />
                  {creatingZip
                    ? 'Compressing...'
                    : `Create & Download ZIP (${pendingFiles.length} file${pendingFiles.length === 1 ? '' : 's'})`}
                </button>

                {lastCreatedStats && (
                  <div className="border border-[var(--success)] bg-[var(--bg)] p-3 font-mono text-xs space-y-1">
                    <div className="text-[var(--success)] font-bold flex items-center gap-1.5">
                      <Archive className="w-3.5 h-3.5" />
                      Archive Created Successfully
                    </div>
                    <div className="text-[var(--muted-fg)] tabular-nums">
                      {lastCreatedStats.count} files | {formatBytes(lastCreatedStats.rawBytes)} -&gt;{' '}
                      <span className="text-[var(--fg)] font-semibold">
                        {formatBytes(lastCreatedStats.zipBytes)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </WorkbenchSection>
          }
        />
      )}

      {/* TAB B: Binary Hex Viewer & Magic-Byte File Inspector */}
      {mainTab === 'hex' && (
        <div className="p-4 md:p-5 space-y-4">
          <DropZone
            onFiles={handleInspectBinary}
            label="Drop ANY file to inspect Magic-Byte signature, SHA-256 & Hex dump"
            hint="Windowed 4 KB pagination handles multi-hundred-MB files without freezing the browser"
            className="p-5"
          />

          {inspectedFile && (
            <>
              {/* Spoofed Extension Alert Banner */}
              {extensionCheck?.status === 'spoofed' && magicSig && (
                <div className="border-2 border-[var(--danger)] bg-[var(--bg)] p-4 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-[var(--danger)] shrink-0 mt-0.5" />
                  <div className="space-y-1 font-mono text-xs">
                    <div className="font-bold text-[var(--danger)] uppercase tracking-wide">
                      Spoofed / Mismatched File Extension Detected!
                    </div>
                    <p className="text-[var(--fg)]">
                      File claims extension <strong>{extensionCheck.ext}</strong>, but its real
                      Magic-Byte header (<code className="text-[var(--primary)]">{magicSig.hexSignature}</code>) identifies it as{' '}
                      <strong>{magicSig.format}</strong> (expected:{' '}
                      {extensionCheck.expected.map((e) => `.${e}`).join(', ')}).
                    </p>
                  </div>
                </div>
              )}

              {extensionCheck?.status === 'match' && magicSig && (
                <div className="border border-[var(--success)] bg-[var(--bg)] px-4 py-2.5 flex items-center gap-2.5 font-mono text-xs text-[var(--success)]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Extension <strong>{extensionCheck.ext}</strong> matches real Magic-Byte
                    signature: <strong>{magicSig.format}</strong>.
                  </span>
                </div>
              )}

              {/* Metadata & SHA-256 Grid */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-4 border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    Detected Format (Magic-Byte)
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--fg)]">
                    {magicSig ? magicSig.format : 'Unknown / Raw Binary'}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--muted-fg)]">
                    MIME: {magicSig?.mime || 'application/octet-stream'} | Reported:{' '}
                    {inspectedFile.type || '(none)'}
                  </div>
                </div>

                <div className="md:col-span-3 border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)]">
                    First 16 Bytes (Header)
                  </div>
                  <code className="font-mono text-xs text-[var(--primary)] break-all block">
                    {headerHex || '(empty)'}
                  </code>
                  <div className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                    Size: {formatBytes(inspectedFile.size)} ({inspectedFile.size.toLocaleString()}{' '}
                    bytes)
                  </div>
                </div>

                <div className="md:col-span-5 border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted-fg)] flex items-center gap-1">
                      <Hash className="w-3 h-3 text-[var(--primary)]" />
                      SHA-256 Digest (Web Crypto)
                    </span>
                    {sha256 && (
                      <button
                        type="button"
                        onClick={() => flashCopy('sha256', sha256)}
                        className="wb-btn py-0.5 px-2 text-[10px]"
                      >
                        {copiedId === 'sha256' ? (
                          <Check className="w-3 h-3 text-[var(--success)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        Copy
                      </button>
                    )}
                  </div>
                  {hashing ? (
                    <div className="font-mono text-xs text-[var(--muted-fg)]">
                      Computing SHA-256...
                    </div>
                  ) : sha256 ? (
                    <code className="font-mono text-xs text-[var(--fg)] break-all block">
                      {sha256}
                    </code>
                  ) : (
                    <button
                      type="button"
                      onClick={() => computeSha256(inspectedFile)}
                      className="wb-btn py-1 px-2.5 text-xs"
                    >
                      Compute SHA-256 (Large File)
                    </button>
                  )}
                </div>
              </div>

              {/* Windowed Hex + ASCII Dump */}
              <div className="border border-[var(--border)] bg-[var(--bg)]">
                {/* Pagination Toolbar */}
                <div className="px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--card)] flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xs text-[var(--muted-fg)] tabular-nums">
                    Window:{' '}
                    <span className="text-[var(--fg)] font-semibold">
                      0x{hexOffset.toString(16).toUpperCase().padStart(8, '0')}
                    </span>{' '}
                    ..{' '}
                    <span className="text-[var(--fg)] font-semibold">
                      0x
                      {Math.max(0, hexOffset + hexChunk.length - 1)
                        .toString(16)
                        .toUpperCase()
                        .padStart(8, '0')}
                    </span>{' '}
                    (Page {currentHexPage} / {totalHexPages.toLocaleString()})
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <form onSubmit={handleJumpSubmit} className="flex items-center gap-1">
                      <input
                        type="text"
                        value={jumpInput}
                        onChange={(e) => setJumpInput(e.target.value)}
                        placeholder="0x0 or byte offset"
                        aria-label="Jump to hex or decimal offset"
                        className="wb-input font-mono text-xs py-1 w-32"
                      />
                      <button type="submit" className="wb-btn py-1 px-2.5 text-xs">
                        Jump
                      </button>
                    </form>

                    <button
                      type="button"
                      disabled={hexOffset === 0}
                      onClick={() => goToOffset(0)}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      First
                    </button>
                    <button
                      type="button"
                      disabled={hexOffset === 0}
                      onClick={() => goToOffset(Math.max(0, hexOffset - HEX_WINDOW_SIZE))}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev 4KB
                    </button>
                    <button
                      type="button"
                      disabled={hexOffset + HEX_WINDOW_SIZE >= inspectedFile.size}
                      onClick={() => goToOffset(hexOffset + HEX_WINDOW_SIZE)}
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      Next 4KB
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={hexOffset + HEX_WINDOW_SIZE >= inspectedFile.size}
                      onClick={() =>
                        goToOffset(Math.max(0, (totalHexPages - 1) * HEX_WINDOW_SIZE))
                      }
                      className="wb-btn py-1 px-2 text-xs"
                    >
                      Last
                    </button>
                  </div>
                </div>

                {/* Hex Table */}
                <div className="overflow-x-auto max-h-[460px] overflow-y-auto scrollbar-thin p-3 font-mono text-xs leading-5">
                  <div className="min-w-[680px]">
                    <div className="flex gap-4 pb-1.5 mb-1.5 border-b border-[var(--border)] text-[var(--muted-fg)] select-none">
                      <span className="w-20 shrink-0">OFFSET</span>
                      <span className="w-[196px] shrink-0">00 01 02 03 04 05 06 07</span>
                      <span className="w-[196px] shrink-0">08 09 0A 0B 0C 0D 0E 0F</span>
                      <span className="shrink-0">ASCII</span>
                    </div>

                    {hexRows.length === 0 ? (
                      <div className="py-6 text-center text-[var(--muted-fg)]">
                        Empty file (0 bytes).
                      </div>
                    ) : (
                      hexRows.map((row) => (
                        <div
                          key={row.offset}
                          className="flex gap-4 hover:bg-[var(--muted)] px-0.5 tabular-nums whitespace-pre"
                        >
                          <span className="w-20 shrink-0 text-[var(--primary)]">{row.offset}</span>
                          <span className="w-[196px] shrink-0 text-[var(--fg)]">{row.hexLeft}</span>
                          <span className="w-[196px] shrink-0 text-[var(--fg)]">{row.hexRight}</span>
                          <span className="shrink-0 text-[var(--muted-fg)] border-l border-[var(--border)] pl-3">
                            {row.ascii}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </WorkbenchFrame>
  );
}
