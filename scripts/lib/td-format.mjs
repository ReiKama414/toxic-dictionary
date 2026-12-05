// Parser / serializer for the corpus authoring format (*.td).
//
//   #! domain: work            file directive (optional; defaults to folder name)
//   #! source: authored        authored | legacy
//   # comment
//   @ work.meet.001 | 會議 | yinyang | 2 | 開會,拖延
//   ctx: 會議一直延長時（情境描述，繁中）
//   zh: 主語錄（繁中，必填）
//   ja: 各語言主譯文
//   ~ja.casual: 變體文字 || 繁中意思（可省略，省略時沿用主語錄）
//   ~en.short.1: 變體可加強度
//   note.ja: 文化差異說明（繁中）
//   rel: work.meet.002, work.meet.007
//   legacy: TD-00018, TD-00019
//   status.ja: legacy-unverified
//
// Records are separated by the next "@" line. Missing languages stay null.

export function parseTd(text, file) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const directives = {};
  const records = [];
  let cur = null;
  const errors = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const where = `${file}:${i + 1}`;
    if (!line) return;
    if (line.startsWith('#!')) {
      const m = line.slice(2).match(/^\s*([\w-]+)\s*:\s*(.+)$/);
      if (m) directives[m[1]] = m[2].trim();
      return;
    }
    if (line.startsWith('#')) return;
    if (line.startsWith('@')) {
      const parts = line.slice(1).split('|').map((s) => s.trim());
      if (parts.length < 4) {
        errors.push(`${where} header needs id | scenario | style | intensity | tags`);
        cur = null;
        return;
      }
      cur = {
        id: parts[0],
        scenario: parts[1],
        style: parts[2],
        intensity: Number(parts[3]),
        tags: (parts[4] || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean),
        ctx: null,
        t: {},
        variants: [],
        notes: {},
        rel: [],
        legacy: [],
        status: {},
        where,
      };
      records.push(cur);
      return;
    }
    if (!cur) {
      errors.push(`${where} content outside a record`);
      return;
    }
    const m = line.match(/^(~?[\w.-]+)\s*:\s?(.*)$/);
    if (!m) {
      errors.push(`${where} cannot parse line: ${line.slice(0, 40)}`);
      return;
    }
    const [, key, valueRaw] = m;
    const value = valueRaw.trim();
    if (key.startsWith('~')) {
      const [lang, kind, inten] = key.slice(1).split('.');
      const [vt, gloss] = value.split('||').map((s) => s.trim());
      cur.variants.push({
        lang: lang === 'zh' ? 'zh-Hant' : lang,
        kind,
        intensity: inten ? Number(inten) : null,
        text: vt,
        gloss: gloss || null,
      });
    } else if (key === 'ctx') cur.ctx = value;
    else if (key === 'rel') cur.rel = value.split(/[,，\s]+/).filter(Boolean);
    else if (key === 'legacy') cur.legacy = value.split(/[,，\s]+/).filter(Boolean);
    else if (key.startsWith('note.')) cur.notes[normLang(key.slice(5))] = value;
    else if (key.startsWith('status.')) cur.status[normLang(key.slice(7))] = value;
    else cur.t[normLang(key)] = value || null;
  });
  return { directives, records, errors };
}

export function normLang(code) {
  return code === 'zh' ? 'zh-Hant' : code;
}

export function serializeRecord(r) {
  const out = [];
  out.push(`@ ${r.id} | ${r.scenario} | ${r.style} | ${r.intensity} | ${r.tags.join(',')}`);
  if (r.ctx) out.push(`ctx: ${r.ctx}`);
  for (const [lang, text] of Object.entries(r.t)) {
    if (text == null) continue;
    out.push(`${lang === 'zh-Hant' ? 'zh' : lang}: ${text}`);
  }
  for (const v of r.variants) {
    const lang = v.lang === 'zh-Hant' ? 'zh' : v.lang;
    const k = `~${lang}.${v.kind}${v.intensity ? '.' + v.intensity : ''}`;
    out.push(`${k}: ${v.text}${v.gloss ? ' || ' + v.gloss : ''}`);
  }
  for (const [lang, note] of Object.entries(r.notes || {})) out.push(`note.${lang}: ${note}`);
  if (r.rel?.length) out.push(`rel: ${r.rel.join(', ')}`);
  if (r.legacy?.length) out.push(`legacy: ${r.legacy.join(', ')}`);
  for (const [lang, s] of Object.entries(r.status || {})) out.push(`status.${lang}: ${s}`);
  return out.join('\n');
}
