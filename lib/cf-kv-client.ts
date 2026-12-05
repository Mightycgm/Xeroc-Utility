export interface KvPasteRecord {
  title?: string;
  content: string;
  lang?: string;
  createdAt?: string;
  burnAfterRead?: boolean;
}

export interface KvHealthInfo {
  workerAvailable: boolean;
  kvAvailable: boolean;
  passcodeRequired: boolean;
  turnstileRequired: boolean;
}

export async function checkKvHealth(): Promise<KvHealthInfo> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) {
      return {
        workerAvailable: false,
        kvAvailable: false,
        passcodeRequired: false,
        turnstileRequired: false,
      };
    }
    const data = await res.json();
    return {
      workerAvailable: Boolean(data?.ok),
      kvAvailable: Boolean(data?.capabilities?.kvStore),
      passcodeRequired: Boolean(data?.capabilities?.passcodeRequired),
      turnstileRequired: Boolean(data?.capabilities?.turnstile),
    };
  } catch {
    return {
      workerAvailable: false,
      kvAvailable: false,
      passcodeRequired: false,
      turnstileRequired: false,
    };
  }
}

export async function createKvPaste(params: {
  title?: string;
  content: string;
  lang?: string;
  ttl?: 3600 | 86400 | 604800;
  burnAfterRead?: boolean;
  passcode?: string;
}): Promise<{ id: string; ttl: number; burnAfterRead: boolean; createdAt: string }> {
  const res = await fetch('/api/paste', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Cloudflare KV error (HTTP ${res.status})`);
  }
  return {
    id: data.id,
    ttl: data.ttl,
    burnAfterRead: Boolean(data.burnAfterRead),
    createdAt: data.createdAt,
  };
}

export async function fetchKvPaste(id: string): Promise<KvPasteRecord | null> {
  try {
    const res = await fetch(`/api/paste/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok || !data?.record) return null;
    return data.record as KvPasteRecord;
  } catch {
    return null;
  }
}

export async function createKvShortUrl(params: {
  url: string;
  provider?: 'isgd' | 'tinyurl' | 'kv';
  alias?: string;
  ttl?: 86400 | 604800 | 2592000;
  passcode?: string;
}): Promise<{
  id?: string;
  provider: string;
  shortUrl: string;
  url: string;
  ttl?: number;
  createdAt: string;
}> {
  const res = await fetch('/api/shorten', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Shortener error (HTTP ${res.status})`);
  }
  return {
    id: data.id,
    provider: data.provider || params.provider || 'isgd',
    shortUrl: data.shortUrl,
    url: data.url,
    ttl: data.ttl,
    createdAt: data.createdAt,
  };
}
