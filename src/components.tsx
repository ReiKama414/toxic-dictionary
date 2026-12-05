import { memo, useEffect, useMemo, useState } from 'react';
import type { CoreItem, Hit, LangFile, Meta, Settings } from './types';
import { dropPeriod, favKeyCanon, favKeyVariant, type RankedVariant } from './store';
import { Hl, Icon } from './ui';
import { findRanges } from './norm';

export const STATUS_LABEL: Record<string, string> = {
  draft: 'AI 草稿，未經母語者驗證',
  'legacy-unverified': '原始種子資料，未驗證',
  auto: '由繁中自動轉換',
  verified: '母語者已驗證',
};
export const langMeta = (meta: Meta, code: string) => meta.languages.find((l) => l.code === code);
export const shortCode = (code: string) => (code === 'zh-Hant' ? '繁' : code === 'zh-Hans' ? '简' : code.toUpperCase());

export interface CardActions {
  select: (idx: number, vi?: number | null) => void;
  toggle: (id: string) => void;
  copy: (text: string, lang: string, kind: string, id: string) => void;
  fav: (key: string) => void;
  open: (idx: number) => void;
  addTag: (tag: string) => void;
}

export function Heat({ n }: { n: number }) {
  return (
    <span className={`heat h${n}`} title={['', '溫和', '中等', '辛辣'][n]} aria-label={`強度 ${n}`}>
      {[1, 2, 3].map((k) => (
        <svg key={k} viewBox="0 0 12 16" className={k <= n ? 'f' : ''} aria-hidden>
          <path d="M6 1c.6 3 4.5 4.6 4.5 9A4.5 4.5 0 0 1 1.5 10C1.5 7.6 3 6.6 3.6 5c.6 1.4 1.2 2 2 2.2C5.6 5 5.4 3 6 1Z" />
        </svg>
      ))}
    </span>
  );
}

interface CardProps {
  it: CoreItem;
  hit: Hit;
  meta: Meta;
  langs: Map<string, LangFile>;
  settings: Settings;
  terms: string[];
  expanded: boolean;
  active: boolean;
  activeVi: number | null;
  ranked: RankedVariant[] | null;
  favs: Set<string>;
  copiedKey: string | null;
  actions: CardActions;
  strip: boolean;
  activeTags: string[];
}

export const Entry = memo(function Entry(p: CardProps) {
  const { it, hit, meta, langs, settings, terms, expanded, active, activeVi, ranked, favs, actions, strip } = p;
  const f = (s: string) => (strip ? dropPeriod(s) : s);
  const target = settings.target;
  const tl = langMeta(meta, target);
  const raw = target === 'zh-Hant' ? it.z : langs.get(target)?.t[it.i];
  const text = raw ? f(raw) : null;
  const second = settings.second && settings.second !== target && settings.second !== 'zh-Hant' ? settings.second : null;
  const secondRaw = second ? langs.get(second)?.t[it.i] : null;
  const vCount = ranked?.length ?? 0;
  const cKey = favKeyCanon(it.i);
  // a match in a language that is not on screen: show that one line so the hit is explainable
  const hitLang = hit.lang && ![target, 'zh-Hant', second].includes(hit.lang) ? hit.lang : null;
  const visibleMatch = [raw, it.z, secondRaw].some((s) => s && findRanges(s, terms).length);
  const hitText = hitLang && !visibleMatch
    ? hit.field === 'variant' && hit.vi !== undefined ? langs.get(hitLang)?.v[it.i]?.[hit.vi]?.[1] : langs.get(hitLang)?.t[it.i]
    : null;

  return (
    <article className={`entry s-${it.y} ${active ? 'active' : ''} ${expanded ? 'expanded' : ''}`} data-id={it.i} data-cursor={active && activeVi === null ? 'true' : undefined}>
      <div className="e-row" onClick={() => actions.open(hit.idx)}>
        <div className="e-text">
          {text ? (
            <p className="e-head" lang={target} dir={tl?.dir}><Hl text={text} terms={terms} /></p>
          ) : (
            <p className="e-head missing">尚無{tl?.name}譯文</p>
          )}
          {target !== 'zh-Hant' && <p className="e-zh"><Hl text={f(it.z)} terms={terms} /></p>}
          {secondRaw && <p className="e-alt"><span className="lc">{shortCode(second!)}</span><Hl text={f(secondRaw)} terms={terms} /></p>}
          {hitText && <p className="e-alt hit"><span className="lc">{shortCode(hitLang!)}</span><Hl text={f(hitText)} terms={terms} /></p>}
        </div>
        <div className="e-acts" onClick={(e) => e.stopPropagation()}>
          <button type="button" className={`ib star ${favs.has(cKey) ? 'on' : ''}`} aria-pressed={favs.has(cKey)} aria-label="收藏" onClick={() => actions.fav(cKey)}>{Icon.star}</button>
          {text && (
            <button type="button" className={`ib copy ${p.copiedKey === cKey ? 'done' : ''}`} aria-label={`複製${tl?.name ?? ''}`} onClick={() => actions.copy(text, target, 'canon', it.i)}>
              {p.copiedKey === cKey ? Icon.check : Icon.copy}
            </button>
          )}
        </div>
      </div>
      <div className="e-foot">
        <span className="style-tag">{meta.styles[it.y]?.zh}</span>
        {it.g.slice(0, 3).map((t) => (
          <button type="button" key={t} className={`tag ${p.activeTags.includes(t) ? 'on' : ''}`} onClick={() => actions.addTag(t)}>#{t}</button>
        ))}
        <Heat n={it.n} />
        <span className="spacer" />
        {vCount > 0 && (
          <button type="button" className={`more ${expanded ? 'open' : ''}`} aria-expanded={expanded} aria-label={`其他推薦表達 ${vCount} 種`} title="其他推薦表達" onClick={() => actions.toggle(it.i)}>
            <span>+{vCount}</span>
            <span className="chev">{Icon.chevron}</span>
          </button>
        )}
      </div>
      {expanded && ranked && vCount > 0 && (
        <ul className="vars">
          {ranked.map((v) => {
            const key = favKeyVariant(it.i, target, v.text);
            const isActive = active && activeVi === v.vi;
            const isHit = hit.lang === target && (hit.field === 'variant' || hit.field === 'zhVariant') && hit.vi === v.vi;
            const vt = f(v.text);
            return (
              <li key={v.vi} className={`var ${isActive ? 'active' : ''} ${isHit ? 'hit' : ''}`} data-cursor={isActive ? 'true' : undefined} onClick={() => actions.select(hit.idx, v.vi)}>
                <span className={`kind k-${v.kind}`}>{meta.kinds[v.kind]?.zh ?? v.kind}</span>
                <span className="var-text" lang={target} dir={tl?.dir}>
                  <Hl text={vt} terms={terms} />
                  {v.gloss && v.gloss !== it.z && <small>{v.gloss}</small>}
                </span>
                <span className="var-acts" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className={`ib sm star ${favs.has(key) ? 'on' : ''}`} aria-label="收藏此表達" onClick={() => actions.fav(key)}>{Icon.star}</button>
                  <button type="button" className={`ib sm copy ${p.copiedKey === key ? 'done' : ''}`} aria-label="複製此表達" onClick={() => actions.copy(vt, target, v.kind, it.i)}>{p.copiedKey === key ? Icon.check : Icon.copy}</button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
});

// ---------------- modal ----------------
type Tab = 'vars' | 'langs' | 'about' | 'related';

export function EntryModal({ it, meta, core, langs, settings, favs, actions, onClose, onStep, copiedKey, strip }: {
  it: CoreItem; meta: Meta; core: CoreItem[]; langs: Map<string, LangFile>; settings: Settings; favs: Set<string>;
  actions: CardActions; onClose: () => void; onStep: (d: 1 | -1) => void; copiedKey: string | null; strip: boolean;
}) {
  const f = (s: string) => (strip ? dropPeriod(s) : s);
  const target = settings.target;
  const tl = langMeta(meta, target);
  const raw = target === 'zh-Hant' ? it.z : langs.get(target)?.t[it.i];
  const head = raw ? f(raw) : null;
  const liveCodes = useMemo(() => meta.languages.filter((l) => l.phrases > 0).map((l) => l.code), [meta]);
  const order = useMemo(() => [target, 'zh-Hant', ...liveCodes.filter((c) => c !== target && c !== 'zh-Hant')], [liveCodes, target]);
  const groups = order
    .map((code) => ({
      code,
      list: (code === 'zh-Hant' ? it.zv.map(([k, t]) => [k, t, null] as [string, string, string | null]) : (langs.get(code)?.v[it.i] ?? []).map((v) => [v[0], v[1], v[2]] as [string, string, string | null]))
        .filter((v) => settings.showPrefix || v[0] !== 'prefix'),
    }))
    .filter((g) => g.list.length);
  const langRows = order.map((code) => ({ code, text: code === 'zh-Hant' ? it.z : langs.get(code)?.t[it.i] })).filter((r) => r.text);
  const missing = liveCodes.length - langRows.length;
  const notes = order.map((c) => ({ c, n: langs.get(c)?.n[it.i] })).filter((x) => x.n);
  const varTotal = groups.reduce((a, g) => a + g.list.length, 0);
  const [tab, setTab] = useState<Tab>(varTotal ? 'vars' : 'langs');
  useEffect(() => setTab(varTotal ? 'vars' : 'langs'), [it.i]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
      else if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); e.stopPropagation(); onStep(1); }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); e.stopPropagation(); onStep(-1); }
      else if (e.key === 'Enter' && head) { e.preventDefault(); e.stopPropagation(); actions.copy(head, target, 'canon', it.i); }
      else if (e.key === 'Tab' && !e.shiftKey && document.activeElement === document.body) { e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, onStep, head, target, it.i, actions]);

  const copyBtn = (text: string, lang: string, kind: string, key: string) => (
    <button type="button" className={`ib sm copy ${copiedKey === key ? 'done' : ''}`} aria-label="複製" onClick={() => actions.copy(text, lang, kind, it.i)}>{copiedKey === key ? Icon.check : Icon.copy}</button>
  );
  const tabs: [Tab, string, number | null][] = [
    ['vars', '變體', varTotal],
    ['langs', '語言', langRows.length],
    ['about', '說明', null],
    ['related', '相關', it.r.length],
  ];

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal s-${it.y}`} role="dialog" aria-modal="true" aria-label="語錄詳情">
        <header className="m-top">
          <span className="style-tag">{meta.styles[it.y]?.zh}</span>
          <Heat n={it.n} />
          <span className="spacer" />
          <button type="button" className="ib" aria-label="上一則" onClick={() => onStep(-1)}>{Icon.up}</button>
          <button type="button" className="ib" aria-label="下一則" onClick={() => onStep(1)}>{Icon.down}</button>
          <button type="button" className="ib" aria-label="關閉" onClick={onClose}>{Icon.close}</button>
        </header>
        <section className="m-hero">
          {head ? <p className="m-head" lang={target} dir={tl?.dir}>{head}</p> : <p className="m-head missing">尚無{tl?.name}譯文</p>}
          {target !== 'zh-Hant' && <p className="m-zh">{f(it.z)}</p>}
          <div className="m-acts">
            {head && <button type="button" className="btn primary" onClick={() => actions.copy(head, target, 'canon', it.i)}>{Icon.copy}複製</button>}
            <button type="button" className={`btn ${favs.has(favKeyCanon(it.i)) ? 'on' : ''}`} onClick={() => actions.fav(favKeyCanon(it.i))}>{Icon.star}{favs.has(favKeyCanon(it.i)) ? '已收藏' : '收藏'}</button>
          </div>
        </section>
        <nav className="m-tabs" role="tablist">
          {tabs.map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)} disabled={n === 0}>
              {label}{n !== null && <span>{n}</span>}
            </button>
          ))}
        </nav>
        <div className="m-body">
          {tab === 'vars' && groups.map((g) => {
            const lm = langMeta(meta, g.code);
            return (
              <div key={g.code} className="m-group">
                <h4>{lm?.native}</h4>
                {g.list.map(([kind, text, gloss], k) => {
                  const key = favKeyVariant(it.i, g.code, text);
                  const t = f(text);
                  return (
                    <div key={k} className="m-line">
                      <span className={`kind k-${kind}`}>{meta.kinds[kind]?.zh ?? kind}</span>
                      <span className="m-text" lang={g.code} dir={lm?.dir}>{t}{gloss && gloss !== it.z && <small>{gloss}</small>}</span>
                      <button type="button" className={`ib sm star ${favs.has(key) ? 'on' : ''}`} aria-label="收藏此表達" onClick={() => actions.fav(key)}>{Icon.star}</button>
                      {copyBtn(t, g.code, kind, key)}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {tab === 'langs' && (
            <div className="m-group">
              {langRows.map(({ code, text }) => {
                const lm = langMeta(meta, code)!;
                const st = code === 'zh-Hant' ? (it.o ? 'legacy-unverified' : 'draft') : langs.get(code)?.s[it.i] ?? 'draft';
                const t = f(text!);
                return (
                  <div key={code} className="m-line">
                    <span className="lang-name" title={lm.name}>{lm.native}</span>
                    <span className="m-text" lang={code} dir={lm.dir}>{t}</span>
                    <span className={`st st-${st}`} title={STATUS_LABEL[st] ?? st} />
                    {copyBtn(t, code, 'canon', `l:${it.i}|${code}`)}
                  </div>
                );
              })}
              {missing > 0 && <p className="m-note">另有 {missing} 種語言尚無譯文，不以機器翻譯充數。</p>}
            </div>
          )}
          {tab === 'about' && (
            <div className="m-about">
              {it.c && <div className="m-block"><h4>適用情境</h4><p>{it.c}</p></div>}
              <div className="m-block"><h4>語氣</h4><p>{meta.styles[it.y]?.zh}：{meta.styles[it.y]?.hint}</p></div>
              {notes.map(({ c, n }) => <div key={c} className="m-block"><h4>文化差異 · {langMeta(meta, c)?.native}</h4><p>{n}</p></div>)}
              <div className="m-block">
                <h4>標籤</h4>
                <p className="m-tags">{it.g.map((t) => <button type="button" key={t} className="tag" onClick={() => { actions.addTag(t); onClose(); }}>#{t}</button>)}</p>
              </div>
              <p className="m-note">{meta.domains[it.d]?.zh} › {meta.scenarios[it.s]?.n} · {it.i} · 譯文皆未經母語者驗證</p>
            </div>
          )}
          {tab === 'related' && (
            <div className="m-related">
              {it.r.map((ri) => {
                const r = core[ri];
                const rt = target === 'zh-Hant' ? null : langs.get(target)?.t[r.i];
                return (
                  <button type="button" key={ri} className={`rel s-${r.y}`} onClick={() => actions.open(ri)}>
                    {rt && <span className="rel-t" lang={target}>{f(rt)}</span>}
                    <span className="rel-zh">{f(r.z)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- category picker page ----------------
export function CategoryPage({ meta, core, current, currentStyles, onPickDomain, onPickStyle, onClose }: {
  meta: Meta; core: CoreItem[]; current: string | null; currentStyles: string[];
  onPickDomain: (k: string | null) => void; onPickStyle: (k: string) => void; onClose: () => void;
}) {
  const [cq, setCq] = useState('');
  const styleNames = useMemo(() => new Set(Object.values(meta.styles).map((s) => s.zh)), [meta]);
  const info = useMemo(() => {
    const tags = new Map<number, Map<string, number>>();
    const styleCount = new Map<string, number>();
    core.forEach((c) => {
      if (!tags.has(c.d)) tags.set(c.d, new Map());
      const m = tags.get(c.d)!;
      c.g.forEach((t) => !styleNames.has(t) && m.set(t, (m.get(t) || 0) + 1));
      styleCount.set(c.y, (styleCount.get(c.y) || 0) + 1);
    });
    const top = (d: number) => [...(tags.get(d) ?? new Map())].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
    const allTags = (d: number) => [...(tags.get(d) ?? new Map()).keys()];
    return { top, allTags, styleCount };
  }, [core, styleNames]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (cq) { e.preventDefault(); setCq(''); return; }
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, cq]);

  const needle = cq.trim().toLowerCase();
  const domains = meta.domains.map((d, i) => ({ ...d, i })).filter((d) => d.c > 0).sort((a, b) => a.order - b.order);
  const matchDomain = (d: (typeof domains)[number], group: string) => {
    if (!needle) return true;
    const hay = [d.zh, d.k, group, ...info.allTags(d.i)].join(' ').toLowerCase();
    return hay.includes(needle);
  };
  const matchStyle = ([k, s]: [string, Meta['styles'][string]]) => {
    if (!needle) return true;
    return [s.zh, s.hint, k, '語氣'].join(' ').toLowerCase().includes(needle);
  };
  const groups: [string, typeof domains][] = [
    ['生活', domains.filter((d) => d.order < 20 && matchDomain(d, '生活'))],
    ['遊戲', domains.filter((d) => d.order >= 20 && d.order < 99 && matchDomain(d, '遊戲'))],
    ['其他', domains.filter((d) => d.order >= 99 && matchDomain(d, '其他'))],
  ];
  const styles = Object.entries(meta.styles).filter(matchStyle);
  const empty = !groups.some(([, l]) => l.length) && !styles.length;

  return (
    <section className="cats">
      <header className="cats-head">
        <h2>選擇分類</h2>
        <button type="button" className={`cat-all ${!current && !currentStyles.length ? 'on' : ''}`} onClick={() => onPickDomain(null)}>全部 {meta.totals.canonical.toLocaleString()}</button>
      </header>
      <div className="cat-search">
        <span className="s-ico">{Icon.search}</span>
        <input
          value={cq}
          onChange={(e) => setCq(e.target.value)}
          placeholder="搜場合、標籤、語氣…"
          aria-label="搜尋分類"
          autoFocus
        />
        {cq && <button type="button" className="ib" aria-label="清除" onClick={() => setCq('')}>{Icon.close}</button>}
      </div>
      {empty ? (
        <p className="cat-empty">找不到「{cq.trim()}」相關分類</p>
      ) : (
        <>
          {groups.filter(([, l]) => l.length).map(([name, list]) => (
            <div key={name} className="cat-group">
              <h3>{name}</h3>
              <div className="cat-grid">
                {list.map((d) => (
                  <button type="button" key={d.k} className={`cat ${current === d.k ? 'on' : ''}`} onClick={() => onPickDomain(d.k)}>
                    <span className="cat-glyph" aria-hidden>{d.zh.slice(0, 1)}</span>
                    <span className="cat-name">{d.zh}</span>
                    <span className="cat-n">{d.c.toLocaleString()}</span>
                    <span className="cat-tags">{info.top(d.i).map((t) => `#${t}`).join('  ')}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {styles.length > 0 && (
            <div className="cat-group">
              <h3>語氣</h3>
              <div className="cat-grid styles">
                {styles.map(([k, s]) => (
                  <button type="button" key={k} className={`cat style-cat s-${k} ${currentStyles.includes(k) ? 'on' : ''}`} onClick={() => onPickStyle(k)}>
                    <span className="cat-name">{s.zh}</span>
                    <span className="cat-n">{(info.styleCount.get(k) ?? 0).toLocaleString()}</span>
                    <span className="cat-tags">{s.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
