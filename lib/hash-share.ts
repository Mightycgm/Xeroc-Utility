function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface SharedPayload {
  title?: string;
  content: string;
  lang?: string;
  createdAt?: string;
}

export async function encodePayloadToHash(payload: SharedPayload): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(jsonBytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return `z=${toBase64Url(new Uint8Array(buf))}`;
    } catch {
      // Fallback below
    }
  }
  return `b=${toBase64Url(jsonBytes)}`;
}

export async function decodePayloadFromHash(rawHash: string): Promise<SharedPayload | null> {
  const clean = rawHash.replace(/^#/, '').trim();
  if (!clean) return null;

  try {
    if (clean.startsWith('z=')) {
      const bytes = fromBase64Url(clean.slice(2));
      if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(bytes as unknown as BufferSource);
        writer.close();
        const text = await new Response(ds.readable).text();
        return JSON.parse(text) as SharedPayload;
      }
    }
    if (clean.startsWith('b=')) {
      const bytes = fromBase64Url(clean.slice(2));
      const text = new TextDecoder().decode(bytes);
      return JSON.parse(text) as SharedPayload;
    }
  } catch {
    return null;
  }
  return null;
}
