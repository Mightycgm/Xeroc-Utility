/**
 * Xeroc UtilityHub — Link Checker Backend (Cloudflare Worker)
 *
 * Security Hardened (following cloudflare/security-audit-skill):
 *  - Strict Origin allowlist + Vary: Origin (prevents third-party quota drain & cache poisoning)
 *  - Per-IP rate limiting via trusted CF-Connecting-IP (12 req / 60s)
 *  - Edge Cache via caches.default (20 min TTL, keyed on normalized URL, CORS headers attached post-cache)
 *  - Streaming HTML body read capped at 64 KB (prevents Worker OOM on large/malicious streams)
 *  - Expanded SSRF protection (IPv4/IPv6 private, CGNAT 100.64/10, IPv4-mapped IPv6, metadata hosts, userinfo)
 *  - Safe URL length cap (2048 chars) and strict http/https scheme validation
 *
 * Optional Secrets (Settings -> Variables and Secrets -> Add):
 *   - URLSCAN_API_KEY    (Free at https://urlscan.io/user/profile/)
 *   - VIRUSTOTAL_API_KEY (Free at https://www.virustotal.com/gui/my-apikey)
 */

const BROWSER_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';

const MAX_URL_LENGTH = 2048;
const MAX_HTML_BYTES = 65536; // 64 KB hard streaming cap
const MAX_PASTE_BYTES = 102400; // 100 KB hard cap for KV pastes
const CACHE_TTL_SECONDS = 1200; // 20 minutes
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 12;
const WRITE_RATE_LIMIT_MAX_REQ = 8;

const ALLOWED_PASTE_TTLS = new Set([3600, 86400, 604800]); // 1h, 24h, 7d
const ALLOWED_SHORT_TTLS = new Set([86400, 604800, 2592000]); // 24h, 7d, 30d
const RESERVED_ALIASES = new Set(['api', 's', 'tools', 'settings', 'admin', 'login', 'health', 'scan']);

// Isolate-level sliding window rate limiters (bounded cardinality to prevent memory growth)
const ipRateMap = new Map();
const ipWriteRateMap = new Map();
const MAX_TRACKED_IPS = 2000;

function isAllowedOrigin(origin) {
  if (!origin) return true; // Same-origin or non-browser client
  try {
    const u = new URL(origin);
    const h = u.hostname.toLowerCase();
    if (h === 'mightycgm.github.io') return u.protocol === 'https:';
    if (h.endsWith('.workers.dev') && h.startsWith('xeroc-')) return u.protocol === 'https:';
    if (h.endsWith('.pages.dev') && h.startsWith('xeroc-')) return u.protocol === 'https:';
    if (h === 'localhost' || h === '127.0.0.1') return true;
    return false;
  } catch {
    return false;
  }
}

function buildSecurityHeaders(origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(data, status = 200, origin = '', extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...buildSecurityHeaders(origin), ...extraHeaders },
  });
}

function checkRateLimit(ip, map = ipRateMap, maxReq = RATE_LIMIT_MAX_REQ) {
  const now = Date.now();
  if (map.size > MAX_TRACKED_IPS) {
    // Evict stale entries to keep memory bounded
    for (const [k, v] of map.entries()) {
      if (now - v.windowStart > RATE_LIMIT_WINDOW_MS) map.delete(k);
    }
    if (map.size > MAX_TRACKED_IPS) map.clear();
  }

  const entry = map.get(ip);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    map.set(ip, { count: 1, windowStart: now });
    return { allowed: true, remaining: maxReq - 1, retryAfter: 0 };
  }

  if (entry.count >= maxReq) {
    const retryAfter = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - entry.windowStart)) / 1000));
    return { allowed: false, remaining: 0, retryAfter };
  }

  entry.count += 1;
  return { allowed: true, remaining: maxReq - entry.count, retryAfter: 0 };
}

function generateSecureId(length = 8) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function verifyTurnstileIfConfigured(token, ip, env) {
  if (!env.TURNSTILE_SECRET_KEY) return true;
  if (!token || typeof token !== 'string') return false;
  try {
    const form = new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY,
      response: token,
      remoteip: ip,
    });
    const res = await fetchTimeout(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      { method: 'POST', body: form },
      5000
    );
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.success);
  } catch {
    return false;
  }
}

async function isDomainMaliciousViaCfDns(hostname) {
  try {
    const res = await fetchTimeout(
      `https://security.cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=A`,
      { headers: { Accept: 'application/dns-json' } },
      4500
    );
    if (!res.ok) return false;
    const data = await res.json();
    const answers = Array.isArray(data.Answer) ? data.Answer : [];
    const comments = Array.isArray(data.Comment) ? data.Comment : [];
    return (
      answers.some((a) => a.data === '0.0.0.0' || a.data === '::') ||
      comments.some((c) => /censored|filtered|blocked/i.test(c))
    );
  } catch {
    return false;
  }
}

function renderInterstitialPage(targetUrl, id, createdAt) {
  let host = targetUrl;
  try {
    host = new URL(targetUrl).hostname;
  } catch {
    // ignore
  }
  const safeUrl = escapeHtml(targetUrl);
  const safeHost = escapeHtml(host);
  const safeId = escapeHtml(id);
  const safeDate = escapeHtml(createdAt || '');
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>Redirect Preview — UtilityHub</title>
  <style>
    body{margin:0;background:#09090b;color:#f4f4f5;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
    .card{max-width:560px;width:100%;background:#111114;border:2px solid #3f3f4a;padding:24px}
    .badge{display:inline-block;font-size:11px;font-weight:700;padding:3px 8px;border:1px solid #e11d2e;color:#f87171;background:rgba(225,29,46,.12);text-transform:uppercase;letter-spacing:.06em}
    h1{font-size:18px;margin:14px 0 8px}
    p{font-size:12px;color:#a1a1aa;line-height:1.6;margin:0 0 14px}
    .urlbox{background:#09090b;border:1px solid #272730;padding:12px;word-break:break-all;font-size:12px;color:#f4f4f5;margin-bottom:16px}
    .host{color:#22c55e;font-weight:700;margin-bottom:4px;font-size:13px}
    .actions{display:flex;flex-wrap:wrap;gap:10px}
    a.btn{display:inline-block;padding:10px 16px;font-size:12px;font-weight:700;text-decoration:none;border:1px solid #3f3f4a;color:#f4f4f5;background:#19191f}
    a.primary{background:#e11d2e;border-color:#e11d2e;color:#fff}
    .meta{margin-top:16px;font-size:11px;color:#71717a}
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">UtilityHub Safe Redirect Preview</span>
    <h1>You are leaving UtilityHub</h1>
    <p>Verify the destination domain below before continuing. UtilityHub displays this preview to protect visitors from hidden phishing redirects.</p>
    <div class="urlbox">
      <div class="host">${safeHost}</div>
      <div>${safeUrl}</div>
    </div>
    <div class="actions">
      <a class="btn primary" href="${safeUrl}" rel="noopener noreferrer nofollow">Continue to ${safeHost} &rarr;</a>
      <a class="btn" href="/tools/link-checker/">Inspect Link Safety</a>
    </div>
    <div class="meta">Short ID: /s/${safeId}${safeDate ? ` &middot; Created: ${safeDate}` : ''}</div>
  </main>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    },
  });
}

function isPrivateOrBlockedHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;

  // Localhost, internal, and cloud metadata hostnames
  if (
    h === 'localhost' ||
    h === '::1' ||
    h === '::' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost') ||
    h === 'metadata.google.internal' ||
    h === 'metadata.goog'
  ) {
    return true;
  }

  // IPv6 private / link-local / ULA / IPv4-mapped ranges
  if (h.includes(':')) {
    if (
      h.startsWith('fc') ||
      h.startsWith('fd') ||
      h.startsWith('fe8') ||
      h.startsWith('fe9') ||
      h.startsWith('fea') ||
      h.startsWith('feb') ||
      h.startsWith('::ffff:') ||
      h.startsWith('0:0:0:0:0:ffff:')
    ) {
      return true;
    }
  }

  // IPv4 private, loopback, link-local, CGNAT (100.64.0.0/10), multicast/reserved
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local / AWS metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
  }

  return false;
}

function isSafeOutboundUrl(parsed) {
  if (!['http:', 'https:'].includes(parsed.protocol)) return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.href.length > MAX_URL_LENGTH) return false;
  if (isPrivateOrBlockedHost(parsed.hostname)) return false;
  return true;
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
}

function extractMetaRefresh(html, baseUrl) {
  const match =
    html.match(
      /<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]+content\s*=\s*["'][^"']*url\s*=\s*([^"'\s>]+)/i
    ) ||
    html.match(
      /<meta[^>]+content\s*=\s*["'][^"']*url\s*=\s*([^"'\s>]+)[^>]+http-equiv\s*=\s*["']?refresh["']?/i
    );
  if (!match || !match[1]) return null;
  try {
    const raw = decodeHtmlEntities(match[1].replace(/^['"]|['"]$/g, ''));
    const next = new URL(raw, baseUrl);
    return isSafeOutboundUrl(next) ? next.href : null;
  } catch {
    return null;
  }
}

function extractJsRedirect(html, baseUrl) {
  const patterns = [
    /(?:window\.)?location\.replace\(\s*["'](https?:\/\/[^"'\s]+)["']\s*\)/i,
    /(?:window\.)?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"'\s]+)["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) {
      try {
        const next = new URL(decodeHtmlEntities(m[1]), baseUrl);
        return isSafeOutboundUrl(next) ? next.href : null;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

function extractHtmlMeta(html, baseUrl) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch =
    html.match(/<meta[^>]+name\s*=\s*["']description["'][^>]+content\s*=\s*["']([\s\S]*?)["']/i) ||
    html.match(/<meta[^>]+property\s*=\s*["']og:description["'][^>]+content\s*=\s*["']([\s\S]*?)["']/i);
  const ogImgMatch = html.match(
    /<meta[^>]+property\s*=\s*["']og:image["'][^>]+content\s*=\s*["']([\s\S]*?)["']/i
  );
  const robotsMatch = html.match(
    /<meta[^>]+name\s*=\s*["']robots["'][^>]+content\s*=\s*["']([\s\S]*?)["']/i
  );

  let ogImage;
  if (ogImgMatch?.[1]) {
    try {
      const imgUrl = new URL(decodeHtmlEntities(ogImgMatch[1]), baseUrl);
      if (['http:', 'https:'].includes(imgUrl.protocol)) ogImage = imgUrl.href;
    } catch {
      // ignore
    }
  }

  return {
    title: titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]).slice(0, 180) : undefined,
    description: descMatch?.[1] ? decodeHtmlEntities(descMatch[1]).slice(0, 300) : undefined,
    ogImage,
    robots: robotsMatch?.[1] ? robotsMatch[1].trim() : undefined,
  };
}

async function readBoundedText(response, maxBytes = MAX_HTML_BYTES) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let total = 0;
  let result = '';
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      result += decoder.decode(slice, { stream: true });
      total += slice.byteLength;
      if (total >= maxBytes) {
        await reader.cancel();
        break;
      }
    }
    result += decoder.decode();
    return result;
  } catch {
    return result;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

async function fetchTimeout(url, init = {}, ms = 6500) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function traceRedirects(startUrl) {
  const hops = [];
  const seen = new Set();
  let current = startUrl;
  let finalMeta = {};
  let finalStatus = null;
  let openExternalBrowserFlag = false;

  for (let i = 0; i < 8; i++) {
    if (seen.has(current)) break;
    seen.add(current);

    let parsed;
    try {
      parsed = new URL(current);
    } catch {
      break;
    }
    if (!isSafeOutboundUrl(parsed)) {
      break;
    }
    if (parsed.searchParams.get('openExternalBrowser') === '1') {
      openExternalBrowserFlag = true;
    }

    let res;
    try {
      res = await fetchTimeout(
        current,
        {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9,ja;q=0.8,th;q=0.7',
          },
        },
        6500
      );
    } catch (err) {
      hops.push({
        step: hops.length + 1,
        url: current,
        host: parsed.hostname.toLowerCase(),
        status: null,
        type: 'error',
        note: err instanceof Error ? err.message : 'Request timed out',
      });
      break;
    }

    finalStatus = res.status;

    // 1. HTTP 3xx redirect
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      try {
        await res.body?.cancel();
      } catch {
        // ignore
      }
      hops.push({
        step: hops.length + 1,
        url: current,
        host: parsed.hostname.toLowerCase(),
        status: res.status,
        type: `HTTP ${res.status}`,
        note: loc ? `Redirects via HTTP ${res.status}` : `HTTP ${res.status} (no Location)`,
      });
      if (!loc) break;
      try {
        const nextUrl = new URL(loc, current);
        if (!isSafeOutboundUrl(nextUrl)) break;
        current = nextUrl.href;
        continue;
      } catch {
        break;
      }
    }

    // 2. Bounded streaming HTML read (max 64 KB) for meta-refresh or JS redirect
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    let html = '';
    if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
      html = await readBoundedText(res, MAX_HTML_BYTES);
    } else {
      try {
        await res.body?.cancel();
      } catch {
        // ignore
      }
    }

    if (html) {
      const metaNext = extractMetaRefresh(html, current);
      if (metaNext && metaNext !== current) {
        hops.push({
          step: hops.length + 1,
          url: current,
          host: parsed.hostname.toLowerCase(),
          status: res.status,
          type: 'META REFRESH',
          note: 'HTML <meta http-equiv="refresh"> redirect',
        });
        current = metaNext;
        continue;
      }

      const jsNext = extractJsRedirect(html, current);
      if (jsNext && jsNext !== current) {
        hops.push({
          step: hops.length + 1,
          url: current,
          host: parsed.hostname.toLowerCase(),
          status: res.status,
          type: 'JS REDIRECT',
          note: 'JavaScript location redirect',
        });
        current = jsNext;
        continue;
      }

      finalMeta = extractHtmlMeta(html, current);
    }

    hops.push({
      step: hops.length + 1,
      url: current,
      host: parsed.hostname.toLowerCase(),
      status: res.status,
      type: 'FINAL',
      note: i === 0 ? 'Direct destination' : 'Final destination',
    });
    break;
  }

  return {
    hops,
    finalUrl: hops.length > 0 ? hops[hops.length - 1].url : startUrl,
    finalStatus,
    finalMeta,
    openExternalBrowserFlag,
  };
}

function toBase64Url(str) {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function queryVirusTotal(urlsToCheck, domainsToCheck, apiKey) {
  if (!apiKey) return null;

  const headers = { 'x-apikey': apiKey, Accept: 'application/json' };
  let best = null;

  const pickWorst = (candidate) => {
    if (!candidate) return;
    if (!best) {
      best = candidate;
      return;
    }
    const scoreA = candidate.malicious * 10 + candidate.suspicious;
    const scoreB = best.malicious * 10 + best.suspicious;
    if (scoreA > scoreB) best = candidate;
  };

  // Cap fan-out to at most 2 URLs + 2 domains
  const tasks = [];
  for (const u of [...new Set(urlsToCheck)].slice(0, 2)) {
    const id = toBase64Url(u);
    tasks.push(
      fetchTimeout(`https://www.virustotal.com/api/v3/urls/${id}`, { headers }, 7000)
        .then(async (r) => {
          if (!r.ok) return null;
          const j = await r.json();
          const attrs = j?.data?.attributes;
          const stats = attrs?.last_analysis_stats;
          if (!stats) return null;
          const results = attrs?.last_analysis_results || {};
          const flaggedBy = Object.entries(results)
            .filter(([, v]) => v?.category === 'malicious' || v?.category === 'suspicious')
            .map(([engine, v]) => `${engine} (${v.result || v.category})`)
            .slice(0, 8);
          const total =
            (stats.malicious || 0) +
            (stats.suspicious || 0) +
            (stats.harmless || 0) +
            (stats.undetected || 0);
          return {
            scope: 'url',
            target: u,
            malicious: stats.malicious || 0,
            suspicious: stats.suspicious || 0,
            harmless: stats.harmless || 0,
            undetected: stats.undetected || 0,
            total,
            flaggedBy,
            reportUrl: `https://www.virustotal.com/gui/url/${id}`,
          };
        })
        .catch(() => null)
    );
  }

  for (const d of [...new Set(domainsToCheck)].slice(0, 2)) {
    tasks.push(
      fetchTimeout(`https://www.virustotal.com/api/v3/domains/${encodeURIComponent(d)}`, { headers }, 7000)
        .then(async (r) => {
          if (!r.ok) return null;
          const j = await r.json();
          const attrs = j?.data?.attributes;
          const stats = attrs?.last_analysis_stats;
          if (!stats) return null;
          const results = attrs?.last_analysis_results || {};
          const flaggedBy = Object.entries(results)
            .filter(([, v]) => v?.category === 'malicious' || v?.category === 'suspicious')
            .map(([engine, v]) => `${engine} (${v.result || v.category})`)
            .slice(0, 8);
          const total =
            (stats.malicious || 0) +
            (stats.suspicious || 0) +
            (stats.harmless || 0) +
            (stats.undetected || 0);
          return {
            scope: 'domain',
            target: d,
            malicious: stats.malicious || 0,
            suspicious: stats.suspicious || 0,
            harmless: stats.harmless || 0,
            undetected: stats.undetected || 0,
            total,
            flaggedBy,
            reportUrl: `https://www.virustotal.com/gui/domain/${encodeURIComponent(d)}`,
          };
        })
        .catch(() => null)
    );
  }

  const results = await Promise.all(tasks);
  for (const r of results) pickWorst(r);
  return best;
}

async function queryUrlhaus(domains) {
  for (const host of [...new Set(domains)].slice(0, 2)) {
    try {
      const form = new URLSearchParams({ host });
      const res = await fetchTimeout(
        'https://urlhaus-api.abuse.ch/v1/host/',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        },
        5500
      );
      if (!res.ok) continue;
      const data = await res.json();
      if (data.query_status === 'ok' && Number(data.url_count) > 0) {
        return {
          listed: true,
          host,
          urlCount: Number(data.url_count),
          reference: data.urlhaus_reference || `https://urlhaus.abuse.ch/host/${host}/`,
        };
      }
    } catch {
      // ignore
    }
  }
  return { listed: false };
}

async function queryUrlscan(targetUrl, finalHost, apiKey) {
  if (apiKey) {
    try {
      const submitRes = await fetchTimeout(
        'https://urlscan.io/api/v1/scan/',
        {
          method: 'POST',
          headers: {
            'API-Key': apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ url: targetUrl, visibility: 'unlisted' }),
        },
        8000
      );

      if (submitRes.ok) {
        const sub = await submitRes.json();
        const uuid = sub.uuid;
        if (uuid) {
          for (let attempt = 0; attempt < 5; attempt++) {
            await new Promise((r) => setTimeout(r, attempt === 0 ? 3500 : 2500));
            const pollRes = await fetchTimeout(
              `https://urlscan.io/api/v1/result/${uuid}/`,
              { headers: { 'API-Key': apiKey } },
              5000
            );
            if (pollRes.ok) {
              const r = await pollRes.json();
              return {
                status: 'completed',
                uuid,
                resultUrl: `https://urlscan.io/result/${uuid}/`,
                screenshotUrl: `https://urlscan.io/screenshots/${uuid}.png`,
                effectiveUrl: r?.page?.url || undefined,
                pageTitle: r?.page?.title || undefined,
                ip: r?.page?.ip || undefined,
                country: r?.page?.country || undefined,
                asn: r?.page?.asn || undefined,
                asnname: r?.page?.asnname || undefined,
                tlsIssuer: r?.page?.tlsIssuer || undefined,
                stats: {
                  ips: r?.stats?.uniqIPs || 0,
                  countries: r?.stats?.uniqCountries || 0,
                  domains: r?.lists?.domains?.length || 0,
                  requests: r?.data?.requests?.length || 0,
                },
                verdict: {
                  malicious: Boolean(r?.verdicts?.overall?.malicious),
                  score: r?.verdicts?.overall?.score ?? 0,
                  categories: r?.verdicts?.overall?.categories || [],
                  brands: r?.verdicts?.overall?.brands || [],
                },
              };
            }
          }
          return {
            status: 'pending',
            uuid,
            resultUrl: `https://urlscan.io/result/${uuid}/`,
            screenshotUrl: `https://urlscan.io/screenshots/${uuid}.png`,
          };
        }
      }
    } catch {
      // fall through to public search
    }
  }

  try {
    const searchRes = await fetchTimeout(
      `https://urlscan.io/api/v1/search/?q=domain:${encodeURIComponent(finalHost)}&size=1`,
      {},
      6000
    );
    if (searchRes.ok) {
      const data = await searchRes.json();
      const hit = data?.results?.[0];
      if (hit?._id) {
        return {
          status: 'cached',
          uuid: hit._id,
          resultUrl: `https://urlscan.io/result/${hit._id}/`,
          screenshotUrl: hit.screenshot || `https://urlscan.io/screenshots/${hit._id}.png`,
          effectiveUrl: hit?.page?.url || undefined,
          pageTitle: hit?.page?.title || undefined,
          ip: hit?.page?.ip || undefined,
          country: hit?.page?.country || undefined,
          asn: hit?.page?.asn || undefined,
          asnname: hit?.page?.asnname || undefined,
          tlsIssuer: hit?.page?.tlsIssuer || undefined,
        };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const reqUrl = new URL(request.url);
    const path = reqUrl.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      if (origin && !isAllowedOrigin(origin)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: buildSecurityHeaders(origin) });
    }

    if (path === '/health' || path === '/api/health' || (!env.ASSETS && path === '/')) {
      return jsonResponse(
        {
          ok: true,
          service: 'xeroc-link-checker-worker',
          capabilities: {
            redirectUnwrapper: true,
            urlhaus: true,
            urlscanSubmit: Boolean(env.URLSCAN_API_KEY),
            urlscanSearch: true,
            virustotal: Boolean(env.VIRUSTOTAL_API_KEY),
            kvStore: Boolean(env.SHARE_KV),
            turnstile: Boolean(env.TURNSTILE_SECRET_KEY),
            passcodeRequired: Boolean(env.WRITE_PASSCODE),
          },
        },
        200,
        origin
      );
    }

    if (path === '/scan' || path === '/api/scan') {
      // 1. Enforce Origin allowlist for browser requests
      if (origin && !isAllowedOrigin(origin)) {
        return jsonResponse({ error: 'Origin not allowed' }, 403, '');
      }

      // 2. Per-IP rate limit using trusted Cloudflare CF-Connecting-IP header
      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      const rl = checkRateLimit(clientIp);
      if (!rl.allowed) {
        return jsonResponse(
          { error: 'Rate limit exceeded. Please wait before scanning again.' },
          429,
          origin,
          { 'Retry-After': String(rl.retryAfter) }
        );
      }

      // 3. Parse & validate target URL
      let targetUrl = reqUrl.searchParams.get('url') || '';
      if (!targetUrl && request.method === 'POST') {
        try {
          const rawBody = await readBoundedText(request, 4096);
          const body = JSON.parse(rawBody);
          targetUrl = typeof body?.url === 'string' ? body.url : '';
        } catch {
          // ignore
        }
      }

      if (!targetUrl || targetUrl.length > MAX_URL_LENGTH) {
        return jsonResponse({ error: 'Missing or overly long ?url= parameter' }, 400, origin);
      }

      let parsed;
      try {
        parsed = new URL(/^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`);
      } catch {
        return jsonResponse({ error: 'Invalid URL' }, 400, origin);
      }

      if (!isSafeOutboundUrl(parsed)) {
        return jsonResponse({ error: 'Blocked private, local, or unsupported URL' }, 400, origin);
      }

      // 4. Edge Cache lookup (keyed strictly on normalized target URL, without Origin header to prevent cache poisoning)
      const cacheKeyUrl = new URL(`https://cache.xeroc-utility.internal/v1/scan?url=${encodeURIComponent(parsed.href)}`);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
      const edgeCache = typeof caches !== 'undefined' ? caches.default : null;

      if (edgeCache) {
        const cached = await edgeCache.match(cacheKey);
        if (cached) {
          const cachedBody = await cached.text();
          return new Response(cachedBody, {
            status: 200,
            headers: {
              ...buildSecurityHeaders(origin),
              'X-Cache': 'HIT',
            },
          });
        }
      }

      // 5. Execute bounded scan pipeline
      const trace = await traceRedirects(parsed.href);
      let finalHost = parsed.hostname.toLowerCase();
      try {
        finalHost = new URL(trace.finalUrl).hostname.toLowerCase();
      } catch {
        // ignore
      }

      const domains = [parsed.hostname.toLowerCase(), finalHost];
      const urls = [parsed.href, trace.finalUrl];

      const [virustotal, urlhaus, urlscan] = await Promise.all([
        queryVirusTotal(urls, domains, env.VIRUSTOTAL_API_KEY),
        queryUrlhaus(domains),
        queryUrlscan(parsed.href, finalHost, env.URLSCAN_API_KEY),
      ]);

      const payload = {
        ok: true,
        submittedUrl: parsed.href,
        finalUrl: trace.finalUrl,
        finalStatus: trace.finalStatus,
        hops: trace.hops,
        htmlMeta: trace.finalMeta,
        openExternalBrowserFlag: trace.openExternalBrowserFlag,
        virustotal,
        urlhaus,
        urlscan,
      };

      const bodyJson = JSON.stringify(payload);

      // Store clean CORS-free response in Edge Cache for 20 minutes
      if (edgeCache && ctx?.waitUntil) {
        const cacheable = new Response(bodyJson, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
          },
        });
        ctx.waitUntil(edgeCache.put(cacheKey, cacheable));
      }

      return new Response(bodyJson, {
        status: 200,
        headers: {
          ...buildSecurityHeaders(origin),
          'X-Cache': 'MISS',
        },
      });
    }

    // ------------------------------------------------------------------
    // Hardened KV Pastebin API: POST /api/paste & GET /api/paste/:id
    // ------------------------------------------------------------------
    if (path === '/api/paste' && request.method === 'POST') {
      if (origin && !isAllowedOrigin(origin)) {
        return jsonResponse({ error: 'Origin not allowed' }, 403, '');
      }
      if (!env.SHARE_KV) {
        return jsonResponse({ error: 'Cloudflare KV (SHARE_KV) is not bound on this Worker.' }, 503, origin);
      }

      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      const rl = checkRateLimit(clientIp, ipWriteRateMap, WRITE_RATE_LIMIT_MAX_REQ);
      if (!rl.allowed) {
        return jsonResponse(
          { error: 'Write rate limit exceeded. Try again shortly.' },
          429,
          origin,
          { 'Retry-After': String(rl.retryAfter) }
        );
      }

      const contentLen = Number(request.headers.get('content-length') || 0);
      if (contentLen > MAX_PASTE_BYTES + 4096) {
        return jsonResponse({ error: 'Paste exceeds 100 KB limit.' }, 413, origin);
      }

      let body;
      try {
        const raw = await readBoundedText(request, MAX_PASTE_BYTES + 4096);
        body = JSON.parse(raw);
      } catch {
        return jsonResponse({ error: 'Invalid JSON payload' }, 400, origin);
      }

      if (env.WRITE_PASSCODE && body?.passcode !== env.WRITE_PASSCODE) {
        return jsonResponse({ error: 'Invalid or missing write passcode.' }, 401, origin);
      }

      const turnstileOk = await verifyTurnstileIfConfigured(body?.turnstileToken, clientIp, env);
      if (!turnstileOk) {
        return jsonResponse({ error: 'Turnstile verification failed.' }, 403, origin);
      }

      const content = typeof body?.content === 'string' ? body.content : '';
      if (!content.trim()) {
        return jsonResponse({ error: 'Content cannot be empty.' }, 400, origin);
      }
      if (new TextEncoder().encode(content).byteLength > MAX_PASTE_BYTES) {
        return jsonResponse({ error: 'Content exceeds 100 KB maximum size.' }, 413, origin);
      }

      const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';
      const lang = typeof body?.lang === 'string' ? body.lang.trim().slice(0, 32) : 'text';
      const ttl = ALLOWED_PASTE_TTLS.has(Number(body?.ttl)) ? Number(body.ttl) : 86400;
      const burnAfterRead = Boolean(body?.burnAfterRead);
      const id = generateSecureId(8);
      const createdAt = new Date().toISOString();

      await env.SHARE_KV.put(
        `paste:${id}`,
        JSON.stringify({ title, content, lang, createdAt, burnAfterRead }),
        { expirationTtl: ttl }
      );

      return jsonResponse(
        { ok: true, id, ttl, burnAfterRead, createdAt },
        201,
        origin,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path.startsWith('/api/paste/') && request.method === 'GET') {
      if (origin && !isAllowedOrigin(origin)) {
        return jsonResponse({ error: 'Origin not allowed' }, 403, '');
      }
      if (!env.SHARE_KV) {
        return jsonResponse({ error: 'Cloudflare KV (SHARE_KV) is not bound.' }, 503, origin);
      }
      const id = path.slice('/api/paste/'.length);
      if (!/^[a-zA-Z0-9_-]{6,16}$/.test(id)) {
        return jsonResponse({ error: 'Invalid paste ID.' }, 400, origin);
      }

      const raw = await env.SHARE_KV.get(`paste:${id}`);
      if (!raw) {
        return jsonResponse({ error: 'Paste not found or expired.' }, 404, origin, {
          'Cache-Control': 'no-store',
        });
      }

      const record = JSON.parse(raw);
      if (record.burnAfterRead && ctx?.waitUntil) {
        ctx.waitUntil(env.SHARE_KV.delete(`paste:${id}`));
      } else if (record.burnAfterRead) {
        await env.SHARE_KV.delete(`paste:${id}`);
      }

      return jsonResponse({ ok: true, id, record }, 200, origin, {
        'Cache-Control': 'no-store',
      });
    }

    // ------------------------------------------------------------------
    // Hardened URL Shortener API: POST /api/shorten (is.gd / TinyURL / KV) & GET /s/:id
    // ------------------------------------------------------------------
    if (path === '/api/shorten' && request.method === 'POST') {
      if (origin && !isAllowedOrigin(origin)) {
        return jsonResponse({ error: 'Origin not allowed' }, 403, '');
      }

      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      const rl = checkRateLimit(clientIp, ipWriteRateMap, WRITE_RATE_LIMIT_MAX_REQ);
      if (!rl.allowed) {
        return jsonResponse(
          { error: 'Write rate limit exceeded. Try again shortly.' },
          429,
          origin,
          { 'Retry-After': String(rl.retryAfter) }
        );
      }

      let body;
      try {
        const raw = await readBoundedText(request, 4096);
        body = JSON.parse(raw);
      } catch {
        return jsonResponse({ error: 'Invalid JSON payload.' }, 400, origin);
      }

      const provider = ['isgd', 'tinyurl', 'kv'].includes(body?.provider) ? body.provider : 'isgd';

      if (provider === 'kv') {
        if (!env.SHARE_KV) {
          return jsonResponse({ error: 'Cloudflare KV (SHARE_KV) is not bound on this Worker.' }, 503, origin);
        }
        if (env.WRITE_PASSCODE && body?.passcode !== env.WRITE_PASSCODE) {
          return jsonResponse({ error: 'Invalid or missing write passcode.' }, 401, origin);
        }
      }

      const turnstileOk = await verifyTurnstileIfConfigured(body?.turnstileToken, clientIp, env);
      if (!turnstileOk) {
        return jsonResponse({ error: 'Turnstile verification failed.' }, 403, origin);
      }

      const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
      let parsed;
      try {
        parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
      } catch {
        return jsonResponse({ error: 'Invalid destination URL.' }, 400, origin);
      }

      if (!isSafeOutboundUrl(parsed)) {
        return jsonResponse({ error: 'Blocked private, local, or unsafe URL.' }, 400, origin);
      }

      // Auto-Guard: block known malicious/phishing destinations before shortening
      const [cfBlocked, urlhausRes] = await Promise.all([
        isDomainMaliciousViaCfDns(parsed.hostname),
        queryUrlhaus([parsed.hostname]),
      ]);
      if (cfBlocked || urlhausRes?.listed) {
        return jsonResponse(
          { error: 'Blocked: destination domain is flagged by threat intelligence.' },
          400,
          origin
        );
      }

      const createdAt = new Date().toISOString();

      // Provider 1: is.gd (ultra-short ~20 chars, supports custom alias, auto-fallback to TinyURL)
      if (provider === 'isgd') {
        const cleanAlias =
          typeof body?.alias === 'string' ? body.alias.trim().replace(/[^a-zA-Z0-9_]/g, '') : '';
        if (cleanAlias && (cleanAlias.length < 5 || cleanAlias.length > 30)) {
          return jsonResponse(
            { error: 'is.gd custom alias must be 5-30 alphanumeric/underscore characters.' },
            400,
            origin
          );
        }
        const isgdEndpoint =
          `https://is.gd/create.php?format=json&url=${encodeURIComponent(parsed.href)}` +
          (cleanAlias ? `&shorturl=${encodeURIComponent(cleanAlias)}` : '');
        try {
          const isgdRes = await fetchTimeout(isgdEndpoint, { headers: { Accept: 'application/json' } }, 6000);
          const isgdData = await isgdRes.json().catch(() => null);
          if (isgdRes.ok && isgdData?.shorturl && /^https?:\/\//i.test(isgdData.shorturl)) {
            return jsonResponse(
              { ok: true, provider: 'isgd', shortUrl: isgdData.shorturl, url: parsed.href, createdAt },
              201,
              origin,
              { 'Cache-Control': 'no-store' }
            );
          }
          if (cleanAlias && isgdData?.errormessage) {
            return jsonResponse({ error: `is.gd: ${isgdData.errormessage}` }, 409, origin);
          }
        } catch {
          // fall through to TinyURL fallback
        }

        // Automatic fallback to TinyURL if is.gd is unavailable
        try {
          const tinyRes = await fetchTimeout(
            `https://tinyurl.com/api-create.php?url=${encodeURIComponent(parsed.href)}`,
            {},
            6000
          );
          const tinyText = (await tinyRes.text()).trim();
          if (tinyRes.ok && /^https:\/\/tinyurl\.com\//i.test(tinyText)) {
            return jsonResponse(
              { ok: true, provider: 'tinyurl', shortUrl: tinyText, url: parsed.href, createdAt },
              201,
              origin,
              { 'Cache-Control': 'no-store' }
            );
          }
        } catch {
          // fall through
        }
        return jsonResponse({ error: 'Shortener service temporarily unavailable. Try again.' }, 502, origin);
      }

      // Provider 2: TinyURL (~28 chars)
      if (provider === 'tinyurl') {
        try {
          const tinyRes = await fetchTimeout(
            `https://tinyurl.com/api-create.php?url=${encodeURIComponent(parsed.href)}`,
            {},
            6000
          );
          const tinyText = (await tinyRes.text()).trim();
          if (tinyRes.ok && /^https:\/\/tinyurl\.com\//i.test(tinyText)) {
            return jsonResponse(
              { ok: true, provider: 'tinyurl', shortUrl: tinyText, url: parsed.href, createdAt },
              201,
              origin,
              { 'Cache-Control': 'no-store' }
            );
          }
        } catch {
          // ignore
        }
        return jsonResponse({ error: 'TinyURL service temporarily unavailable.' }, 502, origin);
      }

      // Provider 3: Cloudflare KV (/s/:id with Safe Interstitial Preview)
      let id = '';
      if (typeof body?.alias === 'string' && body.alias.trim()) {
        const cleanAlias = body.alias.trim();
        if (!/^[a-zA-Z0-9_-]{3,24}$/.test(cleanAlias) || RESERVED_ALIASES.has(cleanAlias.toLowerCase())) {
          return jsonResponse({ error: 'Alias must be 3-24 alphanumeric/dash characters.' }, 400, origin);
        }
        const existing = await env.SHARE_KV.get(`short:${cleanAlias}`);
        if (existing) {
          return jsonResponse({ error: 'This alias is already taken.' }, 409, origin);
        }
        id = cleanAlias;
      } else {
        id = generateSecureId(7);
      }

      const ttl = ALLOWED_SHORT_TTLS.has(Number(body?.ttl)) ? Number(body.ttl) : 604800;

      await env.SHARE_KV.put(
        `short:${id}`,
        JSON.stringify({ url: parsed.href, createdAt }),
        { expirationTtl: ttl }
      );

      const shortUrl = `${reqUrl.origin}/s/${id}`;
      return jsonResponse(
        { ok: true, provider: 'kv', id, shortUrl, url: parsed.href, ttl, createdAt },
        201,
        origin,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path.startsWith('/s/') && request.method === 'GET') {
      if (!env.SHARE_KV) {
        return new Response('Short link storage is not configured.', { status: 503 });
      }
      const id = path.slice('/s/'.length);
      if (!/^[a-zA-Z0-9_-]{3,24}$/.test(id)) {
        return new Response('Invalid short link.', { status: 400 });
      }
      const raw = await env.SHARE_KV.get(`short:${id}`);
      if (!raw) {
        return new Response('Short link not found or expired.', { status: 404 });
      }
      const record = JSON.parse(raw);
      if (!record?.url || !/^https?:\/\//i.test(record.url)) {
        return new Response('Invalid stored destination.', { status: 500 });
      }
      return renderInterstitialPage(record.url, id, record.createdAt);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ error: 'Not found. Use /api/health or /api/scan?url=...' }, 404, origin);
  },
};
