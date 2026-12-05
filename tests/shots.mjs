// Visual review harness: node tests/shots.mjs <outDir> [baseUrl]
// Captures the key states of the UI on desktop and mobile and prints basic timing / layout checks.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2] || 'shots';
const base = process.argv[3] || 'http://localhost:5173';
fs.mkdirSync(out, { recursive: true });
const log = [];
const note = (...a) => { const s = a.join(' '); log.push(s); console.log(s); };

// Reuse an already-installed Chromium when the bundled revision is not downloaded.
function findChrome() {
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (!fs.existsSync(root)) return undefined;
  const dirs = fs.readdirSync(root).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort().reverse();
  for (const d of dirs) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return exe;
  }
}
let browser;
try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ executablePath: findChrome() }); }

async function page(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 1, hasTouch: !!opts.mobile, isMobile: !!opts.mobile, colorScheme: 'dark' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => note('PAGEERROR', e.message));
  p.on('console', (m) => m.type() === 'error' && note('CONSOLE', m.text()));
  return p;
}
const shot = async (p, name) => { await p.waitForTimeout(250); await p.screenshot({ path: path.join(out, name + '.png') }); };
async function typeQuery(p, q) {
  const input = p.getByRole('textbox', { name: '搜尋' });
  await input.fill('');
  const t0 = Date.now();
  await input.fill(q);
  await p.waitForFunction((qq) => document.querySelector('.count')?.textContent && document.querySelector('.count')?.textContent.trim() !== '…' && (new URL(location.href).searchParams.get('q') ?? '') === qq, q, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(150);
  const head = await p.locator('.count').innerText();
  note(`query "${q}" → ${head.replace(/\s+/g, ' ')} (${Date.now() - t0}ms wall)`);
}

// ---------- desktop ----------
const d = await page({ width: 1440, height: 900 });
const t0 = Date.now();
await d.goto(base);
await d.waitForSelector('.entry');
note('desktop first entry visible in', Date.now() - t0, 'ms');
await shot(d, '01-desktop-home');

await typeQuery(d, '甩鍋');
await shot(d, '02-desktop-search');

await typeQuery(d, 'ナイショ');
note('auto-expanded for variant-only hit:', await d.locator('.entry.expanded').count());
await shot(d, '03-desktop-variant-hit');

await typeQuery(d, 'zzqqxx');
await shot(d, '04-desktop-empty');

await typeQuery(d, '');
await d.keyboard.press('ArrowDown');
await d.keyboard.press('ArrowDown');
await d.keyboard.press('ArrowDown');
await d.keyboard.press('ArrowRight');
await d.keyboard.press('ArrowDown');
await shot(d, '05-desktop-keyboard');
await d.keyboard.press('Enter');
await d.waitForTimeout(150);
note('clipboard after Enter:', await d.evaluate(() => navigator.clipboard.readText().catch(() => 'n/a')));
await shot(d, '06-desktop-toast');

// modal
await d.locator('.entry').first().locator('.e-head').click();
await d.waitForTimeout(500);
await shot(d, '07-modal-variants');
await d.locator('.m-tabs button', { hasText: '語言' }).click();
await shot(d, '08-modal-langs');
await d.locator('.m-tabs button', { hasText: '說明' }).click();
await shot(d, '09-modal-about');
await d.keyboard.press('ArrowDown');
await shot(d, '10-modal-next');
await d.keyboard.press('Escape');

// period: global + per phrase
await d.locator('.period-chip').click();
await shot(d, '11-period-global-off');
await d.locator('.entry').nth(1).hover();
await d.locator('.entry').nth(1).locator('.ib.period').click();
await shot(d, '12-period-one-back');
await d.locator('.period-chip').click();

// tags + language
await d.locator('.tags-row .tag').first().click();
await d.waitForTimeout(300);
await shot(d, '13-tag-filter');
await d.locator('.lang-pick .chip').click();
await shot(d, '14-lang-menu');
await d.locator('.lang-opt', { hasText: '한국어' }).click();
await d.waitForTimeout(300);
await shot(d, '15-ko');
await d.locator('.rail .chip', { hasText: '語氣' }).click();
await shot(d, '16-style-menu');
await d.keyboard.press('Escape');

await d.goto(base);
await d.waitForSelector('.entry');
await d.evaluate(() => window.scrollTo(0, 5000));
await d.waitForTimeout(400);
note('entries after deep scroll:', await d.locator('.entry').count());
await shot(d, '17-deep-scroll');

// ---------- mobile ----------
const m = await page({ width: 390, height: 844 }, { mobile: true, dpr: 2 });
await m.goto(base);
await m.waitForSelector('.entry');
await shot(m, '20-mobile-home');
await typeQuery(m, '說教');
await shot(m, '21-mobile-search');
await m.locator('.entry .more').first().click().catch(() => note('no .more on mobile'));
await shot(m, '22-mobile-expanded');
await m.locator('.entry').first().locator('.e-head').click();
await m.waitForTimeout(450);
await shot(m, '23-mobile-modal');
note('mobile horizontal overflow px:', await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));

fs.writeFileSync(path.join(out, 'log.txt'), log.join('\n'));
await browser.close();
