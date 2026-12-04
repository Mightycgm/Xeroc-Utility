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
const CACHE_TTL_SECONDS = 1200; // 20 minutes
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 12;

// Isolate-level sliding window rate limiter (bounded cardinality to prevent memory growth)
const ipRateMap = new Map();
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

function checkRateLimit(ip) {
  const now = Date.now();
  if (ipRateMap.size > MAX_TRACKED_IPS) {
    // Evict stale entries to keep memory bounded
    for (const [k, v] of ipRateMap.entries()) {
      if (now - v.windowStart > RATE_LIMIT_WINDOW_MS) ipRateMap.delete(k);
    }
    if (ipRateMap.size > MAX_TRACKED_IPS) ipRateMap.clear();
  }

  const entry = ipRateMap.get(ip);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    ipRateMap.set(ip, { count: 1, windowStart: now });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQ - 1, retryAfter: 0 };
  }

  if (entry.count >= RATE_LIMIT_MAX_REQ) {
    const retryAfter = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - entry.windowStart)) / 1000));
    return { allowed: false, remaining: 0, retryAfter };
  }

  entry.count += 1;
  return { allowed: true, remaining: RATE_LIMIT_MAX_REQ - entry.count, retryAfter: 0 };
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

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ error: 'Not found. Use /api/health or /api/scan?url=...' }, 404, origin);
  },
};
