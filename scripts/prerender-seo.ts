import fs from 'node:fs/promises';
import path from 'node:path';
import { CATEGORY_META, CATEGORY_ORDER } from '../src/lib/pricing.js';
import {
  buildLiveJsonLdGraph,
  buildPageMeta,
  injectSeoIntoHtmlTemplate,
  renderPrerenderBodyHtml,
  serializeJsonLdSafely,
} from '../src/lib/seoSchema.js';
import { INITIAL_STATIC_CATALOG } from '../src/lib/staticCatalog.js';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');

async function prerenderAllRoutes(): Promise<void> {
  const baseTemplate = await fs.readFile(INDEX_HTML_PATH, 'utf8');

  // 1. Refresh homepage dist/index.html with live catalog JSON-LD & semantic HTML
  const homeMeta = buildPageMeta(null, false);
  const homeJsonLd = serializeJsonLdSafely(buildLiveJsonLdGraph(INITIAL_STATIC_CATALOG, null));
  const homeBody = renderPrerenderBodyHtml(INITIAL_STATIC_CATALOG, null);
  const homeHtml = injectSeoIntoHtmlTemplate(baseTemplate, {
    meta: homeMeta,
    jsonLdSerialized: homeJsonLd,
    bodyHtml: homeBody,
  });
  await fs.writeFile(INDEX_HTML_PATH, homeHtml, 'utf8');

  // 2. Generate static self-canonical HTML for each of the 7 category routes
  const generated: string[] = ['/'];
  for (const category of CATEGORY_ORDER) {
    const slug = CATEGORY_META[category].slug;
    const catMeta = buildPageMeta(category, false);
    const catJsonLd = serializeJsonLdSafely(buildLiveJsonLdGraph(INITIAL_STATIC_CATALOG, category));
    const catBody = renderPrerenderBodyHtml(INITIAL_STATIC_CATALOG, category);
    const catHtml = injectSeoIntoHtmlTemplate(baseTemplate, {
      meta: catMeta,
      jsonLdSerialized: catJsonLd,
      bodyHtml: catBody,
    });

    const outDir = path.join(DIST_DIR, slug);
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'index.html'), catHtml, 'utf8');
    generated.push(`/${slug}`);
  }

  console.log(
    `[prerender-seo] Generated ${generated.length} static SEO routes (${INITIAL_STATIC_CATALOG.length} catalog items): ${generated.join(', ')}`
  );
}

prerenderAllRoutes().catch((err) => {
  console.error('[prerender-seo] FAILED:', err);
  process.exit(1);
});
