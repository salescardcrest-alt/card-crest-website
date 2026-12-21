/* ============================================================
   Card Crest — scripts/prerender/prerender.mjs
   Renders every public route with a real headless browser (so the
   live Cards/Offers/Stores catalogue has loaded) and writes the
   result as a static <route>/index.html, which Vercel's filesystem
   routing serves ahead of the SPA-shell rewrite. This gives search
   crawlers real per-page content and correct canonical/OG tags
   instead of one generic shell for every URL.

   Deliberately excluded: anything gated behind login (/dashboard,
   /admin, /login, /signup, /profile, /refer, /rewards, /market's
   buyer/seller sub-pages) or transactional (/shop/:id, /apply/:id,
   /confirmed) — matches robots.txt's own Disallow list in spirit,
   and there is nothing crawlable there anyway.

   Run only by .github/workflows/prerender.yml. Not part of the
   deployed site and not loaded by the browser at runtime.
   ============================================================ */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, ROOT } from './server.mjs';

const PORT = 4173;
const BASE = 'http://localhost:' + PORT;
const SITE_URL = 'https://cardcrest.in';

const STATIC_ROUTES = [
  '/cards', '/compare', '/eligibility', '/calculator',
  '/offers', '/stores', '/help', '/contact', '/how-it-works',
  '/apply-earn', '/market'
];
const LEGAL_DOCS = ['privacy', 'terms', 'disclaimer', 'cookies'];

async function readyCatalogue(page) {
  await page.evaluate(function () {
    return window.CC && window.CC.CatalogLive && window.CC.CatalogLive.ready
      ? window.CC.CatalogLive.ready() : null;
  });
}

async function main() {
  await startServer(PORT);
  const browser = await chromium.launch();
  const page = await browser.newPage();

  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await readyCatalogue(page);

  const ids = await page.evaluate(function () {
    var Cards = window.CC.Cards, Offers = window.CC.Offers;
    var cardIds = Cards.all().map(function (c) { return c.id; });
    Cards.partners().forEach(function (c) { if (cardIds.indexOf(c.id) < 0) cardIds.push(c.id); });
    return {
      cardIds: cardIds,
      offerIds: Offers.all().map(function (o) { return o.id; }),
      storeIds: Offers.stores().map(function (s) { return s.id; })
    };
  });

  const routes = STATIC_ROUTES
    .concat(LEGAL_DOCS.map(function (slug) { return '/legal/' + slug; }))
    .concat(ids.cardIds.map(function (id) { return '/cards/' + id; }))
    .concat(ids.offerIds.map(function (id) { return '/offers/' + id; }))
    .concat(ids.storeIds.map(function (id) { return '/stores/' + id; }));

  const generated = [];
  for (const route of routes) {
    await page.goto(BASE + route, { waitUntil: 'networkidle' });
    await readyCatalogue(page);
    await page.waitForTimeout(150);
    const title = await page.title();
    if (/^Page not found/.test(title)) {
      console.warn('skip (404 in app):', route);
      continue;
    }
    const html = await page.content();
    const outDir = path.join(ROOT, route.replace(/^\//, ''));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html);
    generated.push(route);
    console.log('prerendered:', route, '->', title);
  }

  await browser.close();

  const today = new Date().toISOString().slice(0, 10);
  const urls = ['/'].concat(generated);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="https://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(function (u) {
      return '  <url><loc>' + SITE_URL + u + '</loc><lastmod>' + today + '</lastmod></url>';
    }).join('\n') + '\n</urlset>\n';
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml);

  console.log('\nGenerated ' + generated.length + ' prerendered pages + sitemap.xml (' + urls.length + ' URLs).');
}

main().then(function () { process.exit(0); }).catch(function (err) {
  console.error(err);
  process.exit(1);
});
