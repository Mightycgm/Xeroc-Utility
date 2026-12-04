/**
 * Xeroc UtilityHub — Link Checker Backend (Cloudflare Worker)
 *
 * Zero-dependency ES Module ready to copy-paste into Cloudflare Dashboard:
 *   Compute -> Workers & Pages -> Create -> Start with Hello World! -> Edit Code -> Paste -> Deploy
 *
 * Optional Secrets (Settings -> Variables and Secrets -> Add):
 *   - URLSCAN_API_KEY    (Free at https://urlscan.io/user/profile/ — enables live screenshots + full DOM/IP/TLS scans)
 *   - VIRUSTOTAL_API_KEY (Free at https://www.virustotal.com/gui/my-apikey — enables 70+ AV engine malware/phishing verdicts)
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
};

const BROWSER_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS_HEADERS });
}

function isPrivateOrLocalHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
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
  const match = html.match(
    /<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]+content\s*=\s*["'][^"']*url\s*=\s*([^"'\s>]+)/i
  ) || html.match(
    /<meta[^>]+content\s*=\s*["'][^"']*url\s*=\s*([^"'\s>]+)[^>]+http-equiv\s*=\s*["']?refresh["']?/i
  );
  if (!match || !match[1]) return null;
  try {
    const raw = decodeHtmlEntities(match[1].replace(/^['"]|['"]$/g, ''));
    return new URL(raw, baseUrl).href;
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
        return new URL(decodeHtmlEntities(m[1]), baseUrl).href;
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
      ogImage = new URL(decodeHtmlEntities(ogImgMatch[1]), baseUrl).href;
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
    if (!['http:', 'https:'].includes(parsed.protocol) || isPrivateOrLocalHost(parsed.hostname)) {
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
        current = new URL(loc, current).href;
        continue;
      } catch {
        break;
      }
    }

    // 2. HTML body check for meta-refresh or JS redirect (read up to 96 KB)
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    let html = '';
    if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
      try {
        const text = await res.text();
        html = text.slice(0, 98304);
      } catch {
        html = '';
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

  // Query URL reports & domain reports in parallel
  const tasks = [];
  for (const u of [...new Set(urlsToCheck)]) {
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

  for (const d of [...new Set(domainsToCheck)]) {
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
  for (const host of [...new Set(domains)]) {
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
  // Mode 1: Submit a fresh unlisted scan if URLSCAN_API_KEY is configured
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
          // Poll up to 5 times (~13s total) for the completed scan result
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

  // Mode 2: Free public search fallback (no API key required)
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
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);
    const path = reqUrl.pathname.replace(/\/+$/, '') || '/';

    if (path === '/health' || path === '/api/health' || (!env.ASSETS && path === '/')) {
      return jsonResponse({
        ok: true,
        service: 'xeroc-link-checker-worker',
        capabilities: {
          redirectUnwrapper: true,
          urlhaus: true,
          urlscanSubmit: Boolean(env.URLSCAN_API_KEY),
          urlscanSearch: true,
          virustotal: Boolean(env.VIRUSTOTAL_API_KEY),
        },
      });
    }

    if (path === '/scan' || path === '/api/scan') {
      let targetUrl = reqUrl.searchParams.get('url') || '';
      if (!targetUrl && request.method === 'POST') {
        try {
          const body = await request.json();
          targetUrl = body?.url || '';
        } catch {
          // ignore
        }
      }

      if (!targetUrl) {
        return jsonResponse({ error: 'Missing ?url= parameter' }, 400);
      }

      let parsed;
      try {
        parsed = new URL(/^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`);
      } catch {
        return jsonResponse({ error: 'Invalid URL' }, 400);
      }

      if (!['http:', 'https:'].includes(parsed.protocol) || isPrivateOrLocalHost(parsed.hostname)) {
        return jsonResponse({ error: 'Blocked private or unsupported URL' }, 400);
      }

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

      return jsonResponse({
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
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ error: 'Not found. Use /api/health or /api/scan?url=...' }, 404);
  },
};
