import { nanoid } from 'nanoid';

/* ============================================================================
 * 1. CRON BUILDER ENGINE (Vixie Cron 5-field semantics)
 * ========================================================================== */

export type FieldKind = 'minute' | 'hour' | 'dom' | 'month' | 'dow';

export interface FieldRule {
  kind: FieldKind;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
  rangeMax: number;
  names?: Record<string, number>;
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const DOW_NAMES: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export const MONTH_LONG = [
  '',
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const DOW_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const FIELD_RULES: FieldRule[] = [
  { kind: 'minute', label: 'Minute', shortLabel: 'MIN', min: 0, max: 59, rangeMax: 59 },
  { kind: 'hour', label: 'Hour', shortLabel: 'HOUR', min: 0, max: 23, rangeMax: 23 },
  { kind: 'dom', label: 'Day of Month', shortLabel: 'DOM', min: 1, max: 31, rangeMax: 31 },
  { kind: 'month', label: 'Month', shortLabel: 'MON', min: 1, max: 12, rangeMax: 12, names: MONTH_NAMES },
  { kind: 'dow', label: 'Day of Week', shortLabel: 'DOW', min: 0, max: 7, rangeMax: 6, names: DOW_NAMES },
];

export interface CronPreset {
  label: string;
  expr: string;
  hint: string;
}

export const CRON_PRESETS: CronPreset[] = [
  { label: 'Every Minute', expr: '* * * * *', hint: 'Runs every 60 seconds' },
  { label: 'Every 5 Min', expr: '*/5 * * * *', hint: 'At :00, :05, :10, ...' },
  { label: 'Every 15 Min', expr: '*/15 * * * *', hint: 'Quarter-hour intervals' },
  { label: 'Hourly', expr: '0 * * * *', hint: 'Top of every hour' },
  { label: 'Daily Midnight', expr: '0 0 * * *', hint: '00:00 every day' },
  { label: 'Weekdays 09:00', expr: '0 9 * * 1-5', hint: 'Mon-Fri at 09:00' },
  { label: 'Weekly Sun', expr: '0 0 * * 0', hint: 'Sundays at 00:00' },
  { label: 'Monthly 1st', expr: '0 0 1 * *', hint: '1st of every month' },
];

export interface ParseIssue {
  text:
    | 'Empty item'
    | 'Bad syntax'
    | 'Out of range'
    | 'Unknown name'
    | 'Wrong field'
    | 'Bad step'
    | 'Reversed range';
  data?: string;
}

export type FieldShape =
  | { kind: 'star' }
  | { kind: 'step'; step: number }
  | { kind: 'single'; value: number }
  | { kind: 'range'; lo: number; hi: number; step: number }
  | { kind: 'set' };

export type FieldParse =
  | {
      ok: true;
      source: string;
      values: number[];
      any: boolean;
      shape: FieldShape;
      canon: string;
    }
  | { ok: false; source: string; error: ParseIssue };

const DIGITS = /^\d+$/;
const LETTERS = /^[a-z]+$/i;

type Atom = { value: number } | { error: ParseIssue };

function parseCronAtom(token: string, rule: FieldRule): Atom {
  if (DIGITS.test(token)) {
    const n = parseInt(token, 10);
    if (n < rule.min || n > rule.max) {
      return { error: { text: 'Out of range', data: `${token} (${rule.min}-${rule.max})` } };
    }
    return { value: n };
  }
  if (LETTERS.test(token)) {
    const lower = token.toLowerCase();
    const hit = lower.length === 3 ? rule.names?.[lower] : undefined;
    if (hit !== undefined) return { value: hit };
    const other =
      rule.kind === 'month' ? DOW_NAMES : rule.kind === 'dow' ? MONTH_NAMES : undefined;
    if (lower.length === 3 && other?.[lower] !== undefined) {
      return { error: { text: 'Wrong field', data: token.toUpperCase() } };
    }
    return { error: { text: 'Unknown name', data: token.toUpperCase() } };
  }
  return { error: { text: 'Bad syntax', data: token } };
}

function normCronValue(rule: FieldRule, n: number): number {
  return rule.kind === 'dow' && n === 7 ? 0 : n;
}

export function parseField(source: string, rule: FieldRule): FieldParse {
  const items = source.split(',');
  const values = new Set<number>();
  const parts: string[] = [];
  const singles: number[] = [];
  let singleShape: FieldShape | null = null;
  let mixed = false;

  for (const item of items) {
    if (item === '') {
      return { ok: false, source, error: { text: 'Empty item', data: source } };
    }
    const slash = item.split('/');
    if (slash.length > 2 || slash[0] === '') {
      return { ok: false, source, error: { text: 'Bad syntax', data: item } };
    }
    const base = slash[0]!;
    const stepToken = slash[1];
    let step = 1;
    if (stepToken !== undefined) {
      if (!DIGITS.test(stepToken) || parseInt(stepToken, 10) === 0) {
        return { ok: false, source, error: { text: 'Bad step', data: stepToken } };
      }
      step = parseInt(stepToken, 10);
    }

    let lo: number;
    let hi: number;
    let star = false;
    let explicitRange = false;

    if (base === '*') {
      star = true;
      lo = rule.min;
      hi = rule.rangeMax;
    } else if (base.includes('-')) {
      const seg = base.split('-');
      if (seg.length !== 2 || seg[0] === '' || seg[1] === '') {
        return { ok: false, source, error: { text: 'Bad syntax', data: item } };
      }
      const a = parseCronAtom(seg[0]!, rule);
      if ('error' in a) return { ok: false, source, error: a.error };
      const b = parseCronAtom(seg[1]!, rule);
      if ('error' in b) return { ok: false, source, error: b.error };
      if (a.value > b.value) {
        return { ok: false, source, error: { text: 'Reversed range', data: base.toUpperCase() } };
      }
      lo = a.value;
      hi = b.value;
      explicitRange = true;
    } else {
      const a = parseCronAtom(base, rule);
      if ('error' in a) return { ok: false, source, error: a.error };
      lo = a.value;
      hi = step > 1 ? rule.rangeMax : a.value;
    }

    for (let v = lo; v <= hi; v += step) {
      values.add(normCronValue(rule, v));
    }

    if (star) {
      parts.push(step > 1 ? `*/${step}` : '*');
    } else if (explicitRange) {
      parts.push(step > 1 ? `${lo}-${hi}/${step}` : `${lo}-${hi}`);
    } else if (step > 1) {
      parts.push(`${lo}-${rule.rangeMax}/${step}`);
    } else {
      const v = normCronValue(rule, lo);
      if (!singles.includes(v)) {
        singles.push(v);
        parts.push(String(v));
      }
    }

    if (items.length === 1) {
      if (star && step === 1) singleShape = { kind: 'star' };
      else if (star) singleShape = { kind: 'step', step };
      else if (explicitRange) singleShape = { kind: 'range', lo, hi, step };
      else if (step > 1) singleShape = { kind: 'range', lo, hi: rule.rangeMax, step };
      else singleShape = { kind: 'single', value: normCronValue(rule, lo) };
    } else {
      mixed = true;
    }
  }

  return {
    ok: true,
    source,
    values: [...values].sort((a, b) => a - b),
    any: source === '*',
    shape: mixed ? { kind: 'set' } : singleShape!,
    canon: parts.join(','),
  };
}

export type CronParse =
  | { ok: true; fields: FieldParse[]; fieldCount: 5; expression: string }
  | { ok: false; fields: FieldParse[]; fieldCount: number };

export function parseCron(input: string): CronParse {
  const parts = input.trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 5) {
    return { ok: false, fields: [], fieldCount: parts.length };
  }
  const fields = parts.map((p, i) => parseField(p, FIELD_RULES[i]!));
  if (fields.some((f) => !f.ok)) {
    return { ok: false, fields, fieldCount: 5 };
  }
  return {
    ok: true,
    fields,
    fieldCount: 5,
    expression: fields.map((f) => (f.ok ? f.canon : f.source)).join(' '),
  };
}

function joinList(parts: string[]): string {
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function joinValues(values: number[], name?: (n: number) => string): string {
  const label = name ?? String;
  if (values.length >= 2) {
    let contiguous = true;
    for (let i = 1; i < values.length; i++) {
      if (values[i]! !== values[i - 1]! + 1) {
        contiguous = false;
        break;
      }
    }
    if (contiguous) {
      return `${label(values[0]!)}-${label(values[values.length - 1]!)}`;
    }
  }
  return joinList(values.map((v) => label(v)));
}

function hourClause(field: FieldParse): string {
  if (!field.ok || field.any) return '';
  const s = field.shape;
  if (s.kind === 'single') return `during hour ${String(s.value).padStart(2, '0')}`;
  if (s.kind === 'step') return `every ${s.step} hours`;
  if (s.kind === 'range' && s.step > 1) return `every ${s.step} hours from ${s.lo} to ${s.hi}`;
  if (s.kind === 'range') return `during hours ${s.lo}-${s.hi}`;
  return `during hours ${joinValues(field.values)}`;
}

function timeClause(minute: FieldParse, hour: FieldParse): string {
  if (!minute.ok) return '';
  const hourOk = hour.ok && !hour.any;
  const hc = hourClause(hour);
  const m = minute.shape;

  if (m.kind === 'star') {
    return hourOk ? `Every minute ${hc}` : 'Every minute';
  }
  if (m.kind === 'step') {
    if (m.step === 1) return hourOk ? `Every minute ${hc}` : 'Every minute';
    return hourOk ? `Every ${m.step} minutes ${hc}` : `Every ${m.step} minutes`;
  }
  if (m.kind === 'single') {
    if (hour.ok && hour.shape.kind === 'single') {
      return `At ${String(hour.shape.value).padStart(2, '0')}:${String(m.value).padStart(2, '0')}`;
    }
    return hourOk
      ? `At minute ${String(m.value).padStart(2, '0')} ${hc}`
      : `At minute ${String(m.value).padStart(2, '0')} past every hour`;
  }
  if (m.kind === 'range') {
    const base =
      m.step > 1
        ? `Every ${m.step} minutes from ${m.lo} to ${m.hi}`
        : `Minutes ${m.lo}-${m.hi}`;
    return hourOk ? `${base} ${hc}` : `${base} past every hour`;
  }
  const base = `Minutes ${joinValues(minute.values)}`;
  return hourOk ? `${base} ${hc}` : `${base} past every hour`;
}

export function describeCron(fields: FieldParse[]): string {
  const [minute, hour, dom, month, dow] = fields as [
    FieldParse,
    FieldParse,
    FieldParse,
    FieldParse,
    FieldParse,
  ];
  const parts: string[] = [timeClause(minute, hour)];

  const domText =
    dom.ok && !dom.any
      ? `on ${dom.values.length === 1 ? 'day' : 'days'} ${joinValues(dom.values)} of the month`
      : '';

  let dowText = '';
  if (dow.ok && !dow.any) {
    const v = dow.values;
    if (v.length === 5 && v.every((d, i) => d === i + 1)) dowText = 'on weekdays';
    else if (v.length === 2 && v[0] === 0 && v[1] === 6) dowText = 'on weekends';
    else if (v.length === 1) dowText = `on ${DOW_LONG[v[0]!]!}`;
    else dowText = `on ${joinList(v.map((d) => DOW_LONG[d]!))}`;
  }

  if (domText && dowText) {
    parts.push(`${domText} or ${dowText.slice(3)}`);
  } else if (domText || dowText) {
    parts.push(domText || dowText);
  }

  if (month.ok && !month.any) {
    parts.push(`in ${joinValues(month.values, (m) => MONTH_LONG[m]!)}`);
  }

  return parts.join(' ');
}

const MAX_SCAN_DAYS = 366 * 5;

export function nextRuns(
  parse: { ok: true; fields: FieldParse[] },
  count: number,
  from: Date = new Date()
): Date[] {
  const [minute, hour, dom, month, dow] = parse.fields as [
    Extract<FieldParse, { ok: true }>,
    Extract<FieldParse, { ok: true }>,
    Extract<FieldParse, { ok: true }>,
    Extract<FieldParse, { ok: true }>,
    Extract<FieldParse, { ok: true }>,
  ];
  const minutes = minute.values;
  const hours = hour.values;
  const domSet = new Set(dom.values);
  const monthSet = new Set(month.values);
  const dowSet = new Set(dow.values);
  const domAny = dom.any;
  const dowAny = dow.any;

  const out: Date[] = [];
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let d = 0; d < MAX_SCAN_DAYS && out.length < count; d++) {
    if (!monthSet.has(day.getMonth() + 1)) {
      day.setMonth(day.getMonth() + 1, 1);
      continue;
    }
    const domHit = domAny || domSet.has(day.getDate());
    const dowHit = dowAny || dowSet.has(day.getDay());
    const runsToday =
      domAny && dowAny ? true : domAny ? dowHit : dowAny ? domHit : domHit || dowHit;

    if (!runsToday) {
      day.setDate(day.getDate() + 1);
      continue;
    }
    for (const h of hours) {
      for (const m of minutes) {
        const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
        if (t.getTime() > from.getTime()) {
          out.push(t);
          if (out.length === count) return out;
        }
      }
    }
    day.setDate(day.getDate() + 1);
  }
  return out;
}

/* ============================================================================
 * 2. HTTP STATUS CODES REFERENCE ENGINE
 * ========================================================================== */

export type StatusClass = 1 | 2 | 3 | 4 | 5;
export type RegistryStatus = 'standard' | 'deprecated' | 'unused';

export interface HttpStatus {
  code: number;
  phrase: string;
  class: StatusClass;
  ref: string;
  url: string;
  cacheable: boolean;
  registered: RegistryStatus;
  meaning: string;
  causes: string[];
}

export interface StatusClassInfo {
  class: StatusClass;
  name: string;
  range: string;
}

export const STATUS_CLASSES: StatusClassInfo[] = [
  { class: 1, name: 'Informational', range: '1xx' },
  { class: 2, name: 'Successful', range: '2xx' },
  { class: 3, name: 'Redirection', range: '3xx' },
  { class: 4, name: 'Client Error', range: '4xx' },
  { class: 5, name: 'Server Error', range: '5xx' },
];

export const DEFAULT_CACHEABLE: readonly number[] = [
  200, 203, 204, 206, 300, 301, 308, 404, 405, 410, 414, 501,
];

const rfc = (n: number, section: string) =>
  `https://www.rfc-editor.org/rfc/rfc${n}.html#section-${section}`;

type StatusSeed = [
  code: number,
  phrase: string,
  cls: StatusClass,
  rfcNumber: number,
  section: string,
  meaning: string,
  causes: string[],
  registered?: RegistryStatus,
];

const HTTP_SEEDS: StatusSeed[] = [
  [100, 'Continue', 1, 9110, '15.2.1', 'Server received the request headers and client should proceed to send the request body.', ['Large file upload with Expect: 100-continue header', 'Streaming POST/PUT payload preflight']],
  [101, 'Switching Protocols', 1, 9110, '15.2.2', 'Server agrees to switch application protocols as requested in the Upgrade header.', ['WebSocket handshake upgrade', 'HTTP/2 cleartext (h2c) upgrade']],
  [102, 'Processing', 1, 2518, '10.1', 'Server accepted the full request and is still processing it (prevents client timeout).', ['Long-running WebDAV batch operations', 'Legacy multi-resource server tasks'], 'deprecated'],
  [103, 'Early Hints', 1, 8297, '2', 'Allows the browser to start preloading resources while the server prepares the final response.', ['Preload CSS/JS/fonts via Link headers before SSR finishes', 'CDN edge early hint injection']],

  [200, 'OK', 2, 9110, '15.3.1', 'The request succeeded; response body contains the requested representation or action result.', ['Standard GET resource fetch', 'Successful POST/PUT/PATCH returning JSON']],
  [201, 'Created', 2, 9110, '15.3.2', 'Request succeeded and resulted in one or more new resources being created.', ['POST creating a database record', 'PUT creating a resource at a new URI (with Location header)']],
  [202, 'Accepted', 2, 9110, '15.3.3', 'Request accepted for asynchronous processing, but completion has not occurred yet.', ['Background job queued (transcoding, report export)', 'Webhook ingestion acknowledged immediately']],
  [203, 'Non-Authoritative Information', 2, 9110, '15.3.4', 'Returned metadata was transformed by a proxy rather than coming directly from the origin.', ['Transforming proxy modifying headers or payload', 'Cached CDN response with altered headers']],
  [204, 'No Content', 2, 9110, '15.3.5', 'Request succeeded with no body to return; client stays on current view.', ['Successful DELETE endpoint', 'Save/PUT update without returning updated entity']],
  [205, 'Reset Content', 2, 9110, '15.3.6', 'Request succeeded and client should reset the document/form view that sent it.', ['Form submission clearing input fields', 'Survey/entry reset workflow']],
  [206, 'Partial Content', 2, 9110, '15.3.7', 'Response delivers only a byte range of the resource as requested via Range header.', ['Video/audio seeking and streaming', 'Resumable parallel file downloads']],
  [207, 'Multi-Status', 2, 4918, '11.1', 'Conveys individual status codes for multiple sub-operations in a single response body.', ['WebDAV PROPFIND or batch operations', 'Bulk API endpoints with partial success']],
  [208, 'Already Reported', 2, 5842, '7.1', 'Members of a DAV binding were already enumerated in an earlier part of the response.', ['Preventing infinite loops in WebDAV PROPFIND depth infinity', 'Cyclic filesystem symlink bindings']],
  [226, 'IM Used', 2, 3229, '10.4.1', 'Server fulfilled a GET request using delta/instance-manipulation encoding.', ['HTTP delta encoding (A-IM header)', 'Bandwidth-saving diff responses']],

  [300, 'Multiple Choices', 3, 9110, '15.4.1', 'Request has more than one possible response representation and client or user should pick one.', ['Content negotiation ambiguity', 'Multiple media formats or language variants']],
  [301, 'Moved Permanently', 3, 9110, '15.4.2', 'Resource permanently moved to Location URL; browsers and search engines update links.', ['HTTP to HTTPS canonical redirect', 'Domain migration or permanent slug change']],
  [302, 'Found', 3, 9110, '15.4.3', 'Resource temporarily resides at a different URI; clients keep requesting original URL.', ['OAuth/login callback redirects', 'Temporary maintenance or A/B routing']],
  [303, 'See Other', 3, 9110, '15.4.4', 'Redirects client to retrieve a resource using GET, typically after a POST.', ['Post/Redirect/Get pattern preventing duplicate form submits', 'Async job status page redirect']],
  [304, 'Not Modified', 3, 9110, '15.4.5', 'Cached version is still fresh based on ETag or If-Modified-Since; no body sent.', ['Browser cache revalidation hit', 'CDN conditional GET optimization']],
  [305, 'Use Proxy', 3, 9110, '15.4.6', 'Deprecated redirect instructing client to access resource via specified proxy.', ['Legacy corporate proxy setups (ignored by modern browsers due to security)', 'Obsolete HTTP/1.1 draft flows'], 'deprecated'],
  [306, '(Unused)', 3, 9110, '15.4.7', 'Reserved code from early HTTP/1.1 drafts; no longer used.', ['Legacy Switch Proxy draft'], 'unused'],
  [307, 'Temporary Redirect', 3, 9110, '15.4.8', 'Resource temporarily at another URI; HTTP method and body MUST NOT change.', ['Redirecting POST/PUT API calls without converting to GET', 'Temporary region failover']],
  [308, 'Permanent Redirect', 3, 9110, '15.4.9', 'Resource permanently at another URI; HTTP method and body MUST NOT change.', ['Permanent API endpoint move preserving POST/DELETE', 'Trailing-slash normalization for APIs']],

  [400, 'Bad Request', 4, 9110, '15.5.1', 'Server cannot process the request due to malformed syntax, invalid JSON, or bad parameters.', ['Malformed JSON body or missing required field', 'Invalid query parameter type or header syntax']],
  [401, 'Unauthorized', 4, 9110, '15.5.2', 'Authentication is required and has failed or has not yet been provided.', ['Missing, expired, or invalid Bearer JWT / API key', 'Incorrect Basic Auth credentials']],
  [402, 'Payment Required', 4, 9110, '15.5.3', 'Reserved for future use; commonly returned when billing, quota, or subscription is unpaid.', ['Exceeded API plan quota or unpaid invoice', 'Paywall or metered billing block']],
  [403, 'Forbidden', 4, 9110, '15.5.4', 'Client identity is known, but lacks permission to access the requested resource.', ['RBAC role insufficient for admin endpoint', 'WAF / IP allowlist / CORS or CSRF rejection']],
  [404, 'Not Found', 4, 9110, '15.5.5', 'Origin server did not find a current representation for the target resource.', ['Wrong URL path or deleted database record', 'Missing static asset or unmounted route']],
  [405, 'Method Not Allowed', 4, 9110, '15.5.6', 'Target resource does not support the HTTP method used (check Allow header).', ['Sending GET to a POST-only endpoint', 'Sending DELETE/PUT where only GET is defined']],
  [406, 'Not Acceptable', 4, 9110, '15.5.7', 'Server cannot produce a response matching the client Accept / Accept-Language headers.', ['Client requests application/xml from a JSON-only API', 'Unsupported Accept-Encoding']],
  [407, 'Proxy Authentication Required', 4, 9110, '15.5.8', 'Client must authenticate itself with the intermediary proxy before forwarding.', ['Corporate forward proxy requiring credentials', 'Missing Proxy-Authorization header']],
  [408, 'Request Timeout', 4, 9110, '15.5.9', 'Server closed an idle connection or timed out waiting for the client to finish sending.', ['Slow or stalled client upload', 'Keep-alive socket idle timeout']],
  [409, 'Conflict', 4, 9110, '15.5.10', 'Request conflicts with the current state of the target resource.', ['Duplicate email/unique constraint violation on signup', 'Optimistic locking ETag/version mismatch']],
  [410, 'Gone', 4, 9110, '15.5.11', 'Resource is permanently removed and will not return; stronger signal than 404.', ['Retired API v1 endpoint or purged user content', 'Expired one-time share link']],
  [411, 'Length Required', 4, 9110, '15.5.12', 'Server requires a valid Content-Length header on the request.', ['POST/PUT without Content-Length when chunked encoding is disabled', 'Strict reverse proxy rule']],
  [412, 'Precondition Failed', 4, 9110, '15.5.13', 'One or more conditional request headers (If-Match, If-Unmodified-Since) evaluated false.', ['Concurrent edit detected via If-Match ETag', 'Conditional PUT rejected to prevent overwrite']],
  [413, 'Content Too Large', 4, 9110, '15.5.14', 'Request payload exceeds the maximum size the server is willing to accept.', ['File upload exceeding nginx client_max_body_size', 'Oversized JSON batch payload']],
  [414, 'URI Too Long', 4, 9110, '15.5.15', 'Request target URI is longer than the server is willing to interpret.', ['Huge query string with thousands of IDs (use POST instead)', 'Infinite redirect loop appending query params']],
  [415, 'Unsupported Media Type', 4, 9110, '15.5.16', 'Server refuses payload because Content-Type or Content-Encoding is unsupported.', ['Sending text/plain instead of application/json', 'Uploading disallowed file MIME type']],
  [416, 'Range Not Satisfiable', 4, 9110, '15.5.17', 'Requested byte Range lies outside the current bounds of the resource.', ['Resuming download past actual file size', 'Malformed Range header bytes=999999-']],
  [417, 'Expectation Failed', 4, 9110, '15.5.18', 'Server or proxy could not meet the expectation given in the Expect request header.', ['Unrecognized Expect header value', 'Proxy refusing Expect: 100-continue']],
  [418, "I'm a Teapot", 4, 9110, '15.5.19', 'April Fools joke from RFC 2324 (HTCPCP); reserved and unused in standard HTTP.', ['Easter egg healthcheck or bot trap', 'Mock error testing'], 'unused'],
  [421, 'Misdirected Request', 4, 9110, '15.5.20', 'Request was directed at a server unable to produce a response for that scheme/authority.', ['HTTP/2 connection coalescing across mismatched TLS certs', 'Host header mismatch on shared IP']],
  [422, 'Unprocessable Content', 4, 9110, '15.5.21', 'Syntax and Content-Type are valid, but semantic validation of fields failed.', ['Schema/Zod/Pydantic validation errors (invalid email, negative qty)', 'Business rule violation on valid JSON']],
  [423, 'Locked', 4, 4918, '11.3', 'Target resource is currently locked and cannot be modified.', ['WebDAV exclusive file lock held by another user', 'Concurrent lock on workflow resource']],
  [424, 'Failed Dependency', 4, 4918, '11.4', 'Request failed because a prior depended-upon action failed.', ['WebDAV PROPPATCH atomic rollback', 'Chained batch operation failure']],
  [425, 'Too Early', 4, 8470, '5.2', 'Server refuses to process a request that might be replayed via TLS 1.3 early data (0-RTT).', ['Non-idempotent POST sent in TLS 0-RTT early data', 'Replay protection guard']],
  [426, 'Upgrade Required', 4, 9110, '15.5.22', 'Server refuses current protocol and requires switching via Upgrade header.', ['Plain HTTP request where WebSocket or TLS is required', 'Deprecated protocol version']],
  [428, 'Precondition Required', 4, 6585, '3', 'Origin server requires the request to be conditional (e.g. If-Match) to prevent lost updates.', ['API enforcing optimistic concurrency control', 'Missing If-Match header on PATCH/PUT']],
  [429, 'Too Many Requests', 4, 6585, '4', 'Client sent too many requests in a given window (rate limiting); check Retry-After.', ['API rate limit / burst quota exceeded', 'Brute-force login throttling']],
  [431, 'Request Header Fields Too Large', 4, 6585, '5', 'Single header or total headers exceed server buffer limit.', ['Bloated cookies or huge JWTs in Authorization header', 'Oversized custom tracking headers']],
  [451, 'Unavailable For Legal Reasons', 4, 7725, '3', 'Resource blocked due to legal demand, DMCA takedown, or regional compliance.', ['GDPR/geo-compliance block', 'Court order or copyright takedown']],

  [500, 'Internal Server Error', 5, 9110, '15.6.1', 'Server encountered an unexpected condition preventing it from fulfilling the request.', ['Unhandled exception or null reference in backend code', 'Database query crash or missing env variable']],
  [501, 'Not Implemented', 5, 9110, '15.6.2', 'Server does not support the functionality required to fulfill the request.', ['Unimplemented HTTP method or stubbed endpoint', 'Unsupported Transfer-Encoding']],
  [502, 'Bad Gateway', 5, 9110, '15.6.3', 'Proxy or gateway received an invalid or dropped response from the upstream server.', ['Upstream app server crashed or restarting', 'DNS / socket reset between Nginx/Cloudflare and origin']],
  [503, 'Service Unavailable', 5, 9110, '15.6.4', 'Server is temporarily overloaded or down for maintenance; check Retry-After.', ['Planned deployment / maintenance window', 'Thread pool or DB connection pool exhausted']],
  [504, 'Gateway Timeout', 5, 9110, '15.6.5', 'Proxy or gateway did not receive a timely response from the upstream server.', ['Slow SQL query or external API hanging past proxy timeout', 'Deadlocked worker process']],
  [505, 'HTTP Version Not Supported', 5, 9110, '15.6.6', 'Server does not support the HTTP protocol version used in the request.', ['Malformed HTTP/0.9 or unsupported experimental version', 'Strict proxy rejecting HTTP/1.0']],
  [506, 'Variant Also Negotiates', 5, 2295, '8.1', 'Server has an internal configuration error where chosen variant loops back to content negotiation.', ['Misconfigured Apache/server transparent content negotiation', 'Circular type-map file']],
  [507, 'Insufficient Storage', 5, 4918, '11.5', 'Server is unable to store the representation needed to complete the request.', ['Disk or quota full on server / WebDAV volume', 'Out-of-space temporary upload directory']],
  [508, 'Loop Detected', 5, 5842, '7.2', 'Server terminated an operation because it encountered an infinite loop.', ['Cyclic WebDAV Depth: infinity binding', 'Recursive proxy/include loop']],
  [510, 'Not Extended', 5, 2774, '7', 'Further extensions to the request are required for the server to fulfill it.', ['Missing mandatory HTTP extension framework declaration', 'Legacy RFC 2774 extension mismatch'], 'deprecated'],
  [511, 'Network Authentication Required', 5, 6585, '6', 'Client needs to authenticate to gain network access (typically captive portals).', ['Hotel/airport Wi-Fi captive portal intercepting traffic', 'Corporate network login gateway']],
];

export const HTTP_STATUSES: HttpStatus[] = HTTP_SEEDS.map(
  ([code, phrase, cls, rfcNumber, section, meaning, causes, registered]) => ({
    code,
    phrase,
    class: cls,
    ref: `RFC ${rfcNumber} s.${section}`,
    url: rfc(rfcNumber, section),
    cacheable: DEFAULT_CACHEABLE.includes(code),
    registered: registered ?? 'standard',
    meaning,
    causes,
  })
);

export const TOTAL_STATUSES = HTTP_STATUSES.length;

export interface StatusClassGroup {
  class: StatusClass;
  name: string;
  range: string;
  items: HttpStatus[];
}

export function filterStatuses(
  search: string,
  activeClass: StatusClass | null
): StatusClassGroup[] {
  let statuses = activeClass
    ? HTTP_STATUSES.filter((s) => s.class === activeClass)
    : HTTP_STATUSES;

  const q = search.trim().toLowerCase();
  if (q) {
    statuses = statuses.filter(
      (s) =>
        String(s.code).includes(q) ||
        s.phrase.toLowerCase().includes(q) ||
        s.meaning.toLowerCase().includes(q) ||
        s.ref.toLowerCase().includes(q) ||
        s.causes.some((c) => c.toLowerCase().includes(q))
    );
  }

  const byClass = new Map<StatusClass, HttpStatus[]>();
  for (const s of statuses) {
    const bucket = byClass.get(s.class) ?? [];
    bucket.push(s);
    byClass.set(s.class, bucket);
  }

  return STATUS_CLASSES.filter((info) => byClass.has(info.class)).map((info) => ({
    class: info.class,
    name: info.name,
    range: info.range,
    items: byClass.get(info.class) ?? [],
  }));
}

/* ============================================================================
 * 3. JSON FORMATTER, VALIDATOR & TREE ENGINE
 * ========================================================================== */

export const INDENT_OPTIONS = [
  { id: '2', label: '2 Spaces' },
  { id: '4', label: '4 Spaces' },
  { id: 'tab', label: 'Tabs' },
  { id: 'minify', label: 'Minify' },
] as const;

export type IndentId = (typeof INDENT_OPTIONS)[number]['id'];

export interface JsonErrorInfo {
  message: string;
  line: number;
  column: number;
  position: number;
  lineText: string;
  caretOffset: number;
}

export type JsonParseResult =
  | { ok: true; value: unknown }
  | { ok: false; error: JsonErrorInfo };

export function positionInfo(
  source: string,
  position: number
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(position, source.length));
  const before = source.slice(0, clamped);
  const line = (before.match(/\n/g) ?? []).length + 1;
  const column = clamped - (before.lastIndexOf('\n') + 1) + 1;
  return { line, column };
}

export function positionFromLineColumn(
  source: string,
  line: number,
  column: number
): number {
  let offset = 0;
  for (let current = 1; current < line; current++) {
    const next = source.indexOf('\n', offset);
    if (next === -1) return offset;
    offset = next + 1;
  }
  return Math.min(offset + column - 1, source.length);
}

function unescapeSnippets(escaped: string): string {
  return escaped
    .replace(/\\u([0-9a-fA-F]{4})/g, (_w, hex: string) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/\\([\s\S])/g, (_w, escape: string) => {
      switch (escape) {
        case 'n':
          return '\n';
        case 'r':
          return '\r';
        case 't':
          return '\t';
        case 'b':
          return '\b';
        case 'f':
          return '\f';
        default:
          return escape;
      }
    });
}

function recoverUnexpectedToken(
  source: string,
  token: string,
  echoed: string
): number | null {
  for (let i = echoed.length - token.length; i >= 0; i--) {
    if (!echoed.startsWith(token, i)) continue;
    let from = source.indexOf(echoed.slice(0, i));
    while (from !== -1) {
      const position = from + i;
      if (source.startsWith(echoed, from)) return position;
      from = source.indexOf(echoed.slice(0, i), from + 1);
    }
  }
  return null;
}

function decodeToken(quoted: string): string {
  const inner =
    quoted.length >= 2 && quoted.startsWith("'") && quoted.endsWith("'")
      ? quoted.slice(1, -1)
      : quoted;
  return unescapeSnippets(inner);
}

const UNEXPECTED_TOKEN =
  /^Unexpected token (.+?), (?:\.\.\.)?"([\s\S]*?)"(?:\.\.\.)? is not valid JSON$/;
const JSC_IDENTIFIER = /Unexpected identifier "([^"]+)"/;

function lineSnippet(source: string, line: number, column: number) {
  const lines = source.split('\n');
  const raw = lines[line - 1] ?? '';
  const maxStart = Math.max(0, column - 40);
  const slice = raw.slice(maxStart, maxStart + 100);
  return {
    lineText: (maxStart > 0 ? '...' : '') + slice,
    caretOffset: Math.max(0, column - 1 - maxStart + (maxStart > 0 ? 3 : 0)),
  };
}

export function errorInfo(source: string, message: string): JsonErrorInfo {
  const lineColumnMatch = /\(line (\d+) column (\d+)\)/.exec(message);
  if (lineColumnMatch) {
    const line = Number(lineColumnMatch[1]);
    const column = Number(lineColumnMatch[2]);
    const position = positionFromLineColumn(source, line, column);
    return { message, line, column, position, ...lineSnippet(source, line, column) };
  }

  const smMatch = /at line (\d+) column (\d+)/.exec(message);
  if (smMatch) {
    const line = Number(smMatch[1]);
    const column = Number(smMatch[2]);
    const position = positionFromLineColumn(source, line, column);
    return { message, line, column, position, ...lineSnippet(source, line, column) };
  }

  const positionMatch = /position (\d+)/.exec(message);
  if (positionMatch) {
    const position = Number(positionMatch[1]);
    const { line, column } = positionInfo(source, position);
    return { message, line, column, position, ...lineSnippet(source, line, column) };
  }

  const tokenMatch = UNEXPECTED_TOKEN.exec(message);
  if (tokenMatch) {
    const position = recoverUnexpectedToken(
      source,
      decodeToken(tokenMatch[1]!),
      unescapeSnippets(tokenMatch[2]!)
    );
    if (position !== null) {
      const { line, column } = positionInfo(source, position);
      return { message, line, column, position, ...lineSnippet(source, line, column) };
    }
  }

  const jscMatch = JSC_IDENTIFIER.exec(message);
  if (jscMatch) {
    const position = source.indexOf(jscMatch[1]!);
    if (position !== -1) {
      const { line, column } = positionInfo(source, position);
      return { message, line, column, position, ...lineSnippet(source, line, column) };
    }
  }

  if (/end of JSON input|unexpected end of data/.test(message)) {
    const position = source.length;
    const { line, column } = positionInfo(source, position);
    return { message, line, column, position, ...lineSnippet(source, line, column) };
  }

  return { message, line: 1, column: 1, position: 0, ...lineSnippet(source, 1, 1) };
}

export function parseJson(source: string): JsonParseResult {
  try {
    return { ok: true, value: JSON.parse(source) };
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    return { ok: false, error: errorInfo(source, message) };
  }
}

export function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonKeys);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort((a, b) => a.localeCompare(b))) {
      sorted[key] = sortJsonKeys(record[key]);
    }
    return sorted;
  }
  return value;
}

export function formatJson(value: unknown, indent: IndentId, sortKeys = false): string {
  const target = sortKeys ? sortJsonKeys(value) : value;
  if (indent === 'minify') return JSON.stringify(target);
  return JSON.stringify(target, null, indent === 'tab' ? '\t' : Number(indent));
}

export interface JsonStats {
  totalKeys: number;
  uniqueKeys: number;
  maxDepth: number;
  objects: number;
  arrays: number;
  primitives: number;
  paths: { path: string; type: string; preview: string }[];
}

export function collectJsonStats(value: unknown, maxPaths = 200): JsonStats {
  let totalKeys = 0;
  const uniqueKeySet = new Set<string>();
  let maxDepth = 0;
  let objects = 0;
  let arrays = 0;
  let primitives = 0;
  const paths: { path: string; type: string; preview: string }[] = [];

  const pushPath = (path: string, type: string, preview: string) => {
    if (paths.length < maxPaths) {
      paths.push({ path, type, preview });
    }
  };

  const walk = (node: unknown, path: string, depth: number) => {
    if (depth > maxDepth) maxDepth = depth;
    if (node === null) {
      primitives++;
      pushPath(path, 'null', 'null');
      return;
    }
    if (Array.isArray(node)) {
      arrays++;
      pushPath(path, `array[${node.length}]`, `[${node.length} items]`);
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${path}[${i}]`, depth + 1);
      }
      return;
    }
    if (typeof node === 'object') {
      objects++;
      const entries = Object.entries(node as Record<string, unknown>);
      pushPath(path, `object{${entries.length}}`, `{${entries.length} keys}`);
      for (const [k, v] of entries) {
        totalKeys++;
        uniqueKeySet.add(k);
        const safeKey = /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`;
        walk(v, `${path}${safeKey}`, depth + 1);
      }
      return;
    }
    primitives++;
    const raw = typeof node === 'string' ? JSON.stringify(node) : String(node);
    const preview = raw.length > 48 ? `${raw.slice(0, 45)}...` : raw;
    pushPath(path, typeof node, preview);
  };

  walk(value, '$', 0);

  return {
    totalKeys,
    uniqueKeys: uniqueKeySet.size,
    maxDepth,
    objects,
    arrays,
    primitives,
    paths,
  };
}

export type TreeNodeKind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';

export interface TreeNode {
  kind: TreeNodeKind;
  key: string | null;
  path: string;
  jsonPath: string;
  entryCount: number;
  children: TreeNode[] | null;
  value: string | number | boolean | null;
}

export function buildTree(
  value: unknown,
  key: string | null = null,
  path = 'root',
  jsonPath = '$'
): TreeNode {
  if (value === null) {
    return { kind: 'null', key, path, jsonPath, entryCount: 0, children: null, value: null };
  }
  if (Array.isArray(value)) {
    const children = value.map((entry, index) =>
      buildTree(entry, String(index), `${path}\0${index}`, `${jsonPath}[${index}]`)
    );
    return {
      kind: 'array',
      key,
      path,
      jsonPath,
      entryCount: children.length,
      children,
      value: null,
    };
  }
  if (typeof value === 'object') {
    const children = Object.entries(value as Record<string, unknown>).map(([childKey, entry]) => {
      const seg = /^[A-Za-z_$][\w$]*$/.test(childKey)
        ? `.${childKey}`
        : `[${JSON.stringify(childKey)}]`;
      return buildTree(entry, childKey, `${path}\0${childKey}`, `${jsonPath}${seg}`);
    });
    return {
      kind: 'object',
      key,
      path,
      jsonPath,
      entryCount: children.length,
      children,
      value: null,
    };
  }
  const kind = typeof value as 'string' | 'number' | 'boolean';
  return {
    kind,
    key,
    path,
    jsonPath,
    entryCount: 0,
    children: null,
    value: value as string | number | boolean,
  };
}

export interface FlatTreeRow {
  node: TreeNode;
  depth: number;
  collapsed: boolean;
  display: string | null;
}

export function flattenTree(
  root: TreeNode,
  collapsed: ReadonlySet<string>
): FlatTreeRow[] {
  const rows: FlatTreeRow[] = [];
  const walk = (node: TreeNode, depth: number) => {
    const children = node.children;
    const isCollapsed = children !== null && collapsed.has(node.path);
    let display: string | null = null;
    if (node.kind === 'string') display = JSON.stringify(node.value);
    else if (node.kind === 'number' || node.kind === 'boolean' || node.kind === 'null') {
      display = String(node.value);
    }
    rows.push({ node, depth, collapsed: isCollapsed, display });
    if (children === null || isCollapsed) return;
    for (const child of children) walk(child, depth + 1);
  };
  walk(root, 0);
  return rows;
}

/* ============================================================================
 * 4. META TAG GENERATOR ENGINE
 * ========================================================================== */

export interface MetaFields {
  title: string;
  description: string;
  url: string;
  image: string;
  siteName: string;
  twitterHandle: string;
  twitterCard: 'summary_large_image' | 'summary';
  ogType: 'website' | 'article' | 'product';
  robots: 'index, follow' | 'noindex, follow' | 'index, nofollow' | 'noindex, nofollow';
  themeColor: string;
  locale: string;
}

export const META_TITLE_LIMIT = 60;
export const META_DESCRIPTION_LIMIT = 160;

export function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function generateMetaTags(fields: MetaFields): string {
  const {
    title,
    description,
    url,
    image,
    siteName,
    twitterHandle,
    twitterCard,
    ogType,
    robots,
    themeColor,
    locale,
  } = fields;
  const e = escapeAttribute;
  const tags: string[] = [];

  tags.push('<!-- Primary Meta Tags -->');
  if (title) {
    tags.push(`<title>${e(title)}</title>`);
    tags.push(`<meta name="title" content="${e(title)}" />`);
  }
  if (description) {
    tags.push(`<meta name="description" content="${e(description)}" />`);
  }
  if (robots) {
    tags.push(`<meta name="robots" content="${e(robots)}" />`);
  }
  if (themeColor) {
    tags.push(`<meta name="theme-color" content="${e(themeColor)}" />`);
  }
  if (url) {
    tags.push(`<link rel="canonical" href="${e(url)}" />`);
  }

  tags.push('');
  tags.push('<!-- Open Graph / Facebook -->');
  tags.push(`<meta property="og:type" content="${e(ogType)}" />`);
  if (url) tags.push(`<meta property="og:url" content="${e(url)}" />`);
  if (title) tags.push(`<meta property="og:title" content="${e(title)}" />`);
  if (description) tags.push(`<meta property="og:description" content="${e(description)}" />`);
  if (image) tags.push(`<meta property="og:image" content="${e(image)}" />`);
  if (siteName) tags.push(`<meta property="og:site_name" content="${e(siteName)}" />`);
  if (locale) tags.push(`<meta property="og:locale" content="${e(locale)}" />`);

  tags.push('');
  tags.push('<!-- Twitter / X -->');
  tags.push(`<meta name="twitter:card" content="${e(twitterCard)}" />`);
  if (url) tags.push(`<meta name="twitter:url" content="${e(url)}" />`);
  if (title) tags.push(`<meta name="twitter:title" content="${e(title)}" />`);
  if (description) tags.push(`<meta name="twitter:description" content="${e(description)}" />`);
  if (image) tags.push(`<meta name="twitter:image" content="${e(image)}" />`);
  if (twitterHandle) {
    const handle = twitterHandle.startsWith('@') ? twitterHandle : `@${twitterHandle}`;
    tags.push(`<meta name="twitter:site" content="${e(handle)}" />`);
    tags.push(`<meta name="twitter:creator" content="${e(handle)}" />`);
  }

  return tags.join('\n');
}

export function previewHost(url: string): string {
  try {
    return new URL(url || 'https://example.com').hostname;
  } catch {
    return 'example.com';
  }
}

export function previewPathSegments(url: string): string {
  try {
    const parsed = new URL(url || 'https://example.com');
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    return `${parsed.hostname}${path}`;
  } catch {
    return 'example.com';
  }
}

/* ============================================================================
 * 5. TAILWIND CSS CHEAT SHEET ENGINE
 * ========================================================================== */

export interface CheatSheetItem {
  class: string;
  css: string;
  example?: string;
}

export interface CheatSheetCategory {
  name: string;
  items: CheatSheetItem[];
}

export const TAILWIND_CHEATSHEET: CheatSheetCategory[] = [
  {
    name: 'Layout',
    items: [
      { class: 'block', css: 'display: block' },
      { class: 'inline-block', css: 'display: inline-block' },
      { class: 'inline', css: 'display: inline' },
      { class: 'flex', css: 'display: flex' },
      { class: 'inline-flex', css: 'display: inline-flex' },
      { class: 'grid', css: 'display: grid' },
      { class: 'inline-grid', css: 'display: inline-grid' },
      { class: 'hidden', css: 'display: none' },
      { class: 'contents', css: 'display: contents' },
      { class: 'container', css: 'width: 100%; max-width: breakpoint' },
      { class: 'box-border', css: 'box-sizing: border-box' },
      { class: 'box-content', css: 'box-sizing: content-box' },
      { class: 'static', css: 'position: static' },
      { class: 'relative', css: 'position: relative' },
      { class: 'absolute', css: 'position: absolute' },
      { class: 'fixed', css: 'position: fixed' },
      { class: 'sticky', css: 'position: sticky' },
      { class: 'inset-0', css: 'inset: 0px' },
      { class: 'inset-x-0', css: 'left: 0px; right: 0px' },
      { class: 'inset-y-0', css: 'top: 0px; bottom: 0px' },
      { class: 'top-0', css: 'top: 0px' },
      { class: 'right-0', css: 'right: 0px' },
      { class: 'bottom-0', css: 'bottom: 0px' },
      { class: 'left-0', css: 'left: 0px' },
      { class: 'overflow-auto', css: 'overflow: auto' },
      { class: 'overflow-hidden', css: 'overflow: hidden' },
      { class: 'overflow-x-auto', css: 'overflow-x: auto' },
      { class: 'overflow-y-auto', css: 'overflow-y: auto' },
      { class: 'z-0', css: 'z-index: 0' },
      { class: 'z-10', css: 'z-index: 10' },
      { class: 'z-20', css: 'z-index: 20' },
      { class: 'z-50', css: 'z-index: 50' },
      { class: '-z-10', css: 'z-index: -10' },
      { class: 'visible', css: 'visibility: visible' },
      { class: 'invisible', css: 'visibility: hidden' },
    ],
  },
  {
    name: 'Flexbox & Grid',
    items: [
      { class: 'flex-row', css: 'flex-direction: row' },
      { class: 'flex-col', css: 'flex-direction: column' },
      { class: 'flex-wrap', css: 'flex-wrap: wrap' },
      { class: 'flex-nowrap', css: 'flex-wrap: nowrap' },
      { class: 'flex-1', css: 'flex: 1 1 0%' },
      { class: 'flex-auto', css: 'flex: 1 1 auto' },
      { class: 'flex-none', css: 'flex: none' },
      { class: 'grow', css: 'flex-grow: 1' },
      { class: 'grow-0', css: 'flex-grow: 0' },
      { class: 'shrink', css: 'flex-shrink: 1' },
      { class: 'shrink-0', css: 'flex-shrink: 0' },
      { class: 'grid-cols-1', css: 'grid-template-columns: repeat(1, minmax(0, 1fr))' },
      { class: 'grid-cols-2', css: 'grid-template-columns: repeat(2, minmax(0, 1fr))' },
      { class: 'grid-cols-3', css: 'grid-template-columns: repeat(3, minmax(0, 1fr))' },
      { class: 'grid-cols-4', css: 'grid-template-columns: repeat(4, minmax(0, 1fr))' },
      { class: 'grid-cols-12', css: 'grid-template-columns: repeat(12, minmax(0, 1fr))' },
      { class: 'col-span-2', css: 'grid-column: span 2 / span 2' },
      { class: 'col-span-full', css: 'grid-column: 1 / -1' },
      { class: 'grid-rows-2', css: 'grid-template-rows: repeat(2, minmax(0, 1fr))' },
      { class: 'justify-start', css: 'justify-content: flex-start' },
      { class: 'justify-center', css: 'justify-content: center' },
      { class: 'justify-end', css: 'justify-content: flex-end' },
      { class: 'justify-between', css: 'justify-content: space-between' },
      { class: 'justify-around', css: 'justify-content: space-around' },
      { class: 'justify-evenly', css: 'justify-content: space-evenly' },
      { class: 'items-start', css: 'align-items: flex-start' },
      { class: 'items-center', css: 'align-items: center' },
      { class: 'items-end', css: 'align-items: flex-end' },
      { class: 'items-baseline', css: 'align-items: baseline' },
      { class: 'items-stretch', css: 'align-items: stretch' },
      { class: 'place-items-center', css: 'place-items: center' },
      { class: 'self-center', css: 'align-self: center' },
    ],
  },
  {
    name: 'Spacing',
    items: [
      { class: 'p-0', css: 'padding: 0px' },
      { class: 'p-1', css: 'padding: 0.25rem (4px)' },
      { class: 'p-2', css: 'padding: 0.5rem (8px)' },
      { class: 'p-3', css: 'padding: 0.75rem (12px)' },
      { class: 'p-4', css: 'padding: 1rem (16px)' },
      { class: 'p-6', css: 'padding: 1.5rem (24px)' },
      { class: 'p-8', css: 'padding: 2rem (32px)' },
      { class: 'px-4', css: 'padding-left: 1rem; padding-right: 1rem' },
      { class: 'py-2', css: 'padding-top: 0.5rem; padding-bottom: 0.5rem' },
      { class: 'pt/pr/pb/pl-*', css: 'padding-[side]: calc(var(--spacing) * N)', example: 'pt-6' },
      { class: 'm-0', css: 'margin: 0px' },
      { class: 'm-2', css: 'margin: 0.5rem (8px)' },
      { class: 'm-4', css: 'margin: 1rem (16px)' },
      { class: 'mx-auto', css: 'margin-left: auto; margin-right: auto' },
      { class: 'mt-4', css: 'margin-top: 1rem (16px)' },
      { class: 'mb-6', css: 'margin-bottom: 1.5rem (24px)' },
      { class: '-m-2', css: 'margin: -0.5rem (-8px)' },
      { class: 'gap-1', css: 'gap: 0.25rem (4px)' },
      { class: 'gap-2', css: 'gap: 0.5rem (8px)' },
      { class: 'gap-4', css: 'gap: 1rem (16px)' },
      { class: 'gap-6', css: 'gap: 1.5rem (24px)' },
      { class: 'gap-x-4', css: 'column-gap: 1rem (16px)' },
      { class: 'gap-y-4', css: 'row-gap: 1rem (16px)' },
      { class: 'space-y-4', css: '> :not(:last-child) { margin-bottom: 1rem }' },
      { class: 'space-x-2', css: '> :not(:last-child) { margin-right: 0.5rem }' },
    ],
  },
  {
    name: 'Sizing',
    items: [
      { class: 'w-0', css: 'width: 0px' },
      { class: 'w-4', css: 'width: 1rem (16px)' },
      { class: 'w-8', css: 'width: 2rem (32px)' },
      { class: 'w-1/2', css: 'width: 50%' },
      { class: 'w-1/3', css: 'width: 33.3333%' },
      { class: 'w-full', css: 'width: 100%' },
      { class: 'w-screen', css: 'width: 100vw' },
      { class: 'w-fit', css: 'width: fit-content' },
      { class: 'w-auto', css: 'width: auto' },
      { class: 'min-w-0', css: 'min-width: 0px' },
      { class: 'min-w-full', css: 'min-width: 100%' },
      { class: 'max-w-sm', css: 'max-width: 24rem (384px)' },
      { class: 'max-w-md', css: 'max-width: 28rem (448px)' },
      { class: 'max-w-lg', css: 'max-width: 32rem (512px)' },
      { class: 'max-w-xl', css: 'max-width: 36rem (576px)' },
      { class: 'max-w-4xl', css: 'max-width: 56rem (896px)' },
      { class: 'max-w-full', css: 'max-width: 100%' },
      { class: 'h-4', css: 'height: 1rem (16px)' },
      { class: 'h-10', css: 'height: 2.5rem (40px)' },
      { class: 'h-full', css: 'height: 100%' },
      { class: 'h-screen', css: 'height: 100vh' },
      { class: 'min-h-screen', css: 'min-height: 100vh' },
      { class: 'min-h-0', css: 'min-height: 0px' },
      { class: 'size-4', css: 'width: 1rem; height: 1rem' },
      { class: 'size-6', css: 'width: 1.5rem; height: 1.5rem' },
      { class: 'size-full', css: 'width: 100%; height: 100%' },
    ],
  },
  {
    name: 'Typography',
    items: [
      { class: 'text-xs', css: 'font-size: 0.75rem (12px); line-height: 1rem' },
      { class: 'text-sm', css: 'font-size: 0.875rem (14px); line-height: 1.25rem' },
      { class: 'text-base', css: 'font-size: 1rem (16px); line-height: 1.5rem' },
      { class: 'text-lg', css: 'font-size: 1.125rem (18px); line-height: 1.75rem' },
      { class: 'text-xl', css: 'font-size: 1.25rem (20px); line-height: 1.75rem' },
      { class: 'text-2xl', css: 'font-size: 1.5rem (24px); line-height: 2rem' },
      { class: 'text-4xl', css: 'font-size: 2.25rem (36px); line-height: 2.5rem' },
      { class: 'font-light', css: 'font-weight: 300' },
      { class: 'font-normal', css: 'font-weight: 400' },
      { class: 'font-medium', css: 'font-weight: 500' },
      { class: 'font-semibold', css: 'font-weight: 600' },
      { class: 'font-bold', css: 'font-weight: 700' },
      { class: 'font-sans', css: 'font-family: ui-sans-serif, system-ui, sans-serif' },
      { class: 'font-serif', css: 'font-family: ui-serif, Georgia, serif' },
      { class: 'font-mono', css: 'font-family: ui-monospace, monospace' },
      { class: 'tabular-nums', css: 'font-variant-numeric: tabular-nums' },
      { class: 'leading-none', css: 'line-height: 1' },
      { class: 'leading-tight', css: 'line-height: 1.25' },
      { class: 'leading-normal', css: 'line-height: 1.5' },
      { class: 'leading-relaxed', css: 'line-height: 1.625' },
      { class: 'tracking-tight', css: 'letter-spacing: -0.025em' },
      { class: 'tracking-wider', css: 'letter-spacing: 0.05em' },
      { class: 'text-left', css: 'text-align: left' },
      { class: 'text-center', css: 'text-align: center' },
      { class: 'text-right', css: 'text-align: right' },
      { class: 'uppercase', css: 'text-transform: uppercase' },
      { class: 'capitalize', css: 'text-transform: capitalize' },
      { class: 'underline', css: 'text-decoration-line: underline' },
      { class: 'truncate', css: 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap' },
      { class: 'line-clamp-2', css: 'overflow: hidden; -webkit-line-clamp: 2' },
      { class: 'whitespace-nowrap', css: 'white-space: nowrap' },
      { class: 'break-all', css: 'word-break: break-all' },
    ],
  },
  {
    name: 'Colors & Backgrounds',
    items: [
      { class: 'text-white', css: 'color: #ffffff' },
      { class: 'text-black', css: 'color: #000000' },
      { class: 'text-zinc-400', css: 'color: #a1a1aa' },
      { class: 'text-red-500', css: 'color: #ef4444' },
      { class: 'text-emerald-500', css: 'color: #10b981' },
      { class: 'text-blue-500', css: 'color: #3b82f6' },
      { class: 'bg-transparent', css: 'background-color: transparent' },
      { class: 'bg-current', css: 'background-color: currentColor' },
      { class: 'bg-white', css: 'background-color: #ffffff' },
      { class: 'bg-black', css: 'background-color: #000000' },
      { class: 'bg-zinc-900', css: 'background-color: #18181b' },
      { class: 'bg-slate-800', css: 'background-color: #1e293b' },
      { class: 'bg-indigo-600/80', css: 'background-color: rgb(79 70 229 / 0.8)' },
      { class: 'bg-[#hex]', css: 'background-color: #hex (arbitrary value)', example: 'bg-[#e11d2e]' },
      { class: 'bg-cover', css: 'background-size: cover' },
      { class: 'bg-contain', css: 'background-size: contain' },
      { class: 'bg-center', css: 'background-position: center' },
      { class: 'bg-no-repeat', css: 'background-repeat: no-repeat' },
      { class: 'bg-gradient-to-r', css: 'background-image: linear-gradient(to right, ...)' },
      { class: 'bg-gradient-to-br', css: 'background-image: linear-gradient(to bottom right, ...)' },
      { class: 'from-indigo-500', css: '--tw-gradient-from: #6366f1' },
      { class: 'via-purple-500', css: '--tw-gradient-via: #a855f7' },
      { class: 'to-pink-500', css: '--tw-gradient-to: #ec4899' },
    ],
  },
  {
    name: 'Borders',
    items: [
      { class: 'border', css: 'border-width: 1px' },
      { class: 'border-0', css: 'border-width: 0px' },
      { class: 'border-2', css: 'border-width: 2px' },
      { class: 'border-4', css: 'border-width: 4px' },
      { class: 'border-t', css: 'border-top-width: 1px' },
      { class: 'border-r', css: 'border-right-width: 1px' },
      { class: 'border-b', css: 'border-bottom-width: 1px' },
      { class: 'border-l', css: 'border-left-width: 1px' },
      { class: 'border-solid', css: 'border-style: solid' },
      { class: 'border-dashed', css: 'border-style: dashed' },
      { class: 'border-dotted', css: 'border-style: dotted' },
      { class: 'border-none', css: 'border-style: none' },
      { class: 'border-zinc-700', css: 'border-color: #3f3f46' },
      { class: 'rounded-none', css: 'border-radius: 0px' },
      { class: 'rounded-sm', css: 'border-radius: 0.125rem (2px)' },
      { class: 'rounded', css: 'border-radius: 0.25rem (4px)' },
      { class: 'rounded-md', css: 'border-radius: 0.375rem (6px)' },
      { class: 'rounded-lg', css: 'border-radius: 0.5rem (8px)' },
      { class: 'rounded-xl', css: 'border-radius: 0.75rem (12px)' },
      { class: 'rounded-full', css: 'border-radius: 9999px' },
      { class: 'divide-x', css: '> :not(:last-child) { border-right-width: 1px }' },
      { class: 'divide-y', css: '> :not(:last-child) { border-bottom-width: 1px }' },
      { class: 'ring-2', css: 'box-shadow: 0 0 0 2px var(--tw-ring-color)' },
      { class: 'outline-none', css: 'outline: 2px solid transparent; outline-offset: 2px' },
    ],
  },
  {
    name: 'Effects & Transitions',
    items: [
      { class: 'shadow-sm', css: 'box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05)' },
      { class: 'shadow', css: 'box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1)' },
      { class: 'shadow-md', css: 'box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1)' },
      { class: 'shadow-lg', css: 'box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1)' },
      { class: 'shadow-xl', css: 'box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.1)' },
      { class: 'shadow-none', css: 'box-shadow: 0 0 #0000' },
      { class: 'opacity-0', css: 'opacity: 0' },
      { class: 'opacity-50', css: 'opacity: 0.5' },
      { class: 'opacity-100', css: 'opacity: 1' },
      { class: 'blur-sm', css: 'filter: blur(4px)' },
      { class: 'blur', css: 'filter: blur(8px)' },
      { class: 'backdrop-blur-md', css: 'backdrop-filter: blur(12px)' },
      { class: 'transition', css: 'transition-property: color, background-color, border-color, opacity, transform; duration: 150ms' },
      { class: 'transition-colors', css: 'transition-property: color, background-color, border-color; duration: 150ms' },
      { class: 'transition-transform', css: 'transition-property: transform; duration: 150ms' },
      { class: 'transition-all', css: 'transition-property: all; duration: 150ms' },
      { class: 'duration-150', css: 'transition-duration: 150ms' },
      { class: 'duration-300', css: 'transition-duration: 300ms' },
      { class: 'ease-in-out', css: 'transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1)' },
      { class: 'ease-out', css: 'transition-timing-function: cubic-bezier(0, 0, 0.2, 1)' },
      { class: 'scale-95', css: 'transform: scale(0.95)' },
      { class: 'scale-105', css: 'transform: scale(1.05)' },
      { class: 'rotate-45', css: 'transform: rotate(45deg)' },
      { class: 'translate-y-1', css: 'transform: translateY(0.25rem)' },
      { class: 'animate-spin', css: 'animation: spin 1s linear infinite' },
      { class: 'animate-pulse', css: 'animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite' },
      { class: 'cursor-pointer', css: 'cursor: pointer' },
      { class: 'select-none', css: 'user-select: none' },
      { class: 'pointer-events-none', css: 'pointer-events: none' },
    ],
  },
  {
    name: 'Responsive & States',
    items: [
      { class: 'sm:', css: '@media (min-width: 640px)', example: 'sm:flex' },
      { class: 'md:', css: '@media (min-width: 768px)', example: 'md:grid-cols-2' },
      { class: 'lg:', css: '@media (min-width: 1024px)', example: 'lg:px-8' },
      { class: 'xl:', css: '@media (min-width: 1280px)', example: 'xl:max-w-6xl' },
      { class: '2xl:', css: '@media (min-width: 1536px)', example: '2xl:text-lg' },
      { class: 'hover:', css: ':hover pseudo-class', example: 'hover:bg-zinc-800' },
      { class: 'focus:', css: ':focus pseudo-class', example: 'focus:border-red-500' },
      { class: 'focus-visible:', css: ':focus-visible keyboard ring', example: 'focus-visible:outline-none' },
      { class: 'active:', css: ':active pressed state', example: 'active:scale-95' },
      { class: 'disabled:', css: ':disabled form state', example: 'disabled:opacity-50' },
      { class: 'group-hover:', css: '.group:hover &', example: 'group-hover:opacity-100' },
      { class: 'dark:', css: 'dark mode variant', example: 'dark:bg-zinc-950' },
      { class: 'first:', css: ':first-child', example: 'first:mt-0' },
      { class: 'last:', css: ':last-child', example: 'last:border-b-0' },
    ],
  },
];

export const TAILWIND_CATEGORIES = TAILWIND_CHEATSHEET.map((c) => c.name);

export const TOTAL_TAILWIND_CLASSES = TAILWIND_CHEATSHEET.reduce(
  (sum, c) => sum + c.items.length,
  0
);

export function filterTailwindCheatsheet(
  search: string,
  activeCategory: string | null
): CheatSheetCategory[] {
  const categories = activeCategory
    ? TAILWIND_CHEATSHEET.filter((c) => c.name === activeCategory)
    : TAILWIND_CHEATSHEET;

  const q = search.trim().toLowerCase();
  if (!q) return categories;

  return categories
    .map((category) => ({
      ...category,
      items: category.items.filter(
        (item) =>
          item.class.toLowerCase().includes(q) ||
          item.css.toLowerCase().includes(q) ||
          (item.example?.toLowerCase().includes(q) ?? false)
      ),
    }))
    .filter((category) => category.items.length > 0);
}

/* ============================================================================
 * 6. UUID v4 / v7 & NANO ID GENERATOR ENGINE
 * ========================================================================== */

export type IdentifierKind = 'uuid4' | 'uuid7' | 'nanoid';

export const IDENTIFIER_KINDS: { id: IdentifierKind; label: string; spec: string }[] = [
  { id: 'uuid4', label: 'UUID v4', spec: 'Random 122-bit (crypto.randomUUID)' },
  { id: 'uuid7', label: 'UUID v7', spec: 'Time-ordered 48-bit ms (RFC 9562)' },
  { id: 'nanoid', label: 'Nano ID', spec: 'URL-safe 21-char (nanoid)' },
];

export const ID_COUNT_MIN = 1;
export const ID_COUNT_MAX = 100;
export const NANOID_DEFAULT_LENGTH = 21;

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex: string[] = [];
  for (const b of bytes) hex.push(b.toString(16).padStart(2, '0'));
  return (
    hex.slice(0, 4).join('') +
    '-' +
    hex.slice(4, 6).join('') +
    '-' +
    hex.slice(6, 8).join('') +
    '-' +
    hex.slice(8, 10).join('') +
    '-' +
    hex.slice(10).join('')
  );
}

export function uuid4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return bytesToUuid(bytes);
}

export function uuid7(timestamp: number = Date.now()): string {
  const bytes = randomBytes(16);
  const hi = Math.floor(timestamp / 2 ** 32);
  const lo = timestamp % 2 ** 32;
  bytes[0] = (hi >> 8) & 0xff;
  bytes[1] = hi & 0xff;
  bytes[2] = (lo >>> 24) & 0xff;
  bytes[3] = (lo >>> 16) & 0xff;
  bytes[4] = (lo >>> 8) & 0xff;
  bytes[5] = lo & 0xff;
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return bytesToUuid(bytes);
}

export function uuid7Timestamp(uuid: string): number {
  return parseInt(uuid.replaceAll('-', '').slice(0, 12), 16);
}

export function nanoidId(length: number = NANOID_DEFAULT_LENGTH): string {
  return nanoid(Math.max(4, Math.min(64, Math.trunc(length))));
}

export interface IdentifierFormatOptions {
  uppercase: boolean;
  stripHyphens: boolean;
}

export function formatIdentifier(
  id: string,
  kind: IdentifierKind,
  { uppercase, stripHyphens }: IdentifierFormatOptions
): string {
  if (kind === 'nanoid') return id;
  const text = stripHyphens ? id.replaceAll('-', '') : id;
  return uppercase ? text.toUpperCase() : text;
}

export function clampIdCount(count: number): number {
  if (!Number.isFinite(count)) return ID_COUNT_MIN;
  return Math.min(ID_COUNT_MAX, Math.max(ID_COUNT_MIN, Math.trunc(count)));
}

export function generateIdentifiers(
  kind: IdentifierKind,
  count: number,
  nanoidLength: number = NANOID_DEFAULT_LENGTH
): string[] {
  const n = clampIdCount(count);
  return Array.from({ length: n }, () => {
    switch (kind) {
      case 'uuid4':
        return uuid4();
      case 'uuid7':
        return uuid7();
      case 'nanoid':
        return nanoidId(nanoidLength);
    }
  });
}

/* ============================================================================
 * 7. LOG SHARE CONFIG & LANGUAGE LIST
 * ========================================================================== */

export const LOG_LANGUAGES = [
  'typescript',
  'javascript',
  'json',
  'python',
  'bash',
  'sql',
  'css',
  'html',
  'log',
] as const;

export type LogLanguage = (typeof LOG_LANGUAGES)[number];

export const JSONBIN_API_URL = 'https://api.jsonbin.io/v3/b';
