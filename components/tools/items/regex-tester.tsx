'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Replace,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';

type FlagKey = 'g' | 'i' | 'm' | 's' | 'u';

interface RegexPreset {
  id: string;
  label: string;
  pattern: string;
  flags: Record<FlagKey, boolean>;
  sample: string;
  replacement: string;
  hint: string;
}

const FLAG_DEFS: { key: FlagKey; label: string; desc: string }[] = [
  { key: 'g', label: 'g', desc: 'Global — find all matches' },
  { key: 'i', label: 'i', desc: 'Case-insensitive' },
  { key: 'm', label: 'm', desc: 'Multiline (^ and $ match line boundaries)' },
  { key: 's', label: 's', desc: 'DotAll (. matches newlines)' },
  { key: 'u', label: 'u', desc: 'Unicode mode' },
];

const PRESETS: RegexPreset[] = [
  {
    id: 'email',
    label: 'Email',
    pattern: '([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
    flags: { g: true, i: true, m: false, s: false, u: false },
    sample:
      'Contact support@utilityhub.dev or ops.team+alerts@xeroc-cloud.co.th.\nInvalid: user@, @domain.com, plain-text.',
    replacement: '[REDACTED@$2]',
    hint: 'Captures local-part ($1) and domain ($2)',
  },
  {
    id: 'url',
    label: 'URL',
    pattern: '(https?):\\/\\/([a-zA-Z0-9.-]+)(?::(\\d+))?(\\/[^\\s?#]*)?(?:\\?([^\\s#]*))?',
    flags: { g: true, i: false, m: false, s: false, u: false },
    sample:
      'Docs: https://utilityhub.dev/tools/regex-tester?preset=url\nLocal: http://localhost:3000/api/v1/health\nFTP ignored: ftp://files.example.com',
    replacement: '$1://$2$4',
    hint: 'Captures scheme, host, port, path, and query',
  },
  {
    id: 'ipv4',
    label: 'IPv4',
    pattern:
      '\\b((?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d))\\b',
    flags: { g: true, i: false, m: false, s: false, u: false },
    sample:
      'Gateway: 192.168.1.1\nDNS: 1.1.1.1, 8.8.8.8\nBroadcast: 255.255.255.0\nInvalid: 999.10.0.1, 256.0.0.1',
    replacement: '<IP:$1>',
    hint: 'Matches valid 0-255 dotted-quad IPv4 addresses',
  },
  {
    id: 'thai-phone',
    label: 'Thai Phone',
    pattern: '(?:\\+66|0)([689]\\d)-?(\\d{3})-?(\\d{4})',
    flags: { g: true, i: false, m: false, s: false, u: false },
    sample:
      'Mobile: 081-234-5678, 0958881234, +6662-555-9012\nLandline (not mobile): 02-123-4567',
    replacement: '+66-$1-$2-$3',
    hint: 'Thai mobile numbers (06x/08x/09x or +66)',
  },
  {
    id: 'date',
    label: 'ISO Date',
    pattern: '(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])',
    flags: { g: true, i: false, m: false, s: false, u: false },
    sample:
      'Released: 2026-04-12\nUpdated: 2026-12-08\nInvalid: 2026-13-40, 2026-00-10',
    replacement: '$<day>/$<month>/$<year>',
    hint: 'Named capture groups: year, month, day',
  },
  {
    id: 'semver',
    label: 'SemVer',
    pattern:
      'v?(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<pre>[0-9A-Za-z.-]+))?(?:\\+(?<build>[0-9A-Za-z.-]+))?',
    flags: { g: true, i: false, m: false, s: false, u: false },
    sample:
      'Packages: v3.1.0, 16.3.1, 2.0.0-rc.1+build.42, 0.8.4-beta\nNon-semver: v1.0, 01.2.3',
    replacement: '$<major>.$<minor>.$<patch>',
    hint: 'Semantic Versioning 2.0.0 with named groups',
  },
  {
    id: 'jwt',
    label: 'JWT',
    pattern: '(eyJ[A-Za-z0-9_-]+)\\.(eyJ[A-Za-z0-9_-]+)\\.([A-Za-z0-9_-]+)',
    flags: { g: true, i: false, m: false, s: false, u: false },
    sample:
      'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6Ilhlcm9jIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
    replacement: '[JWT header=$1]',
    hint: 'Captures JWT Header ($1), Payload ($2), and Signature ($3)',
  },
];

interface MatchRecord {
  index: number;
  start: number;
  end: number;
  value: string;
  groups: (string | undefined)[];
  namedGroups: Record<string, string | undefined> | null;
}

const MAX_MATCHES = 500;
const MAX_SAFE_INPUT_LEN = 100_000;

/**
 * Heuristic static check for catastrophic backtracking (ReDoS) patterns
 * such as nested quantifiers `(a+)+`, `(a*)*`, `(\w+)*`, `(a|aa)+`, etc.
 */
function detectRedosRisk(pattern: string): string | null {
  if (!pattern) return null;
  // Nested quantifiers on a group: (...+)+, (...*)+, (...+)*, (...{2,})+
  if (/\((?:[^()\\]|\\.)*[+*?}\]]\)(?:[+*]|\{\d+,\d*\})/.test(pattern)) {
    return 'Nested quantifier detected (e.g. (a+)+) — may cause catastrophic backtracking (ReDoS).';
  }
  // Adjacent identical wildcards like .*.* or .+.+
  if (/(\.\*){2,}|(\.\+){2,}/.test(pattern)) {
    return 'Repeated greedy wildcards (.*.* / .+.+) can cause quadratic backtracking on long inputs.';
  }
  // Alternation inside repeated group with overlapping branches like (a|a)+
  const altGroup = /\(([^()|]+)\|([^()]+)\)[+*]/.exec(pattern);
  if (altGroup && altGroup[1] && altGroup[2] && altGroup[2].startsWith(altGroup[1])) {
    return 'Overlapping alternation inside a quantified group may trigger exponential backtracking.';
  }
  return null;
}

type OutputTab = 'matches' | 'replace' | 'cheatsheet';

export default function RegexTesterTool() {
  const [pattern, setPattern] = useState(PRESETS[0]!.pattern);
  const [flags, setFlags] = useState<Record<FlagKey, boolean>>(PRESETS[0]!.flags);
  const [testText, setTestText] = useState(PRESETS[0]!.sample);
  const [replacement, setReplacement] = useState(PRESETS[0]!.replacement);
  const [outputTab, setOutputTab] = useState<OutputTab>('matches');
  const [forceRunUnsafe, setForceRunUnsafe] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  const consumeText = useCarryStore((s) => s.consumeText);

  useEffect(() => {
    const carried = consumeText();
    if (carried) {
      setTestText(carried);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flagString = useMemo(
    () => FLAG_DEFS.filter((f) => flags[f.key]).map((f) => f.key).join(''),
    [flags]
  );

  const redosWarning = useMemo(() => detectRedosRisk(pattern), [pattern]);

  const execution = useMemo(() => {
    if (!pattern) {
      return {
        ok: true as const,
        matches: [] as MatchRecord[],
        truncated: false,
        blocked: false,
        replaced: testText,
        elapsedMs: 0,
      };
    }

    if (redosWarning && !forceRunUnsafe) {
      return {
        ok: true as const,
        matches: [] as MatchRecord[],
        truncated: false,
        blocked: true,
        replaced: testText,
        elapsedMs: 0,
      };
    }

    let regex: RegExp;
    try {
      regex = new RegExp(pattern, flagString);
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const inputSlice =
      testText.length > MAX_SAFE_INPUT_LEN ? testText.slice(0, MAX_SAFE_INPUT_LEN) : testText;

    const t0 = performance.now();
    const matches: MatchRecord[] = [];
    let truncated = testText.length > MAX_SAFE_INPUT_LEN;

    try {
      if (regex.global) {
        regex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(inputSlice)) !== null) {
          matches.push({
            index: matches.length + 1,
            start: m.index,
            end: m.index + m[0].length,
            value: m[0],
            groups: m.slice(1),
            namedGroups: m.groups ? { ...m.groups } : null,
          });
          if (m[0].length === 0) {
            regex.lastIndex += 1;
          }
          if (matches.length >= MAX_MATCHES) {
            truncated = true;
            break;
          }
          if (performance.now() - t0 > 250) {
            truncated = true;
            break;
          }
        }
      } else {
        const m = regex.exec(inputSlice);
        if (m) {
          matches.push({
            index: 1,
            start: m.index,
            end: m.index + m[0].length,
            value: m[0],
            groups: m.slice(1),
            namedGroups: m.groups ? { ...m.groups } : null,
          });
        }
      }

      const replaceRegex = new RegExp(pattern, flagString);
      const replaced = inputSlice.replace(replaceRegex, replacement);
      const elapsedMs = performance.now() - t0;

      return {
        ok: true as const,
        matches,
        truncated,
        blocked: false,
        replaced,
        elapsedMs,
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [pattern, flagString, testText, replacement, redosWarning, forceRunUnsafe]);

  const highlightedSegments = useMemo(() => {
    if (!execution.ok || execution.blocked || execution.matches.length === 0) {
      return [{ text: testText, matchIdx: -1 }];
    }
    const segs: { text: string; matchIdx: number }[] = [];
    let cursor = 0;
    for (const m of execution.matches) {
      if (m.start > cursor) {
        segs.push({ text: testText.slice(cursor, m.start), matchIdx: -1 });
      }
      if (m.end >= cursor) {
        segs.push({
          text: m.value.length > 0 ? testText.slice(m.start, m.end) : '∅',
          matchIdx: m.index,
        });
        cursor = Math.max(cursor, m.end);
      }
    }
    if (cursor < testText.length) {
      segs.push({ text: testText.slice(cursor), matchIdx: -1 });
    }
    return segs;
  }, [execution, testText]);

  const toggleFlag = (key: FlagKey) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyPreset = (preset: RegexPreset) => {
    setPattern(preset.pattern);
    setFlags(preset.flags);
    setTestText(preset.sample);
    setReplacement(preset.replacement);
    setForceRunUnsafe(false);
  };

  const flashCopy = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? '' : cur)), 1500);
  };

  const regexLiteral = `/${pattern}/${flagString}`;

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Regular Expression Tester"
        subtitle="Real-time regex matcher with flag toggles, highlighted preview, capture group table, replace preview & ReDoS guard"
        icon="Terminal"
        meta={
          !execution.ok
            ? 'Invalid Pattern'
            : execution.blocked
              ? 'Paused (ReDoS Risk)'
              : `${execution.matches.length} match${execution.matches.length === 1 ? '' : 'es'} | ${execution.elapsedMs.toFixed(1)} ms`
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => flashCopy('literal', regexLiteral)}
              disabled={!pattern}
              className="wb-btn-ghost px-3"
            >
              {copiedId === 'literal' ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'literal' ? 'Copied' : 'Copy /regex/'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPattern('');
                setTestText('');
                setReplacement('');
                setForceRunUnsafe(false);
              }}
              className="wb-btn-ghost px-3"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </>
        }
      />

      {/* Pattern Bar & Presets */}
      <div className="p-4 border-b-2 border-[var(--border-strong)] bg-[var(--bg)] space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center">
          <div className="flex-1 flex items-center border border-[var(--border)] bg-[var(--card)] focus-within:border-[var(--primary)] transition-colors">
            <span className="px-3 font-mono text-sm font-bold text-[var(--primary)] select-none">
              /
            </span>
            <input
              type="text"
              value={pattern}
              onChange={(e) => {
                setPattern(e.target.value);
                setForceRunUnsafe(false);
              }}
              spellCheck={false}
              placeholder="Enter regular expression pattern..."
              aria-label="Regular expression pattern"
              className="w-full bg-transparent py-2 font-mono text-sm text-[var(--fg)] outline-none"
            />
            <span className="px-3 font-mono text-sm font-bold text-[var(--primary)] select-none">
              /{flagString}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Regex flags">
            {FLAG_DEFS.map((f) => {
              const active = flags[f.key];
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => toggleFlag(f.key)}
                  title={`${f.label}: ${f.desc}`}
                  className={`w-9 h-9 font-mono text-xs font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                      : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] flex items-center gap-1 mr-1">
            <Sparkles className="w-3 h-3 text-[var(--primary)]" />
            Presets:
          </span>
          {PRESETS.map((preset) => {
            const active = pattern === preset.pattern;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                title={preset.hint}
                className={`px-2.5 py-1 font-mono text-xs border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]'
                    : 'bg-[var(--card)] text-[var(--muted-fg)] border-[var(--border)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Syntax Error */}
        {!execution.ok && (
          <div className="border-2 border-[var(--danger)] bg-[var(--card)] px-3.5 py-2.5 flex items-start gap-2.5 font-mono text-xs text-[var(--danger)]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{execution.error}</span>
          </div>
        )}

        {/* ReDoS Warning Banner */}
        {redosWarning && (
          <div className="border-2 border-[var(--warning)] bg-[var(--card)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 font-mono text-xs text-[var(--warning)]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{redosWarning}</span>
            </div>
            {!forceRunUnsafe && (
              <button
                type="button"
                onClick={() => setForceRunUnsafe(true)}
                className="wb-btn py-1 px-2.5 text-xs border-[var(--warning)] text-[var(--warning)]"
              >
                Run Anyway (250ms guard)
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Split */}
      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {/* Test String Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="regex-test-input"
                  className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]"
                >
                  Test String
                </label>
                <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums">
                  {testText.length.toLocaleString()} chars | {testText.split('\n').length} lines
                </span>
              </div>
              <textarea
                id="regex-test-input"
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                spellCheck={false}
                placeholder="Paste or type text to test your regular expression against..."
                className="wb-textarea font-mono text-xs min-h-[180px]"
              />
            </div>

            {/* Highlighted Match Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Highlighted Match Preview
                </span>
                {execution.ok && execution.truncated && (
                  <span className="font-mono text-[11px] text-[var(--warning)]">
                    Capped at {MAX_MATCHES} matches / 250ms
                  </span>
                )}
              </div>
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all min-h-[160px] max-h-[340px] overflow-auto scrollbar-thin">
                {testText.length === 0 ? (
                  <span className="text-[var(--muted-fg)]">Enter a test string above...</span>
                ) : (
                  highlightedSegments.map((seg, idx) =>
                    seg.matchIdx === -1 ? (
                      <span key={idx}>{seg.text}</span>
                    ) : (
                      <mark
                        key={idx}
                        title={`Match #${seg.matchIdx}`}
                        className={`px-0.5 text-[var(--fg)] border-b-2 ${
                          seg.matchIdx % 2 === 1
                            ? 'bg-red-500/25 border-[var(--primary)]'
                            : 'bg-sky-500/25 border-sky-400'
                        }`}
                      >
                        {seg.text}
                      </mark>
                    )
                  )
                )}
              </div>
            </div>
          </div>
        }
        right={
          <>
            <div className="p-3.5 bg-[var(--bg)]">
              <Segmented
                value={outputTab}
                onChange={setOutputTab}
                options={[
                  { value: 'matches', label: 'Matches & Groups' },
                  { value: 'replace', label: 'Replace' },
                  { value: 'cheatsheet', label: 'Reference' },
                ]}
                columns={3}
              />
            </div>

            {outputTab === 'matches' && (
              <WorkbenchSection
                title="Capture Group Table"
                right={
                  execution.ok && !execution.blocked && execution.matches.length > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        flashCopy(
                          'matches',
                          execution.matches.map((m) => m.value).join('\n')
                        )
                      }
                      className="wb-btn py-1 px-2 text-[11px]"
                    >
                      {copiedId === 'matches' ? (
                        <Check className="w-3 h-3 text-[var(--success)]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Copy Matches
                    </button>
                  ) : null
                }
              >
                {!execution.ok ? (
                  <p className="font-mono text-xs text-[var(--muted-fg)]">
                    Fix the pattern syntax error to inspect matches.
                  </p>
                ) : execution.blocked ? (
                  <p className="font-mono text-xs text-[var(--warning)]">
                    Execution paused by ReDoS guard. Simplify nested quantifiers or click &quot;Run
                    Anyway&quot;.
                  </p>
                ) : execution.matches.length === 0 ? (
                  <div className="border border-[var(--border)] bg-[var(--bg)] p-6 text-center font-mono text-xs text-[var(--muted-fg)]">
                    No matches found.
                  </div>
                ) : (
                  <div className="border border-[var(--border)] bg-[var(--bg)] divide-y divide-[var(--border)] max-h-[430px] overflow-auto scrollbar-thin">
                    {execution.matches.map((m) => (
                      <div key={`${m.index}-${m.start}`} className="p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-[var(--primary)] text-[var(--primary-fg)] shrink-0">
                              #{m.index}
                            </span>
                            <code className="font-mono text-xs font-semibold text-[var(--fg)] truncate">
                              {m.value === '' ? '(empty match)' : m.value}
                            </code>
                          </div>
                          <span className="font-mono text-[11px] text-[var(--muted-fg)] tabular-nums shrink-0">
                            [{m.start}..{m.end}]
                          </span>
                        </div>

                        {m.groups.length > 0 && (
                          <div className="pl-2 border-l-2 border-[var(--border-strong)] space-y-1">
                            {m.groups.map((g, gIdx) => (
                              <div
                                key={gIdx}
                                className="flex items-baseline justify-between gap-2 font-mono text-[11px]"
                              >
                                <span className="text-[var(--primary)] shrink-0">
                                  ${gIdx + 1}
                                </span>
                                <span className="text-[var(--fg)] truncate">
                                  {g === undefined ? (
                                    <em className="text-[var(--muted-fg)]">undefined</em>
                                  ) : (
                                    g
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {m.namedGroups && Object.keys(m.namedGroups).length > 0 && (
                          <div className="pl-2 border-l-2 border-sky-500/60 space-y-1">
                            {Object.entries(m.namedGroups).map(([k, v]) => (
                              <div
                                key={k}
                                className="flex items-baseline justify-between gap-2 font-mono text-[11px]"
                              >
                                <span className="text-sky-400 shrink-0">{k}</span>
                                <span className="text-[var(--fg)] truncate">
                                  {v === undefined ? (
                                    <em className="text-[var(--muted-fg)]">undefined</em>
                                  ) : (
                                    v
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </WorkbenchSection>
            )}

            {outputTab === 'replace' && (
              <WorkbenchSection
                title="Replace Preview"
                right={
                  <button
                    type="button"
                    disabled={!execution.ok || execution.blocked}
                    onClick={() =>
                      execution.ok && flashCopy('replaced', execution.replaced)
                    }
                    className="wb-btn py-1 px-2 text-[11px]"
                  >
                    {copiedId === 'replaced' ? (
                      <Check className="w-3 h-3 text-[var(--success)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Copy Result
                  </button>
                }
              >
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="regex-replace-input"
                      className="font-mono text-[11px] text-[var(--muted-fg)] flex items-center gap-1.5"
                    >
                      <Replace className="w-3 h-3 text-[var(--primary)]" />
                      Replacement template (supports $1, $&amp;, $&lt;name&gt;, $$)
                    </label>
                    <input
                      id="regex-replace-input"
                      type="text"
                      value={replacement}
                      onChange={(e) => setReplacement(e.target.value)}
                      spellCheck={false}
                      placeholder="e.g. [$1]"
                      className="wb-input font-mono text-xs"
                    />
                  </div>

                  <pre className="border border-[var(--border)] bg-[var(--bg)] p-3.5 font-mono text-xs text-[var(--fg)] whitespace-pre-wrap break-all min-h-[260px] max-h-[380px] overflow-auto scrollbar-thin">
                    {execution.ok && !execution.blocked
                      ? execution.replaced
                      : 'Fix pattern errors or bypass ReDoS guard to preview replacement.'}
                  </pre>
                </div>
              </WorkbenchSection>
            )}

            {outputTab === 'cheatsheet' && (
              <WorkbenchSection title="Quick Reference">
                <div className="space-y-1.5 font-mono text-xs">
                  {[
                    ['\\d / \\D', 'Digit [0-9] / Non-digit'],
                    ['\\w / \\W', 'Word char [A-Za-z0-9_] / Non-word'],
                    ['\\s / \\S', 'Whitespace / Non-whitespace'],
                    ['\\b', 'Word boundary'],
                    ['^ / $', 'Start / end of string (or line with m)'],
                    ['(abc)', 'Capturing group ($1, $2...)'],
                    ['(?:abc)', 'Non-capturing group'],
                    ['(?<name>abc)', 'Named capturing group ($<name>)'],
                    ['(?=abc) / (?!abc)', 'Positive / negative lookahead'],
                    ['* / + / ?', '0 or more / 1 or more / optional'],
                    ['{n,m}', 'Between n and m repetitions'],
                  ].map(([tok, desc]) => (
                    <div
                      key={tok}
                      className="grid grid-cols-12 gap-2 py-1 border-b border-[var(--border)] last:border-b-0"
                    >
                      <code className="col-span-5 text-[var(--primary)] font-semibold">{tok}</code>
                      <span className="col-span-7 text-[var(--muted-fg)]">{desc}</span>
                    </div>
                  ))}
                </div>
              </WorkbenchSection>
            )}
          </>
        }
      />
    </WorkbenchFrame>
  );
}
