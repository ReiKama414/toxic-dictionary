import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CoreItem, Filters, Hit, LangFile, Meta, SearchResult, Settings, VariantPref, Layout } from './types';
import {
  copyText, dropPeriod, favKeyVariant, favOwner, fetchCore, fetchLang, loadFavs, loadSettings, loadUsage,
  rankVariants, saveFavs, saveSettings, saveUsage, zhVariants, type RankedVariant,
} from './store';
import { CategoryPage, Entry, EntryModal, Heat, langMeta, shortCode, type CardActions } from './components';
import { Icon, Kbd, Popover, useHScroll } from './ui';
import { setS2T } from './norm';

const PAGE = 30;
const emptyFilters: Filters = { domain: null, scenario: null, styles: [], intensity: [], maxLen: null, onlyFav: false, onlyTranslated: true, tags: [] };
const LAYOUTS: [Layout, string, JSX.Element][] = [['list', '一般', Icon.rows], ['compact', '緊湊：一行一句', Icon.lines], ['duo', '一排兩個', Icon.cols], ['grid', '格狀', Icon.grid]];
const LEN_OPTIONS = [null, 10, 15, 20, 30];
const PREF_LABEL: Record<VariantPref, string> = { auto: '依習慣', short: '簡短優先', formal: '敬語優先', casual: '口語優先', spicy: '辛辣優先', humor: '幽默優先' };
const QUICK_LANGS = ['ja', 'ko', 'en', 'th', 'vi', 'id'];

type Cursor = { g: number; vi: number | null };

function useMedia(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [core, setCore] = useState<CoreItem[]>([]);
  const [langs, setLangs] = useState<Map<string, LangFile>>(new Map());
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [q, setQ] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [visible, setVisible] = useState(PAGE);
  const [cursor, setCursor] = useState<Cursor>({ g: 0, vi: null });
  const [toggled, setToggled] = useState<Map<string, boolean>>(new Map());
  const [modalIdx, setModalIdx] = useState<number | null>(null);
  const [favs, setFavs] = useState<Set<string>>(new Set());
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<{ text: string; lang: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [view, setView] = useState<'list' | 'cats'>(() => (location.hash === '#categories' ? 'cats' : 'list'));
  useEffect(() => {
    const on = () => setView(location.hash === '#categories' ? 'cats' : 'list');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const openCats = () => { location.hash = 'categories'; window.scrollTo({ top: 0 }); };
  const closeCats = useCallback(() => { if (location.hash) history.pushState(null, '', location.pathname + location.search); setView('list'); window.scrollTo({ top: 0 }); }, []);
  const mobile = useMedia('(max-width: 720px)');
  const searchRef = useRef<HTMLInputElement>(null);
  const tagsScrollRef = useHScroll();
  const railScrollRef = useHScroll();
  const workerRef = useRef<Worker | null>(null);
  const qid = useRef(0);

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState((s) => { const n = { ...s, ...patch }; saveSettings(n); return n; });
  }, []);

  // ---------- boot ----------
  useEffect(() => {
    fetchCore().then(({ meta, core }) => { setS2T(meta.s2t); setMeta(meta); setCore(core); });
    loadFavs().then(setFavs);
    loadUsage().then(setUsage);
    const w = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = w;
    const s = loadSettings();
    w.postMessage({ type: 'init', base: import.meta.env.BASE_URL, langs: [s.target, s.second].filter((x) => x && x !== 'zh-Hant') });
    w.onmessage = (e) => { if (e.data.type === 'result' && e.data.id === qid.current) setResult(e.data.result); };
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
    }
    return () => w.terminate();
  }, []);

  const ensureLang = useCallback((code: string | null) => {
    if (!code) return;
    fetchLang(code).then((lf) => setLangs((m) => (m.has(code) ? m : new Map(m).set(code, lf))));
  }, []);
  useEffect(() => { ensureLang(settings.target); ensureLang(settings.second); ensureLang('zh-Hant'); }, [settings.target, settings.second, ensureLang]);
  const liveLangs = useMemo(() => (meta ? meta.languages.filter((l) => l.phrases > 0) : []), [meta]);
  useEffect(() => {
    if (!meta) return;
    const t = setTimeout(() => liveLangs.forEach((l) => ensureLang(l.code)), 400);
    return () => clearTimeout(t);
  }, [meta, liveLangs, ensureLang]);
  useEffect(() => {
    if (!meta || !liveLangs.length) return;
    if (!liveLangs.some((l) => l.code === settings.target)) {
      setSettings({ target: liveLangs.find((l) => l.tier === 'priority')?.code ?? liveLangs[0].code });
    }
  }, [meta, liveLangs, settings.target, setSettings]);

  // ---------- query ----------
  const favOwners = useMemo(() => [...new Set([...favs].map(favOwner))], [favs]);
  useEffect(() => {
    if (!workerRef.current) return;
    const id = ++qid.current;
    const t = setTimeout(() => workerRef.current!.postMessage({ type: 'query', id, q, filters, target: settings.target, favs: favOwners }), q ? 70 : 0);
    return () => clearTimeout(t);
  }, [q, filters, settings.target, favOwners]);
  useEffect(() => {
    setVisible(PAGE);
    setCursor({ g: 0, vi: null });
    setToggled(new Map());
    const url = new URL(location.href);
    if (q) url.searchParams.set('q', q); else url.searchParams.delete('q');
    history.replaceState(null, '', url);
  }, [result?.q, filters, settings.target]); // eslint-disable-line react-hooks/exhaustive-deps

  const hits: Hit[] = result?.hits ?? [];
  const terms = result?.terms ?? [];

  const isExpanded = useCallback((h: Hit) => {
    const id = core[h.idx].i;
    if (toggled.has(id)) return toggled.get(id)!;
    return !!q && h.lang === settings.target && (h.field === 'variant' || h.field === 'zhVariant');
  }, [core, toggled, q, settings.target]);

  const shown = hits.slice(0, visible);
  const rankedMap = useMemo(() => {
    const m = new Map<number, RankedVariant[]>();
    shown.forEach((h) => {
      const it = core[h.idx];
      const list = settings.target === 'zh-Hant' ? zhVariants(it) : langs.get(settings.target)?.v[it.i] ?? [];
      m.set(h.idx, rankVariants(list, {
        pref: settings.variantPref, usage, intensity: filters.intensity, maxLen: filters.maxLen, showPrefix: settings.showPrefix,
        canonIntensity: it.n, hitVi: h.lang === settings.target ? h.vi : undefined,
      }));
    });
    return m;
  }, [shown, core, langs, settings, usage, filters.intensity, filters.maxLen]); // eslint-disable-line react-hooks/exhaustive-deps

  const flat = useMemo(() => {
    const out: Cursor[] = [];
    shown.forEach((h, g) => {
      out.push({ g, vi: null });
      if (isExpanded(h)) rankedMap.get(h.idx)?.forEach((v) => out.push({ g, vi: v.vi }));
    });
    return out;
  }, [shown, isExpanded, rankedMap]);

  // tags for the current scope (popular strip + full picker)
  const [tagQ, setTagQ] = useState('');
  const allTags = useMemo(() => {
    if (!meta) return [] as [string, number][];
    const domainIdx = filters.domain ? meta.domains.findIndex((d) => d.k === filters.domain) : -1;
    const styleNames = new Set(Object.values(meta.styles).map((s) => s.zh));
    const count = new Map<string, number>();
    core.forEach((c) => { if (domainIdx < 0 || c.d === domainIdx) c.g.forEach((t) => !styleNames.has(t) && count.set(t, (count.get(t) || 0) + 1)); });
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hant'));
  }, [core, meta, filters.domain]);
  useEffect(() => { setTagQ(''); }, [filters.domain]);
  const popularTags = useMemo(() => allTags.slice(0, mobile ? 16 : 28).map(([t]) => t), [allTags, mobile]);
  const tagHits = useMemo(() => {
    const n = tagQ.trim().toLowerCase();
    if (!n) return allTags;
    return allTags.filter(([t]) => t.toLowerCase().includes(n));
  }, [allTags, tagQ]);

  // ---------- actions ----------
  const copy = useCallback((text: string, lang: string, kind: string, id: string) => {
    copyText(text);
    const key = kind === 'canon' ? (lang === settings.target ? `c:${id}` : `l:${id}|${lang}`) : favKeyVariant(id, lang, text);
    setCopiedKey(key);
    setToast({ text, lang });
    setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1300);
    if (kind !== 'canon') setUsage((u) => { const n = { ...u, [kind]: (u[kind] || 0) + 1 }; saveUsage(n); return n; });
  }, [settings.target]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 1500); return () => clearTimeout(t); }, [toast]);

  const fav = useCallback((key: string) => {
    setFavs((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); saveFavs(n); return n; });
  }, []);
  const toggle = useCallback((id: string) => {
    setToggled((m) => {
      const h = hits.find((x) => core[x.idx].i === id);
      const cur = m.has(id) ? m.get(id)! : h ? isExpanded(h) : false;
      return new Map(m).set(id, !cur);
    });
  }, [hits, core, isExpanded]);
  const select = useCallback((idx: number, vi: number | null = null) => {
    const g = hits.findIndex((h) => h.idx === idx);
    if (g >= 0) setCursor({ g, vi });
  }, [hits]);
  const open = useCallback((idx: number) => {
    const g = hits.findIndex((h) => h.idx === idx);
    if (g >= 0) setCursor({ g, vi: null });
    setModalIdx(idx);
  }, [hits]);
  const addTag = useCallback((t: string) => {
    setFilters((f) => ({ ...f, tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  const actions: CardActions = useMemo(() => ({ select, toggle, copy, fav, open, addTag }), [select, toggle, copy, fav, open, addTag]);

  const step = useCallback((d: 1 | -1) => {
    if (modalIdx === null) return;
    const g = hits.findIndex((h) => h.idx === modalIdx);
    const n = hits[Math.min(hits.length - 1, Math.max(0, (g < 0 ? 0 : g) + d))];
    if (n) { setModalIdx(n.idx); const ng = hits.indexOf(n); setCursor({ g: ng, vi: null }); if (ng >= visible - 2) setVisible((v) => v + PAGE); }
  }, [modalIdx, hits, visible]);

  // ---------- keyboard ----------
  useEffect(() => {
    if (modalIdx !== null || view === 'cats') return; // the modal / category page owns the keyboard
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const inInput = el === searchRef.current;
      if (!inInput && el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const mod = e.metaKey || e.ctrlKey;
      if ((mod && e.key.toLowerCase() === 'k') || (!inInput && e.key === '/')) { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); return; }
      if (!inInput && e.key === '?') { setHelp((h) => !h); return; }
      if (e.key === 'Escape') {
        if (help) return setHelp(false);
        if (q) return setQ('');
        if (filters !== emptyFilters) return setFilters(emptyFilters);
        searchRef.current?.blur();
        return;
      }
      if (!flat.length) return;
      const pos = Math.max(0, flat.findIndex((c) => c.g === cursor.g && c.vi === cursor.vi));
      const h = hits[cursor.g];
      const it = h ? core[h.idx] : null;
      const f = (s: string) => (settings.stripPeriod ? dropPeriod(s) : s);
      if (e.key === 'ArrowDown' || (!inInput && e.key === 'j')) {
        e.preventDefault();
        const n = flat[Math.min(flat.length - 1, pos + 1)];
        setCursor(n);
        if (n.g >= visible - 4) setVisible((v) => v + PAGE);
      } else if (e.key === 'ArrowUp' || (!inInput && e.key === 'k')) {
        e.preventDefault();
        setCursor(flat[Math.max(0, pos - 1)]);
      } else if (e.key === 'ArrowRight' && it && (!inInput || searchRef.current!.selectionStart === q.length)) {
        if (!isExpanded(h) && (rankedMap.get(h.idx)?.length ?? 0) > 0) { e.preventDefault(); toggle(it.i); }
      } else if (e.key === 'ArrowLeft' && it && (!inInput || searchRef.current!.selectionStart === 0)) {
        if (isExpanded(h)) { e.preventDefault(); toggle(it.i); setCursor({ g: cursor.g, vi: null }); }
      } else if (e.key === 'Enter' && it) {
        e.preventDefault();
        if (mod) return open(h.idx);
        if (e.shiftKey) return copy(f(it.z), 'zh-Hant', 'canon', it.i);
        const target = settings.target;
        if (cursor.vi !== null) {
          const v = rankedMap.get(h.idx)?.find((x) => x.vi === cursor.vi);
          if (v) copy(f(v.text), target, v.kind, it.i);
        } else {
          const t = target === 'zh-Hant' ? it.z : langs.get(target)?.t[it.i];
          if (t) copy(f(t), target, 'canon', it.i);
        }
      } else if (!inInput && e.key === ' ' && it) {
        e.preventDefault(); open(h.idx);
      } else if (mod && e.key === '.') {
        e.preventDefault(); setSettings({ stripPeriod: !settings.stripPeriod });
      } else if (mod && e.key.toLowerCase() === 's' && it) {
        e.preventDefault();
        const v = cursor.vi !== null ? rankedMap.get(h.idx)?.find((x) => x.vi === cursor.vi) : null;
        fav(v ? favKeyVariant(it.i, settings.target, v.text) : `c:${it.i}`);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, modalIdx, flat, cursor, hits, core, q, filters, visible, isExpanded, rankedMap, toggle, copy, fav, open, settings, langs, help, setSettings]);

  useEffect(() => { document.querySelector('[data-cursor="true"]')?.scrollIntoView({ block: 'nearest' }); }, [cursor]);
  useEffect(() => { document.body.style.overflow = modalIdx !== null || help ? 'hidden' : ''; }, [modalIdx, help]);

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es[0].isIntersecting && setVisible((v) => Math.min(v + PAGE, hits.length)), { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hits.length, visible]);

  if (!meta) return <div className="boot"><span className="logo-mark" />嘴替</div>;

  const tl = langMeta(meta, settings.target);
  const domainName = filters.domain ? meta.domains.find((d) => d.k === filters.domain)?.zh : null;
  const anyFilter = !!(filters.domain || filters.styles.length || filters.intensity.length || filters.maxLen || filters.onlyFav || filters.tags.length);
  const idle = !q && !anyFilter;
  const modalItem = modalIdx !== null ? core[modalIdx] : null;

  return (
    <div className="app">
      <header className="bar">
        <a className="logo" href="/" onClick={(e) => { e.preventDefault(); setQ(''); setFilters(emptyFilters); window.scrollTo({ top: 0 }); }}>
          <span className="logo-mark" aria-hidden />
          <span className="logo-name">嘴替</span>
          <span className="logo-en">Retort</span>
        </a>
        <span className="spacer" />
        <button type="button" className={`nav-btn ${view === 'cats' ? 'on' : ''}`} onClick={() => (view === 'cats' ? closeCats() : openCats())}>
          {Icon.grid}<span>分類</span>
        </button>
        <Popover className="lang-pick" align="right" label={<><span className="from">繁中</span><span className="arrow">→</span><span className="to">{tl?.native}</span></>}>
          {(close) => (
            <div className="lang-menu">
              {(['priority', 'extended', 'derived'] as const).map((tier) => {
                const list = liveLangs.filter((l) => l.tier === tier || (tier === 'derived' && l.tier === 'base'));
                if (!list.length) return null;
                return (
                  <div className="mg" key={tier}>
                    <div className="mg-h">{{ priority: '主要語言', extended: '擴充語言', derived: '其他' }[tier]}</div>
                    <div className="lang-grid">
                      {list.map((l) => (
                        <button type="button" key={l.code} className={`lang-opt ${settings.target === l.code ? 'on' : ''}`} onClick={() => { setSettings({ target: l.code }); close(); }}>
                          <b>{l.native}</b><small>{l.phrases.toLocaleString()}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Popover>
        <button type="button" className={`ib bar-btn ${filters.onlyFav ? 'on' : ''}`} aria-pressed={filters.onlyFav} aria-label="只看收藏" title="收藏" onClick={() => setFilters((f) => ({ ...f, onlyFav: !f.onlyFav }))}>
          {Icon.star}{favOwners.length > 0 && <span className="badge">{favOwners.length}</span>}
        </button>
        <Popover className="more-pop" align="right" icon={Icon.settings} label={<span className="sr">設定</span>}>
          {() => (
            <div className="settings">
              <div className="mg-h">同時顯示</div>
              <div className="pills">
                {['', ...QUICK_LANGS].filter((c) => c !== settings.target).map((c) => (
                  <button type="button" key={c || 'none'} className={`pill ${(settings.second ?? '') === c ? 'on' : ''}`} onClick={() => setSettings({ second: c || null })}>{c ? langMeta(meta, c)?.native : '無'}</button>
                ))}
              </div>
              <div className="mg-h">變體排序</div>
              <div className="pills">
                {(Object.keys(PREF_LABEL) as VariantPref[]).map((k) => (
                  <button type="button" key={k} className={`pill ${settings.variantPref === k ? 'on' : ''}`} onClick={() => setSettings({ variantPref: k })}>{PREF_LABEL[k]}</button>
                ))}
              </div>
              <label className="check"><input type="checkbox" checked={settings.showPrefix} onChange={(e) => setSettings({ showPrefix: e.target.checked })} />顯示舊版前綴變體</label>
              <p className="fine">譯文皆為 AI 草稿，尚未經母語者驗證。</p>
            </div>
          )}
        </Popover>
      </header>

      {view === 'cats' ? (
        <CategoryPage
          meta={meta}
          core={core}
          current={filters.domain}
          currentStyles={filters.styles}
          onPickDomain={(k) => { setFilters({ ...emptyFilters, domain: k }); closeCats(); }}
          onPickStyle={(k) => { setFilters({ ...emptyFilters, styles: [k] }); closeCats(); }}
          onClose={closeCats}
        />
      ) : (<>
      {idle && (
        <section className="hero">
          <h1>想嗆人，<br className="br-m" />又不想帶<s>髒字</s>？</h1>
          <p>{(meta.totals.canonical + meta.totals.variants).toLocaleString()} 種表達 · {liveLangs.length} 種語言</p>
        </section>
      )}

      <div className={`dock ${idle ? '' : 'compact'}`}>
        <div className="search">
          <span className="s-ico">{Icon.search}</span>
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="甩鍋、已讀不回、エイム、confidence…"
            aria-label="搜尋"
            autoFocus={!mobile}
            spellCheck={false}
            enterKeyHint="search"
          />
          {q ? <button type="button" className="ib" aria-label="清除搜尋" onClick={() => { setQ(''); searchRef.current?.focus(); }}>{Icon.close}</button> : !mobile && <Kbd>/</Kbd>}
        </div>

        <div className="rail h-scroll" ref={railScrollRef}>
          <Popover label={domainName ?? '場合'} active={!!filters.domain}>
            {(close) => (
              <div className="opt">
                <button type="button" className="mi see-all" onClick={() => { close(); openCats(); }}>{Icon.grid}瀏覽所有分類</button>
                <button type="button" className={`mi ${!filters.domain ? 'on' : ''}`} onClick={() => { setFilters((f) => ({ ...f, domain: null, scenario: null, tags: [] })); close(); }}>全部場合</button>
                {[...meta.domains].filter((d) => d.c).sort((a, b) => a.order - b.order).map((d) => (
                  <button type="button" key={d.k} className={`mi ${filters.domain === d.k ? 'on' : ''}`} onClick={() => { setFilters((f) => ({ ...f, domain: d.k, scenario: null, tags: [] })); close(); }}>
                    <span>{d.zh}</span><small>{d.c}</small>
                  </button>
                ))}
              </div>
            )}
          </Popover>
          <Popover label={filters.styles.length ? filters.styles.map((s) => meta.styles[s].zh).join('・') : '語氣'} active={filters.styles.length > 0}>
            {() => (
              <div className="opt styles">
                {Object.entries(meta.styles).map(([k, s]) => (
                  <button type="button" key={k} className={`mi style-opt s-${k} ${filters.styles.includes(k) ? 'on' : ''}`} onClick={() => setFilters((f) => ({ ...f, styles: f.styles.includes(k) ? f.styles.filter((x) => x !== k) : [...f.styles, k] }))}>
                    <span className="dot" /><span>{s.zh}</span>
                  </button>
                ))}
              </div>
            )}
          </Popover>
          <div className="heat-seg" role="group" aria-label="強度">
            {[1, 2, 3].map((n) => (
              <button type="button" key={n} className={filters.intensity.includes(n) ? 'on' : ''} aria-pressed={filters.intensity.includes(n)} title={meta.intensity[n]} onClick={() => setFilters((f) => ({ ...f, intensity: f.intensity.includes(n) ? f.intensity.filter((x) => x !== n) : [...f.intensity, n] }))}>
                <Heat n={n} />
              </button>
            ))}
          </div>
          <Popover label={filters.maxLen ? `≤${filters.maxLen}字` : '字數'} active={!!filters.maxLen}>
            {(close) => (
              <div className="opt">
                {LEN_OPTIONS.map((n) => (
                  <button type="button" key={String(n)} className={`mi ${filters.maxLen === n ? 'on' : ''}`} onClick={() => { setFilters((f) => ({ ...f, maxLen: n })); close(); }}>{n ? `${n} 字以內` : '不限'}</button>
                ))}
              </div>
            )}
          </Popover>
          <button type="button" className={`chip period-chip ${settings.stripPeriod ? 'on' : ''}`} aria-pressed={settings.stripPeriod} title="顯示與複製時去掉句尾句號" onClick={() => setSettings({ stripPeriod: !settings.stripPeriod })}>
            <i className="pmark" />{settings.stripPeriod ? '去句號' : '保留句號'}
          </button>
        </div>

        <div className="tags-bar">
          <div className="tags-row h-scroll" ref={tagsScrollRef}>
            {filters.tags.filter((t) => !popularTags.includes(t)).map((t) => (
              <button type="button" key={t} className="tag on" onClick={() => addTag(t)}>#{t}<span className="x">×</span></button>
            ))}
            {popularTags.map((t) => (
              <button type="button" key={t} className={`tag ${filters.tags.includes(t) ? 'on' : ''}`} onClick={() => addTag(t)}>#{t}</button>
            ))}
          </div>
          {allTags.length > popularTags.length && (
            <Popover
              className="tag-more"
              align="right"
              label={`全部 ${allTags.length}`}
              active={filters.tags.some((t) => !popularTags.includes(t))}
            >
              {(close) => (
                <div className="tag-picker">
                  <div className="tag-search">
                    <span className="s-ico">{Icon.search}</span>
                    <input
                      value={tagQ}
                      onChange={(e) => setTagQ(e.target.value)}
                      placeholder="搜標籤…"
                      aria-label="搜尋標籤"
                      autoFocus
                    />
                    {tagQ && <button type="button" className="ib" aria-label="清除" onClick={() => setTagQ('')}>{Icon.close}</button>}
                  </div>
                  <div className="tag-list">
                    {tagHits.length === 0 ? (
                      <p className="tag-empty">找不到「{tagQ.trim()}」</p>
                    ) : tagHits.map(([t, n]) => (
                      <button
                        type="button"
                        key={t}
                        className={`mi ${filters.tags.includes(t) ? 'on' : ''}`}
                        onClick={() => { addTag(t); close(); setTagQ(''); }}
                      >
                        #{t}<small>{n}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Popover>
          )}
        </div>
      </div>

      <main className={`list lay-${settings.layout}`}>
        <div className="count">
          {result ? <><b>{hits.length.toLocaleString()}</b> 句{result.fuzzy && <em>近似</em>}</> : '…'}
          {result && result.missingTarget > 0 && filters.onlyTranslated && (
            <button type="button" className="link" onClick={() => setFilters((f) => ({ ...f, onlyTranslated: false }))}>+{result.missingTarget} 句尚無{tl?.name}</button>
          )}
          {anyFilter && <button type="button" className="link" onClick={() => setFilters(emptyFilters)}>清除篩選</button>}
          <div className="lay-seg" role="group" aria-label="檢視排版">
            {LAYOUTS.map(([k, label, icon]) => (
              <button type="button" key={k} className={settings.layout === k ? 'on' : ''} aria-pressed={settings.layout === k} aria-label={label} title={label} onClick={() => setSettings({ layout: k })}>{icon}</button>
            ))}
          </div>
        </div>
        {shown.map((h, g) => {
          const it = core[h.idx];
          return (
            <Entry
              key={it.i}
              it={it}
              hit={h}
              meta={meta}
              langs={langs}
              settings={settings}
              terms={terms}
              expanded={isExpanded(h)}
              active={cursor.g === g}
              activeVi={cursor.g === g ? cursor.vi : null}
              ranked={rankedMap.get(h.idx) ?? null}
              favs={favs}
              copiedKey={copiedKey}
              actions={actions}
              strip={settings.stripPeriod}
              activeTags={filters.tags}
            />
          );
        })}
        {result && hits.length === 0 && (
          <div className="empty">
            <p className="big">沒找到。</p>
            <p>換個說法，或點上面的標籤。</p>
          </div>
        )}
        {visible < hits.length && <div ref={sentinel} className="sentinel" />}
      </main>
      </>)}

      {!mobile && (
        <button type="button" className="kbd-hint" onClick={() => setHelp(true)} aria-label="鍵盤快捷鍵"><Kbd>?</Kbd></button>
      )}

      {modalItem && (
        <EntryModal it={modalItem} meta={meta} core={core} langs={langs} settings={settings} favs={favs} actions={actions} onClose={() => setModalIdx(null)} onStep={step} copiedKey={copiedKey} strip={settings.stripPeriod} />
      )}

      {help && (
        <div className="overlay" onClick={() => setHelp(false)}>
          <div className="modal help" onClick={(e) => e.stopPropagation()}>
            <dl>
              {[['/', '搜尋'], ['↑ ↓', '移動'], ['→ ←', '展開／收合變體'], ['↵', '複製'], ['⇧ ↵', '複製繁中'], ['Space', '開啟詳情'], ['Ctrl S', '收藏'], ['Ctrl .', '開關句號'], ['Esc', '清除']].map(([k, d]) => (
                <div key={k}><dt><Kbd>{k}</Kbd></dt><dd>{d}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      )}

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">
        {toast && <>{Icon.check}<span className="lc">{shortCode(toast.lang)}</span><span className="t-text">{toast.text}</span></>}
      </div>
    </div>
  );
}
