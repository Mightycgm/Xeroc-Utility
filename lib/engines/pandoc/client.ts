'use client';

import { createPandocInstance } from './pandoc-core.js';

const WASM_URL = 'https://unpkg.com/pandoc-wasm@1.0.1/src/pandoc.wasm';

export interface PandocConvertResult {
  stdout: string;
  stderr: string;
  files: Record<string, Blob>;
}

interface PandocInstance {
  convert(
    options: Record<string, unknown>,
    stdin: string | null,
    files: Record<string, Blob | string>
  ): Promise<PandocConvertResult>;
}

let instancePromise: Promise<PandocInstance> | null = null;

async function fetchWasm(onProgress?: (pct: number | null, loadedMB: string) => void): Promise<ArrayBuffer> {
  const res = await fetch(WASM_URL);
  if (!res.ok) throw new Error(`Failed to fetch Pandoc WASM (HTTP ${res.status})`);
  if (!res.body) return res.arrayBuffer();

  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      const pct = total > 0 && received <= total ? Math.round((received / total) * 100) : null;
      onProgress?.(pct, (received / (1024 * 1024)).toFixed(1));
    }
  }

  const out = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }

  if (out[0] === 0x1f && out[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new Response(out).body!.pipeThrough(new DecompressionStream('gzip'));
    return new Response(ds).arrayBuffer();
  }
  return out.buffer;
}

export async function getPandoc(
  onProgress?: (pct: number | null, loadedMB: string) => void
): Promise<PandocInstance> {
  if (!instancePromise) {
    instancePromise = (async () => {
      const wasm = await fetchWasm(onProgress);
      return (await createPandocInstance(wasm)) as PandocInstance;
    })().catch((err) => {
      instancePromise = null;
      throw err;
    });
  }
  return instancePromise;
}

export const PANDOC_FORMATS = [
  { id: 'markdown', label: 'Markdown (.md)', ext: 'md', binary: false },
  { id: 'html', label: 'HTML (.html)', ext: 'html', binary: false },
  { id: 'docx', label: 'Word (.docx)', ext: 'docx', binary: true },
  { id: 'latex', label: 'LaTeX (.tex)', ext: 'tex', binary: false },
  { id: 'epub', label: 'EPUB (.epub)', ext: 'epub', binary: true },
  { id: 'rst', label: 'reStructuredText (.rst)', ext: 'rst', binary: false },
  { id: 'org', label: 'Org-mode (.org)', ext: 'org', binary: false },
  { id: 'plain', label: 'Plain Text (.txt)', ext: 'txt', binary: false },
] as const;

export type PandocFormatId = (typeof PANDOC_FORMATS)[number]['id'];

export async function runPandocConvert(params: {
  from: PandocFormatId;
  to: PandocFormatId;
  textInput?: string;
  fileInput?: File;
  onProgress?: (pct: number | null, loadedMB: string) => void;
}): Promise<{ text?: string; blob?: Blob; filename: string }> {
  const pandoc = await getPandoc(params.onProgress);
  const toSpec = PANDOC_FORMATS.find((f) => f.id === params.to)!;
  const files: Record<string, Blob | string> = {};
  const options: Record<string, unknown> = {
    from: params.from,
    to: params.to,
    standalone: params.to === 'html' || params.to === 'latex' || params.to === 'docx' || params.to === 'epub',
  };

  let stdin: string | null = params.textInput ?? '';
  if (params.fileInput) {
    const inName = `input.${PANDOC_FORMATS.find((f) => f.id === params.from)?.ext || 'bin'}`;
    files[inName] = params.fileInput;
    options['input-files'] = [inName];
    stdin = null;
  }

  if (toSpec.binary) {
    const outName = `output.${toSpec.ext}`;
    options['output-file'] = outName;
    const res = await pandoc.convert(options, stdin, files);
    const outBlob = res.files[outName];
    if (!outBlob) throw new Error(res.stderr || 'Pandoc produced no binary output file');
    return { blob: outBlob, filename: outName };
  }

  const res = await pandoc.convert(options, stdin, files);
  return { text: res.stdout, filename: `converted.${toSpec.ext}` };
}
