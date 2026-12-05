// Quick capture of the category page: node tests/cats.mjs <outDir>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2] || 'shots';
fs.mkdirSync(out, { recursive: true });
const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
const exe = fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse().map((d) => path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')).find(fs.existsSync);
const b = await chromium.launch({ executablePath: exe });
for (const [name, vp, mobile] of [['desk', { width: 1440, height: 900 }, false], ['mob', { width: 390, height: 844 }, true]]) {
  const p = await (await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 })).newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto('http://localhost:5173/');
  await p.waitForSelector('.entry');
  await p.locator('.nav-btn').click();
  await p.waitForSelector('.cat');
  await p.waitForTimeout(450);
  await p.screenshot({ path: path.join(out, `cats-${name}.png`), fullPage: !mobile });
  await p.locator('.cat').nth(1).click();
  await p.waitForTimeout(300);
  console.log(name, 'after pick:', (await p.locator('.count').innerText()).replace(/\s+/g, ' '), '| chip:', await p.locator('.rail .chip').first().innerText());
  await p.screenshot({ path: path.join(out, `cats-${name}-picked.png`) });
}
await b.close();
