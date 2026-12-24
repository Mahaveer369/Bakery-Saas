import fs from 'node:fs/promises';
import path from 'node:path';
import { closesAt, festivalsAt } from '../src/lib/occasions.js';
import { CATEGORY_META, CATEGORY_ORDER } from '../src/lib/pricing.js';
import {
  buildLiveJsonLdGraph,
  buildPageMeta,
  injectSeoIntoHtmlTemplate,
  serializeJsonLdSafely,
} from '../src/lib/seoSchema.js';
import { INITIAL_STATIC_CATALOG } from '../src/lib/staticCatalog.js';
import type { ProductCategory } from '../src/lib/types.js';
import { renderPage } from './render-page.js';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');
const BODY_MARK = '<!--page-->';
/** The first drawing in the browser has to use the same clock as this one. */
const BUILT_AT = Date.now();

/** The shop's stylesheet travels inside the HTML, so the first paint waits for one file only. */
async function inlineStyles(html: string): Promise<string> {
  const link = html.match(/<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/);
  if (!link) throw new Error('Prerender: the built page has no stylesheet link');
  const css = await fs.readFile(path.join(DIST_DIR, link[1]), 'utf8');
  return html.replace(link[0], () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`);
}

async function writeRoute(template: string, route: string, category: ProductCategory | null): Promise<void> {
  const html = injectSeoIntoHtmlTemplate(template, {
    meta: buildPageMeta(category, false),
    jsonLdSerialized: serializeJsonLdSafely(buildLiveJsonLdGraph(INITIAL_STATIC_CATALOG, category)),
    bodyHtml: BODY_MARK,
  });
  // React needs the markup flush against its root: any extra white space would make it redraw the page.
  const page = html.replace(
    /<div id="root">\s*<!--page-->\s*<\/div>/,
    () => `<div id="root" data-route="${route}" data-now="${BUILT_AT}">${renderPage(route, BUILT_AT)}</div>`
  );
  if (page === html) throw new Error(`Prerender: no root found for ${route}`);
  const file = route === '/' ? INDEX_HTML_PATH : path.join(DIST_DIR, route.slice(1), 'index.html');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, category ? withoutHeroPreload(page) : withFestival(page), 'utf8');
}

/** Only the home page shows the big cake. */
function withoutHeroPreload(html: string): string {
  return html.replace(/\s*<link rel="preload" as="image"[^>]*href="\/hero\/[^>]*>/, '');
}

/**
 * With a festival in front, the greeting is what people see first, so its lettering is fetched instead of the birthday cake.
 * If this build outlives that festival, the script in index.html marks the page `data-late`, and it opens on the birthday hero
 * until the app has set the clock.
 */
function withFestival(html: string): string {
  const first = festivalsAt(new Date(BUILT_AT), INITIAL_STATIC_CATALOG)[0];
  if (!first) return html;
  const { festival } = first;
  const preloads = [
    `<link rel="preload" href="/fonts/${festival.scene.font}.woff2" as="font" type="font/woff2" crossorigin />`,
  ];
  if (festival.id === 'christmas') {
    preloads.push(
      '<link rel="preload" as="image" type="image/avif" href="/hero/pine-1000.avif" imagesrcset="/hero/pine-1000.avif 1000w, /hero/pine-2000.avif 2000w" imagesizes="(min-width: 64rem) 110vw, 80vw" fetchpriority="high" />'
    );
  }
  const photo = festival.scene.photo;
  if (photo) {
    const srcSet = photo.widths.map((w) => `/hero/${photo.name}-${w}.avif ${w}w`).join(', ');
    preloads.push(
      `<link rel="preload" as="image" type="image/avif" href="/hero/${photo.name}-${photo.widths[0]}.avif" imagesrcset="${srcSet}" imagesizes="${photo.sizes}" fetchpriority="high" />`
    );
  }
  return withoutHeroPreload(html)
    .replace('<html ', `<html data-closes="${closesAt(first).getTime()}" `)
    .replace('</head>', `${preloads.join('\n')}\n</head>`);
}

async function prerenderAllRoutes(): Promise<void> {
  const built = await fs.readFile(INDEX_HTML_PATH, 'utf8');
  const template = await inlineStyles(built);

  await writeRoute(template, '/', null);
  const generated: string[] = ['/'];
  for (const category of CATEGORY_ORDER) {
    const route = `/${CATEGORY_META[category].slug}`;
    await writeRoute(template, route, category);
    generated.push(route);
  }

  // The kitchen console draws itself in the browser and stays out of search results.
  const admin = withoutHeroPreload(template)
    .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex, nofollow" />')
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${buildPageMeta(null, true).title}</title>`);
  await fs.mkdir(path.join(DIST_DIR, 'adminmama'), { recursive: true });
  await fs.writeFile(path.join(DIST_DIR, 'adminmama', 'index.html'), admin, 'utf8');

  console.log(
    `[prerender-seo] Wrote ${generated.length} pages (${INITIAL_STATIC_CATALOG.length} bakes): ${generated.join(', ')}`
  );
}

prerenderAllRoutes().catch((err) => {
  console.error('[prerender-seo] FAILED:', err);
  process.exit(1);
});
