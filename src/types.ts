export type VariantTuple = [kind: string, text: string, gloss: string | null, intensity: number | null];

export interface CoreItem {
  i: string; // id
  d: number; // domain index
  s: number; // scenario index
  y: string; // style key
  n: number; // intensity 1-3
  g: string[]; // tags
  c?: string; // context (zh)
  z: string; // canonical zh-Hant
  zv: [string, string, number | null][]; // zh variants
  r: number[]; // related (core indices)
  o?: 1; // legacy seed
  p?: 1; // profanity-list match
  vc: Record<string, number>; // visible variant count per language
}

export interface LangFile {
  t: Record<string, string>;
  v: Record<string, VariantTuple[]>;
  n: Record<string, string>;
  s: Record<string, string>;
}

export interface LangMeta {
  code: string;
  name: string;
  native: string;
  tier: 'base' | 'priority' | 'derived' | 'extended';
  dir?: 'rtl';
  phrases: number;
  variants: number;
  notes: number;
  status: Record<string, number>;
}

export interface Meta {
  version: string;
  languages: LangMeta[];
  styles: Record<string, { zh: string; hint: string }>;
  kinds: Record<string, { zh: string; hidden?: boolean }>;
  intensity: Record<string, string>;
  domains: { k: string; zh: string; order: number; c: number }[];
  scenarios: { d: string; n: string; c: number }[];
  synonyms: string[][];
  s2t: Record<string, string>;
  totals: { expressions?: number; canonical: number; authored: number; legacy: number; variants: number; legacyPrefixVariants: number; notes: number };
}

export interface Filters {
  domain: string | null;
  scenario: number | null;
  styles: string[];
  intensity: number[];
  maxLen: number | null;
  onlyFav: boolean;
  onlyTranslated: boolean;
  tags: string[];
}

export type Layout = 'list' | 'compact' | 'duo' | 'grid';
export type VariantPref = 'auto' | 'short' | 'formal' | 'casual' | 'spicy' | 'humor';

export interface Settings {
  target: string;
  second: string | null;
  variantPref: VariantPref;
  showPrefix: boolean;
  /** copy & show phrases without the trailing period */
  stripPeriod: boolean;
  /** how the result list is laid out */
  layout: Layout;
}

/** Where a search matched inside a group. */
export interface Hit {
  idx: number;
  score: number;
  field: 'canon' | 'zh' | 'variant' | 'zhVariant' | 'meta';
  lang?: string;
  vi?: number; // variant index within that language
}

export interface SearchResult {
  q: string;
  hits: Hit[];
  terms: string[];
  missingTarget: number;
  variantTotal: number;
  ms: number;
  fuzzy: boolean;
}
