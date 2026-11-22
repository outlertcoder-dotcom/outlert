#!/usr/bin/env node
/**
 * Builds a clickable, static snapshot of the running app for review
 * (published as an artifact after each phase). It visits real pages as a
 * visitor, a seller and a moderator, saves the rendered HTML with scripts
 * removed, copies CSS/fonts/images, and rewrites links between captured pages.
 *
 *   node scripts/preview/build-preview.mjs --out /tmp/outlert-preview --phase 6
 *
 * Needs: a production server on BASE (default http://localhost:3000) with demo
 * data (pnpm db:seed:demo) and PLAYWRIGHT_CHROME_PATH or a bundled Chromium.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = path.resolve(args.out ?? "/tmp/outlert-preview");
const PHASE = args.phase ?? "?";
const PASSWORD = "Outlert-demo-mod-2026";
const AUSTIN = encodeURIComponent(JSON.stringify({ v: 1, city: "Austin", region: "TX", cc: "US", lat: 30.27, lng: -97.74 }));

/** URL path+query → file name inside the snapshot. */
function fileFor(u) {
  const url = new URL(u, BASE);
  let p = url.pathname.replace(/\/$/, "") || "/index";
  const q = [...url.searchParams.entries()].filter(([k]) => k !== "page" || url.searchParams.get("page") !== "1").map(([k, v]) => `${k}-${v}`).join("_");
  p = p.replace(/^\//, "") + (q ? `__${q.replace(/[^a-zA-Z0-9_-]/g, "-")}` : "");
  return `${p}.html`;
}
function rel(fromFile, toFile) {
  const r = path.posix.relative(path.posix.dirname(fromFile), toFile);
  return r || path.posix.basename(toFile);
}

const pages = new Map(); // file -> { url, role, html }
const assets = new Map(); // remote url -> local file
const queue = [];

function want(url, role, label) {
  const f = fileFor(url);
  if (pages.has(f) || queue.some((q) => fileFor(q.url) === f)) return;
  queue.push({ url, role, label });
}

const PUBLIC = ["/", "/deals", "/deals?how=online", "/deals?how=local", "/deals?scope=everywhere", "/trending", "/channels", "/channels?sort=popular", "/categories", "/search?q=bike", "/search?q=phone", "/affiliate-disclosure", "/privacy", "/terms", "/login", "/signup"];
const SELLER = ["/business/dashboard", "/business/deals", "/business/deals?tab=live", "/business/deals/new", "/business/channel-settings", "/business/followers", "/business/analytics", "/business/analytics?range=7d", "/dashboard/standing", "/for-you", "/dashboard/collections", "/dashboard/searches", "/business/verification", "/dashboard", "/dashboard/notifications", "/dashboard/settings", "/dashboard/security", "/dashboard/following", "/dashboard/saved", "/dashboard/history"];
const MOD = ["/admin", "/admin/moderation", "/admin/reports", "/admin/appeals", "/admin/appeals?status=UPHELD", "/admin/deals", "/admin/deals?status=REMOVED", "/admin/channels", "/admin/users", "/admin/verifications", "/admin/categories", "/admin/team", "/admin/settings", "/admin/audit", "/admin/analytics", "/admin/analytics?range=7d"];

async function login(ctx, email) {
  const page = await ctx.newPage();
  for (let i = 0; i < 3; i++) {
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    try {
      await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 10000 });
      break;
    } catch {
      /* retry: clicked before hydration */
    }
  }
  await page.close();
}

async function saveAsset(request, remote, kind) {
  const abs = new URL(remote, BASE).toString();
  if (assets.has(abs)) return assets.get(abs);
  const res = await request.get(abs);
  if (!res.ok()) return null;
  const body = await res.body();
  const type = res.headers()["content-type"] ?? "";
  const ext = kind === "css" ? ".css" : type.includes("webp") ? ".webp" : type.includes("png") ? ".png" : type.includes("jpeg") ? ".jpg" : type.includes("svg") ? ".svg" : type.includes("woff2") ? ".woff2" : type.includes("avif") ? ".avif" : path.extname(new URL(abs).pathname) || ".bin";
  const name = `assets/${createHash("sha1").update(abs).digest("hex").slice(0, 16)}${ext}`;
  assets.set(abs, name);
  let out = body;
  if (kind === "css") {
    // Rewrite url(...) inside CSS (fonts) to local copies.
    let css = body.toString("utf8");
    const urls = [...new Set([...css.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)].map((m) => m[2]).filter((u) => !u.startsWith("data:")))];
    for (const u of urls) {
      const local = await saveAsset(request, new URL(u, abs).toString(), "font");
      if (local) css = css.split(u).join(path.posix.basename(local));
    }
    out = Buffer.from(css);
  }
  await mkdir(path.dirname(path.join(OUT, name)), { recursive: true });
  await writeFile(path.join(OUT, name), out);
  return name;
}

async function capture(ctx, item) {
  const page = await ctx.newPage();
  const res = await page.goto(new URL(item.url, BASE).toString(), { waitUntil: "load", timeout: 45000 }).catch(() => null);
  if (!res) return page.close();
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => undefined);
  await page.waitForTimeout(250);
  const finalUrl = new URL(page.url());
  // Logged-out redirects (e.g. to /login) are skipped for that role.
  if (finalUrl.pathname !== new URL(item.url, BASE).pathname) {
    await page.close();
    return;
  }
  const data = await page.evaluate(() => {
    const doc = document.documentElement.cloneNode(true);
    doc.querySelectorAll("script, link[rel=preload], link[rel=modulepreload], link[rel=prefetch], next-route-announcer, [data-sonner-toaster], iframe, template").forEach((n) => n.remove());
    doc.querySelectorAll("[inert]").forEach((n) => n.removeAttribute("inert"));
    const links = [...doc.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
    const imgs = [...doc.querySelectorAll("img")].map((i) => i.currentSrc || i.getAttribute("src"));
    const css = [...doc.querySelectorAll("link[rel=stylesheet]")].map((l) => l.getAttribute("href"));
    return { html: "<!DOCTYPE html>\n" + doc.outerHTML, links, imgs, css };
  });
  await page.close();
  const file = fileFor(item.url);
  pages.set(file, { url: item.url, role: item.role, html: data.html, label: item.label });
  for (const href of data.links) {
    if (!href || !href.startsWith("/") || href.startsWith("//")) continue;
    const p = href.split("#")[0];
    // Follow detail pages so the snapshot is browsable end to end.
    if (/^\/deals\/[a-z0-9-]+-[a-z0-9]{8}$/.test(p) && countDeals() < 60) want(p, item.role === "moderator" ? "visitor" : "visitor");
    else if (/^\/channels\/[a-z0-9_]+(\?tab=about)?$/.test(p)) want(p, "visitor");
    else if (/^\/categories\/[a-z0-9-]+$/.test(p) && countPrefix("categories/") < 16) want(p, "visitor");
    else if (/^\/business\/deals\/[^/]+\/edit$/.test(p) && countPrefix("business/deals/") < 3) want(p, "seller");
    else if (/^\/collections\/[a-z0-9]+$/.test(p) && countPrefix("collections/") < 4) want(p, "seller");
    else if (/^\/admin\/(users|channels)\/[a-z0-9_-]+$/i.test(p) && countPrefix("admin/users/") + countPrefix("admin/channels/") < 12) want(p, "moderator");
  }
  return { file, data };
}
const countDeals = () => [...pages.keys(), ...queue.map((q) => fileFor(q.url))].filter((f) => /^deals\/.+-[a-z0-9]{8}\.html$/.test(f)).length;
const countPrefix = (pre) => [...pages.keys(), ...queue.map((q) => fileFor(q.url))].filter((f) => f.startsWith(pre)).length;

async function main() {
  // Never deletes anything: refuse to write into a folder that already has files.
  await mkdir(OUT, { recursive: true });
  if ((await readdir(OUT)).length) throw new Error(`${OUT} is not empty. Pass a new --out folder.`);
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH || undefined });
  const mk = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: "light" });
    await ctx.addCookies([{ name: "outlert_loc", value: AUSTIN, url: BASE }]);
    return ctx;
  };
  const contexts = { visitor: await mk(), seller: await mk(), moderator: await mk() };
  await login(contexts.seller, "austin.bikeworks@demo.outlert.test");
  await login(contexts.moderator, "owner@demo.outlert.test");

  PUBLIC.forEach((u) => want(u, "visitor"));
  SELLER.forEach((u) => want(u, "seller"));
  MOD.forEach((u) => want(u, "moderator"));

  const raw = [];
  while (queue.length) {
    const item = queue.shift();
    const r = await capture(contexts[item.role], item);
    if (r) raw.push(r);
    process.stdout.write(`\r${pages.size} pages captured`);
  }
  console.log();

  const request = contexts.visitor.request;
  for (const [file, pg] of pages) {
    let html = pg.html;
    // Stylesheets
    for (const href of [...new Set([...html.matchAll(/<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]))]) {
      const local = await saveAsset(request, href, "css");
      if (local) html = html.split(`href="${href}"`).join(`href="${rel(file, local)}"`);
    }
    // Images (use the optimized URL the browser actually loaded)
    html = html.replace(/\s(srcset|sizes)="[^"]*"/g, "").replace(/\sloading="lazy"/g, "");
    for (const src of [...new Set([...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]))]) {
      if (src.startsWith("data:")) continue;
      const decoded = src.replace(/&amp;/g, "&");
      const local = await saveAsset(request, decoded, "img");
      if (local) html = html.split(`src="${src}"`).join(`src="${rel(file, local)}"`);
    }
    // Links between captured pages; others become inert with a hint.
    html = html.replace(/href="(\/[^"]*)"/g, (m, href) => {
      const decoded = href.replace(/&amp;/g, "&");
      const [p, hash] = decoded.split("#");
      if (!p) return `href="#${hash ?? ""}"`;
      const target = fileFor(p);
      if (pages.has(target)) return `href="${rel(file, target)}${hash ? `#${hash}` : ""}"`;
      return `href="#" data-preview-missing="${p.replace(/"/g, "")}"`;
    });
    html = html.replace(/<html([^>]*)class="([^"]*)"/, (m, a, c) => `<html${a}class="${c.replace(/\b(dark|light)\b/g, "").trim()}"`);
    html = html.replace("</head>", `${PREVIEW_HEAD}</head>`).replace(/<body([^>]*)>/, (m) => `${m}${banner(pg)}`);
    await mkdir(path.dirname(path.join(OUT, file)), { recursive: true });
    await writeFile(path.join(OUT, file), html);
  }
  await writeFile(path.join(OUT, "index.html"), await readIndex());
  await browser.close();
  console.log(`✓ ${pages.size} pages, ${assets.size} assets → ${OUT}`);
}

async function readIndex() {
  // The home page is the entry point.
  const { readFile } = await import("node:fs/promises");
  return readFile(path.join(OUT, "index.html"), "utf8");
}

const ROLE_LABEL = { visitor: "Visitor view (Austin, TX)", seller: "Signed in as the seller of Austin Bikeworks", moderator: "Signed in as a moderator" };
function banner(pg) {
  return `<div id="preview-banner" role="note"><strong>Outlert preview · Phase ${PHASE}</strong><span>${ROLE_LABEL[pg.role]}. A static snapshot of the real app: pages and links work; buttons that need the server don't.</span><a href="${"../".repeat(fileFor(pg.url).split("/").length - 1)}preview-map.html">All pages</a></div>`;
}

const PREVIEW_HEAD = `<style>
#preview-banner{position:sticky;top:0;z-index:100;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;padding:6px 16px;font:500 12px/1.4 system-ui,sans-serif;background:#0f1a33;color:#e8edf8}
#preview-banner a{color:#9cc0ff;margin-left:auto;text-decoration:underline}
#preview-toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#0f1a33;color:#fff;padding:8px 14px;border-radius:8px;font:500 13px system-ui,sans-serif;z-index:101;display:none}
header.sticky{top:28px!important}
</style>
<script>
(function(){
  try{ if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.classList.add('dark'); }catch(e){}
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a[data-preview-missing]');
    var b = !a && e.target.closest && e.target.closest('button, [role=combobox], input[type=checkbox], select');
    if (!a && !b) return;
    if (b && b.closest('form') && b.type !== 'submit' && b.tagName !== 'BUTTON') return;
    e.preventDefault();
    var t = document.getElementById('preview-toast');
    if (!t) { t = document.createElement('div'); t.id = 'preview-toast'; document.body.appendChild(t); }
    t.textContent = a ? 'This page isn\\'t included in the preview.' : 'Buttons need the live app. This is a static preview.';
    t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(function(){ t.style.display = 'none'; }, 2200);
  }, true);
})();
</script>`;

main()
  .then(async () => {
    // A map of every captured page, grouped by role.
    const groups = {};
    for (const [file, pg] of pages) (groups[pg.role] ??= []).push([file, pg.url]);
    const list = Object.entries(groups)
      .map(([role, items]) => `<section><h2>${ROLE_LABEL[role]}</h2><ul>${items.sort((a, b) => a[1].localeCompare(b[1])).map(([f, u]) => `<li><a href="${f}">${u}</a></li>`).join("")}</ul></section>`)
      .join("");
    await writeFile(
      path.join(OUT, "preview-map.html"),
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Outlert preview pages</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:900px;margin:0 auto;padding:24px 16px;background:#f4f6fb;color:#0f1a33}h1{font-size:24px}h2{font-size:16px;margin-top:24px}ul{columns:2;padding-left:18px}a{color:#1f4fd8}@media(prefers-color-scheme:dark){body{background:#0b1222;color:#e8edf8}a{color:#9cc0ff}}</style></head><body><h1>Outlert preview · Phase ${PHASE}</h1><p>${pages.size} real pages captured from the running app. Open any of them; links between captured pages work.</p><p><a href="index.html">Start at the home page</a></p>${list}</body></html>`,
    );
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
