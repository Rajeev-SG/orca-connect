// Playwright check of the Pages site: screenshots at desktop and phone, broken links/images, a11y basics, speed.
// Usage: node scripts/site-check.mjs <base-url> <out-dir>
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
// Playwright is a dev tool, not a dependency: use a global install (npm i -g playwright).
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR || execSync("npm root -g").toString().trim() + "/@playwright/cli/node_modules/")("playwright");
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.argv[2] || "http://localhost:8765/";
const out = process.argv[3] || "test-results";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const report = { base, sizes: {}, links: [], problems: [] };
for (const [name, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: name === "phone" ? 2 : 1 });
  const page = await ctx.newPage();
  const external = []; const consoleErrors = []; const failed = [];
  page.on("request", (r) => { if (!r.url().startsWith(new URL(base).origin) && !r.url().startsWith("data:")) external.push(r.url()); });
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("requestfailed", (r) => failed.push(r.url()));
  const t0 = Date.now();
  await page.goto(base, { waitUntil: "load" });
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}/${name}-top.png` });
  await page.screenshot({ path: `${out}/${name}-full.png`, fullPage: true });
  const m = await page.evaluate(() => {
    const perf = performance.getEntriesByType("navigation")[0];
    const overflow = document.documentElement.scrollWidth > innerWidth + 1;
    const imgs = [...document.images].map((i) => ({ src: i.src, ok: i.complete && i.naturalWidth > 0, alt: i.getAttribute("alt") }));
    const noName = [...document.querySelectorAll("button,a")].filter((e) => !(e.textContent.trim() || e.getAttribute("aria-label"))).length;
    const tiny = [...document.querySelectorAll("button")].filter((e) => e.getBoundingClientRect().height < 40).length;
    return { dcl: Math.round(perf.domContentLoadedEventEnd), loadEvt: Math.round(perf.loadEventEnd), overflow, imgs, noName, tiny, lang: document.documentElement.lang, h1: document.querySelectorAll("h1").length, title: document.title, bytes: performance.getEntriesByType("resource").reduce((a, r) => a + (r.transferSize || 0), 0) + (perf.transferSize || 0) };
  });
  report.sizes[name] = { loadMs, ...m, externalRequests: external, consoleErrors, failedRequests: failed };
  if (m.overflow) report.problems.push(`${name}: horizontal overflow`);
  if (external.length) report.problems.push(`${name}: external requests ${external}`);
  if (consoleErrors.length || failed.length) report.problems.push(`${name}: console/network errors`);
  if (m.imgs.some((i) => !i.ok || i.alt === null)) report.problems.push(`${name}: broken or alt-less image`);
  if (m.noName) report.problems.push(`${name}: ${m.noName} unnamed controls`);
  if (name === "desktop") {
    const hrefs = await page.evaluate(() => [...document.querySelectorAll("a[href],link[href]")].map((a) => a.href));
    for (const h of [...new Set(hrefs)]) {
      const u = new URL(h);
      if (u.origin !== new URL(base).origin) { report.links.push({ url: h, status: "external (not fetched)" }); continue; }
      if (u.hash && u.pathname === new URL(base).pathname) { const ok = await page.evaluate((id) => !!document.getElementById(id), u.hash.slice(1)); report.links.push({ url: h, status: ok ? "anchor ok" : "ANCHOR MISSING" }); if (!ok) report.problems.push(`missing anchor ${h}`); continue; }
      const r = await ctx.request.get(u.origin + u.pathname);
      report.links.push({ url: h, status: r.status() }); if (r.status() !== 200) report.problems.push(`${h} -> ${r.status()}`);
    }
    for (const p of ["AGENT_SETUP.md", "llms.txt", "install.sh"]) { const r = await ctx.request.get(new URL(p, base).href); report.links.push({ url: new URL(p, base).href, status: r.status() }); if (r.status() !== 200) report.problems.push(`${p} -> ${r.status()}`); }
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/site-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ problems: report.problems, desktop: { ...report.sizes.desktop, imgs: undefined }, phone: { ...report.sizes.phone, imgs: undefined } }, null, 1));
process.exitCode = report.problems.length ? 1 : 0;
