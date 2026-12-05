/// <reference lib="webworker" />
// Search runs off the main thread. Index = flat list of normalised strings, each pointing back to a
// canonical group (and to the variant it came from), so a hit inside a variant can be surfaced.
import Fuse from 'fuse.js';
import { norm, setS2T, isCjkLike } from './norm';
import type { CoreItem, Filters, Hit, LangFile, Meta, SearchResult } from './types';

declare const self: DedicatedWorkerGlobalScope;

type Field = Hit['field'];
const docText: string[] = [];
const docItem: number[] = [];
const docWeight: number[] = [];
const docField: Field[] = [];
const docLang: (string | undefined)[] = [];
const docVi: (number | undefined)[] = [];

let meta: Meta;
let core: CoreItem[] = [];
const langs = new Map<string, LangFile>();
const lengths = new Map<string, Map<number, number[]>>(); // lang -> item -> text lengths (canon first, then variants)
let synonymIndex = new Map<string, number>();
let vocabFuse: Fuse<string> | null = null;
let vocabDirty = true;

function addDoc(text: string, item: number, weight: number, field: Field, lang?: string, vi?: number) {
  const n = norm(text);
  if (!n) return;
  docText.push(n);
  docItem.push(item);
  docWeight.push(weight);
  docField.push(field);
  docLang.push(lang);
  docVi.push(vi);
}

function indexCore() {
  const styleLabel = (k: string) => meta.styles[k]?.zh ?? k;
  core.forEach((it, i) => {
    addDoc(it.z, i, 10, 'zh', 'zh-Hant');
    it.zv.forEach(([, text], vi) => addDoc(text, i, 7, 'zhVariant', 'zh-Hant', vi));
    const sc = meta.scenarios[it.s];
    const metaText = [sc?.n, meta.domains[it.d]?.zh, styleLabel(it.y), ...it.g].filter(Boolean).join(' ');
    addDoc(metaText, i, 4.5, 'meta');
    if (it.c) addDoc(it.c, i, 3, 'meta');
  });
}

const inflight = new Map<string, Promise<void>>();
function loadLang(code: string): Promise<void> {
  if (code === 'zh-Hant') return Promise.resolve();
  if (!inflight.has(code)) inflight.set(code, loadLangOnce(code));
  return inflight.get(code)!;
}
let dataBase = '/data/';
const dataUrl = (path: string) => `${dataBase}${path}`;

async function loadLangOnce(code: string) {
  const res = await fetch(dataUrl(`lang/${code}.json`));
  const lf = (await res.json()) as LangFile;
  langs.set(code, lf);
  const idIndex = new Map(core.map((c, i) => [c.i, i]));
  const lens = new Map<number, number[]>();
  for (const [id, text] of Object.entries(lf.t)) {
    const i = idIndex.get(id)!;
    addDoc(text, i, 10, 'canon', code);
    lens.set(i, [[...text].length]);
  }
  for (const [id, vs] of Object.entries(lf.v)) {
    const i = idIndex.get(id)!;
    vs.forEach(([kind, text], vi) => {
      addDoc(text, i, kind === 'prefix' ? 3 : 8, 'variant', code, vi);
      if (kind !== 'prefix') {
        if (!lens.has(i)) lens.set(i, []);
        lens.get(i)!.push([...text].length);
      }
    });
  }
  lengths.set(code, lens);
  vocabDirty = true;
}

function buildSynonyms() {
  synonymIndex = new Map();
  meta.synonyms.forEach((g, gi) => g.forEach((w) => synonymIndex.set(norm(w), gi)));
}

function vocab(): Fuse<string> {
  if (vocabFuse && !vocabDirty) return vocabFuse;
  const words = new Set<string>();
  // Latin-script words from the raw language files (spaces still intact there)
  for (const lf of langs.values()) {
    const add = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).forEach((w) => w.length > 2 && !isCjkLike(w) && words.add(w));
    Object.values(lf.t).forEach(add);
    Object.values(lf.v).forEach((vs) => vs.forEach((v) => add(v[1])));
  }
  meta.synonyms.flat().forEach((w) => !isCjkLike(w) && words.add(norm(w)));
  vocabFuse = new Fuse([...words], { threshold: 0.34, distance: 40, minMatchCharLength: 3 });
  vocabDirty = false;
  return vocabFuse;
}

/** Split an unspaced CJK query into known terms (tags, scenarios, synonyms) when it has no direct match. */
let knownTerms: string[] = [];
function buildKnownTerms() {
  const set = new Set<string>();
  meta.synonyms.flat().forEach((w) => set.add(norm(w)));
  meta.scenarios.forEach((s) => set.add(norm(s.n)));
  core.forEach((c) => c.g.forEach((t) => set.add(norm(t))));
  Object.values(meta.styles).forEach((s) => set.add(norm(s.zh)));
  knownTerms = [...set].filter((t) => t.length >= 2).sort((a, b) => b.length - a.length);
}
function segment(token: string): string[] {
  const out: string[] = [];
  let rest = token;
  while (rest.length) {
    const t = knownTerms.find((k) => rest.startsWith(k));
    if (t) { out.push(t); rest = rest.slice(t.length); }
    else { out.push(rest[0]); rest = rest.slice(1); }
  }
  // merge stray single chars back together
  const merged: string[] = [];
  for (const p of out) {
    const last = merged[merged.length - 1];
    if (p.length === 1 && last && last.length === 1) merged[merged.length - 1] = last + p;
    else merged.push(p);
  }
  return merged.filter((p) => p.length >= 2 || out.length === 1);
}

interface Term { t: string; w: number }

function expand(token: string): Term[] {
  const terms: Term[] = [{ t: token, w: 1 }];
  const g = synonymIndex.get(token);
  if (g !== undefined) meta.synonyms[g].forEach((w) => { const n = norm(w); if (n !== token) terms.push({ t: n, w: 0.78 }); });
  return terms;
}

function matchTerms(terms: Term[]): Map<number, { s: number; doc: number }> {
  const best = new Map<number, { s: number; doc: number }>();
  for (let d = 0; d < docText.length; d++) {
    const text = docText[d];
    for (const { t, w } of terms) {
      const at = text.indexOf(t);
      if (at < 0) continue;
      const q = text === t ? 1.25 : at === 0 ? 1.05 : 0.9;
      const s = docWeight[d] * q * w * (t.length >= 2 ? 1 : 0.6);
      const prev = best.get(docItem[d]);
      if (!prev || s > prev.s) best.set(docItem[d], { s, doc: d });
    }
  }
  return best;
}

function cjkFuzzy(token: string): Map<number, { s: number; doc: number }> {
  const grams = new Set<string>();
  for (let i = 0; i < token.length - 1; i++) grams.add(token.slice(i, i + 2));
  const need = Math.max(2, Math.ceil(grams.size * 0.6));
  const best = new Map<number, { s: number; doc: number }>();
  if (grams.size < 2) return best;
  for (let d = 0; d < docText.length; d++) {
    const text = docText[d];
    let c = 0;
    for (const g of grams) if (text.includes(g)) c++;
    if (c >= need) {
      const s = docWeight[d] * 0.55 * (c / grams.size);
      const prev = best.get(docItem[d]);
      if (!prev || s > prev.s) best.set(docItem[d], { s, doc: d });
    }
  }
  return best;
}

function passes(i: number, f: Filters, target: string, favs: Set<string>): boolean | 'missing' {
  const it = core[i];
  if (f.domain && meta.domains[it.d]?.k !== f.domain) return false;
  if (f.scenario !== null && it.s !== f.scenario) return false;
  if (f.styles.length && !f.styles.includes(it.y)) return false;
  if (f.intensity.length && !f.intensity.includes(it.n)) return false;
  if (f.onlyFav && !favs.has(it.i)) return false;
  if (f.tags?.length && !f.tags.every((t) => it.g.includes(t))) return false;
  if (f.maxLen) {
    const lens = target === 'zh-Hant' ? [[...it.z].length, ...it.zv.map((v) => [...v[1]].length)] : lengths.get(target)?.get(i);
    if (!lens || !lens.some((l) => l <= f.maxLen!)) return false;
  }
  if (target !== 'zh-Hant' && langs.has(target) && !langs.get(target)!.t[it.i]) return f.onlyTranslated ? 'missing' : true;
  return true;
}

function defaultOrder(a: number, b: number) {
  const A = core[a], B = core[b];
  if (!!A.o !== !!B.o) return A.o ? 1 : -1;
  return (meta.domains[A.d].order - meta.domains[B.d].order) || a - b;
}

function search(q: string, f: Filters, target: string, favList: string[]): SearchResult {
  const t0 = performance.now();
  const favs = new Set(favList);
  const raw = q.trim();
  let fuzzy = false;
  const allTerms: string[] = [];
  let scored: Map<number, { s: number; doc: number }>;

  if (!raw) {
    scored = new Map(core.map((_, i) => [i, { s: 0, doc: -1 }]));
  } else {
    let tokens = raw.split(/\s+/).map(norm).filter(Boolean);
    const perToken: Map<number, { s: number; doc: number }>[] = [];
    const expandedTokens: string[][] = [];
    for (const tok of tokens) {
      let terms = expand(tok);
      let m = matchTerms(terms);
      if (m.size === 0 && isCjkLike(tok) && tok.length >= 3) {
        // try splitting "陰陽怪氣上司" into known terms, each must match
        const parts = segment(tok);
        if (parts.length > 1) {
          const sub = parts.map((p) => { const ts = expand(p); expandedTokens.push(ts.map((x) => x.t)); return matchTerms(ts); });
          m = intersect(sub);
          terms = [];
        }
      }
      if (m.size === 0) {
        if (isCjkLike(tok)) { m = cjkFuzzy(tok); fuzzy ||= m.size > 0; terms = [{ t: tok, w: 1 }]; }
        else if (tok.length >= 3) {
          const near = vocab().search(tok, { limit: 6 }).map((r) => ({ t: norm(r.item), w: 0.6 }));
          if (near.length) { terms = near; m = matchTerms(near); fuzzy ||= m.size > 0; }
        }
      }
      if (terms.length) expandedTokens.push(terms.map((x) => x.t));
      perToken.push(m);
    }
    expandedTokens.flat().forEach((t) => allTerms.push(t));
    scored = intersect(perToken);
    if (scored.size === 0 && perToken.length > 1) scored = union(perToken, 0.5); // relax to OR
  }

  const hits: Hit[] = [];
  let missingTarget = 0;
  let variantTotal = 0;
  for (const [i, { s, doc }] of scored) {
    const p = passes(i, f, target, favs);
    if (p === false) continue;
    if (p === 'missing') { missingTarget++; continue; }
    const it = core[i];
    let score = s;
    if (raw) {
      if (it.o) score *= 0.85; // seed templates rank below authored phrases
      if (target !== 'zh-Hant' && !langs.get(target)?.t[it.i]) score *= 0.7;
    }
    variantTotal += it.vc[target] ?? 0;
    hits.push(doc < 0
      ? { idx: i, score, field: 'zh' }
      : { idx: i, score, field: docField[doc], lang: docLang[doc], vi: docVi[doc] });
  }
  if (raw) hits.sort((a, b) => b.score - a.score || defaultOrder(a.idx, b.idx));
  else hits.sort((a, b) => defaultOrder(a.idx, b.idx));
  return { q, hits, terms: [...new Set(allTerms)].filter((t) => t.length >= 1), missingTarget, variantTotal, ms: Math.round(performance.now() - t0), fuzzy };
}

function intersect(list: Map<number, { s: number; doc: number }>[]) {
  if (!list.length) return new Map<number, { s: number; doc: number }>();
  const [first, ...rest] = [...list].sort((a, b) => a.size - b.size);
  const out = new Map<number, { s: number; doc: number }>();
  for (const [i, v] of first) {
    let s = v.s;
    let best = v;
    let ok = true;
    for (const m of rest) {
      const o = m.get(i);
      if (!o) { ok = false; break; }
      s += o.s;
      if (o.s > best.s) best = o;
    }
    if (ok) out.set(i, { s, doc: best.doc });
  }
  return out;
}
function union(list: Map<number, { s: number; doc: number }>[], factor: number) {
  const out = new Map<number, { s: number; doc: number }>();
  for (const m of list) for (const [i, v] of m) {
    const prev = out.get(i);
    if (!prev) out.set(i, { s: v.s * factor, doc: v.doc });
    else out.set(i, { s: prev.s + v.s * factor, doc: v.s * factor > prev.s ? v.doc : prev.doc });
  }
  return out;
}

let ready: Promise<void> | null = null;
let pendingQuery: MessageEvent['data'] | null = null;

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'init') {
    const base = typeof msg.base === 'string' && msg.base ? msg.base : '/';
    dataBase = `${base.endsWith('/') ? base : `${base}/`}data/`;
    ready = (async () => {
      const [m, c] = await Promise.all([fetch(dataUrl('meta.json')).then((r) => r.json()), fetch(dataUrl('core.json')).then((r) => r.json())]);
      meta = m; core = c;
      setS2T(meta.s2t);
      buildSynonyms();
      indexCore();
      buildKnownTerms();
      for (const code of msg.langs as string[]) await loadLang(code);
    })();
    await ready;
    self.postMessage({ type: 'ready', langs: [...langs.keys()] });
    if (pendingQuery) { const pq = pendingQuery; pendingQuery = null; self.onmessage!({ data: pq } as MessageEvent); }
    // index every other language in the background so search covers all of them
    for (const l of meta.languages.map((x) => x.code)) {
      if (!langs.has(l) && l !== 'zh-Hant') { await loadLang(l); }
    }
    self.postMessage({ type: 'indexed', langs: [...langs.keys()], docs: docText.length });
    return;
  }
  if (msg.type === 'lang') {
    await ready;
    await loadLang(msg.code);
    self.postMessage({ type: 'langReady', code: msg.code });
    return;
  }
  if (msg.type === 'query') {
    if (!ready) { pendingQuery = msg; return; }
    await ready;
    if (msg.target !== 'zh-Hant' && !langs.has(msg.target)) await loadLang(msg.target);
    const result = search(msg.q, msg.filters, msg.target, msg.favs);
    self.postMessage({ type: 'result', id: msg.id, result });
  }
};
