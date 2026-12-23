import type { Lang } from './display';
import { CATEGORY_META, CATEGORY_ORDER, SERVICEABLE_PIN_ZONES, SHOP_INFO, formatINR } from './pricing';
import { AREAS, shopInfo } from './telugu';
import type { Product, ProductCategory } from './types';

export const PRIMARY_ORIGIN = 'https://gurukrupabakery.in';
export const WHATSAPP_URL = `https://wa.me/91${SHOP_INFO.phoneRaw}`;
export const GOOGLE_MAPS_SEARCH_URL =
  'https://www.google.com/maps/search/?api=1&query=Gurukrupa+Bakery+Opp+HDFC+Bank+Muntha+Vari+Centre+Chirala+523155';

const CATEGORY_SEO_TITLES: Record<ProductCategory, string> = {
  cool_cakes: 'Cool Cakes in Chirala — Gurukrupa Bakery',
  cakes: 'Eggless & Birthday Cakes in Chirala — Gurukrupa Bakery',
  pastries: 'Pastries, Slices & Rolls in Chirala — Gurukrupa Bakery',
  puffs: 'Hot Oven Puffs in Chirala — Gurukrupa Bakery',
  breads: 'Breads, Buns & Rusks in Chirala — Gurukrupa Bakery',
  biscuits: 'Osmania & Karachi Biscuits in Chirala — Gurukrupa Bakery',
  snacks: 'Crispy Bakery Snacks in Chirala — Gurukrupa Bakery',
};

export function parseCategorySlugFromPath(pathname: string): ProductCategory | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  const match = normalized.match(/^\/(?:menu\/)?([a-z-]+)$/);
  if (!match) return null;
  const slug = match[1];
  for (const cat of CATEGORY_ORDER) {
    if (CATEGORY_META[cat].slug === slug) {
      return cat;
    }
  }
  return null;
}

export function getCategoryPath(category: ProductCategory | 'all'): string {
  if (category === 'all') return '/';
  return `/${CATEGORY_META[category].slug}`;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPageMeta(category: ProductCategory | null, adminRoute: boolean): {
  title: string;
  description: string;
  canonicalPath: string;
} {
  if (adminRoute) {
    return {
      title: 'Kitchen Admin Console — Gurukrupa Bakery',
      description: 'Private kitchen console for Gurukrupa Bakery staff.',
      canonicalPath: '/adminmama',
    };
  }
  if (category) {
    const meta = CATEGORY_META[category];
    const desc = `${meta.description} Counter INR rates at ${SHOP_INFO.shortLocation}. Pickup or local delivery. Call ${SHOP_INFO.phone}.`;
    return {
      title: CATEGORY_SEO_TITLES[category],
      description: desc.length <= 160 ? desc : `${desc.slice(0, 157).trimEnd()}...`,
      canonicalPath: `/${meta.slug}`,
    };
  }
  return {
    title: 'Gurukrupa Bakery Chirala — Cakes, Puffs & Biscuits',
    description:
      'Fresh cool cakes, 100% eggless cakes, hot puffs, Osmania biscuits & breads at Gurukrupa Bakery, Muntha Vari Centre, Chirala. Pickup & local delivery.',
    canonicalPath: '/',
  };
}

/** What the browser tab reads after switching to Telugu. Search engines keep the English title above. */
export function teluguTitle(category: ProductCategory | null): string {
  return category
    ? `${CATEGORY_META[category].teLabel}, చీరాల — గురుకృప బేకరీ`
    : 'గురుకృప బేకరీ, చీరాల — కేక్స్, పఫ్స్, బిస్కెట్లు';
}

function buildAreaServedEntities(): Array<Record<string, unknown>> {
  return Object.entries(SERVICEABLE_PIN_ZONES).map(([pin, zone]) => ({
    '@type': 'Place',
    name: `${zone.area} (${pin})`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Chirala',
      addressRegion: 'Andhra Pradesh',
      postalCode: pin,
      addressCountry: 'IN',
    },
  }));
}

/** The questions people ask before ordering. Shown on the home page and, in English, repeated in its structured data. */
export function homepageFaq(lang: Lang = 'en'): Array<{ question: string; answer: string }> {
  if (lang === 'te') {
    const shop = shopInfo(lang);
    const pins = Object.keys(SERVICEABLE_PIN_ZONES).map((pin) => `${pin} (${AREAS[pin]})`).join(', ');
    return [
      { question: 'గురుకృప బేకరీ ఎక్కడ ఉంది?', answer: `${shop.fullAddress}. కాల్ లేదా వాట్సాప్ చేయండి: ${shop.phone}.` },
      {
        question: 'ఎగ్‌లెస్ కూల్ కేక్స్, బర్త్‌డే కేక్స్ దొరుకుతాయా?',
        answer: 'దొరుకుతాయి. ఎగ్ అసలు లేని కూల్ కేక్స్, బర్త్‌డే కేక్స్ 500 గ్రా, 1 కిలో సైజుల్లో చేస్తాం. కేక్ మీద పేరు కూడా రాసిస్తాం.',
      },
      {
        question: 'ఏ పిన్ కోడ్‌లకి హోమ్ డెలివరీ ఉంది?',
        answer: `${pins}. ₹499 పైన ఆర్డర్లకు డెలివరీ ఉచితం. షాప్‌కి వచ్చి తీసుకుంటే ఎప్పుడూ ఉచితమే.`,
      },
      {
        question: 'పికప్ అప్పుడు డబ్బులు ఇవ్వొచ్చా? వాట్సాప్‌లో ఆర్డర్ చేయొచ్చా?',
        answer: `రెండూ చేయొచ్చు. ఆన్‌లైన్‌లో పే చేయండి, లేదా కౌంటర్‌లో తీసుకునేటప్పుడు ఇవ్వండి. ఆర్డర్ వివరాలు, పెద్ద కేక్ ఆర్డర్లు వాట్సాప్‌లో కూడా పంపొచ్చు: ${shop.phone}.`,
      },
      {
        question: 'షాప్ ఏ టైమ్‌లో తెరిచి ఉంటుంది? జీఎస్టీ అదనంగా వేస్తారా?',
        answer: `రోజూ ${shop.hours} తెరిచే ఉంటుంది. మెనూలో ఉన్న ధరే ఫైనల్, జీఎస్టీ అదనంగా వేయం.`,
      },
    ];
  }

  const pinSummary = Object.entries(SERVICEABLE_PIN_ZONES)
    .map(([pin, zone]) => `${pin} (${zone.area})`)
    .join(', ');

  return [
    {
      question: 'Where is Gurukrupa Bakery located in Chirala?',
      answer:
        `Gurukrupa Bakery is located at ${SHOP_INFO.fullAddress}. Call or WhatsApp ${SHOP_INFO.phone}.`,
    },
    {
      question: 'Does Gurukrupa Bakery offer 100% eggless cool cakes and birthday cakes?',
      answer:
        'Yes. Gurukrupa Bakery bakes dedicated 100% eggless cool cakes and celebration sponge cakes in 500g and 1 Kg sizes, with optional custom cake inscriptions.',
    },
    {
      question: 'Which Chirala PIN codes are eligible for home delivery?',
      answer:
        `Local delivery covers ${pinSummary}. Delivery is free on orders above ₹499, and store pickup at Muntha Vari Centre is always free.`,
    },
    {
      question: 'Can I pay at pickup or order via WhatsApp?',
      answer:
        `Yes. Customers can pay online or choose Pay at Pickup at our Muntha Vari Centre counter, and can send order summaries or bulk cake inquiries directly on WhatsApp (${SHOP_INFO.phone}).`,
    },
    {
      question: 'What are Gurukrupa Bakery opening hours and GST policy?',
      answer:
        `Gurukrupa Bakery is open daily from ${SHOP_INFO.hours}. All menu items are listed at direct counter INR prices with no extra GST added at checkout.`,
    },
  ];
}

function buildHomepageFaqEntity(): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    '@id': `${PRIMARY_ORIGIN}/#faq`,
    mainEntity: homepageFaq().map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}

/**
 * Generates an @id-linked JSON-LD entity graph synchronized with live DB product prices.
 * Caller must escape `<` as `\u003c` before writing inside a `<script type="application/ld+json">` tag.
 */
export function buildLiveJsonLdGraph(
  products: Product[],
  activeCategory: ProductCategory | null
): Record<string, unknown> {
  const pageMeta = buildPageMeta(activeCategory, false);
  const canonicalUrl = `${PRIMARY_ORIGIN}${pageMeta.canonicalPath}`;

  const sections = CATEGORY_ORDER.filter((cat) => !activeCategory || cat === activeCategory).map(
    (cat) => {
      const catMeta = CATEGORY_META[cat];
      const catProducts = products.filter((p) => p.category === cat && p.isAvailable).slice(0, 12);
      return {
        '@type': 'MenuSection',
        name: catMeta.label,
        url: `${PRIMARY_ORIGIN}/${catMeta.slug}`,
        hasMenuItem: catProducts.map((p) => {
          const lowestVariant = p.variants[0];
          const priceRupees = lowestVariant
            ? (lowestVariant.pricePaise / 100).toFixed(2).replace(/\.00$/, '')
            : '0';
          return {
            '@type': 'MenuItem',
            name: p.name,
            description: p.description,
            suitableForDiet: p.isVegan
              ? 'https://schema.org/VeganDiet'
              : p.isEgglessAvailable
                ? 'https://schema.org/VegetarianDiet'
                : undefined,
            offers: {
              '@type': 'Offer',
              price: priceRupees,
              priceCurrency: 'INR',
              availability: p.isAvailable
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
            },
          };
        }),
      };
    }
  );

  const breadcrumbItems: Array<Record<string, unknown>> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Gurukrupa Bakery Chirala',
      item: `${PRIMARY_ORIGIN}/`,
    },
  ];
  if (activeCategory) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 2,
      name: CATEGORY_META[activeCategory].label,
      item: canonicalUrl,
    });
  }

  const graphNodes: Array<Record<string, unknown>> = [
    {
      '@type': ['Bakery', 'LocalBusiness'],
      '@id': `${PRIMARY_ORIGIN}/#bakery`,
      name: SHOP_INFO.name,
      alternateName: ['Gurukrupa Bakery Chirala', 'Gurukrupa Cool Cakes Chirala'],
      description:
        'Local bakery at Opp. HDFC Bank, Muntha Vari Centre, Chirala offering freshly baked cool cakes, 100% eggless celebration cakes, hot oven puffs, Osmania and Karachi biscuits, milk breads, rusks, and crispy snacks at direct counter INR rates.',
      url: `${PRIMARY_ORIGIN}/`,
      image: `${PRIMARY_ORIGIN}/og-bakery.jpg`,
      telephone: '+91-92900-88397',
      priceRange: '₹15 - ₹900',
      currenciesAccepted: 'INR',
      paymentAccepted: 'UPI, Pay at Pickup, Cash, Credit Card, Debit Card, Netbanking, Razorpay',
      servesCuisine: ['Indian Bakery', 'Cakes', 'Pastries', 'Biscuits', 'Snacks'],
      hasMap: GOOGLE_MAPS_SEARCH_URL,
      contactPoint: {
        '@type': 'ContactPoint',
        telephone: '+91-92900-88397',
        contactType: 'customer service',
        areaServed: 'IN',
        availableLanguage: ['English', 'Telugu'],
      },
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Opp. HDFC Bank, Muntha Vari Centre',
        addressLocality: 'Chirala',
        addressRegion: 'Andhra Pradesh',
        postalCode: '523155',
        addressCountry: 'IN',
      },
      areaServed: buildAreaServedEntities(),
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: [
            'Monday',
            'Tuesday',
            'Wednesday',
            'Thursday',
            'Friday',
            'Saturday',
            'Sunday',
          ],
          opens: '08:00',
          closes: '22:00',
        },
      ],
      hasMenu: { '@id': `${PRIMARY_ORIGIN}/#menu` },
    },
    {
      '@type': 'WebSite',
      '@id': `${PRIMARY_ORIGIN}/#website`,
      url: `${PRIMARY_ORIGIN}/`,
      name: 'Gurukrupa Bakery Chirala',
      inLanguage: 'en-IN',
      publisher: { '@id': `${PRIMARY_ORIGIN}/#bakery` },
    },
    {
      '@type': 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: pageMeta.title,
      description: pageMeta.description,
      inLanguage: 'en-IN',
      isPartOf: { '@id': `${PRIMARY_ORIGIN}/#website` },
      about: { '@id': `${PRIMARY_ORIGIN}/#bakery` },
      breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumb`,
      itemListElement: breadcrumbItems,
    },
    {
      '@type': 'Menu',
      '@id': `${PRIMARY_ORIGIN}/#menu`,
      name: 'Gurukrupa Bakery Daily Menu',
      url: `${PRIMARY_ORIGIN}/`,
      hasMenuSection: sections,
    },
  ];

  if (!activeCategory) {
    graphNodes.push(buildHomepageFaqEntity());
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graphNodes,
  };
}

export function serializeJsonLdSafely(graph: Record<string, unknown>): string {
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}

/**
 * Generates semantic static HTML placed inside `<div id="root">` at build time so
 * non-JS crawlers and AI search fetchers see real Chirala copy, internal links, and INR prices.
 */
export function renderPrerenderBodyHtml(
  products: Product[],
  activeCategory: ProductCategory | null
): string {
  const navLinks = [
    `<a href="/">All Menu</a>`,
    ...CATEGORY_ORDER.map(
      (cat) => `<a href="/${CATEGORY_META[cat].slug}">${escapeHtml(CATEGORY_META[cat].shortLabel)}</a>`
    ),
  ].join(' · ');

  const heading = activeCategory
    ? `${CATEGORY_META[activeCategory].label} in Chirala — ${SHOP_INFO.name}`
    : `${SHOP_INFO.name} Chirala — Fresh Cool Cakes, Hot Puffs & Biscuits`;

  const intro = activeCategory
    ? `${CATEGORY_META[activeCategory].description} Freshly prepared at ${SHOP_INFO.shortLocation} with direct counter INR prices (no extra GST). Pay online or at pickup.`
    : `Fresh 500g & 1 Kg cool cakes, 100% eggless celebration cakes, hot oven puffs, Osmania & Karachi biscuits, milk breads, rusks, and crispy snacks baked daily at direct counter INR prices (no extra GST). Open daily ${SHOP_INFO.hours}.`;

  const visibleCategories = activeCategory ? [activeCategory] : CATEGORY_ORDER;
  const sectionsHtml = visibleCategories
    .map((cat) => {
      const catMeta = CATEGORY_META[cat];
      const catItems = products.filter((p) => p.category === cat && p.isAvailable);
      const listItems = (activeCategory ? catItems : catItems.slice(0, 6))
        .map((p) => {
          const prices = p.variants
            .map((v) => `${escapeHtml(v.label)}: ${escapeHtml(formatINR(v.pricePaise))}`)
            .join(', ');
          return `<li><strong>${escapeHtml(p.name)}</strong> (${prices}) — ${escapeHtml(p.description)}</li>`;
        })
        .join('\n          ');
      const moreLink = !activeCategory
        ? `<p class="mt-1 text-sm"><a href="/${catMeta.slug}">Browse all ${escapeHtml(catMeta.label)} in Chirala →</a></p>`
        : '';
      return `<section class="mt-5">
          <h2 class="mb-2 text-xl font-semibold">${escapeHtml(catMeta.label)} (${catItems.length} items)</h2>
          <ul class="list-disc space-y-1 pl-5 leading-relaxed text-[#4A3B35]">
            ${listItems}
          </ul>
          ${moreLink}
        </section>`;
    })
    .join('\n        ');

  const pinText = Object.entries(SERVICEABLE_PIN_ZONES)
    .map(([pin, zone]) => `${escapeHtml(zone.area)} (${pin})`)
    .join(', ');

  return `<main class="mx-auto max-w-4xl px-5 py-8 text-[#2C1E1A]">
        <header>
          <p class="mb-2 text-xs text-[#6A5850]">${escapeHtml(SHOP_INFO.fullAddress)} · ${escapeHtml(SHOP_INFO.phone)}</p>
          <nav aria-label="Bakery categories" class="mb-4 text-sm text-[#6A5850]">${navLinks}</nav>
          <h1 class="mb-3 text-3xl font-semibold leading-tight">${escapeHtml(heading)}</h1>
          <p class="mb-5 text-base leading-relaxed text-[#4A3B35]">${escapeHtml(intro)}</p>
        </header>
        ${sectionsHtml}
        <section class="mt-6">
          <h2 class="mb-2 text-xl font-semibold">Chirala Delivery, Pay at Pickup &amp; WhatsApp Ordering</h2>
          <p class="leading-relaxed text-[#4A3B35]">
            Delivering to ${pinText}. Free local delivery on orders above ₹499; store pickup at Muntha Vari Centre is always free. Pay online or choose Pay at Pickup. Call <a href="tel:+91${SHOP_INFO.phoneRaw}">${escapeHtml(SHOP_INFO.phone)}</a> or <a href="${WHATSAPP_URL}">order on WhatsApp</a>.
          </p>
          <p class="mt-4 text-xs text-[#6A5850]">
            Directions: <a href="${GOOGLE_MAPS_SEARCH_URL}">Find Gurukrupa Bakery Chirala on Google Maps</a> · <a href="${PRIMARY_ORIGIN}/llms.txt">llms.txt</a> · <a href="${PRIMARY_ORIGIN}/sitemap.xml">sitemap.xml</a>
          </p>
        </section>
      </main>`;
}

/**
 * Pure HTML rewriter used by the build-time static prerender script.
 * Throws if any required SEO placeholder tag is missing so broken templates fail the build.
 */
export function injectSeoIntoHtmlTemplate(
  templateHtml: string,
  params: {
    meta: { title: string; description: string; canonicalPath: string };
    jsonLdSerialized: string;
    bodyHtml: string;
  }
): string {
  const canonicalUrl = `${PRIMARY_ORIGIN}${params.meta.canonicalPath}`;
  const safeTitle = escapeHtml(params.meta.title);
  const safeDesc = escapeHtml(params.meta.description);
  const safeUrl = escapeHtml(canonicalUrl);

  const replaceRequired = (html: string, pattern: RegExp, replacement: string, label: string) => {
    if (!pattern.test(html)) {
      throw new Error(`Prerender template missing required marker: ${label}`);
    }
    return html.replace(pattern, () => replacement);
  };

  let out = templateHtml;
  out = replaceRequired(out, /<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`, 'title');
  out = replaceRequired(
    out,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${safeDesc}" />`,
    'meta description'
  );
  out = replaceRequired(
    out,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    `<link rel="canonical" href="${safeUrl}" />`,
    'canonical link'
  );
  out = replaceRequired(
    out,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:url" content="${safeUrl}" />`,
    'og:url'
  );
  out = replaceRequired(
    out,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:title" content="${safeTitle}" />`,
    'og:title'
  );
  out = replaceRequired(
    out,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:description" content="${safeDesc}" />`,
    'og:description'
  );
  out = replaceRequired(
    out,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    'twitter:title'
  );
  out = replaceRequired(
    out,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    'twitter:description'
  );
  out = replaceRequired(
    out,
    /<script\s+id="gurukrupa-live-jsonld"\s+type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script id="gurukrupa-live-jsonld" type="application/ld+json">${params.jsonLdSerialized}</script>`,
    'gurukrupa-live-jsonld script'
  );
  out = replaceRequired(
    out,
    /<div id="root">[\s\S]*?<\/div>\s*(?=<script\s+type="module"|<\/body>)/,
    `<div id="root">\n      ${params.bodyHtml}\n    </div>\n    `,
    'root container'
  );
  return out;
}
