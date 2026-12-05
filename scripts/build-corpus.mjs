// Build the runtime corpus from corpus/modules/**/*.td and corpus/i18n/<lang>/*.tsv
//   - validates records, runs duplicate / template / script QA
//   - derives zh-Hans with OpenCC (marked "auto", never "verified")
//   - computes related phrases (different meaning, similar situation)
//   - writes public/data/{meta,core}.json + public/data/lang/<code>.json + corpus/reports/qa.json
import fs from 'node:fs';
import path from 'node:path';
import * as OpenCC from 'opencc-js';
import { parseTd, normLang } from './lib/td-format.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const P = (...p) => path.join(root, ...p);
const readJson = (p) => JSON.parse(fs.readFileSync(P(p), 'utf8'));
const verbose = process.argv.includes('--qa');

const languages = readJson('corpus/config/languages.json');
const taxonomy = readJson('corpus/config/taxonomy.json');
const synonyms = readJson('corpus/config/synonyms.json');
const LANG_CODES = languages.map((l) => l.code);
const PRIORITY = languages.filter((l) => l.tier === 'priority').map((l) => l.code);

const errors = [];
const warnings = [];

// ---------- 1. parse modules ----------
function walk(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return walk(p, ext);
    return d.name.endsWith(ext) ? [p] : [];
  }).sort();
}

const records = [];
for (const file of walk(P('corpus/modules'), '.td')) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const moduleName = rel.split('/')[2];
  const { directives, records: recs, errors: errs } = parseTd(fs.readFileSync(file, 'utf8'), rel);
  errors.push(...errs);
  for (const r of recs) {
    r.module = moduleName;
    r.domain = directives.domain || moduleName;
    r.source = directives.source || 'authored';
    r.defaultStatus = directives.status || (r.source === 'legacy' ? 'legacy-unverified' : 'draft');
    r.file = rel;
    records.push(r);
  }
}

// ---------- 2. extended-language translation files ----------
const byId = new Map();
for (const r of records) {
  if (byId.has(r.id)) errors.push(`duplicate id ${r.id} (${r.where} / ${byId.get(r.id).where})`);
  byId.set(r.id, r);
}
for (const file of walk(P('corpus/i18n'), '.tsv')) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const lang = normLang(rel.split('/')[2]);
  if (!LANG_CODES.includes(lang)) { errors.push(`${rel}: unknown language ${lang}`); continue; }
  fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const [key, text, gloss] = line.split('\t').map((s) => s?.trim());
    const [id, vkind] = key.split('~');
    const r = byId.get(id);
    if (!r) return errors.push(`${rel}:${i + 1} unknown id ${id}`);
    if (!text) return errors.push(`${rel}:${i + 1} empty text`);
    if (vkind) r.variants.push({ lang, kind: vkind, intensity: null, text, gloss: gloss || null });
    else {
      if (r.t[lang]) warnings.push(`${rel}:${i + 1} overrides inline ${lang} for ${id}`);
      r.t[lang] = text;
    }
  });
}

// ---------- 3. derived zh-Hans ----------
const t2s = OpenCC.Converter({ from: 'tw', to: 'cn' });
for (const r of records) {
  if (r.t['zh-Hant'] && !r.t['zh-Hans']) {
    r.t['zh-Hans'] = t2s(r.t['zh-Hant']);
    r.status['zh-Hans'] = 'auto';
  }
}

// ---------- 4. validation ----------
const SCRIPT = {
  ja: /[぀-ヿ一-鿿]/, ko: /[가-힯ㄱ-ㅣ]/, th: /[฀-๿]/,
  ru: /[Ѐ-ӿ]/, uk: /[Ѐ-ӿ]/, ar: /[؀-ۿ]/, hi: /[ऀ-ॿ]/,
  'zh-Hant': /[一-鿿]/, yue: /[一-鿿]/,
};
const LATIN = ['en', 'vi', 'id', 'ms', 'fil', 'es', 'pt', 'fr', 'de', 'it', 'pl', 'nl', 'sv', 'tr'];
const PROFANITY = /\b(fuck\w*|shit\w*|bitch\w*|cunt|asshole|dick(head)?|bastard|motherf\w*|anjing|kontol|bangsat|puta|merde|cazzo)\b|scheiße|幹你|靠北|他媽|操你|雞掰|傻逼|씨발|시발|병신|ควย|เหี้ย|địt|đụ|блять|сука/i;
const knownStyles = Object.keys(taxonomy.styles);
const knownKinds = Object.keys(taxonomy.variantKinds);

function scriptOk(lang, text) {
  if (SCRIPT[lang]) return SCRIPT[lang].test(text);
  if (LATIN.includes(lang)) return /[a-zA-ZÀ-ỹ]/.test(text) && !/[぀-ヿ가-힯฀-๿一-鿿]/.test(text);
  return true;
}

for (const r of records) {
  if (!knownStyles.includes(r.style)) errors.push(`${r.where} unknown style "${r.style}"`);
  if (![1, 2, 3].includes(r.intensity)) errors.push(`${r.where} intensity must be 1-3`);
  if (!r.t['zh-Hant']) errors.push(`${r.where} missing zh`);
  if (!taxonomy.domains[r.domain]) errors.push(`${r.where} unknown domain ${r.domain}`);
  for (const [lang, text] of Object.entries(r.t)) {
    if (!LANG_CODES.includes(lang)) errors.push(`${r.where} unknown language ${lang}`);
    if (text && !scriptOk(lang, text)) warnings.push(`${r.id} ${lang} script mismatch: ${text.slice(0, 30)}`);
  }
  const seen = new Set([...Object.values(r.t)].filter(Boolean).map((s) => s.toLowerCase()));
  for (const v of r.variants) {
    if (!knownKinds.includes(v.kind)) errors.push(`${r.where} unknown variant kind ${v.kind}`);
    if (!v.text) errors.push(`${r.where} empty variant`);
    const key = v.text?.toLowerCase();
    if (seen.has(key)) warnings.push(`${r.id} variant duplicates another text: ${v.text}`);
    seen.add(key);
    if (v.text && !scriptOk(v.lang, v.text)) warnings.push(`${r.id} ~${v.lang} script mismatch: ${v.text.slice(0, 30)}`);
  }
  r.profanity = [...Object.values(r.t), ...r.variants.map((v) => v.text)].some((s) => s && PROFANITY.test(s));
  if (r.profanity) warnings.push(`${r.id} contains profanity-list match`);
}

// ---------- 5. QA: duplicates, prefix variants, template openings ----------
const norm = (s) => (s || '').toLowerCase().normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '');
const bigrams = (s) => { const n = norm(s); const out = new Set(); for (let i = 0; i < n.length - 1; i++) out.add(n.slice(i, i + 2)); return out; };
const words = (s) => new Set((s || '').toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter((w) => w.length > 2));
const jacc = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); };

const qa = { exactDupZh: [], nearDupZh: [], nearDupEn: [], prefixLike: [], templateOpenings: [] };
const zhSeen = new Map();
for (const r of records) {
  const k = norm(r.t['zh-Hant']);
  if (zhSeen.has(k)) qa.exactDupZh.push([zhSeen.get(k), r.id]);
  else zhSeen.set(k, r.id);
}
function nearDup(field, gramFn, threshold, minSize, bucket) {
  const grams = records.map((r) => gramFn(r.t[field]));
  const inv = new Map();
  grams.forEach((g, i) => g.forEach((x) => { if (!inv.has(x)) inv.set(x, []); inv.get(x).push(i); }));
  const pairs = [];
  grams.forEach((g, i) => {
    if (g.size < minSize) return;
    const cand = new Map();
    g.forEach((x) => { const l = inv.get(x); if (l.length > 400) return; l.forEach((j) => j > i && cand.set(j, (cand.get(j) || 0) + 1)); });
    for (const [j, c] of cand) {
      if (c < g.size * threshold * 0.8) continue;
      if (records[i].source === 'legacy' && records[j].source === 'legacy') continue;
      const s = jacc(g, grams[j]);
      if (s >= threshold) pairs.push([records[i].id, records[j].id, +s.toFixed(2)]);
    }
  });
  qa[bucket] = pairs;
}
nearDup('zh-Hant', bigrams, 0.7, 4, 'nearDupZh');
nearDup('en', words, 0.8, 4, 'nearDupEn');

// "說真的，X" style: a short clause + comma glued onto another canonical sentence
const zhSet = new Map(records.map((r) => [norm(r.t['zh-Hant']), r.id]));
for (const r of records) {
  const m = (r.t['zh-Hant'] || '').match(/^([^，,、：:]{1,8})[，,、：:](.+)$/);
  const hit = m && zhSet.get(norm(m[2]));
  if (hit && hit !== r.id) qa.prefixLike.push([r.id, hit]);
}
const openings = new Map();
for (const r of records) {
  if (r.source === 'legacy') continue;
  const o = norm(r.t['zh-Hant']).slice(0, 4);
  openings.set(o, (openings.get(o) || 0) + 1);
}
qa.templateOpenings = [...openings].filter(([, c]) => c >= 10).sort((a, b) => b[1] - a[1]);

// ---------- 6. related phrases ----------
const order = records.map((r, i) => i);
const scenKey = (r) => `${r.domain}|${r.scenario}`;
const byScen = new Map();
records.forEach((r, i) => { const k = scenKey(r); if (!byScen.has(k)) byScen.set(k, []); byScen.get(k).push(i); });
const tagIdx = new Map();
records.forEach((r, i) => r.tags.forEach((t) => { if (!tagIdx.has(t)) tagIdx.set(t, []); tagIdx.get(t).push(i); }));
const nearPairs = new Set([...qa.nearDupZh, ...qa.exactDupZh].map(([a, b]) => `${a}|${b}`));
const idIndex = new Map(records.map((r, i) => [r.id, i]));
for (const r of records) for (const x of r.rel) if (!idIndex.has(x)) errors.push(`${r.where} rel → unknown id ${x}`);

records.forEach((r, i) => {
  const score = new Map();
  const add = (j, s) => { if (j !== i) score.set(j, (score.get(j) || 0) + s); };
  r.rel.forEach((x) => idIndex.has(x) && add(idIndex.get(x), 100));
  (byScen.get(scenKey(r)) || []).forEach((j) => add(j, 3));
  r.tags.forEach((t) => { const l = tagIdx.get(t); if (l.length < 300) l.forEach((j) => add(j, 1.5)); });
  for (const [j, s] of score) {
    if (records[j].style !== r.style) score.set(j, s + 0.4); // prefer a different angle
    if (nearPairs.has(`${r.id}|${records[j].id}`) || nearPairs.has(`${records[j].id}|${r.id}`)) score.delete(j);
    if (records[j].source === 'legacy' && r.source !== 'legacy') score.set(j, (score.get(j) || 0) - 2);
  }
  r.related = [...score].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 6).map(([j]) => j);
});

// ---------- 7. output ----------
const scenarios = [];
const scenIndex = new Map();
const domainKeys = Object.keys(taxonomy.domains);
for (const r of records) {
  const k = scenKey(r);
  if (!scenIndex.has(k)) { scenIndex.set(k, scenarios.length); scenarios.push({ d: r.domain, n: r.scenario, c: 0 }); }
  scenarios[scenIndex.get(k)].c++;
}
const core = records.map((r) => ({
  i: r.id,
  d: domainKeys.indexOf(r.domain),
  s: scenIndex.get(scenKey(r)),
  y: r.style,
  n: r.intensity,
  g: r.tags,
  c: r.ctx || undefined,
  z: r.t['zh-Hant'],
  zv: r.variants.filter((v) => v.lang === 'zh-Hant').map((v) => [v.kind, v.text, v.intensity]),
  r: r.related,
  o: r.source === 'legacy' ? 1 : undefined,
  p: r.profanity ? 1 : undefined,
  vc: Object.fromEntries(
    Object.entries(r.variants.reduce((m, v) => ((m[v.lang] = (m[v.lang] || 0) + (v.kind === 'prefix' ? 0 : 1)), m), {})).filter(([, c]) => c),
  ),
}));

const outDir = P('public/data');
fs.rmSync(P('public/data/lang'), { recursive: true, force: true });
fs.mkdirSync(P('public/data/lang'), { recursive: true });
const coverage = {};
for (const lang of LANG_CODES) {
  const t = {}, v = {}, n = {}, s = {};
  let count = 0, vcount = 0;
  const statusCount = {};
  records.forEach((r) => {
    const text = r.t[lang];
    if (text) {
      t[r.id] = text; count++;
      const st = r.status[lang] || r.defaultStatus;
      statusCount[st] = (statusCount[st] || 0) + 1;
      if (st !== 'draft') s[r.id] = st;
    }
    if (lang !== 'zh-Hant') {
      const vs = r.variants.filter((x) => x.lang === lang).map((x) => [x.kind, x.text, x.gloss, x.intensity]);
      if (vs.length) { v[r.id] = vs; vcount += vs.length; }
    }
    if (r.notes[lang]) n[r.id] = r.notes[lang];
  });
  coverage[lang] = { phrases: count, variants: vcount, notes: Object.keys(n).length, status: statusCount };
  fs.writeFileSync(path.join(outDir, 'lang', `${lang}.json`), JSON.stringify({ t, v, n, s }));
}

// simplified -> traditional char map for query normalisation (only chars present in the corpus)
const chars = new Set();
records.forEach((r) => { for (const ch of (r.t['zh-Hant'] || '') + r.tags.join('') + (r.ctx || '') + r.scenario) chars.add(ch); });
const s2t = {};
for (const ch of chars) { const s = t2s(ch); if (s !== ch && s.length === 1) s2t[s] = ch; }

const authored = records.filter((r) => r.source !== 'legacy');
const meta = {
  version: new Date().toISOString().slice(0, 10),
  builtAt: new Date().toISOString(),
  languages: languages.map((l) => ({ ...l, ...coverage[l.code] })),
  styles: taxonomy.styles,
  kinds: taxonomy.variantKinds,
  intensity: taxonomy.intensity,
  domains: domainKeys.map((k) => ({ k, ...taxonomy.domains[k], c: records.filter((r) => r.domain === k).length })),
  scenarios,
  synonyms,
  s2t,
  totals: {
    canonical: records.length,
    authored: authored.length,
    legacy: records.length - authored.length,
    variants: records.reduce((a, r) => a + r.variants.filter((v) => v.kind !== 'prefix').length, 0),
    legacyPrefixVariants: records.reduce((a, r) => a + r.variants.filter((v) => v.kind === 'prefix').length, 0),
    notes: records.reduce((a, r) => a + Object.keys(r.notes).length, 0),
  },
};
fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta));
fs.writeFileSync(path.join(outDir, 'core.json'), JSON.stringify(core));

const report = {
  builtAt: meta.builtAt,
  totals: meta.totals,
  coverage,
  priorityMissing: Object.fromEntries(PRIORITY.map((l) => [l, authored.filter((r) => !r.t[l]).map((r) => r.id).length])),
  byDomain: Object.fromEntries(meta.domains.map((d) => [d.k, d.c])),
  byStyle: records.reduce((m, r) => ((m[r.style] = (m[r.style] || 0) + 1), m), {}),
  qa: { ...qa, counts: Object.fromEntries(Object.entries(qa).map(([k, v]) => [k, v.length])) },
  errors,
  warnings,
};
fs.mkdirSync(P('corpus/reports'), { recursive: true });
fs.writeFileSync(P('corpus/reports/qa.json'), JSON.stringify(report, null, 1));

const kb = (f) => (fs.statSync(path.join(outDir, f)).size / 1024).toFixed(0) + 'KB';
console.log(`EXPRESSIONS ${meta.totals.canonical + meta.totals.variants} · canonical ${meta.totals.canonical} (authored ${meta.totals.authored}, legacy ${meta.totals.legacy}) · variants ${meta.totals.variants} · notes ${meta.totals.notes}`);
console.log('coverage', Object.entries(coverage).map(([k, v]) => `${k}:${v.phrases}`).join(' '));
console.log('qa', JSON.stringify(report.qa.counts), 'priorityMissing', JSON.stringify(report.priorityMissing));
console.log('size core', kb('core.json'), 'meta', kb('meta.json'));
if (verbose) {
  for (const k of ['exactDupZh', 'nearDupZh', 'nearDupEn', 'prefixLike']) qa[k].slice(0, 60).forEach((p) => console.log(k, p.join(' ~ '), records[idIndex.get(p[0])].t['zh-Hant'], '|', records[idIndex.get(p[1])].t['zh-Hant']));
  qa.templateOpenings.forEach((o) => console.log('opening', o.join(' ×')));
  warnings.slice(0, 80).forEach((w) => console.log('warn', w));
}
if (errors.length) {
  errors.slice(0, 50).forEach((e) => console.error('ERROR', e));
  console.error(`${errors.length} errors`);
  process.exit(1);
}
console.log(`${warnings.length} warnings`);
