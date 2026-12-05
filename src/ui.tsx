import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { findRanges } from './norm';

export function Hl({ text, terms }: { text: string; terms: string[] }) {
  const parts = useMemo(() => {
    const r = findRanges(text, terms);
    if (!r.length) return null;
    const out: ReactNode[] = [];
    let at = 0;
    r.forEach(([s, e], k) => {
      if (s > at) out.push(text.slice(at, s));
      out.push(<mark key={k}>{text.slice(s, e)}</mark>);
      at = e;
    });
    if (at < text.length) out.push(text.slice(at));
    return out;
  }, [text, terms]);
  return <>{parts ?? text}</>;
}

export const Icon = {
  search: <svg viewBox="0 0 20 20" aria-hidden><circle cx="9" cy="9" r="5.5" /><path d="m13.2 13.2 3.6 3.6" /></svg>,
  copy: <svg viewBox="0 0 20 20" aria-hidden><rect x="7" y="7" width="9.5" height="9.5" rx="2" /><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" /></svg>,
  check: <svg viewBox="0 0 20 20" aria-hidden><path d="m5 10.5 3.2 3L15 7" /></svg>,
  star: <svg viewBox="0 0 20 20" aria-hidden><path d="m10 3.2 2 4.3 4.6.5-3.4 3.1 1 4.6L10 13.4l-4.2 2.3 1-4.6L3.4 8l4.6-.5Z" /></svg>,
  chevron: <svg viewBox="0 0 20 20" aria-hidden><path d="m7 8 3 3 3-3" /></svg>,
  close: <svg viewBox="0 0 20 20" aria-hidden><path d="m6 6 8 8M14 6l-8 8" /></svg>,
  panel: <svg viewBox="0 0 20 20" aria-hidden><rect x="3.5" y="4" width="13" height="12" rx="2" /><path d="M11.5 4v12" /></svg>,
  globe: <svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="6.5" /><path d="M3.5 10h13M10 3.5c2 2.2 2 10.8 0 13M10 3.5c-2 2.2-2 10.8 0 13" /></svg>,
  swap: <svg viewBox="0 0 20 20" aria-hidden><path d="M5 7.5h10l-3-3M15 12.5H5l3 3" /></svg>,
  filter: <svg viewBox="0 0 20 20" aria-hidden><path d="M4 5.5h12M6.5 10h7M9 14.5h2" /></svg>,
  keyboard: <svg viewBox="0 0 20 20" aria-hidden><rect x="2.5" y="5.5" width="15" height="9" rx="2" /><path d="M6 12h8M5.5 8.5h.01M8.5 8.5h.01M11.5 8.5h.01M14.5 8.5h.01" /></svg>,
  settings: <svg viewBox="0 0 20 20" aria-hidden><path d="M4 6h7M14 6h2M4 14h2M9 14h7" /><circle cx="12.5" cy="6" r="1.6" /><circle cx="7.5" cy="14" r="1.6" /></svg>,
  rows: <svg viewBox="0 0 20 20" aria-hidden><rect x="3.5" y="4" width="13" height="4.5" rx="1.2" /><rect x="3.5" y="11.5" width="13" height="4.5" rx="1.2" /></svg>,
  lines: <svg viewBox="0 0 20 20" aria-hidden><path d="M3.5 5h13M3.5 8.4h13M3.5 11.8h13M3.5 15.2h13" /></svg>,
  cols: <svg viewBox="0 0 20 20" aria-hidden><rect x="3.5" y="3.5" width="5.5" height="13" rx="1.2" /><rect x="11" y="3.5" width="5.5" height="13" rx="1.2" /></svg>,
  grid: <svg viewBox="0 0 20 20" aria-hidden><rect x="3.5" y="3.5" width="5" height="5" rx="1.2" /><rect x="11.5" y="3.5" width="5" height="5" rx="1.2" /><rect x="3.5" y="11.5" width="5" height="5" rx="1.2" /><rect x="11.5" y="11.5" width="5" height="5" rx="1.2" /></svg>,
  up: <svg viewBox="0 0 20 20" aria-hidden><path d="m6 12 4-4 4 4" /></svg>,
  down: <svg viewBox="0 0 20 20" aria-hidden><path d="m6 8 4 4 4-4" /></svg>,
  arrow: <svg viewBox="0 0 20 20" aria-hidden><path d="M8 5.5 12.5 10 8 14.5" /></svg>,
};

export function Popover({ label, children, active, className = '', align = 'left', icon }: {
  label: ReactNode; children: (close: () => void) => ReactNode; active?: boolean; className?: string; align?: 'left' | 'right'; icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const [sheet, setSheet] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const mobile = window.matchMedia('(max-width: 720px)').matches;
    setSheet(mobile);
    if (mobile) {
      setStyle({ position: 'fixed', left: 10, right: 10, bottom: 10, top: 'auto', width: 'auto', maxHeight: '72vh' });
      return;
    }
    const gap = 8;
    const maxH = Math.min(window.innerHeight * 0.7, 540);
    const spaceBelow = window.innerHeight - r.bottom - gap;
    const spaceAbove = r.top - gap;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(maxH, openUp ? spaceAbove : spaceBelow);
    const minW = Math.max(200, r.width);
    const vert = openUp
      ? { top: 'auto' as const, bottom: window.innerHeight - r.top + gap }
      : { top: r.bottom + gap, bottom: 'auto' as const };
    if (align === 'right') {
      setStyle({
        position: 'fixed',
        ...vert,
        right: Math.max(gap, window.innerWidth - r.right),
        left: 'auto',
        width: 'max-content',
        minWidth: minW,
        maxWidth: `min(360px, calc(100vw - ${gap * 2}px))`,
        maxHeight,
      });
    } else {
      let left = r.left;
      if (left + minW > window.innerWidth - gap) left = window.innerWidth - minW - gap;
      setStyle({
        position: 'fixed',
        ...vert,
        left: Math.max(gap, left),
        right: 'auto',
        width: 'max-content',
        minWidth: minW,
        maxWidth: `min(360px, calc(100vw - ${gap * 2}px))`,
        maxHeight,
      });
    }
  }, [align]);

  useEffect(() => {
    if (!open) return;
    place();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, place]);

  return (
    <div className={`pop ${className}`} ref={ref}>
      <button ref={btnRef} type="button" className={`chip ${active ? 'on' : ''} ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon}
        <span className="chip-label">{label}</span>
        <span className="chev">{Icon.chevron}</span>
      </button>
      {open && style && createPortal(
        <div ref={menuRef} className={`menu portal-menu ${align}${sheet ? ' sheet' : ''}`} style={style} role="menu">
          {children(() => setOpen(false))}
        </div>,
        document.body,
      )}
    </div>
  );
}

export function Dots({ n, max = 3 }: { n: number; max?: number }) {
  return (
    <span className={`dots i${n}`} aria-label={`強度 ${n}/${max}`}>
      {Array.from({ length: max }, (_, k) => <i key={k} className={k < n ? 'f' : ''} />)}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

/** Wheel / drag horizontal scroll for overflow strips (desktop-friendly). */
export function useHScroll<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!dx) return;
      const max = el.scrollWidth - el.clientWidth;
      const next = Math.min(max, Math.max(0, el.scrollLeft + dx));
      if (next === el.scrollLeft) return;
      e.preventDefault();
      el.scrollLeft = next;
    };
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startScroll = 0;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const t = e.target as HTMLElement | null;
      // keep popovers / form fields clickable; tags may start a drag then click if not moved
      if (t?.closest('input, textarea, select, .pop, [role="menu"]')) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startScroll = el.scrollLeft;
      el.setPointerCapture(e.pointerId);
    };
    const onSelect = (e: Event) => { e.preventDefault(); };
    const onDragStart = (e: DragEvent) => { e.preventDefault(); };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const d = startX - e.clientX;
      if (Math.abs(d) > 4) moved = true;
      if (moved) {
        el.scrollLeft = startScroll + d;
        el.classList.add('dragging');
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('dragging');
      el.releasePointerCapture(e.pointerId);
      if (moved) {
        const block = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); el.removeEventListener('click', block, true); };
        el.addEventListener('click', block, true);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('selectstart', onSelect);
    el.addEventListener('dragstart', onDragStart);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('selectstart', onSelect);
      el.removeEventListener('dragstart', onDragStart);
    };
  }, []);
  return ref;
}
