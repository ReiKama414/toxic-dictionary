// One-off migration: data/phrases.json (legacy seed, kept untouched) -> corpus/modules/legacy/*.td
// Groups rows by base_id, verifies that each template_variant really is the base sentence plus a
// prefix (same meaning), and records the result as hidden "prefix" variants of one canonical phrase.
import fs from 'node:fs';
import path from 'node:path';
import { serializeRecord } from './lib/td-format.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const rows = JSON.parse(fs.readFileSync(path.join(root, 'data/phrases.json'), 'utf8'));
const LANGS = ['zh-Hant', 'ja', 'ko', 'th', 'en'];
const TONE_TO_STYLE = {
  反諷: 'yinyang', 冷淡: 'cold', 委婉: 'soft', 辛辣: 'blunt', 理性: 'logic', 幽默: 'humor', 直接: 'direct',
};
const GENERIC_TAGS = new Set(['遊戲', '不帶髒字', ...Object.keys(TONE_TO_STYLE), '陰陽怪氣']);

const groups = new Map();
for (const r of rows) {
  if (!groups.has(r.base_id)) groups.set(r.base_id, []);
  groups.get(r.base_id).push(r);
}

const report = { groups: groups.size, consistent: 0, inconsistent: [], fixedCase: 0 };
const originals = [];
const templates = [];

for (const [baseId, list] of groups) {
  const base = list.find((r) => r.source_type !== 'template_variant');
  const variants = list.filter((r) => r.source_type === 'template_variant');
  const style = base.source_type === 'original_chat' ? 'elegant' : TONE_TO_STYLE[base.tone];
  const id = base.source_type === 'original_chat' ? `legacy.o.${baseId.slice(1)}` : `legacy.g.${baseId.slice(1)}`;
  const rec = {
    id,
    scenario: base.scenario,
    style,
    intensity: base.intensity,
    tags: base.keywords.filter((k) => !GENERIC_TAGS.has(k)),
    ctx: null,
    t: Object.fromEntries(LANGS.map((l) => [l, base.translations[l] ?? null])),
    variants: [],
    notes: {},
    rel: [],
    legacy: list.map((r) => r.id),
    status: {},
  };
  // Semantic check: a prefix variant must contain the base sentence verbatim (zh) -> same meaning.
  for (const v of variants) {
    const zhOk = v.translations['zh-Hant'].endsWith(base.translations['zh-Hant']);
    if (zhOk) report.consistent++;
    else report.inconsistent.push(v.id);
    for (const l of LANGS) {
      let text = v.translations[l];
      if (!text) continue;
      if (l === 'en') {
        const fixed = text.replace(/, i'(d|m|ll|ve)\b/g, ", I'$1").replace(/, i /g, ', I ');
        if (fixed !== text) report.fixedCase++;
        text = fixed;
      }
      rec.variants.push({ lang: l, kind: 'prefix', intensity: null, text, gloss: l === 'zh-Hant' ? null : v.translations['zh-Hant'] });
    }
  }
  (base.source_type === 'original_chat' ? originals : templates).push(rec);
}

const dir = path.join(root, 'corpus/modules/legacy');
fs.mkdirSync(dir, { recursive: true });
const head = (domain) =>
  `#! domain: ${domain}\n#! source: legacy\n#! status: legacy-unverified\n# 由 scripts/migrate-legacy.mjs 自 data/phrases.json 轉換；原始檔保留不動。\n\n`;
fs.writeFileSync(path.join(dir, 'original.td'), head('core') + originals.map(serializeRecord).join('\n\n') + '\n');
fs.writeFileSync(path.join(dir, 'game-templates.td'), head('game') + templates.map(serializeRecord).join('\n\n') + '\n');
console.log(JSON.stringify({ ...report, inconsistent: report.inconsistent.length, originals: originals.length, templates: templates.length }));
