import { CATEGORY_META, CATEGORY_ORDER, SHOP_INFO } from './pricing';
import type { Product, ProductCategory } from './types';

export const PRIMARY_ORIGIN = 'https://gurukrupabakery.in';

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
    return {
      title: `${meta.label} in Chirala — ${SHOP_INFO.name}`,
      description: `${meta.description} Direct counter INR prices at ${SHOP_INFO.shortLocation}. Call ${SHOP_INFO.phone}.`,
      canonicalPath: `/${meta.slug}`,
    };
  }
  return {
    title: 'Gurukrupa Bakery Chirala — Fresh Cool Cakes, Puffs & Biscuits',
    description:
      'Order fresh cool cakes, 100% eggless celebration cakes, hot puffs, Osmania & Karachi biscuits, and breads from Gurukrupa Bakery, Muntha Vari Centre, Chirala.',
    canonicalPath: '/',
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
  const canonicalUrl = `${PRIMARY_ORIGIN}${activeCategory ? `/${CATEGORY_META[activeCategory].slug}` : '/'}`;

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
          const priceRupees = lowestVariant ? (lowestVariant.pricePaise / 100).toFixed(2).replace(/\.00$/, '') : '0';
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

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Bakery', 'LocalBusiness'],
        '@id': `${PRIMARY_ORIGIN}/#bakery`,
        name: SHOP_INFO.name,
        url: `${PRIMARY_ORIGIN}/`,
        image: `${PRIMARY_ORIGIN}/og-bakery.jpg`,
        telephone: '+91-92900-88397',
        priceRange: '₹15 - ₹900',
        currenciesAccepted: 'INR',
        paymentAccepted: 'UPI, Cash at Pickup, Credit Card, Debit Card, Netbanking, Razorpay',
        servesCuisine: ['Indian Bakery', 'Cakes', 'Pastries', 'Biscuits', 'Snacks'],
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Opp. HDFC Bank, Muntha Vari Centre',
          addressLocality: 'Chirala',
          addressRegion: 'Andhra Pradesh',
          postalCode: '523155',
          addressCountry: 'IN',
        },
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
        name: buildPageMeta(activeCategory, false).title,
        description: buildPageMeta(activeCategory, false).description,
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
    ],
  };
}

export function serializeJsonLdSafely(graph: Record<string, unknown>): string {
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}
