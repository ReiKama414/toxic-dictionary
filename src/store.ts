import { get, set } from 'idb-keyval';
import type { CoreItem, LangFile, Meta, Settings, VariantPref, VariantTuple } from './types';

// ---------- data ----------
const BASE = import.meta.env.BASE_URL;
const dataUrl = (path: string) => `${BASE}data/${path}`;
const langCache = new Map<string, Promise<LangFile>>();
export function fetchLang(code: string): Promise<LangFile> {
  if (!langCache.has(code)) langCache.set(code, fetch(dataUrl(`lang/${code}.json`)).then((r) => r.json()));
  return langCache.get(code)!;
}
export async function fetchCore(): Promise<{ meta: Meta; core: CoreItem[] }> {
  const [meta, core] = await Promise.all([
    fetch(dataUrl('meta.json')).then((r) => r.json()),
    fetch(dataUrl('core.json')).then((r) => r.json()),
  ]);
  return { meta, core };
}

// ---------- settings (localStorage: needed synchronously on first paint) ----------
const SETTINGS_KEY = 'td.settings.v3';
export const defaultSettings: Settings = { target: 'ja', second: null, variantPref: 'auto', showPrefix: false, stripPeriod: false, layout: 'list' };
export function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return defaultSettings;
  }
}
export function saveSettings(s: Settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

// ---------- trailing period (global) ----------
/** Removes one sentence-final period (。 ． . ।) but keeps ellipses, ? and !. */
export function dropPeriod(text: string): string {
  if (/(\.\.|…)$/.test(text)) return text;
  return text.replace(/[。．.।]$/u, '');
}
try { localStorage.removeItem('td.period.v1'); } catch { /* ignore */ }

// ---------- favourites / recent / usage (IndexedDB) ----------
export const favKeyCanon = (id: string) => `c:${id}`;
export const favKeyVariant = (id: string, lang: string, text: string) => `v:${id}|${lang}|${text}`;
export const favOwner = (key: string) => key.slice(2).split('|')[0];

export interface RecentEntry { id: string; lang: string; text: string; kind: string; at: number }

export const loadFavs = async () => new Set<string>((await get('favs')) || []);
export const saveFavs = (s: Set<string>) => set('favs', [...s]);
export const loadRecent = async (): Promise<RecentEntry[]> => (await get('recent')) || [];
export const saveRecent = (r: RecentEntry[]) => set('recent', r.slice(0, 200));
export const loadUsage = async (): Promise<Record<string, number>> => (await get('usage')) || {};
export const saveUsage = (u: Record<string, number>) => set('usage', u);

// ---------- variant ranking ----------
const PREF_KINDS: Record<VariantPref, string[]> = {
  auto: [],
  short: ['short', 'cold'],
  formal: ['formal'],
  casual: ['casual', 'regional', 'meme', 'gaming'],
  spicy: ['spicy', 'yinyang'],
  humor: ['humor', 'meme'],
};
const BASE_ORDER = ['formal', 'casual', 'short', 'humor', 'yinyang', 'spicy', 'cold', 'gaming', 'meme', 'regional', 'alt', 'prefix'];

export interface RankedVariant { vi: number; kind: string; text: string; gloss: string | null; intensity: number | null }

export function rankVariants(
  list: VariantTuple[],
  opts: { pref: VariantPref; usage: Record<string, number>; intensity: number[]; maxLen: number | null; hitVi?: number; showPrefix: boolean; canonIntensity: number },
): RankedVariant[] {
  const pk = PREF_KINDS[opts.pref];
  return list
    .map(([kind, text, gloss, intensity], vi) => ({ vi, kind, text, gloss, intensity }))
    .filter((v) => opts.showPrefix || v.kind !== 'prefix' || v.vi === opts.hitVi)
    .map((v) => {
      let s = 0;
      if (v.vi === opts.hitVi) s += 100;
      if (pk.includes(v.kind)) s += 6;
      s += Math.min(4, Math.log2(1 + (opts.usage[v.kind] || 0)));
      if (opts.intensity.length && opts.intensity.includes(v.intensity ?? opts.canonIntensity)) s += 2;
      if (opts.maxLen) s += [...v.text].length <= opts.maxLen ? 3 : -5;
      if (v.kind === 'prefix') s -= 20;
      return { v, s };
    })
    .sort((a, b) => b.s - a.s || BASE_ORDER.indexOf(a.v.kind) - BASE_ORDER.indexOf(b.v.kind) || a.v.vi - b.v.vi)
    .map((x) => x.v);
}

export function zhVariants(it: CoreItem): VariantTuple[] {
  return it.zv.map(([k, t, n]) => [k, t, null, n]);
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}
