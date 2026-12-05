#!/usr/bin/env node
// Spacing check: every Studio route at 390 / 768 / 1440 px. Fails (exit 1) when a page's left edge,
// title row, tab row or sideways scroll differs from the reference page "/".
//
//   BASE=http://127.0.0.1:47944 bun run check:spacing            # all widths
//   WIDTHS=1440 ROUTES=/,/search bun run check:spacing           # a subset
//   PW_CHROME=<path to a Chrome binary>                                  # if playwright's own is missing
//
// Why it exists: spacing was fixed five times (c70cede, 2aa14fd, 2d2249b, 0308dc4, c85b901) and each fix
// was checked by screenshot only; the measuring script lived in /tmp and never ran again. This is that
// script, in the repo. Marks it reads: <header> (app bar), its first <a> (brand), the page <h1>,
// [data-page-tabs] (PageHeader's tab row, and SceneTabBar on full-screen scenes, which have no h1).
import { chromium } from '@playwright/test';

const BASE = process.env.BASE ?? 'http://127.0.0.1:47944';
const WIDTHS = (process.env.WIDTHS ?? '390,768,1440').split(',').map(Number);
const ROUTES = (process.env.ROUTES ?? [
  '/', '/activity', '/pulse', '/search', '/vector', '/vector/compare', '/feed',
  '/map', '/map?view=planets', '/map?view=map3d', '/map?view=graph3d', '/canvas',
  '/forum', '/schedule', '/traces', '/sessions', '/evolution', '/superseded', '/handoff',
  '/hub', '/settings', '/indexer', '/plugins', '/menu',
].join(',')).split(',');
const TOL = 1;

const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});

function measure() {
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), b: Math.round(b.bottom) }; };
  const header = document.querySelector('header');
  const brand = header?.querySelector('a');
  const h1 = document.querySelector('main h1, h1');
  const tabs = document.querySelector('[data-page-tabs]');
  const firstTab = tabs?.querySelector('[role=tab], a, button') ?? null;
  const hb = header ? Math.round(header.getBoundingClientRect().bottom) : null;
  const H1 = R(h1), T = R(tabs);
  return {
    brand: R(brand), h1: H1, tabs: T, tab: R(firstTab),
    gap: H1 && hb != null ? H1.t - hb : null,          // title top minus app-bar bottom
    tabGap: H1 && T ? T.t - H1.t : null,                // tab row distance under the title
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, // the page itself scrolls sideways (a row with its own overflow-x-auto does not count)
  };
}

async function load(page, url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(url, { waitUntil: 'load', timeout: 60000 }); } catch {}
    try { await page.waitForSelector('header a', { timeout: 30000 }); } catch {}
    try { await page.waitForSelector('h1, [data-page-tabs]', { timeout: 30000 }); } catch {}
    try { await page.waitForFunction(() => !/Loading…|Loading\.\.\./.test(document.body.innerText), undefined, { timeout: 10000 }); } catch {}
    // the "server is busy" banner (BackendGate) legitimately pushes the page down; wait for it to leave
    try { await page.waitForFunction(() => !document.querySelector('[data-backend-busy]'), undefined, { timeout: 30000 }); } catch {}
    await page.waitForTimeout(800);
    try { return { ...(await page.evaluate(measure)), busy: await page.evaluate(() => !!document.querySelector('[data-backend-busy]')) }; } catch { /* navigated mid-measure (redirect): try again */ }
  }
  return null;
}

// the most common value wins as the reference, so one odd page cannot become the yardstick
const mode = (xs) => { const c = new Map(); for (const x of xs) if (x != null) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };

let bad = 0;
for (const w of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  const rows = [];
  for (const r of ROUTES) rows.push({ r, m: await load(page, BASE + r) });
  const refGap = mode(rows.filter((o) => !o.m?.busy).map((o) => o.m?.gap));
  const refTabGap = mode(rows.filter((o) => !o.m?.busy).map((o) => o.m?.tabGap));
  const near = (a, b) => Math.abs(a - b) <= TOL;
  for (const { r, m } of rows) {
    const errs = [];
    if (!m) errs.push('page did not load');
    else if (m.busy) errs.push('server busy banner stayed up 30s: not a spacing result, rerun when the server answers');
    else {
      if (m.overflowX) errs.push('sideways scroll');
      if (m.h1) {
        if (m.brand && !near(m.h1.l, m.brand.l)) errs.push(`title x ${m.h1.l} != brand x ${m.brand.l}`);
        if (refGap != null && !near(m.gap, refGap)) errs.push(`gap under nav ${m.gap} != ${refGap}`);
        if (m.tabGap != null && refTabGap != null && !near(m.tabGap, refTabGap)) errs.push(`tab row ${m.tabGap} under title != ${refTabGap}`);
        if (m.tab && !near(m.tab.l, m.h1.l)) errs.push(`first tab x ${m.tab.l} != title x ${m.h1.l}`);
      } else if (m.tab) {
        if (m.brand && !near(m.tab.l, m.brand.l)) errs.push(`scene tab x ${m.tab.l} != brand x ${m.brand.l}`);
      } else errs.push('no h1 and no tab row (off the shared layout, or did not render)');
    }
    if (errs.length) bad++;
    const at = m?.h1 ? `title=${m.h1.l} gap=${m.gap} tabGap=${m.tabGap ?? '-'}` : m?.tab ? `scene-tab=${m.tab.l}` : '-';
    console.log(`${String(w).padStart(4)}px ${r.padEnd(20)} brand=${m?.brand?.l ?? '-'} ${at} ${errs.length ? 'XX ' + errs.join('; ') : 'OK'}`);
  }
  console.log(`${String(w).padStart(4)}px reference: gap under nav ${refGap}, tab row ${refTabGap} under the title`);
  await page.close();
}
await browser.close();
console.log(bad ? `FAIL ${bad} page-width rows drift` : 'PASS every route lines up');
process.exit(bad ? 1 : 0);
