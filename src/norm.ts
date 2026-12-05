// Shared text normalisation for indexing, querying and highlighting.
// Each source character is normalised on its own so that a match in the normalised string can be
// mapped back to the original text (for highlighting).
//  - NFKC + lowercase (full-width → half-width, Ｅ → e)
//  - simplified → traditional Chinese (corpus-specific char map)
//  - diacritics / combining marks dropped (tôi ≈ toi, が ≈ か) — lenient on purpose
//  - punctuation, symbols and whitespace dropped

let S2T: Record<string, string> = {};
export function setS2T(map: Record<string, string>) {
  S2T = map;
  cache.clear();
}

const cache = new Map<string, string>();
const DROP = /[\s\p{P}\p{S}]/u;

function normChar(ch: string): string {
  let n = cache.get(ch);
  if (n !== undefined) return n;
  n = ch.normalize('NFKC').toLowerCase();
  n = S2T[n] ?? n;
  n = n.normalize('NFD').replace(/\p{M}/gu, '');
  if (DROP.test(n)) n = '';
  cache.set(ch, n);
  return n;
}

export function norm(s: string): string {
  let out = '';
  for (const ch of s) out += normChar(ch);
  return out;
}

/** Normalised text plus, for every normalised UTF-16 unit, the index of its source char. */
export function normWithMap(s: string): { text: string; map: number[] } {
  let text = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of s) {
    const n = normChar(ch);
    for (let k = 0; k < n.length; k++) map.push(i);
    text += n;
    i += ch.length;
  }
  map.push(i);
  return { text, map };
}

const CJK = /[぀-ヿ㐀-鿿가-힯ᄀ-ᇿ฀-๿]/;
export const isCjkLike = (s: string) => CJK.test(s);

/** Ranges [start, end) in the raw string that match any of the normalised terms. */
export function findRanges(raw: string, terms: string[]): [number, number][] {
  if (!terms.length || !raw) return [];
  const { text, map } = normWithMap(raw);
  const ranges: [number, number][] = [];
  for (const t of terms) {
    if (!t) continue;
    let from = 0;
    for (;;) {
      const at = text.indexOf(t, from);
      if (at < 0) break;
      const start = map[at];
      const endSrc = map[at + t.length - 1];
      // extend to the end of the last matched source char
      const next = map.slice(at + t.length).find((x) => x > endSrc);
      ranges.push([start, next ?? raw.length]);
      from = at + t.length;
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
}
