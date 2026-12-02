// Pure calculation & utility engines for Other Tools & Calculators

// ============================================================================
// 1. Password & Passphrase Engine (crypto.getRandomValues, unbiased sampling)
// ============================================================================

export const CHARSET_LOWERCASE = 'abcdefghijklmnopqrstuvwxyz';
export const CHARSET_UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const CHARSET_DIGITS = '0123456789';
export const CHARSET_SYMBOLS = '!@#$%^&*()-=_+?[]{};:,.<>/~';
export const AMBIGUOUS_CHARS = 'Il1O0';

export const PASSWORD_MIN_LENGTH = 4;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSPHRASE_MIN_WORDS = 3;
export const PASSPHRASE_MAX_WORDS = 12;

export interface PasswordSpec {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

export interface PassphraseSpec {
  words: number;
  separator: string;
  capitaliseFirst: boolean;
  trailingDigit: boolean;
}

export type CharKind = 'letter' | 'digit' | 'symbol';

const DIGIT_LOOKUP: Record<string, true> = Object.fromEntries(
  [...CHARSET_DIGITS].map((ch) => [ch, true]),
);
const SYMBOL_LOOKUP: Record<string, true> = Object.fromEntries(
  [...CHARSET_SYMBOLS].map((ch) => [ch, true]),
);

export function charKind(ch: string): CharKind {
  if (ch in DIGIT_LOOKUP) return 'digit';
  if (ch in SYMBOL_LOOKUP) return 'symbol';
  return 'letter';
}

const FULL_UINT32_RANGE = 2 ** 32;

export function cryptoUint32(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0];
}

export function secureIndex(n: number): number {
  if (n < 1) throw new RangeError('n must be at least 1');
  if (n > FULL_UINT32_RANGE) throw new RangeError('n exceeds uint32 range');
  const limit = FULL_UINT32_RANGE - (FULL_UINT32_RANGE % n);
  let value = cryptoUint32();
  while (value >= limit) {
    value = cryptoUint32();
  }
  return value % n;
}

export function buildCharset(spec: PasswordSpec): string {
  let pool = '';
  if (spec.lowercase) pool += CHARSET_LOWERCASE;
  if (spec.uppercase) pool += CHARSET_UPPERCASE;
  if (spec.digits) pool += CHARSET_DIGITS;
  if (spec.symbols) pool += CHARSET_SYMBOLS;
  if (spec.excludeAmbiguous) {
    pool = [...pool].filter((ch) => !AMBIGUOUS_CHARS.includes(ch)).join('');
  }
  return pool;
}

export function generatePassword(spec: PasswordSpec): string {
  const pool = buildCharset(spec);
  if (pool.length === 0) return '';
  const length = Math.round(
    Math.min(PASSWORD_MAX_LENGTH, Math.max(PASSWORD_MIN_LENGTH, spec.length)),
  );
  let out = '';
  for (let i = 0; i < length; i++) {
    out += pool[secureIndex(pool.length)];
  }
  return out;
}

export function passwordEntropy(length: number, poolSize: number): number {
  if (poolSize < 2 || length <= 0) return 0;
  return length * Math.log2(poolSize);
}

export function passphraseEntropy(
  words: number,
  wordlistSize: number,
  trailingDigit: boolean,
): number {
  if (wordlistSize < 2 || words <= 0) return 0;
  return words * Math.log2(wordlistSize) + (trailingDigit ? Math.log2(10) : 0);
}

export interface StrengthInfo {
  label: 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  percent: number;
  tone: 'danger' | 'warning' | 'success';
}

export function strengthBand(bits: number): StrengthInfo {
  if (bits < 40) return { label: 'Weak', percent: Math.max(10, Math.round((bits / 128) * 100)), tone: 'danger' };
  if (bits < 60) return { label: 'Fair', percent: Math.round((bits / 128) * 100), tone: 'warning' };
  if (bits < 90) return { label: 'Strong', percent: Math.round((bits / 128) * 100), tone: 'success' };
  return { label: 'Very Strong', percent: Math.min(100, Math.round((bits / 128) * 100)), tone: 'success' };
}

export function estimateCrackTime(bits: number): string {
  if (bits <= 0) return 'Instant';
  // Assumes an offline fast-hash GPU cluster at 10^10 guesses/sec (average 2^(bits-1) guesses)
  const guessesPerSec = 1e10;
  const log10Seconds = (bits - 1) * Math.LOG10E * Math.LN2 - Math.log10(guessesPerSec);
  if (log10Seconds < 0) return 'Under 1 second';
  const seconds = Math.pow(10, Math.min(log10Seconds, 30));
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} seconds`;
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.round(minutes)} minutes`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)} hours`;
  const days = hours / 24;
  if (days < 365.25) return `${Math.round(days)} days`;
  const years = days / 365.25;
  if (years < 1000) return `${Math.round(years)} years`;
  if (years < 1e6) return `${(years / 1000).toFixed(1)}k years`;
  if (years < 1e9) return `${(years / 1e6).toFixed(1)}M years`;
  if (years < 1e12) return `${(years / 1e9).toFixed(1)}B years`;
  return 'Centuries+ (>1T years)';
}

// Curated offline Diceware-style word list (512 distinct unambiguous English words, 9 bits/word)
export const PASSPHRASE_WORDS: readonly string[] = [
  'acorn', 'actor', 'adapt', 'adobe', 'agent', 'agile', 'aging', 'agony',
  'ahead', 'aisle', 'alarm', 'album', 'alert', 'algae', 'alias', 'alibi',
  'alien', 'align', 'alike', 'alive', 'alley', 'allow', 'alloy', 'aloft',
  'alone', 'alpha', 'altar', 'alter', 'amber', 'amend', 'amino', 'amiss',
  'among', 'ample', 'amuse', 'angel', 'anger', 'angle', 'angry', 'angst',
  'anime', 'ankle', 'annex', 'anode', 'antic', 'anvil', 'aorta', 'apart',
  'aphid', 'apple', 'apply', 'apron', 'aptly', 'arbor', 'ardor', 'arena',
  'argue', 'arise', 'armor', 'aroma', 'arose', 'array', 'arrow', 'arson',
  'ascot', 'ashen', 'aside', 'askew', 'aspen', 'asset', 'atlas', 'atoll',
  'atone', 'attic', 'audio', 'audit', 'augur', 'aunty', 'avail', 'avert',
  'avian', 'avoid', 'await', 'awake', 'award', 'aware', 'awash', 'awful',
  'axiom', 'azure', 'bacon', 'badge', 'badly', 'bagel', 'baggy', 'baker',
  'balmy', 'banal', 'banjo', 'barge', 'baron', 'basal', 'basic', 'basil',
  'basin', 'basis', 'baste', 'batch', 'bathe', 'baton', 'bayou', 'beach',
  'beady', 'beard', 'beast', 'beech', 'beefy', 'began', 'begin', 'begun',
  'being', 'belch', 'belie', 'belle', 'belly', 'below', 'bench', 'beret',
  'berry', 'berth', 'beset', 'betel', 'bevel', 'bezel', 'bible', 'bicep',
  'biddy', 'biked', 'bilge', 'binge', 'bingo', 'biome', 'birch', 'birth',
  'bison', 'bitty', 'black', 'blade', 'blame', 'bland', 'blank', 'blare',
  'blast', 'blaze', 'bleak', 'bleat', 'bleed', 'bleep', 'blend', 'bless',
  'blimp', 'blind', 'blink', 'bliss', 'blitz', 'bloat', 'block', 'bloke',
  'blond', 'blood', 'bloom', 'blown', 'bluer', 'bluff', 'blunt', 'blurb',
  'blurt', 'blush', 'board', 'boast', 'bobby', 'boney', 'bongo', 'bonus',
  'booby', 'boost', 'booth', 'booty', 'booze', 'boozy', 'borax', 'borne',
  'bosom', 'bossy', 'botch', 'bough', 'boule', 'bound', 'bowel', 'boxer',
  'brace', 'braid', 'brain', 'brake', 'brand', 'brash', 'brass', 'brave',
  'bravo', 'brawl', 'brawn', 'bread', 'break', 'breed', 'briar', 'bribe',
  'brick', 'bride', 'brief', 'brine', 'bring', 'brink', 'briny', 'brisk',
  'broad', 'broil', 'broke', 'brood', 'brook', 'broom', 'broth', 'brown',
  'brunt', 'brush', 'brute', 'buddy', 'budge', 'buggy', 'bugle', 'build',
  'built', 'bulge', 'bulky', 'bully', 'bunch', 'bunny', 'burly', 'burnt',
  'burst', 'bused', 'bushy', 'butch', 'butte', 'buxom', 'buyer', 'bylaw',
  'cabal', 'cabby', 'cabin', 'cable', 'cacao', 'cache', 'cacti', 'caddy',
  'cadet', 'cagey', 'cairn', 'camel', 'cameo', 'canal', 'candy', 'canny',
  'canoe', 'canon', 'caper', 'caput', 'carat', 'cargo', 'carol', 'carry',
  'carve', 'caste', 'catch', 'cater', 'catty', 'caulk', 'cause', 'cavil',
  'cease', 'cedar', 'cello', 'chafe', 'chaff', 'chain', 'chair', 'chalk',
  'champ', 'chant', 'chaos', 'chard', 'charm', 'chart', 'chase', 'chasm',
  'cheap', 'cheat', 'check', 'cheek', 'cheer', 'chess', 'chest', 'chick',
  'chide', 'chief', 'child', 'chili', 'chill', 'chime', 'china', 'chirp',
  'chock', 'choir', 'choke', 'chord', 'chore', 'chose', 'chuck', 'chump',
  'chunk', 'churn', 'chute', 'cider', 'cigar', 'cinch', 'circa', 'civic',
  'civil', 'clack', 'claim', 'clamp', 'clang', 'clank', 'clash', 'clasp',
  'class', 'clean', 'clear', 'cleat', 'cleft', 'clerk', 'click', 'cliff',
  'climb', 'cling', 'clink', 'cloak', 'clock', 'clone', 'close', 'cloth',
  'cloud', 'clout', 'clove', 'clown', 'cluck', 'clued', 'clump', 'clung',
  'coach', 'coast', 'cobra', 'cocoa', 'colon', 'color', 'comet', 'comfy',
  'comic', 'comma', 'conch', 'condo', 'conic', 'copse', 'coral', 'corer',
  'corny', 'couch', 'cough', 'could', 'count', 'coupe', 'court', 'coven',
  'cover', 'covet', 'covey', 'cower', 'coyly', 'crack', 'craft', 'cramp',
  'crane', 'crank', 'crash', 'crass', 'crate', 'crave', 'crawl', 'craze',
  'crazy', 'creak', 'cream', 'credo', 'creed', 'creek', 'creep', 'creme',
  'crepe', 'crept', 'cress', 'crest', 'crick', 'cried', 'crier', 'crime',
  'crimp', 'crisp', 'croak', 'crock', 'crone', 'crony', 'crook', 'cross',
  'croup', 'crowd', 'crown', 'crude', 'cruel', 'crumb', 'crump', 'crush',
  'crust', 'crypt', 'cubic', 'cumin', 'curio', 'curly', 'curry', 'curse',
  'curve', 'curvy', 'cutie', 'cyber', 'cycle', 'cynic', 'daddy', 'daily',
  'dairy', 'daisy', 'dally', 'dance', 'dandy', 'datum', 'daunt', 'dealt',
  'death', 'debar', 'debit', 'debug', 'debut', 'decal', 'decay', 'decor',
  'decoy', 'decry', 'defer', 'deign', 'deity', 'delay', 'delta', 'delve',
  'demon', 'demur', 'denim', 'dense', 'depot', 'depth', 'derby', 'deter',
  'detox', 'deuce', 'devil', 'diary', 'dicey', 'digit', 'dilly', 'dimly',
  'diner', 'dingo', 'dingy', 'diode', 'dirge', 'dirty', 'disco', 'ditch',
  'ditto', 'ditty', 'diver', 'dizzy', 'dodge', 'dodgy', 'dogma', 'doing',
  'dolly', 'donor', 'donut', 'dopey', 'doubt', 'dough', 'dowdy', 'dowel',
  'downy', 'dowry', 'dozen', 'draft', 'drain', 'drake', 'drama', 'drank',
  'drape', 'drawl', 'drawn', 'dread', 'dream', 'dress', 'dried', 'drier',
];

export function buildPassphrase(
  spec: PassphraseSpec,
  wordlist: readonly string[] = PASSPHRASE_WORDS,
): string {
  if (wordlist.length === 0) return '';
  const count = Math.round(
    Math.min(PASSPHRASE_MAX_WORDS, Math.max(PASSPHRASE_MIN_WORDS, spec.words)),
  );
  const picked: string[] = [];
  for (let i = 0; i < count; i++) {
    picked.push(wordlist[secureIndex(wordlist.length)]);
  }
  if (spec.capitaliseFirst && picked.length > 0) {
    picked[0] = picked[0].charAt(0).toUpperCase() + picked[0].slice(1);
  }
  let out = picked.join(spec.separator);
  if (spec.trailingDigit) {
    out += String(secureIndex(10));
  }
  return out;
}

// ============================================================================
// 2. Classical Cipher & Auto-Detect Engine
// ============================================================================

export function caesarShift(text: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + s) % 26) + base);
  });
}

export function rot13(text: string): string {
  return caesarShift(text, 13);
}

export function atbash(text: string): string {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(base + (25 - (ch.charCodeAt(0) - base)));
  });
}

export function vigenere(text: string, key: string, mode: 'encode' | 'decode'): string {
  const cleanKey = key.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!cleanKey) return text;
  let ki = 0;
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    const kShift = cleanKey.charCodeAt(ki % cleanKey.length) - 65;
    ki++;
    const delta = mode === 'encode' ? kShift : 26 - kShift;
    return String.fromCharCode(((ch.charCodeAt(0) - base + delta) % 26) + base);
  });
}

const MORSE_MAP: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.',
  H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.',
  O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-',
  V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--',
  '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...',
  ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-',
  '"': '.-..-.', '$': '...-..-', '@': '.--.-.',
};

const REVERSE_MORSE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_MAP).map(([char, code]) => [code, char]),
);

export function textToMorse(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word) =>
      [...word.toUpperCase()]
        .map((ch) => MORSE_MAP[ch] ?? '')
        .filter(Boolean)
        .join(' '),
    )
    .filter(Boolean)
    .join(' / ');
}

export function morseToText(morse: string): string {
  return morse
    .trim()
    .split(/\s*\/\s*|\s{3,}/)
    .map((word) =>
      word
        .trim()
        .split(/\s+/)
        .map((code) => REVERSE_MORSE_MAP[code] ?? '?')
        .join(''),
    )
    .join(' ');
}

export function textToBinary(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return Array.from(bytes, (b) => b.toString(2).padStart(8, '0')).join(' ');
}

export function binaryToText(bin: string): string {
  const cleaned = bin.replace(/[^01\s]/g, '').trim();
  if (!cleaned) return '';
  const chunks = cleaned.includes(' ')
    ? cleaned.split(/\s+/)
    : cleaned.match(/.{1,8}/g) || [];
  const bytes = new Uint8Array(
    chunks.map((c) => parseInt(c.padEnd(8, '0').slice(0, 8), 2)),
  );
  return new TextDecoder().decode(bytes);
}

const ENGLISH_FREQ: Record<string, number> = {
  A: 8.167, B: 1.492, C: 2.782, D: 4.253, E: 12.702, F: 2.228, G: 2.015,
  H: 6.094, I: 6.966, J: 0.153, K: 0.772, L: 4.025, M: 2.406, N: 6.749,
  O: 7.507, P: 1.929, Q: 0.095, R: 5.987, S: 6.327, T: 9.056, U: 2.758,
  V: 0.978, W: 2.360, X: 0.150, Y: 1.974, Z: 0.074,
};

const COMMON_ENGLISH_WORDS = new Set([
  'THE', 'BE', 'TO', 'OF', 'AND', 'A', 'IN', 'THAT', 'HAVE', 'I', 'IT', 'FOR',
  'NOT', 'ON', 'WITH', 'HE', 'AS', 'YOU', 'DO', 'AT', 'THIS', 'BUT', 'HIS',
  'BY', 'FROM', 'THEY', 'WE', 'SAY', 'HER', 'SHE', 'OR', 'AN', 'WILL', 'MY',
  'ONE', 'ALL', 'WOULD', 'THERE', 'THEIR', 'WHAT', 'SO', 'UP', 'OUT', 'IF',
  'ABOUT', 'WHO', 'GET', 'WHICH', 'GO', 'ME', 'WHEN', 'MAKE', 'CAN', 'LIKE',
  'TIME', 'NO', 'JUST', 'HIM', 'KNOW', 'TAKE', 'PEOPLE', 'INTO', 'YEAR',
  'YOUR', 'GOOD', 'SOME', 'COULD', 'THEM', 'SEE', 'OTHER', 'THAN', 'THEN',
  'NOW', 'LOOK', 'ONLY', 'COME', 'ITS', 'OVER', 'THINK', 'ALSO', 'BACK',
  'AFTER', 'USE', 'TWO', 'HOW', 'OUR', 'WORK', 'FIRST', 'WELL', 'WAY',
  'EVEN', 'NEW', 'WANT', 'BECAUSE', 'ANY', 'THESE', 'GIVE', 'DAY', 'MOST',
  'IS', 'ARE', 'WAS', 'WERE', 'HAS', 'HAD', 'HELLO', 'WORLD', 'QUICK',
  'BROWN', 'FOX', 'JUMPS', 'LAZY', 'DOG',
]);

export function scoreEnglishText(text: string): number {
  const upper = text.toUpperCase();
  const letters = upper.replace(/[^A-Z]/g, '');
  if (letters.length === 0) return 0;

  let freqScore = 0;
  for (let i = 0; i < letters.length; i++) {
    freqScore += ENGLISH_FREQ[letters[i]] ?? 0;
  }
  const avgFreq = freqScore / letters.length; // ~6.5-8.0 for good English

  const words = upper.split(/[^A-Z]+/).filter(Boolean);
  let wordHits = 0;
  for (const w of words) {
    if (COMMON_ENGLISH_WORDS.has(w)) wordHits++;
  }
  const wordBonus = words.length > 0 ? (wordHits / words.length) * 15 : 0;

  // Penalize non-printable characters heavily
  let nonPrintable = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 32 && code !== 10 && code !== 13 && code !== 9) nonPrintable++;
  }

  return avgFreq + wordBonus - nonPrintable * 10;
}

export interface AutoDetectCandidate {
  method: string;
  detail: string;
  plaintext: string;
  score: number;
}

export function autoDetectCipher(input: string): AutoDetectCandidate[] {
  const trimmed = input.trim();
  if (!trimmed) return [];

  const candidates: AutoDetectCandidate[] = [];

  // Check Morse code
  if (/^[.\-/\s]+$/.test(trimmed) && (trimmed.includes('.') || trimmed.includes('-'))) {
    const decoded = morseToText(trimmed);
    if (decoded) {
      candidates.push({
        method: 'Morse Code',
        detail: 'International Morse -> Text',
        plaintext: decoded,
        score: scoreEnglishText(decoded) + 12,
      });
    }
  }

  // Check Binary
  if (/^[01\s]+$/.test(trimmed) && trimmed.replace(/\s+/g, '').length >= 8) {
    try {
      const decoded = binaryToText(trimmed);
      if (decoded && /[\x20-\x7E]/.test(decoded)) {
        candidates.push({
          method: 'Binary (8-bit)',
          detail: 'Binary -> UTF-8 Text',
          plaintext: decoded,
          score: scoreEnglishText(decoded) + 12,
        });
      }
    } catch {
      // ignore invalid binary
    }
  }

  // Try all Caesar shifts 1..25 (decoding means shifting backwards by k)
  for (let shift = 1; shift <= 25; shift++) {
    const decoded = caesarShift(trimmed, -shift);
    const label = shift === 13 ? 'ROT13' : `Caesar Shift +${shift}`;
    const detail = shift === 13 ? 'Symmetric 13-letter shift' : `Decode by shifting -${shift}`;
    candidates.push({
      method: label,
      detail,
      plaintext: decoded,
      score: scoreEnglishText(decoded),
    });
  }

  // Try Atbash
  const atbashDecoded = atbash(trimmed);
  candidates.push({
    method: 'Atbash',
    detail: 'Reversed alphabet (A <-> Z)',
    plaintext: atbashDecoded,
    score: scoreEnglishText(atbashDecoded),
  });

  return candidates.sort((a, b) => b.score - a.score).slice(0, 8);
}

// ============================================================================
// 3. Text Scratchpad Manipulation Engine
// ============================================================================

export type TextTransformAction =
  | 'sort-asc'
  | 'sort-desc'
  | 'dedupe'
  | 'trim'
  | 'remove-empty'
  | 'upper'
  | 'lower'
  | 'title'
  | 'camel'
  | 'snake';

export function applyTextAction(text: string, action: TextTransformAction): string {
  switch (action) {
    case 'sort-asc':
      return text.split('\n').sort((a, b) => a.localeCompare(b)).join('\n');
    case 'sort-desc':
      return text.split('\n').sort((a, b) => b.localeCompare(a)).join('\n');
    case 'dedupe': {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const line of text.split('\n')) {
        if (!seen.has(line)) {
          seen.add(line);
          out.push(line);
        }
      }
      return out.join('\n');
    }
    case 'trim':
      return text.split('\n').map((l) => l.trim()).join('\n');
    case 'remove-empty':
      return text.split('\n').filter((l) => l.trim().length > 0).join('\n');
    case 'upper':
      return text.toUpperCase();
    case 'lower':
      return text.toLowerCase();
    case 'title':
      return text.replace(/\b([a-zA-Z])([a-zA-Z']*)/g, (_, first: string, rest: string) =>
        first.toUpperCase() + rest.toLowerCase(),
      );
    case 'camel':
      return text
        .split('\n')
        .map((line) => {
          const words = line.trim().split(/[\s\-_]+/).filter(Boolean);
          if (words.length === 0) return '';
          return words
            .map((w, i) =>
              i === 0
                ? w.toLowerCase()
                : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
            )
            .join('');
        })
        .join('\n');
    case 'snake':
      return text
        .split('\n')
        .map((line) =>
          line
            .trim()
            .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
            .replace(/[\s\-]+/g, '_')
            .toLowerCase(),
        )
        .join('\n');
  }
}

export function findAndReplaceText(
  text: string,
  find: string,
  replace: string,
  options: { matchCase: boolean; useRegex: boolean },
): { result: string; count: number; error?: string } {
  if (!find) return { result: text, count: 0 };
  try {
    const flags = options.matchCase ? 'g' : 'gi';
    const pattern = options.useRegex
      ? new RegExp(find, flags)
      : new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
    let count = 0;
    const result = text.replace(pattern, () => {
      count++;
      return replace;
    });
    return { result, count };
  } catch (err) {
    return { result: text, count: 0, error: (err as Error).message };
  }
}

// ============================================================================
// 4. URL Shortener Helpers (100% compatible with existing app/url-shortener)
// ============================================================================

export function encodeShortUrlParam(url: string): string {
  try {
    return btoa(encodeURIComponent(url))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  } catch {
    return encodeURIComponent(url);
  }
}

export function decodeShortUrlParam(encoded: string): string {
  try {
    let base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) {
      base64 += '=';
    }
    return decodeURIComponent(atob(base64));
  } catch {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return '';
    }
  }
}

// ============================================================================
// 5. Base Converter (BigInt arbitrary-precision integer bases)
// ============================================================================

export type RadixBase = 2 | 8 | 10 | 16;

export interface BaseConversionResult {
  decimal: string;
  hex: string;
  binary: string;
  octal: string;
  bitLength: number;
  byteLength: number;
  fitsSigned64: boolean;
  fitsUnsigned64: boolean;
  asciiPreview: string;
}

export function parseBigIntBase(raw: string, base: RadixBase): bigint | null {
  let s = raw.trim().replace(/[\s_]/g, '');
  if (!s) return null;

  let negative = false;
  if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (!s) return null;

  if (base === 16) s = s.replace(/^0x/i, '');
  if (base === 2) s = s.replace(/^0b/i, '');
  if (base === 8) s = s.replace(/^0o/i, '');
  if (!s) return null;

  const validators: Record<RadixBase, RegExp> = {
    2: /^[01]+$/,
    8: /^[0-7]+$/,
    10: /^[0-9]+$/,
    16: /^[0-9a-fA-F]+$/,
  };
  if (!validators[base].test(s)) return null;

  try {
    let val: bigint;
    if (base === 10) {
      val = BigInt(s);
    } else if (base === 16) {
      val = BigInt('0x' + s);
    } else if (base === 8) {
      val = BigInt('0o' + s);
    } else {
      val = BigInt('0b' + s);
    }
    return negative ? -val : val;
  } catch {
    return null;
  }
}

const MIN_I64 = -(BigInt(1) << BigInt(63));
const MAX_I64 = (BigInt(1) << BigInt(63)) - BigInt(1);
const MAX_U64 = (BigInt(1) << BigInt(64)) - BigInt(1);

export function formatBigIntBases(val: bigint): BaseConversionResult {
  const absVal = val < BigInt(0) ? -val : val;
  const binAbs = absVal.toString(2);
  const bitLength = absVal === BigInt(0) ? 1 : binAbs.length;
  const byteLength = Math.ceil(bitLength / 8);

  // ASCII preview from bytes (big-endian)
  const hexAbs = absVal.toString(16);
  const paddedHex = hexAbs.length % 2 === 1 ? '0' + hexAbs : hexAbs;
  let asciiPreview = '';
  for (let i = 0; i < paddedHex.length; i += 2) {
    const byte = parseInt(paddedHex.slice(i, i + 2), 16);
    asciiPreview += byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '.';
  }

  return {
    decimal: val.toString(10),
    hex: (val < BigInt(0) ? '-' : '') + absVal.toString(16).toUpperCase(),
    binary: (val < BigInt(0) ? '-' : '') + binAbs,
    octal: (val < BigInt(0) ? '-' : '') + absVal.toString(8),
    bitLength,
    byteLength,
    fitsSigned64: val >= MIN_I64 && val <= MAX_I64,
    fitsUnsigned64: val >= BigInt(0) && val <= MAX_U64,
    asciiPreview,
  };
}

// ============================================================================
// 6. Encoding & Hashing Helpers
// ============================================================================

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToUtf8(b64: string): string {
  const normalized = b64.trim().replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

const HTML_ENTITY_ENCODE: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function encodeHtmlEntities(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ENTITY_ENCODE[ch]);
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
  copy: '\u00A9',
  reg: '\u00AE',
  trade: '\u2122',
  mdash: '\u2014',
  ndash: '\u2013',
  hellip: '\u2026',
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return NAMED_HTML_ENTITIES[entity] ?? full;
  });
}

function bufferToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computeWebCryptoHashes(text: string): Promise<{
  sha1: string;
  sha256: string;
  sha512: string;
}> {
  const data = new TextEncoder().encode(text);
  const [sha1Buf, sha256Buf, sha512Buf] = await Promise.all([
    crypto.subtle.digest('SHA-1', data),
    crypto.subtle.digest('SHA-256', data),
    crypto.subtle.digest('SHA-512', data),
  ]);
  return {
    sha1: bufferToHex(sha1Buf),
    sha256: bufferToHex(sha256Buf),
    sha512: bufferToHex(sha512Buf),
  };
}

// ============================================================================
// 7. Time Calculator Helpers
// ============================================================================

export interface TimeZoneEntry {
  id: string;
  label: string;
  timeZone?: string;
}

export const TARGET_TIMEZONES: TimeZoneEntry[] = [
  { id: 'local', label: 'Local System' },
  { id: 'utc', label: 'UTC', timeZone: 'UTC' },
  { id: 'bangkok', label: 'Bangkok (ICT)', timeZone: 'Asia/Bangkok' },
  { id: 'tokyo', label: 'Tokyo (JST)', timeZone: 'Asia/Tokyo' },
  { id: 'london', label: 'London (GMT/BST)', timeZone: 'Europe/London' },
  { id: 'new_york', label: 'New York (ET)', timeZone: 'America/New_York' },
];

export function formatInTimezone(date: Date, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toUTCString();
  }
}

export function parseTimeInput(raw: string, epochUnit: 'auto' | 's' | 'ms' = 'auto'): Date | null {
  const s = raw.trim();
  if (!s) return null;

  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (!Number.isFinite(num)) return null;
    let ms: number;
    if (epochUnit === 's') {
      ms = num * 1000;
    } else if (epochUnit === 'ms') {
      ms = num;
    } else {
      // Auto: >= 1e12 (or <= -1e12) treated as ms, otherwise seconds
      ms = Math.abs(num) >= 1e12 ? num : num * 1000;
    }
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface DateDiffBreakdown {
  totalMs: number;
  direction: 'after' | 'before' | 'same';
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalHours: number;
  totalMinutes: number;
  totalSeconds: number;
}

export function diffDates(start: Date, end: Date): DateDiffBreakdown {
  const rawMs = end.getTime() - start.getTime();
  const absMs = Math.abs(rawMs);
  const direction = rawMs > 0 ? 'after' : rawMs < 0 ? 'before' : 'same';

  const totalSeconds = Math.floor(absMs / 1000);
  const totalMinutes = Math.floor(absMs / 60000);
  const totalHours = Math.floor(absMs / 3600000);

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    totalMs: rawMs,
    direction,
    days,
    hours,
    minutes,
    seconds,
    totalHours,
    totalMinutes,
    totalSeconds,
  };
}

export type TimeOffsetUnit = 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'months' | 'years';

export function addTimeOffset(
  base: Date,
  amount: number,
  unit: TimeOffsetUnit,
  op: 'add' | 'subtract',
): Date {
  const sign = op === 'add' ? 1 : -1;
  const delta = sign * amount;
  const next = new Date(base.getTime());

  switch (unit) {
    case 'seconds':
      next.setTime(next.getTime() + delta * 1000);
      break;
    case 'minutes':
      next.setTime(next.getTime() + delta * 60_000);
      break;
    case 'hours':
      next.setTime(next.getTime() + delta * 3_600_000);
      break;
    case 'days':
      next.setTime(next.getTime() + delta * 86_400_000);
      break;
    case 'weeks':
      next.setTime(next.getTime() + delta * 7 * 86_400_000);
      break;
    case 'months':
      next.setMonth(next.getMonth() + delta);
      break;
    case 'years':
      next.setFullYear(next.getFullYear() + delta);
      break;
  }
  return next;
}

// ============================================================================
// 8. Unit Converter Engine (8 Categories, Bidirectional)
// ============================================================================

export type UnitCategoryKey =
  | 'length'
  | 'weight'
  | 'temperature'
  | 'area'
  | 'volume'
  | 'speed'
  | 'data'
  | 'time';

export interface UnitDef {
  id: string;
  name: string;
  symbol: string;
  toBase: (v: number) => number;
  fromBase: (v: number) => number;
}

export interface UnitCategoryDef {
  id: UnitCategoryKey;
  label: string;
  units: UnitDef[];
}

function linearUnit(id: string, name: string, symbol: string, factorToBase: number): UnitDef {
  return {
    id,
    name,
    symbol,
    toBase: (v) => v * factorToBase,
    fromBase: (v) => v / factorToBase,
  };
}

export const UNIT_CATEGORIES: UnitCategoryDef[] = [
  {
    id: 'length',
    label: 'Length',
    units: [
      linearUnit('mm', 'Millimetre', 'mm', 0.001),
      linearUnit('cm', 'Centimetre', 'cm', 0.01),
      linearUnit('m', 'Metre', 'm', 1),
      linearUnit('km', 'Kilometre', 'km', 1000),
      linearUnit('in', 'Inch', 'in', 0.0254),
      linearUnit('ft', 'Foot', 'ft', 0.3048),
      linearUnit('yd', 'Yard', 'yd', 0.9144),
      linearUnit('mi', 'Mile', 'mi', 1609.344),
      linearUnit('nmi', 'Nautical Mile', 'nmi', 1852),
    ],
  },
  {
    id: 'weight',
    label: 'Weight / Mass',
    units: [
      linearUnit('mg', 'Milligram', 'mg', 1e-6),
      linearUnit('g', 'Gram', 'g', 0.001),
      linearUnit('kg', 'Kilogram', 'kg', 1),
      linearUnit('t', 'Metric Tonne', 't', 1000),
      linearUnit('oz', 'Ounce', 'oz', 0.028349523125),
      linearUnit('lb', 'Pound', 'lb', 0.45359237),
      linearUnit('st', 'Stone', 'st', 6.35029318),
    ],
  },
  {
    id: 'temperature',
    label: 'Temperature',
    units: [
      { id: 'c', name: 'Celsius', symbol: 'C', toBase: (v) => v, fromBase: (v) => v },
      { id: 'f', name: 'Fahrenheit', symbol: 'F', toBase: (v) => ((v - 32) * 5) / 9, fromBase: (v) => (v * 9) / 5 + 32 },
      { id: 'k', name: 'Kelvin', symbol: 'K', toBase: (v) => v - 273.15, fromBase: (v) => v + 273.15 },
    ],
  },
  {
    id: 'area',
    label: 'Area',
    units: [
      linearUnit('mm2', 'Square Millimetre', 'mm2', 1e-6),
      linearUnit('cm2', 'Square Centimetre', 'cm2', 1e-4),
      linearUnit('m2', 'Square Metre', 'm2', 1),
      linearUnit('ha', 'Hectare', 'ha', 10_000),
      linearUnit('km2', 'Square Kilometre', 'km2', 1_000_000),
      linearUnit('in2', 'Square Inch', 'in2', 0.00064516),
      linearUnit('ft2', 'Square Foot', 'ft2', 0.09290304),
      linearUnit('yd2', 'Square Yard', 'yd2', 0.83612736),
      linearUnit('acre', 'Acre', 'ac', 4046.8564224),
      linearUnit('mi2', 'Square Mile', 'mi2', 2_589_988.110336),
    ],
  },
  {
    id: 'volume',
    label: 'Volume',
    units: [
      linearUnit('ml', 'Millilitre', 'mL', 0.001),
      linearUnit('l', 'Litre', 'L', 1),
      linearUnit('m3', 'Cubic Metre', 'm3', 1000),
      linearUnit('tsp', 'US Teaspoon', 'tsp', 0.00492892159375),
      linearUnit('tbsp', 'US Tablespoon', 'tbsp', 0.01478676478125),
      linearUnit('fl_oz', 'US Fluid Ounce', 'fl oz', 0.0295735295625),
      linearUnit('cup', 'US Cup', 'cup', 0.2365882365),
      linearUnit('pt', 'US Pint', 'pt', 0.473176473),
      linearUnit('qt', 'US Quart', 'qt', 0.946352946),
      linearUnit('gal', 'US Gallon', 'gal', 3.785411784),
    ],
  },
  {
    id: 'speed',
    label: 'Speed',
    units: [
      linearUnit('mps', 'Metres / second', 'm/s', 1),
      linearUnit('kmh', 'Kilometres / hour', 'km/h', 1 / 3.6),
      linearUnit('mph', 'Miles / hour', 'mph', 0.44704),
      linearUnit('knot', 'Knot', 'kn', 0.5144444444),
      linearUnit('fps', 'Feet / second', 'ft/s', 0.3048),
      linearUnit('mach', 'Mach (sea level)', 'Ma', 340.29),
    ],
  },
  {
    id: 'data',
    label: 'Data Storage',
    units: [
      linearUnit('bit', 'Bit', 'b', 0.125),
      linearUnit('kbit', 'Kilobit', 'Kb', 125),
      linearUnit('mbit', 'Megabit', 'Mb', 125_000),
      linearUnit('gbit', 'Gigabit', 'Gb', 125_000_000),
      linearUnit('b', 'Byte', 'B', 1),
      linearUnit('kb', 'Kilobyte (SI 10^3)', 'KB', 1000),
      linearUnit('mb', 'Megabyte (SI 10^6)', 'MB', 1_000_000),
      linearUnit('gb', 'Gigabyte (SI 10^9)', 'GB', 1_000_000_000),
      linearUnit('tb', 'Terabyte (SI 10^12)', 'TB', 1_000_000_000_000),
      linearUnit('kib', 'Kibibyte (2^10)', 'KiB', 1024),
      linearUnit('mib', 'Mebibyte (2^20)', 'MiB', 1024 ** 2),
      linearUnit('gib', 'Gibibyte (2^30)', 'GiB', 1024 ** 3),
      linearUnit('tib', 'Tebibyte (2^40)', 'TiB', 1024 ** 4),
    ],
  },
  {
    id: 'time',
    label: 'Time',
    units: [
      linearUnit('ms', 'Millisecond', 'ms', 0.001),
      linearUnit('s', 'Second', 's', 1),
      linearUnit('min', 'Minute', 'min', 60),
      linearUnit('h', 'Hour', 'h', 3600),
      linearUnit('d', 'Day', 'd', 86_400),
      linearUnit('wk', 'Week', 'wk', 604_800),
      linearUnit('mo', 'Month (30d)', 'mo', 2_592_000),
      linearUnit('yr', 'Year (365.25d)', 'yr', 31_557_600),
    ],
  },
];

export function convertUnitValue(
  category: UnitCategoryDef,
  value: number,
  fromId: string,
  toId: string,
): number | null {
  if (!Number.isFinite(value)) return null;
  const from = category.units.find((u) => u.id === fromId);
  const to = category.units.find((u) => u.id === toId);
  if (!from || !to) return null;
  const base = from.toBase(value);
  return to.fromBase(base);
}

export function formatConvertedNumber(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e12 || (abs > 0 && abs < 1e-7)) {
    return n.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return Number(n.toPrecision(10)).toString();
}
