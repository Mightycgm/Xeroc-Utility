export type MagicCategory =
  | 'image'
  | 'document'
  | 'archive'
  | 'audio'
  | 'video'
  | 'executable'
  | 'database'
  | 'text'
  | 'binary';

export type SpoofingRisk = 'none' | 'mismatch' | 'high';

export interface MagicByteResult {
  detected: boolean;
  id: string;
  label: string;
  mime: string;
  extensions: string[];
  category: MagicCategory;
  hexHeader: string;
  declaredExtension: string | null;
  extensionMismatch: boolean;
  spoofingRisk: SpoofingRisk;
  warning?: string;
}

interface SignatureSpec {
  id: string;
  label: string;
  mime: string;
  extensions: string[];
  category: MagicCategory;
  match: (bytes: Uint8Array) => boolean;
}

function startsWith(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[offset + i] !== sig[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]!);
  }
  return out;
}

function formatHexHeader(bytes: Uint8Array, maxBytes = 16): string {
  const len = Math.min(bytes.length, maxBytes);
  const parts: string[] = [];
  for (let i = 0; i < len; i++) {
    parts.push(bytes[i]!.toString(16).padStart(2, '0').toUpperCase());
  }
  return parts.join(' ');
}

function extractExtension(fileName?: string): string | null {
  if (!fileName) return null;
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) return null;
  return trimmed.slice(lastDot + 1).toLowerCase();
}

const SIGNATURES: SignatureSpec[] = [
  // Images
  {
    id: 'png',
    label: 'PNG Image',
    mime: 'image/png',
    extensions: ['png'],
    category: 'image',
    match: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    id: 'jpeg',
    label: 'JPEG Image',
    mime: 'image/jpeg',
    extensions: ['jpg', 'jpeg', 'jpe', 'jfif'],
    category: 'image',
    match: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  },
  {
    id: 'webp',
    label: 'WebP Image',
    mime: 'image/webp',
    extensions: ['webp'],
    category: 'image',
    match: (b) => asciiAt(b, 0, 4) === 'RIFF' && asciiAt(b, 8, 4) === 'WEBP',
  },
  {
    id: 'gif',
    label: 'GIF Image',
    mime: 'image/gif',
    extensions: ['gif'],
    category: 'image',
    match: (b) => asciiAt(b, 0, 6) === 'GIF87a' || asciiAt(b, 0, 6) === 'GIF89a',
  },
  {
    id: 'bmp',
    label: 'BMP Image',
    mime: 'image/bmp',
    extensions: ['bmp', 'dib'],
    category: 'image',
    match: (b) => startsWith(b, [0x42, 0x4d]),
  },
  {
    id: 'ico',
    label: 'ICO Icon',
    mime: 'image/x-icon',
    extensions: ['ico', 'cur'],
    category: 'image',
    match: (b) => startsWith(b, [0x00, 0x00, 0x01, 0x00]) || startsWith(b, [0x00, 0x00, 0x02, 0x00]),
  },
  {
    id: 'tiff',
    label: 'TIFF Image',
    mime: 'image/tiff',
    extensions: ['tif', 'tiff'],
    category: 'image',
    match: (b) =>
      startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a]),
  },
  {
    id: 'avif',
    label: 'AVIF Image',
    mime: 'image/avif',
    extensions: ['avif'],
    category: 'image',
    match: (b) => {
      if (asciiAt(b, 4, 4) !== 'ftyp') return false;
      const brand = asciiAt(b, 8, 4);
      return brand === 'avif' || brand === 'avis';
    },
  },
  {
    id: 'heic',
    label: 'HEIC / HEIF Image',
    mime: 'image/heic',
    extensions: ['heic', 'heif'],
    category: 'image',
    match: (b) => {
      if (asciiAt(b, 4, 4) !== 'ftyp') return false;
      const brand = asciiAt(b, 8, 4);
      return brand === 'heic' || brand === 'heix' || brand === 'mif1' || brand === 'msf1';
    },
  },

  // Documents
  {
    id: 'pdf',
    label: 'PDF Document',
    mime: 'application/pdf',
    extensions: ['pdf'],
    category: 'document',
    match: (b) => asciiAt(b, 0, 5) === '%PDF-',
  },

  // Archives
  {
    id: 'zip',
    label: 'ZIP Archive (or DOCX/XLSX/APK/JAR)',
    mime: 'application/zip',
    extensions: [
      'zip',
      'docx',
      'xlsx',
      'pptx',
      'odt',
      'ods',
      'odp',
      'epub',
      'jar',
      'apk',
      'ipa',
      'xpi',
      'cbz',
    ],
    category: 'archive',
    match: (b) =>
      startsWith(b, [0x50, 0x4b, 0x03, 0x04]) ||
      startsWith(b, [0x50, 0x4b, 0x05, 0x06]) ||
      startsWith(b, [0x50, 0x4b, 0x07, 0x08]),
  },
  {
    id: 'gzip',
    label: 'GZIP Archive',
    mime: 'application/gzip',
    extensions: ['gz', 'gzip', 'tgz'],
    category: 'archive',
    match: (b) => startsWith(b, [0x1f, 0x8b]),
  },
  {
    id: '7z',
    label: '7-Zip Archive',
    mime: 'application/x-7z-compressed',
    extensions: ['7z'],
    category: 'archive',
    match: (b) => startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
  },
  {
    id: 'rar',
    label: 'RAR Archive',
    mime: 'application/vnd.rar',
    extensions: ['rar'],
    category: 'archive',
    match: (b) => startsWith(b, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]),
  },
  {
    id: 'bzip2',
    label: 'BZIP2 Archive',
    mime: 'application/x-bzip2',
    extensions: ['bz2', 'tbz2'],
    category: 'archive',
    match: (b) => startsWith(b, [0x42, 0x5a, 0x68]),
  },
  {
    id: 'zstd',
    label: 'Zstandard Archive',
    mime: 'application/zstd',
    extensions: ['zst', 'zstd'],
    category: 'archive',
    match: (b) => startsWith(b, [0x28, 0xb5, 0x2f, 0xfd]),
  },
  {
    id: 'xz',
    label: 'XZ Archive',
    mime: 'application/x-xz',
    extensions: ['xz', 'txz'],
    category: 'archive',
    match: (b) => startsWith(b, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]),
  },

  // Audio & Video
  {
    id: 'wav',
    label: 'WAV Audio',
    mime: 'audio/wav',
    extensions: ['wav', 'wave'],
    category: 'audio',
    match: (b) => asciiAt(b, 0, 4) === 'RIFF' && asciiAt(b, 8, 4) === 'WAVE',
  },
  {
    id: 'avi',
    label: 'AVI Video',
    mime: 'video/x-msvideo',
    extensions: ['avi'],
    category: 'video',
    match: (b) => asciiAt(b, 0, 4) === 'RIFF' && asciiAt(b, 8, 4) === 'AVI ',
  },
  {
    id: 'mp4',
    label: 'MP4 / ISO Base Media',
    mime: 'video/mp4',
    extensions: ['mp4', 'm4v', 'm4a', 'mov', '3gp', 'f4v'],
    category: 'video',
    match: (b) => asciiAt(b, 4, 4) === 'ftyp',
  },
  {
    id: 'ogg',
    label: 'OGG Audio / Media',
    mime: 'audio/ogg',
    extensions: ['ogg', 'oga', 'ogv', 'opus'],
    category: 'audio',
    match: (b) => asciiAt(b, 0, 4) === 'OggS',
  },
  {
    id: 'flac',
    label: 'FLAC Audio',
    mime: 'audio/flac',
    extensions: ['flac'],
    category: 'audio',
    match: (b) => asciiAt(b, 0, 4) === 'fLaC',
  },
  {
    id: 'webm',
    label: 'WebM / Matroska Media',
    mime: 'video/webm',
    extensions: ['webm', 'mkv', 'mka'],
    category: 'video',
    match: (b) => startsWith(b, [0x1a, 0x45, 0xdf, 0xa3]),
  },
  {
    id: 'mp3',
    label: 'MP3 Audio',
    mime: 'audio/mpeg',
    extensions: ['mp3'],
    category: 'audio',
    match: (b) =>
      asciiAt(b, 0, 3) === 'ID3' ||
      startsWith(b, [0xff, 0xfb]) ||
      startsWith(b, [0xff, 0xf3]) ||
      startsWith(b, [0xff, 0xf2]),
  },
  {
    id: 'midi',
    label: 'MIDI Audio',
    mime: 'audio/midi',
    extensions: ['mid', 'midi'],
    category: 'audio',
    match: (b) => asciiAt(b, 0, 4) === 'MThd',
  },

  // Executables & Binaries
  {
    id: 'wasm',
    label: 'WebAssembly Binary',
    mime: 'application/wasm',
    extensions: ['wasm'],
    category: 'executable',
    match: (b) => startsWith(b, [0x00, 0x61, 0x73, 0x6d]),
  },
  {
    id: 'exe',
    label: 'Windows PE Executable (EXE/DLL)',
    mime: 'application/vnd.microsoft.portable-executable',
    extensions: ['exe', 'dll', 'sys', 'scr', 'ocx', 'efi'],
    category: 'executable',
    match: (b) => startsWith(b, [0x4d, 0x5a]),
  },
  {
    id: 'elf',
    label: 'Linux / Unix ELF Binary',
    mime: 'application/x-elf',
    extensions: ['elf', 'so', 'o', 'bin', 'out'],
    category: 'executable',
    match: (b) => startsWith(b, [0x7f, 0x45, 0x4c, 0x46]),
  },
  {
    id: 'macho',
    label: 'macOS Mach-O Binary',
    mime: 'application/x-mach-binary',
    extensions: ['dylib', 'bundle', 'o', 'bin'],
    category: 'executable',
    match: (b) =>
      startsWith(b, [0xfe, 0xed, 0xfa, 0xce]) ||
      startsWith(b, [0xfe, 0xed, 0xfa, 0xcf]) ||
      startsWith(b, [0xce, 0xfa, 0xed, 0xfe]) ||
      startsWith(b, [0xcf, 0xfa, 0xed, 0xfe]) ||
      startsWith(b, [0xca, 0xfe, 0xba, 0xbe]),
  },
  {
    id: 'sqlite',
    label: 'SQLite 3 Database',
    mime: 'application/vnd.sqlite3',
    extensions: ['sqlite', 'sqlite3', 'db', 's3db'],
    category: 'database',
    match: (b) => asciiAt(b, 0, 15) === 'SQLite format 3',
  },
];

function looksLikeText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  let printable = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    if (b === 0) return false;
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126) || b >= 128) {
      printable++;
    }
  }
  return printable / bytes.length > 0.9;
}

export function detectMagicBytes(input: Uint8Array, fileName?: string): MagicByteResult {
  const bytes = input.length > 32 ? input.subarray(0, 32) : input;
  const hexHeader = formatHexHeader(bytes, 16);
  const declaredExtension = extractExtension(fileName);

  for (const sig of SIGNATURES) {
    if (sig.match(bytes)) {
      const extensionMismatch =
        declaredExtension !== null && !sig.extensions.includes(declaredExtension);

      let spoofingRisk: SpoofingRisk = 'none';
      let warning: string | undefined;

      if (extensionMismatch) {
        if (sig.category === 'executable') {
          spoofingRisk = 'high';
          warning = `Security warning: File claims to be .${declaredExtension} but magic bytes reveal ${sig.label}.`;
        } else {
          spoofingRisk = 'mismatch';
          warning = `Extension mismatch: File is named .${declaredExtension} but magic bytes match ${sig.label} (.${sig.extensions[0]}).`;
        }
      }

      return {
        detected: true,
        id: sig.id,
        label: sig.label,
        mime: sig.mime,
        extensions: sig.extensions,
        category: sig.category,
        hexHeader,
        declaredExtension,
        extensionMismatch,
        spoofingRisk,
        warning,
      };
    }
  }

  // SVG heuristic on text prefix
  const textPrefix = asciiAt(bytes, 0, Math.min(bytes.length, 32)).trimStart();
  if (textPrefix.startsWith('<svg') || textPrefix.startsWith('<?xml')) {
    const isSvg = textPrefix.startsWith('<svg') || declaredExtension === 'svg';
    const exts = isSvg ? ['svg'] : ['xml', 'svg', 'xhtml', 'rss', 'plist'];
    const extensionMismatch = declaredExtension !== null && !exts.includes(declaredExtension);
    return {
      detected: true,
      id: isSvg ? 'svg' : 'xml',
      label: isSvg ? 'SVG Vector Image' : 'XML Document',
      mime: isSvg ? 'image/svg+xml' : 'application/xml',
      extensions: exts,
      category: isSvg ? 'image' : 'text',
      hexHeader,
      declaredExtension,
      extensionMismatch,
      spoofingRisk: extensionMismatch ? 'mismatch' : 'none',
      warning: extensionMismatch
        ? `Extension mismatch: File is named .${declaredExtension} but starts with ${isSvg ? 'SVG' : 'XML'} markup.`
        : undefined,
    };
  }

  if (looksLikeText(bytes)) {
    return {
      detected: false,
      id: 'text',
      label: 'Plain Text / UTF-8',
      mime: 'text/plain',
      extensions: ['txt', 'json', 'csv', 'yaml', 'yml', 'md', 'js', 'ts', 'html', 'css', 'sql'],
      category: 'text',
      hexHeader,
      declaredExtension,
      extensionMismatch: false,
      spoofingRisk: 'none',
    };
  }

  return {
    detected: false,
    id: 'unknown',
    label: 'Unknown Binary Format',
    mime: 'application/octet-stream',
    extensions: [],
    category: 'binary',
    hexHeader,
    declaredExtension,
    extensionMismatch: false,
    spoofingRisk: 'none',
  };
}

export async function inspectFileMagicBytes(file: File): Promise<MagicByteResult> {
  const slice = file.slice(0, 32);
  const buffer = await slice.arrayBuffer();
  return detectMagicBytes(new Uint8Array(buffer), file.name);
}
