import jsQR from 'jsqr';

export type VerdictLevel = 'safe' | 'caution' | 'dangerous' | 'unknown';
export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface SecurityCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface RedirectHop {
  step: number;
  url: string;
  host: string;
  note: string;
  type?: string;
  status?: number | null;
  crossDomain?: boolean;
}

export interface LinkPreviewData {
  title?: string;
  description?: string;
  publisher?: string;
  logoUrl?: string;
  imageUrl?: string;
  screenshotUrl?: string;
  statusCode?: number;
  finalUrl?: string;
  source: 'urlscan' | 'microlink' | 'worker-html' | 'none';
  error?: string;
}

export interface WorkerCapabilities {
  redirectUnwrapper: boolean;
  urlhaus: boolean;
  urlscanSubmit: boolean;
  urlscanSearch: boolean;
  virustotal: boolean;
}

export interface WorkerHealthResponse {
  ok: boolean;
  service?: string;
  capabilities?: WorkerCapabilities;
}

export interface VirusTotalSummary {
  scope: 'url' | 'domain';
  target: string;
  malicious: number;
  suspicious: number;
  harmless: number;
  undetected: number;
  total: number;
  flaggedBy: string[];
  reportUrl: string;
}

export interface UrlhausSummary {
  listed: boolean;
  host?: string;
  urlCount?: number;
  reference?: string;
}

export interface UrlscanSummary {
  status: 'completed' | 'pending' | 'cached';
  uuid: string;
  resultUrl: string;
  screenshotUrl?: string;
  effectiveUrl?: string;
  pageTitle?: string;
  ip?: string;
  country?: string;
  asn?: string;
  asnname?: string;
  tlsIssuer?: string;
  stats?: {
    ips: number;
    countries: number;
    domains: number;
    requests: number;
  };
  verdict?: {
    malicious: boolean;
    score: number;
    categories: string[];
    brands: string[];
  };
}

export interface WorkerScanResponse {
  ok: boolean;
  submittedUrl: string;
  finalUrl: string;
  finalStatus: number | null;
  hops: Array<{
    step: number;
    url: string;
    host: string;
    status: number | null;
    type: string;
    note: string;
  }>;
  htmlMeta?: {
    title?: string;
    description?: string;
    ogImage?: string;
    robots?: string;
  };
  openExternalBrowserFlag?: boolean;
  virustotal?: VirusTotalSummary | null;
  urlhaus?: UrlhausSummary | null;
  urlscan?: UrlscanSummary | null;
}

export interface DomainIntel {
  hostname: string;
  registrableDomain: string;
  protocol: string;
  isHttps: boolean;
  dnsResolved: boolean | null;
  ips: string[];
  cloudflareSecurity: 'clean' | 'blocked' | 'unknown';
  cloudflareComment?: string;
  registrar?: string;
  createdAt?: string;
  domainAgeDays?: number | null;
}

export interface LinkAnalysisResult {
  inputUrl: string;
  normalizedUrl: string;
  finalUrl: string;
  verdict: VerdictLevel;
  score: number; // 0 (dangerous) - 100 (safe)
  headline: string;
  summary: string;
  checks: SecurityCheck[];
  redirects: RedirectHop[];
  preview: LinkPreviewData;
  initialIntel: DomainIntel | null;
  finalIntel: DomainIntel | null;
  cloakingDetected?: boolean;
  workerUsed?: boolean;
  virustotal?: VirusTotalSummary | null;
  urlhaus?: UrlhausSummary | null;
  urlscan?: UrlscanSummary | null;
  scannedAt: string;
}

export interface QrDecodeResult {
  rawText: string;
  extractedUrl: string | null;
  payloadType: 'url' | 'wifi' | 'vcard' | 'email' | 'phone' | 'text';
}

const SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'rb.gy',
  'cutt.ly',
  'is.gd',
  'v.gd',
  'shorturl.at',
  'rebrand.ly',
  'ow.ly',
  'goo.gl',
  's.id',
  'tiny.cc',
  'lnkd.in',
  'youtu.be',
  'amzn.to',
  'buff.ly',
  'bl.ink',
  'soo.gd',
  'clck.ru',
  'short.io',
  'linktr.ee',
  'qr.ae',
  't.ly',
  'bit.do',
  'mcaf.ee',
]);

const HIGH_RISK_TLDS = new Set([
  'zip',
  'mov',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'top',
  'xyz',
  'click',
  'work',
  'cam',
  'loan',
  'buzz',
  'icu',
  'vip',
  'cfd',
  'sbs',
  'rest',
  'fit',
  'gq',
  'monster',
  'quest',
  'shop',
]);

const DANGEROUS_EXTENSIONS = [
  '.exe',
  '.msi',
  '.scr',
  '.bat',
  '.cmd',
  '.ps1',
  '.apk',
  '.dmg',
  '.iso',
  '.vbs',
  '.hta',
  '.lnk',
  '.jar',
  '.dll',
  '.pif',
  '.com',
];

const PHISHING_KEYWORDS = [
  'login',
  'signin',
  'sign-in',
  'verify',
  'verification',
  'secure',
  'account-update',
  'confirm',
  'wallet',
  'airdrop',
  'claim',
  'free-robux',
  'nitro',
  'steam-gift',
  'banking',
  'otp',
  'kyc',
  'suspend',
  'unlock',
  'password-reset',
  'billing',
  'invoice',
  'webscr',
];

const REDIRECT_PARAM_KEYS = [
  'url',
  'u',
  'q',
  'redirect',
  'redirect_uri',
  'redirect_url',
  'next',
  'goto',
  'dest',
  'destination',
  'target',
  'return',
  'return_url',
  'to',
  'link',
  'continue',
];

const PROTECTED_BRANDS: Array<{ name: string; officialDomains: string[] }> = [
  { name: 'google', officialDomains: ['google.com', 'google.co.th', 'googleapis.com', 'googleusercontent.com', 'g.co', 'goo.gl', 'youtube.com', 'youtu.be'] },
  { name: 'apple', officialDomains: ['apple.com', 'icloud.com'] },
  { name: 'microsoft', officialDomains: ['microsoft.com', 'live.com', 'outlook.com', 'office.com', 'azure.com', 'msft.net', 'aka.ms'] },
  { name: 'paypal', officialDomains: ['paypal.com', 'paypal.me'] },
  { name: 'amazon', officialDomains: ['amazon.com', 'amazon.co.uk', 'amazon.co.jp', 'amzn.to', 'aws.amazon.com'] },
  { name: 'netflix', officialDomains: ['netflix.com'] },
  { name: 'steam', officialDomains: ['steampowered.com', 'steamcommunity.com', 'steamstatic.com', 's.team'] },
  { name: 'discord', officialDomains: ['discord.com', 'discord.gg', 'discordapp.com'] },
  { name: 'roblox', officialDomains: ['roblox.com', 'rbxcdn.com'] },
  { name: 'github', officialDomains: ['github.com', 'github.io', 'githubusercontent.com'] },
  { name: 'facebook', officialDomains: ['facebook.com', 'fb.com', 'fb.me', 'messenger.com'] },
  { name: 'instagram', officialDomains: ['instagram.com', 'instagr.am'] },
  { name: 'tiktok', officialDomains: ['tiktok.com', 'vm.tiktok.com'] },
  { name: 'line', officialDomains: ['line.me', 'line.biz', 'linecorp.com'] },
  { name: 'shopee', officialDomains: ['shopee.co.th', 'shopee.com', 'shp.ee'] },
  { name: 'lazada', officialDomains: ['lazada.co.th', 'lazada.com'] },
  { name: 'kasikorn', officialDomains: ['kasikornbank.com', 'kbank.com'] },
  { name: 'kbank', officialDomains: ['kasikornbank.com', 'kbank.com'] },
  { name: 'scb', officialDomains: ['scb.co.th'] },
  { name: 'krungthai', officialDomains: ['krungthai.com', 'ktb.co.th'] },
  { name: 'truemoney', officialDomains: ['truemoney.com', 'tmn.app'] },
  { name: 'binance', officialDomains: ['binance.com', 'binance.th'] },
  { name: 'metamask', officialDomains: ['metamask.io'] },
  { name: 'nordvpn', officialDomains: ['nordvpn.com', 'nordaccount.com'] },
];

const MULTI_PART_TLDS = new Set([
  'co.th',
  'ac.th',
  'or.th',
  'go.th',
  'in.th',
  'mi.th',
  'net.th',
  'co.uk',
  'org.uk',
  'gov.uk',
  'ac.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.jp',
  'ne.jp',
  'or.jp',
  'com.sg',
  'com.my',
  'com.tw',
  'com.hk',
  'com.br',
  'com.mx',
  'co.kr',
  'co.id',
  'co.in',
  'co.nz',
  'github.io',
  'pages.dev',
  'vercel.app',
  'netlify.app',
  'web.app',
]);

export function getRegistrableDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean) || clean.includes(':')) {
    return clean;
  }
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function normalizeLookalikes(str: string): string {
  return str
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w');
}

function isIpAddress(host: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  if (/^\[?[0-9a-f:]+\]?$/i.test(host) && host.includes(':')) return true;
  if (/^0x[0-9a-f]+$/i.test(host) || /^\d{8,10}$/.test(host)) return true;
  return false;
}

function hasMixedScripts(str: string): boolean {
  const hasLatin = /[a-zA-Z]/.test(str);
  const hasCyrillic = /[\u0400-\u04FF]/.test(str);
  const hasGreek = /[\u0370-\u03FF]/.test(str);
  return hasLatin && (hasCyrillic || hasGreek);
}

export function normalizeInputUrl(raw: string): {
  url: URL | null;
  normalized: string;
  dangerousScheme?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { url: null, normalized: '' };

  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (['javascript', 'data', 'vbscript', 'file', 'blob'].includes(scheme)) {
      return { url: null, normalized: trimmed, dangerousScheme: scheme };
    }
  }

  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (!parsed.hostname || (!parsed.hostname.includes('.') && !isIpAddress(parsed.hostname) && parsed.hostname !== 'localhost')) {
      return { url: null, normalized: withProto };
    }
    return { url: parsed, normalized: parsed.href };
  } catch {
    return { url: null, normalized: withProto };
  }
}

export function extractNestedRedirectUrl(url: URL): { param: string; target: string } | null {
  for (const key of REDIRECT_PARAM_KEYS) {
    const val = url.searchParams.get(key);
    if (!val) continue;
    const trimmed = val.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.hostname !== url.hostname) {
          return { param: key, target: parsed.href };
        }
      } catch {
        // ignore malformed param
      }
    }
  }
  return null;
}

function runHeuristicChecks(url: URL, prefix = ''): { checks: SecurityCheck[]; penalty: number } {
  const checks: SecurityCheck[] = [];
  let penalty = 0;
  const tag = prefix ? `[${prefix}] ` : '';
  const host = url.hostname.toLowerCase();
  const regDomain = getRegistrableDomain(host);
  const tld = host.split('.').pop() || '';
  const fullLower = url.href.toLowerCase();

  // 1. HTTPS encryption
  if (url.protocol === 'https:') {
    checks.push({
      id: `${prefix}-https`,
      label: `${tag}HTTPS Encryption`,
      status: 'pass',
      detail: 'Connection uses HTTPS (TLS encryption).',
    });
  } else {
    penalty += 18;
    checks.push({
      id: `${prefix}-https`,
      label: `${tag}Unencrypted HTTP`,
      status: 'warn',
      detail: 'Link uses plain HTTP instead of HTTPS; traffic can be intercepted or tampered with.',
    });
  }

  // 2. Credential / @ spoofing
  if (url.username || url.password) {
    penalty += 40;
    checks.push({
      id: `${prefix}-userinfo`,
      label: `${tag}URL Credential Spoofing (@)`,
      status: 'fail',
      detail: `Embedded userinfo ("${url.username}@") detected — a classic trick to disguise the real host "${host}".`,
    });
  }

  // 3. Raw IP host
  if (isIpAddress(host)) {
    penalty += 35;
    checks.push({
      id: `${prefix}-ip`,
      label: `${tag}Direct IP Address Host`,
      status: 'fail',
      detail: `Points directly to IP address "${host}" instead of a registered domain name.`,
    });
  }

  // 4. Punycode / IDN Homograph
  if (host.includes('xn--') || hasMixedScripts(url.href)) {
    penalty += 35;
    checks.push({
      id: `${prefix}-homograph`,
      label: `${tag}IDN / Homograph Risk`,
      status: 'fail',
      detail: 'Contains Punycode (xn--) or mixed Unicode scripts often used to spoof trusted domains.',
    });
  }

  // 5. URL Shortener
  if (SHORTENER_DOMAINS.has(host) || SHORTENER_DOMAINS.has(regDomain)) {
    penalty += 8;
    checks.push({
      id: `${prefix}-shortener`,
      label: `${tag}URL Shortener Detected`,
      status: 'info',
      detail: `"${regDomain}" masks the true destination. Always inspect the resolved final URL below.`,
    });
  }

  // 6. Brand Typosquatting & Impersonation
  const domainCore = regDomain.split('.')[0] || '';
  const normalizedCore = normalizeLookalikes(domainCore);
  let brandFlagged = false;

  for (const brand of PROTECTED_BRANDS) {
    const isOfficial = brand.officialDomains.some(
      (d) => host === d || host.endsWith(`.${d}`) || regDomain === d
    );
    if (isOfficial) continue;

    // Brand stuffed in subdomain or domain (e.g. paypal-secure-login.xyz or paypal.com.evil.top)
    if (
      host.includes(brand.name) ||
      (domainCore.length >= 4 &&
        (levenshtein(domainCore, brand.name) <= 1 ||
          (normalizedCore === brand.name && domainCore !== brand.name)))
    ) {
      penalty += 45;
      brandFlagged = true;
      checks.push({
        id: `${prefix}-brand-${brand.name}`,
        label: `${tag}Brand Impersonation (${brand.name})`,
        status: 'fail',
        detail: `Host "${host}" mimics "${brand.name}" but is NOT an official domain (${brand.officialDomains[0]}).`,
      });
      break;
    }
  }

  if (!brandFlagged) {
    checks.push({
      id: `${prefix}-brand`,
      label: `${tag}Brand Spoofing Check`,
      status: 'pass',
      detail: 'No obvious brand typosquatting or domain lookalike tricks detected.',
    });
  }

  // 7. High-risk TLD
  const isHighRiskTld = HIGH_RISK_TLDS.has(tld) && !isIpAddress(host);
  if (isHighRiskTld) {
    penalty += 25;
    checks.push({
      id: `${prefix}-tld`,
      label: `${tag}High-Abuse TLD (.${tld})`,
      status: 'warn',
      detail: `The ".${tld}" top-level domain has a high statistical rate of phishing, malware redirectors, and spam campaigns.`,
    });
  }

  // 7b. Unverified / Cloaked Redirector Pattern (e.g. to-link.click/ghqCtb)
  const cleanPath = url.pathname.replace(/^\/+|\/+$/g, '');
  const isOpaqueShortSlug =
    /^[A-Za-z0-9_-]{4,12}$/.test(cleanPath) &&
    (/[A-Z]/.test(cleanPath) || /\d/.test(cleanPath)) &&
    /[a-z]/.test(cleanPath);
  const looksLikeRedirectorHost =
    /(^|[-.])(link|click|redir|redirect|goto|short|url|trk|track|jump|out|go)([-.]|$)/i.test(host);

  if (
    !SHORTENER_DOMAINS.has(host) &&
    !SHORTENER_DOMAINS.has(regDomain) &&
    ((isHighRiskTld && isOpaqueShortSlug) || (looksLikeRedirectorHost && isOpaqueShortSlug))
  ) {
    penalty += isHighRiskTld ? 35 : 22;
    checks.push({
      id: `${prefix}-unverified-redirector`,
      label: `${tag}Unverified Redirector / Masked Short Link`,
      status: isHighRiskTld ? 'fail' : 'warn',
      detail: `"${host}/${cleanPath}" matches an unverified shortener or traffic redirector pattern that hides the real destination.`,
    });
  }

  // 8. Suspicious phishing keywords in host/path
  const matchedKeywords = PHISHING_KEYWORDS.filter((kw) => {
    const inHost = host.includes(kw);
    const inPath = url.pathname.toLowerCase().includes(kw);
    return inHost || inPath;
  });
  if (matchedKeywords.length >= 2) {
    penalty += 20;
    checks.push({
      id: `${prefix}-keywords`,
      label: `${tag}Phishing Lure Keywords`,
      status: 'warn',
      detail: `Multiple sensitive keywords found in URL: ${matchedKeywords.slice(0, 4).join(', ')}.`,
    });
  } else if (matchedKeywords.length === 1 && !brandFlagged) {
    // Single keyword is common on legitimate login pages; note as info
    checks.push({
      id: `${prefix}-keywords`,
      label: `${tag}Sensitive Action Path`,
      status: 'info',
      detail: `URL contains "${matchedKeywords[0]}" — verify the domain carefully before entering credentials.`,
    });
  }

  // 9. Dangerous downloadable file extension
  const pathLower = url.pathname.toLowerCase();
  const matchedExt = DANGEROUS_EXTENSIONS.find((ext) => pathLower.endsWith(ext));
  if (matchedExt) {
    penalty += 35;
    checks.push({
      id: `${prefix}-ext`,
      label: `${tag}Executable / High-Risk File (${matchedExt})`,
      status: 'fail',
      detail: `Direct link to a "${matchedExt}" file. Only download executables from verified official sources.`,
    });
  }

  // 10. Excessive subdomains or abnormal length
  const labels = host.split('.');
  if (labels.length >= 5) {
    penalty += 15;
    checks.push({
      id: `${prefix}-subdomains`,
      label: `${tag}Excessive Subdomain Depth`,
      status: 'warn',
      detail: `Host has ${labels.length} domain levels (${host}), sometimes used to hide the true root domain.`,
    });
  }

  if (fullLower.length > 220) {
    penalty += 8;
    checks.push({
      id: `${prefix}-length`,
      label: `${tag}Unusually Long URL`,
      status: 'info',
      detail: `URL is ${fullLower.length} characters long; inspect query parameters for tracking or obfuscation.`,
    });
  }

  // 11. Non-standard port
  if (url.port && !['80', '443'].includes(url.port)) {
    penalty += 15;
    checks.push({
      id: `${prefix}-port`,
      label: `${tag}Non-Standard Port (:${url.port})`,
      status: 'warn',
      detail: `Connects to non-standard port ${url.port}, which is uncommon for mainstream websites.`,
    });
  }

  return { checks, penalty };
}

async function fetchWithTimeout(input: string, init: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function queryDomainIntel(url: URL): Promise<DomainIntel> {
  const hostname = url.hostname.toLowerCase();
  const registrableDomain = getRegistrableDomain(hostname);
  const intel: DomainIntel = {
    hostname,
    registrableDomain,
    protocol: url.protocol,
    isHttps: url.protocol === 'https:',
    dnsResolved: null,
    ips: [],
    cloudflareSecurity: 'unknown',
    domainAgeDays: null,
  };

  if (isIpAddress(hostname)) {
    intel.dnsResolved = true;
    intel.ips = [hostname];
    return intel;
  }

  const [stdDnsRes, secDnsRes, rdapRes] = await Promise.allSettled([
    fetchWithTimeout(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=A`,
      { headers: { Accept: 'application/dns-json' } },
      6000
    ).then((r) => (r.ok ? r.json() : null)),
    fetchWithTimeout(
      `https://security.cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=A`,
      { headers: { Accept: 'application/dns-json' } },
      6000
    ).then((r) => (r.ok ? r.json() : null)),
    fetchWithTimeout(
      `https://rdap.org/domain/${encodeURIComponent(registrableDomain)}`,
      { headers: { Accept: 'application/rdap+json, application/json' } },
      6500
    ).then((r) => (r.ok ? r.json() : null)),
  ]);

  if (stdDnsRes.status === 'fulfilled' && stdDnsRes.value) {
    const data = stdDnsRes.value;
    if (data.Status === 0 && Array.isArray(data.Answer)) {
      const aRecords = data.Answer.filter((a: { type: number; data: string }) => a.type === 1).map(
        (a: { data: string }) => a.data
      );
      intel.dnsResolved = aRecords.length > 0 || data.Answer.length > 0;
      intel.ips = aRecords.slice(0, 4);
    } else if (data.Status === 3) {
      intel.dnsResolved = false;
    }
  }

  if (secDnsRes.status === 'fulfilled' && secDnsRes.value) {
    const sec = secDnsRes.value;
    const answers: Array<{ type: number; data: string }> = Array.isArray(sec.Answer) ? sec.Answer : [];
    const comments: string[] = Array.isArray(sec.Comment) ? sec.Comment : [];
    const isZeroIp = answers.some((a) => a.data === '0.0.0.0' || a.data === '::');
    const isCensored = comments.some((c) => /censored|filtered|blocked/i.test(c));

    if (isZeroIp || isCensored) {
      intel.cloudflareSecurity = 'blocked';
      intel.cloudflareComment = comments.join('; ') || 'Blocked by Cloudflare Security DNS (1.1.1.2)';
    } else if (sec.Status === 0 || sec.Status === 3) {
      intel.cloudflareSecurity = 'clean';
    }
  }

  if (rdapRes.status === 'fulfilled' && rdapRes.value) {
    const rdap = rdapRes.value;
    if (Array.isArray(rdap.events)) {
      const regEvent = rdap.events.find(
        (e: { eventAction?: string; eventDate?: string }) => e.eventAction === 'registration'
      );
      if (regEvent?.eventDate) {
        intel.createdAt = regEvent.eventDate;
        const createdMs = Date.parse(regEvent.eventDate);
        if (!Number.isNaN(createdMs)) {
          intel.domainAgeDays = Math.max(0, Math.floor((Date.now() - createdMs) / 86400000));
        }
      }
    }
    if (Array.isArray(rdap.entities)) {
      const registrarEntity = rdap.entities.find(
        (ent: { roles?: string[] }) => Array.isArray(ent.roles) && ent.roles.includes('registrar')
      );
      const vcard = registrarEntity?.vcardArray?.[1];
      if (Array.isArray(vcard)) {
        const fn = vcard.find((row: unknown[]) => row[0] === 'fn');
        if (fn && typeof fn[3] === 'string') {
          intel.registrar = fn[3];
        }
      }
    }
  }

  return intel;
}

async function fetchLinkPreview(targetUrl: string): Promise<LinkPreviewData> {
  try {
    const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(targetUrl)}&screenshot=true&meta=true`;
    const res = await fetchWithTimeout(endpoint, {}, 12000);
    if (!res.ok) {
      return {
        source: 'none',
        error:
          res.status === 429
            ? 'Preview service rate limit reached (free tier). Security & DNS checks still ran.'
            : `Preview unavailable (HTTP ${res.status}).`,
      };
    }
    const json = await res.json();
    if (json.status !== 'success' || !json.data) {
      return {
        source: 'none',
        error: json.message || 'Could not fetch live page preview.',
      };
    }
    const d = json.data;
    return {
      title: d.title || undefined,
      description: d.description || undefined,
      publisher: d.publisher || undefined,
      logoUrl: d.logo?.url || undefined,
      imageUrl: d.image?.url || undefined,
      screenshotUrl: d.screenshot?.url || undefined,
      statusCode: json.statusCode || undefined,
      finalUrl: d.url || undefined,
      source: 'microlink',
    };
  } catch {
    return {
      source: 'none',
      error: 'Live preview timed out or destination host is unreachable.',
    };
  }
}

const WORKER_URL_STORAGE_KEY = 'xeroc_link_checker_worker_url';

export function normalizeWorkerBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function getStoredWorkerUrl(): string {
  if (typeof window === 'undefined') return process.env.NEXT_PUBLIC_LINK_CHECKER_WORKER_URL || '';
  try {
    const saved = window.localStorage.getItem(WORKER_URL_STORAGE_KEY);
    if (saved && saved.trim()) return normalizeWorkerBaseUrl(saved);
  } catch {
    // ignore
  }
  return normalizeWorkerBaseUrl(process.env.NEXT_PUBLIC_LINK_CHECKER_WORKER_URL || '');
}

export function setStoredWorkerUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = normalizeWorkerBaseUrl(url);
    if (clean) window.localStorage.setItem(WORKER_URL_STORAGE_KEY, clean);
    else window.localStorage.removeItem(WORKER_URL_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function checkWorkerHealth(workerUrl: string): Promise<WorkerHealthResponse> {
  const base = normalizeWorkerBaseUrl(workerUrl);
  if (!base) return { ok: false };
  const res = await fetchWithTimeout(`${base}/health`, {}, 6000);
  if (!res.ok) return { ok: false };
  const data = (await res.json()) as WorkerHealthResponse;
  return data;
}

async function fetchWorkerScan(workerUrl: string, targetUrl: string): Promise<WorkerScanResponse | null> {
  const base = normalizeWorkerBaseUrl(workerUrl);
  if (!base) return null;
  try {
    const res = await fetchWithTimeout(
      `${base}/scan?url=${encodeURIComponent(targetUrl)}`,
      {},
      24000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as WorkerScanResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function analyzeLinkSafety(
  rawInput: string,
  workerUrl?: string
): Promise<LinkAnalysisResult> {
  const { url, normalized, dangerousScheme } = normalizeInputUrl(rawInput);
  const nowIso = new Date().toISOString();

  if (dangerousScheme) {
    return {
      inputUrl: rawInput,
      normalizedUrl: normalized,
      finalUrl: normalized,
      verdict: 'dangerous',
      score: 0,
      headline: 'Dangerous URL Scheme Blocked',
      summary: `This link uses the "${dangerousScheme}:" scheme, which can execute malicious scripts or local payloads directly in your browser. Do not open it.`,
      checks: [
        {
          id: 'scheme',
          label: `Dangerous Protocol (${dangerousScheme}:)`,
          status: 'fail',
          detail: 'Non-HTTP executable/data schemes are frequently abused for XSS and phishing attacks.',
        },
      ],
      redirects: [],
      preview: { source: 'none', error: 'Preview disabled for dangerous protocol.' },
      initialIntel: null,
      finalIntel: null,
      scannedAt: nowIso,
    };
  }

  if (!url) {
    throw new Error('Please enter a valid URL or domain (e.g. https://example.com).');
  }

  const redirects: RedirectHop[] = [
    {
      step: 1,
      url: url.href,
      host: url.hostname.toLowerCase(),
      note: 'Initial submitted link',
    },
  ];

  // Check for nested open-redirect query param
  const nested = extractNestedRedirectUrl(url);
  if (nested) {
    try {
      const nestedUrl = new URL(nested.target);
      redirects.push({
        step: redirects.length + 1,
        url: nestedUrl.href,
        host: nestedUrl.hostname.toLowerCase(),
        note: `Embedded redirect parameter (?${nested.param}=)`,
        crossDomain: getRegistrableDomain(nestedUrl.hostname) !== getRegistrableDomain(url.hostname),
      });
    } catch {
      // ignore
    }
  }

  // Run initial heuristics immediately
  const initialHeuristic = runHeuristicChecks(url);
  const checks: SecurityCheck[] = [...initialHeuristic.checks];
  let totalPenalty = initialHeuristic.penalty;

  // Run live intelligence + optional Cloudflare Worker + Microlink preview in parallel
  const activeWorkerBase = workerUrl ? normalizeWorkerBaseUrl(workerUrl) : '';
  const [initialIntel, workerData, microlinkPreview] = await Promise.all([
    queryDomainIntel(url),
    activeWorkerBase ? fetchWorkerScan(activeWorkerBase, url.href) : Promise.resolve(null),
    fetchLinkPreview(url.href),
  ]);

  let finalUrlObj = url;
  let finalIntel: DomainIntel = initialIntel;
  let preview: LinkPreviewData = microlinkPreview;

  // If Cloudflare Worker succeeded, upgrade redirect chain, preview, and threat feeds
  if (workerData) {
    if (Array.isArray(workerData.hops) && workerData.hops.length > 0) {
      const baseReg = getRegistrableDomain(url.hostname);
      redirects.length = 0;
      for (const h of workerData.hops) {
        redirects.push({
          step: h.step,
          url: h.url,
          host: h.host,
          type: h.type,
          status: h.status,
          note: h.note,
          crossDomain: getRegistrableDomain(h.host) !== baseReg,
        });
      }
    }

    // Prefer urlscan.io screenshot/metadata if available, else Microlink, else Worker HTML meta
    if (workerData.urlscan?.screenshotUrl) {
      preview = {
        source: 'urlscan',
        title: workerData.urlscan.pageTitle || workerData.htmlMeta?.title || microlinkPreview.title,
        description: workerData.htmlMeta?.description || microlinkPreview.description,
        publisher: workerData.urlscan.asnname || microlinkPreview.publisher,
        logoUrl: microlinkPreview.logoUrl,
        imageUrl: workerData.htmlMeta?.ogImage || microlinkPreview.imageUrl,
        screenshotUrl: workerData.urlscan.screenshotUrl,
        statusCode: workerData.finalStatus ?? microlinkPreview.statusCode,
        finalUrl: workerData.urlscan.effectiveUrl || workerData.finalUrl,
      };
    } else if (workerData.htmlMeta?.title && microlinkPreview.source === 'none') {
      preview = {
        source: 'worker-html',
        title: workerData.htmlMeta.title,
        description: workerData.htmlMeta.description,
        imageUrl: workerData.htmlMeta.ogImage,
        statusCode: workerData.finalStatus ?? undefined,
        finalUrl: workerData.finalUrl,
      };
    }

    const workerEffective = workerData.urlscan?.effectiveUrl || workerData.finalUrl;
    if (workerEffective) {
      try {
        finalUrlObj = new URL(workerEffective);
      } catch {
        // ignore
      }
    }

    if (workerData.openExternalBrowserFlag) {
      totalPenalty += 22;
      checks.push({
        id: 'open-external-browser',
        label: 'In-App Browser Escape Trick (openExternalBrowser=1)',
        status: 'warn',
        detail:
          'Redirect chain contains "openExternalBrowser=1", commonly used to break out of LINE/messaging app safety wrappers.',
      });
    }

    // VirusTotal 70+ Engine integration
    if (workerData.virustotal) {
      const vt = workerData.virustotal;
      if (vt.malicious > 0) {
        totalPenalty += vt.malicious >= 2 ? 85 : 55;
        checks.unshift({
          id: 'virustotal',
          label: `VirusTotal (${vt.malicious}/${vt.total} Malicious)`,
          status: 'fail',
          detail:
            vt.flaggedBy.length > 0
              ? `Flagged by: ${vt.flaggedBy.join(', ')}.`
              : `${vt.malicious} security vendors flagged this ${vt.scope} as malicious.`,
        });
      } else if (vt.suspicious > 0) {
        totalPenalty += 30;
        checks.unshift({
          id: 'virustotal',
          label: `VirusTotal (${vt.suspicious}/${vt.total} Suspicious)`,
          status: 'warn',
          detail:
            vt.flaggedBy.length > 0
              ? `Marked suspicious by: ${vt.flaggedBy.join(', ')}.`
              : `${vt.suspicious} security vendors marked this ${vt.scope} as suspicious.`,
        });
      } else {
        checks.unshift({
          id: 'virustotal',
          label: `VirusTotal (0/${vt.total} Clean)`,
          status: 'pass',
          detail: `No antivirus engines flagged this ${vt.scope} on VirusTotal (${vt.harmless} harmless, ${vt.undetected} undetected).`,
        });
      }
    }

    // URLhaus malware feed
    if (workerData.urlhaus?.listed) {
      totalPenalty += 85;
      checks.unshift({
        id: 'urlhaus',
        label: 'URLhaus Active Malware Host',
        status: 'fail',
        detail: `Host "${workerData.urlhaus.host}" is listed on abuse.ch URLhaus with ${workerData.urlhaus.urlCount} malware URL(s).`,
      });
    } else if (workerData.urlhaus) {
      checks.push({
        id: 'urlhaus',
        label: 'URLhaus Malware Feed',
        status: 'pass',
        detail: 'Not listed on abuse.ch URLhaus active malware distribution database.',
      });
    }

    // urlscan.io verdict
    if (workerData.urlscan?.verdict?.malicious) {
      totalPenalty += 85;
      checks.unshift({
        id: 'urlscan-verdict',
        label: 'urlscan.io Malicious Verdict',
        status: 'fail',
        detail: `urlscan.io classified this site as malicious (score: ${workerData.urlscan.verdict.score}).`,
      });
    }
  } else if (preview.finalUrl && preview.finalUrl !== url.href) {
    try {
      finalUrlObj = new URL(preview.finalUrl);
    } catch {
      // ignore
    }
  }

  // If final destination is on a different registrable domain, scan it too!
  const isCrossDomainFinal =
    getRegistrableDomain(finalUrlObj.hostname) !== getRegistrableDomain(url.hostname);

  if (finalUrlObj.href !== url.href) {
    if (!redirects.some((r) => r.url === finalUrlObj.href)) {
      redirects.push({
        step: redirects.length + 1,
        url: finalUrlObj.href,
        host: finalUrlObj.hostname.toLowerCase(),
        note: isCrossDomainFinal
          ? 'Cross-domain redirect destination'
          : 'Same-domain redirect destination',
        crossDomain: isCrossDomainFinal,
      });
    }

    if (isCrossDomainFinal) {
      checks.push({
        id: 'cross-redirect',
        label: 'Cross-Domain Redirect Detected',
        status: redirects.length >= 3 ? 'warn' : 'info',
        detail: `Redirects from "${url.hostname}" to "${finalUrlObj.hostname}" (${redirects.length} hops). Final destination scanned separately.`,
      });
      if (redirects.length >= 3) {
        totalPenalty += 15;
      }
      const finalHeuristic = runHeuristicChecks(finalUrlObj, 'Destination');
      checks.push(...finalHeuristic.checks);
      totalPenalty += finalHeuristic.penalty;
      finalIntel = await queryDomainIntel(finalUrlObj);
    }
  }

  // Evaluate Cloudflare Threat Intelligence (1.1.1.2) on both initial and final domains
  const blockedByCf =
    initialIntel.cloudflareSecurity === 'blocked' || finalIntel.cloudflareSecurity === 'blocked';

  if (blockedByCf) {
    totalPenalty += 85;
    checks.unshift({
      id: 'cf-threat',
      label: 'Cloudflare Threat Intelligence',
      status: 'fail',
      detail: `Flagged & blocked as Malware or Phishing by Cloudflare Security DNS (1.1.1.2). ${
        finalIntel.cloudflareComment || initialIntel.cloudflareComment || ''
      }`.trim(),
    });
  } else if (
    initialIntel.cloudflareSecurity === 'clean' ||
    finalIntel.cloudflareSecurity === 'clean'
  ) {
    checks.unshift({
      id: 'cf-threat',
      label: 'Cloudflare Threat Intelligence',
      status: 'pass',
      detail: 'Not listed on Cloudflare Security DNS (1.1.1.2) malware & phishing blocklists.',
    });
  } else {
    checks.push({
      id: 'cf-threat',
      label: 'Cloudflare Threat Intelligence',
      status: 'info',
      detail: 'Could not reach Cloudflare Security DNS oracle from this network.',
    });
  }

  // DNS resolution check
  const activeIntel = finalIntel;
  if (activeIntel.dnsResolved === false) {
    totalPenalty += 25;
    checks.push({
      id: 'dns-nxdomain',
      label: 'DNS Resolution',
      status: 'warn',
      detail: `Domain "${activeIntel.hostname}" did not resolve (NXDOMAIN) — site may be offline or fake.`,
    });
  } else if (activeIntel.dnsResolved === true) {
    checks.push({
      id: 'dns-ok',
      label: 'DNS Resolution',
      status: 'pass',
      detail:
        activeIntel.ips.length > 0
          ? `Resolves to ${activeIntel.ips.join(', ')}.`
          : 'Domain has valid DNS records.',
    });
  }

  // Domain age check via RDAP
  if (typeof activeIntel.domainAgeDays === 'number') {
    const days = activeIntel.domainAgeDays;
    if (days < 30) {
      totalPenalty += 30;
      checks.push({
        id: 'domain-age',
        label: 'Newly Registered Domain',
        status: 'fail',
        detail: `Registered only ${days} day${days === 1 ? '' : 's'} ago — newly created domains are heavily used in phishing.`,
      });
    } else if (days < 90) {
      totalPenalty += 12;
      checks.push({
        id: 'domain-age',
        label: 'Young Domain Age',
        status: 'warn',
        detail: `Domain is ${days} days old. Exercise caution before entering personal information.`,
      });
    } else {
      const years = (days / 365).toFixed(1);
      checks.push({
        id: 'domain-age',
        label: 'Established Domain Age',
        status: 'pass',
        detail: `Registered ${years} years ago (${days.toLocaleString()} days).`,
      });
    }
  }

  // Evaluate Preview for Bot Cloaking / Access Denied / Hidden Destination
  let cloakingDetected = false;
  const activeHost = finalUrlObj.hostname.toLowerCase();
  const activeTld = activeHost.split('.').pop() || '';
  const activeIsHighRiskTld = HIGH_RISK_TLDS.has(activeTld) && !isIpAddress(activeHost);
  const pathSlug = finalUrlObj.pathname.replace(/^\/+|\/+$/g, '');

  const previewTitle = (preview.title || '').trim();
  const previewDesc = (preview.description || '').trim();
  const blockedTitlePattern =
    /access denied|403 forbidden|forbidden|blocked|attention required|just a moment|verify you are human|bot detected|error 1020|unauthorized/i;

  const isHttpBlocked =
    typeof preview.statusCode === 'number' && [401, 403, 406, 451].includes(preview.statusCode);
  const isTextBlocked = blockedTitlePattern.test(previewTitle) || blockedTitlePattern.test(previewDesc);
  const isBareSlugEmptyPage =
    preview.source === 'microlink' &&
    !previewDesc &&
    !preview.publisher &&
    !preview.logoUrl &&
    (!previewTitle ||
      previewTitle === pathSlug ||
      previewTitle.toLowerCase() === activeHost);

  if (isHttpBlocked || isTextBlocked || (isBareSlugEmptyPage && (activeIsHighRiskTld || pathSlug.length > 0))) {
    cloakingDetected = true;
    const isSevereCloak =
      activeIsHighRiskTld ||
      checks.some((c) => c.id.includes('unverified-redirector') || c.id.includes('shortener'));
    totalPenalty += isSevereCloak ? 30 : 18;
    checks.unshift({
      id: 'preview-cloaking',
      label: 'Cloaked or Blocked Preview (Access Denied)',
      status: isSevereCloak ? 'fail' : 'warn',
      detail: isHttpBlocked || isTextBlocked
        ? `Page blocked remote inspection (${preview.statusCode ? `HTTP ${preview.statusCode}` : 'Access Denied'}). Malicious redirectors often cloak or block scanners while redirecting normal browsers.`
        : 'Page returned empty metadata / bare slug to the preview scanner — a common sign of anti-bot cloaking or hidden meta-refresh redirects.',
    });
  }

  const score = Math.max(0, Math.min(100, 100 - totalPenalty));
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;

  let verdict: VerdictLevel = 'safe';
  let headline = 'This link looks safe';
  let summary =
    'No malware/phishing blocklist hits, cloaking tricks, or structural red flags were found. Still verify the destination domain before signing in.';

  if (blockedByCf || score < 50 || failCount >= 2) {
    verdict = 'dangerous';
    headline = 'High Risk — Do Not Visit';
    summary = blockedByCf
      ? 'This domain is actively blocked by Cloudflare Security Threat Intelligence as malware or phishing.'
      : cloakingDetected
      ? 'This link combines high-risk redirector/domain signals with anti-bot cloaking (blocking preview scanners). Do not open it — verify via NordVPN or VirusTotal first.'
      : 'Multiple high-risk phishing, malware redirector, or spoofing indicators were detected. Avoid opening this link or entering credentials.';
  } else if (failCount >= 1 || warnCount >= 1 || score < 85) {
    verdict = 'caution';
    headline = 'Suspicious — Proceed with Caution';
    summary = cloakingDetected
      ? 'The destination blocked or cloaked the remote preview scanner, so the true final page could not be verified safely. Cross-check with NordVPN or VirusTotal before visiting.'
      : 'One or more warning signals were detected (such as a high-abuse TLD, unencrypted HTTP, redirect masking, or young domain age). Inspect carefully before opening.';
  }

  return {
    inputUrl: rawInput,
    normalizedUrl: url.href,
    finalUrl: finalUrlObj.href,
    verdict,
    score,
    headline,
    summary,
    checks,
    redirects,
    preview,
    initialIntel,
    finalIntel,
    cloakingDetected,
    workerUsed: Boolean(workerData),
    virustotal: workerData?.virustotal ?? null,
    urlhaus: workerData?.urlhaus ?? null,
    urlscan: workerData?.urlscan ?? null,
    scannedAt: nowIso,
  };
}

export async function decodeQrFromImageFile(file: File): Promise<QrDecodeResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load image file.'));
      el.src = objectUrl;
    });

    const attempts = [1, 0.75, 0.5, 1.5];
    let decodedData: string | null = null;

    for (const scale of attempts) {
      const maxDim = 1600;
      const baseScale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const finalScale = baseScale * scale;
      const w = Math.max(64, Math.round(img.width * finalScale));
      const h = Math.max(64, Math.round(img.height * finalScale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const result = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (result?.data) {
        decodedData = result.data.trim();
        break;
      }
    }

    if (!decodedData) {
      throw new Error('No QR code detected in this image. Try a clearer or cropped QR image.');
    }

    const urlMatch = decodedData.match(/https?:\/\/[^\s"'<>]+/i);
    let extractedUrl: string | null = urlMatch ? urlMatch[0] : null;
    let payloadType: QrDecodeResult['payloadType'] = 'text';

    if (extractedUrl) {
      payloadType = 'url';
    } else if (/^WIFI:/i.test(decodedData)) {
      payloadType = 'wifi';
    } else if (/^BEGIN:VCARD/i.test(decodedData)) {
      payloadType = 'vcard';
    } else if (/^mailto:/i.test(decodedData)) {
      payloadType = 'email';
    } else if (/^tel:/i.test(decodedData)) {
      payloadType = 'phone';
    } else if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(decodedData)) {
      extractedUrl = `https://${decodedData}`;
      payloadType = 'url';
    }

    return {
      rawText: decodedData,
      extractedUrl,
      payloadType,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
