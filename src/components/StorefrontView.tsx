import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BakeryDetails } from './BakeryDetails';
import type { BakeryHeroProps } from './BakeryHero';
import { HeroSlider } from './HeroSlider';
import { type BakeHandlers, ProductCard } from './ProductCard';
import { RateCard } from './RateCard';
import { clockHour, displayName, type Lang, lowestPrice, searchProducts } from '../lib/display';
import { CATEGORY_META, CATEGORY_ORDER, formatINR, lastSameDayOrderHour } from '../lib/pricing';
import { getCategoryPath } from '../lib/seoSchema';
import { PAUSED, say, shopInfo } from '../lib/telugu';
import type { Product, ProductCategory, RecentOrderSummary, StoreConfig } from '../lib/types';
import { useCartStore } from '../store/useCartStore';

type Diet = 'all' | 'eggless' | 'vegan';
type Sort = 'menu' | 'low' | 'high';

interface StorefrontViewProps extends BakeHandlers {
  products: Product[];
  loading: boolean;
  error: string | null;
  storeConfig: StoreConfig;
  category: ProductCategory | null;
  query: string;
  lang: Lang;
  builtAt: number;
  recentOrders: RecentOrderSummary[];
  onQueryChange: (query: string) => void;
  onCategoryChange: (category: 'all' | ProductCategory) => void;
  onReorder: (summary: RecentOrderSummary) => void;
  onTrackOrder: (orderNumber: string, trackingToken: string) => void;
  onOpenBulkInquiry: () => void;
  onRetryLoad: () => void;
  onHeroAdd: BakeryHeroProps['onAdd'];
}

const CATEGORY_PHOTO: Record<ProductCategory, string> = {
  cool_cakes: 'cc_strawberry',
  cakes: 'ck_chocolate',
  pastries: 'ps_red_velvet',
  puffs: 'puff_curry',
  breads: 'br_butter_bun',
  biscuits: 'bi_butter',
  snacks: 'sn_wheels',
};

const POCKET_MONEY_PAISE = 5000;

/** Pick by slug first, then fill up from the same list, so a renamed or removed bake never leaves a hole. */
function pick(list: Product[], slugs: string[], count: number): Product[] {
  const first = slugs.flatMap((slug) => list.find((p) => p.slug === slug) ?? []);
  return [...first, ...list.filter((p) => !first.includes(p))].slice(0, count);
}

function byDiet(list: Product[], diet: Diet): Product[] {
  if (diet === 'eggless') return list.filter((p) => p.isEgglessAvailable || p.isVegan);
  if (diet === 'vegan') return list.filter((p) => p.isVegan);
  return list;
}

export function StorefrontView({
  products,
  loading,
  error,
  storeConfig,
  category,
  query,
  lang,
  builtAt,
  recentOrders,
  onQueryChange,
  onCategoryChange,
  onReorder,
  onTrackOrder,
  onOpenBulkInquiry,
  onRetryLoad,
  onHeroAdd,
  onSelect,
  onQuickAdd,
}: StorefrontViewProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const [diet, setDiet] = useState<Diet>('all');
  const [sort, setSort] = useState<Sort>('menu');
  const [asList, setAsList] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  const promoCode = useCartStore((s) => s.promoCode);
  const setPromoCode = useCartStore((s) => s.setPromoCode);

  useEffect(() => {
    if (category === null) setDiet('all');
    setSort('menu');
  }, [category]);

  // On phones the row of categories scrolls sideways; keep the chosen one in sight.
  const strip = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const chosen = strip.current?.querySelector<HTMLElement>('[aria-current]')?.parentElement;
    if (strip.current && chosen) strip.current.scrollLeft = chosen.offsetLeft - (strip.current.clientWidth - chosen.offsetWidth) / 2;
  }, [category]);

  const availableProducts = useMemo(() => products.filter((p) => p.isAvailable), [products]);

  const groups = useMemo(() => {
    const map = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, [] as Product[]])) as Record<ProductCategory, Product[]>;
    for (const product of availableProducts) map[product.category]?.push(product);
    return map;
  }, [availableProducts]);

  const open = (next: 'all' | ProductCategory, nextDiet: Diet = 'all') => {
    setDiet(nextDiet);
    onCategoryChange(next);
  };
  /** Real links, so they can be opened in a new tab; a plain tap stays in the app. */
  const link = (next: ProductCategory, nextDiet: Diet = 'all') => ({
    href: getCategoryPath(next),
    onClick: (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      open(next, nextDiet);
    },
  });

  const label = (c: ProductCategory) => (lang === 'te' ? CATEGORY_META[c].teShortLabel : CATEGORY_META[c].shortLabel);
  const from = (list: Product[]) => formatINR(list.length ? Math.min(...list.map(lowestPrice)) : 0);
  const tiles = (list: Product[], options?: { eager?: number; sizes?: string; heading?: 'h2' | 'h3' }) =>
    list.map((product, i) => (
      <ProductCard
        key={product.id}
        product={product}
        lang={lang}
        eager={i < (options?.eager ?? 0)}
        sizes={options?.sizes}
        heading={options?.heading}
        onSelect={onSelect}
        onQuickAdd={onQuickAdd}
      />
    ));

  const paused = !storeConfig.isOpen && (
    <p role="status" className="wrap paused">
      <span className="alert">{say(storeConfig.closedMessage, lang, PAUSED)}</span>
    </p>
  );
  const rail = (
    <nav className="cats" aria-label={t('Shop by category', 'కేటగిరీలు')}>
      <ul ref={strip}>
        {CATEGORY_ORDER.map((c) => (
          <li key={c}>
            <a {...link(c)} aria-current={c === category ? 'page' : undefined}>
              <img
                src={`/bake/${CATEGORY_PHOTO[c]}-320.webp`}
                srcSet={`/bake/${CATEGORY_PHOTO[c]}-176.webp 176w, /bake/${CATEGORY_PHOTO[c]}-320.webp 320w`}
                sizes="(min-width: 64rem) 9.6vw, 88px"
                alt=""
                width="132"
                height="132"
                fetchPriority="low"
                decoding="async"
              />
              <span>{label(c)}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );

  if (loading || error) {
    return (
      <div className="page wrap state">
        <h1>{error ? t('The menu did not load', 'మెనూ లోడ్ కాలేదు') : t('Getting today’s menu', 'ఈరోజు మెనూ వస్తోంది')}</h1>
        {error && (
          <>
            <p className="lead">{t('Check your connection, then try again.', 'కనెక్షన్ చూసి మళ్లీ ప్రయత్నించండి.')}</p>
            <button type="button" className="buy" onClick={onRetryLoad}>
              {t('Try again', 'మళ్లీ ప్రయత్నించండి')}
            </button>
          </>
        )}
      </div>
    );
  }

  /* ---------------------------------------------------------------- Search */
  const q = query.trim();
  if (q) {
    const found = searchProducts(availableProducts, q);
    return (
      <div className="page wrap" id="menu">
        <h1 className="page-title" role="status">
          {found.length > 0
            ? t(`${found.length} ${found.length === 1 ? 'bake' : 'bakes'} for “${q}”`, `“${q}” కోసం ${found.length === 1 ? 'ఒకటి దొరికింది' : `${found.length} దొరికాయి`}`)
            : t(`Nothing called “${q}” today`, `“${q}” ఈరోజు లేదు`)}
        </h1>
        {found.length > 0 ? (
          <div className="tiles">{tiles(found, { eager: 6, heading: 'h2' })}</div>
        ) : (
          <div className="page-tools">
            {[t('Chocolate', 'చాక్లెట్'), t('Eggless', 'ఎగ్‌లెస్'), t('Puff', 'పఫ్'), t('Osmania', 'ఉస్మానియా')].map((word) => (
              <button key={word} type="button" className="soft" onClick={() => onQueryChange(word)}>
                {word}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* -------------------------------------------------------------- Category */
  if (category) {
    const all = groups[category];
    const diets: Array<[Diet, string]> = [
      ['all', t('Everything', 'అన్నీ')],
      ['eggless', t('Eggless', 'ఎగ్‌లెస్')],
      ['vegan', t('Vegan', 'వీగన్')],
    ];
    const useful = diets.filter(([key]) => {
      const count = byDiet(all, key).length;
      return key === 'all' || (count > 0 && count < all.length);
    });
    const shown = byDiet(all, diet);
    const sorted = sort === 'menu' ? shown : [...shown].sort((a, b) => (sort === 'low' ? 1 : -1) * (lowestPrice(a) - lowestPrice(b)));
    const line: Record<ProductCategory, [string, string]> = {
      cool_cakes: ['Cold cream on soft sponge, with your words on top.', 'చల్లని క్రీమ్, మెత్తని కేక్, పైన మీ మాట.'],
      cakes: ['Cream cakes for the table, tea cakes for the tin.', 'పార్టీకి క్రీమ్ కేక్స్, టీకి టీ కేక్స్.'],
      pastries: ['One slice, one roll, one doughnut. No sharing needed.', 'ఒక స్లైస్, ఒక రోల్, ఒక డోనట్. మీ కోసమే.'],
      puffs: ['Flaky, filled and baked through the day.', 'క్రిస్పీగా, రోజంతా వేడిగా.'],
      breads: ['Milk bread for breakfast, buns for school, rusks for chai.', 'టిఫిన్‌కి బ్రెడ్, స్కూల్‌కి బన్స్, టీకి రస్క్స్.'],
      biscuits: ['Osmania, Karachi, coconut and butter, weighed and packed.', 'ఉస్మానియా, కరాచీ, కొబ్బరి, బటర్ బిస్కెట్లు.'],
      snacks: ['Crunchy chips and gottalu for the evening.', 'సాయంత్రానికి కరకరలాడే చిప్స్, గొట్టాలు.'],
    };
    return (
      <div className="page wrap" id="menu">
        {paused}
        {rail}
        <h1 className="page-title">{t(`${CATEGORY_META[category].shortLabel} in Chirala`, `చీరాలలో ${CATEGORY_META[category].teShortLabel}`)}</h1>
        <p className="lead">
          {t(...line[category])} <span className="nums">{t(`From ${from(all)}.`, `${from(all)} నుంచి.`)}</span>
        </p>
        <div className="page-tools">
          {useful.length > 1 && (
            <div className="choice" role="group" aria-label={t('Diet', 'ఆహారం')}>
              {useful.map(([key, text]) => (
                <button key={key} type="button" aria-pressed={diet === key} onClick={() => setDiet(key)}>
                  {text}
                </button>
              ))}
            </div>
          )}
          <div className="field sorter">
            <select aria-label={t('Sort by', 'క్రమం')} value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              <option value="menu">{t('Menu order', 'మెనూ క్రమం')}</option>
              <option value="low">{t('Lowest price', 'తక్కువ ధర')}</option>
              <option value="high">{t('Highest price', 'ఎక్కువ ధర')}</option>
            </select>
          </div>
          <div className="choice" role="group" aria-label={t('View', 'చూపు')}>
            <button type="button" aria-pressed={!asList} onClick={() => setAsList(false)}>
              {t('Pictures', 'ఫోటోలు')}
            </button>
            <button type="button" aria-pressed={asList} onClick={() => setAsList(true)}>
              {t('Price list', 'ధరలు')}
            </button>
          </div>
        </div>
        {sorted.length === 0 ? (
          <div className="state">
            <p className="lead">{t('Nothing here matches that.', 'అలాంటివి ఇక్కడ లేవు.')}</p>
            <button type="button" className="soft" onClick={() => setDiet('all')}>
              {t('Show everything', 'అన్నీ చూపించండి')}
            </button>
          </div>
        ) : asList ? (
          <RateCard products={sorted} lang={lang} onSelect={onSelect} onQuickAdd={onQuickAdd} />
        ) : (
          <div className="tiles">{tiles(sorted, { eager: 4, heading: 'h2' })}</div>
        )}
        <p className="quiet disclaimer">{shopInfo(lang).imageDisclaimer}</p>
      </div>
    );
  }

  /* ------------------------------------------------------------------ Home */
  const cool = groups.cool_cakes;
  const eggless = byDiet([...cool, ...groups.cakes], 'eggless').filter((p) => /eggless/i.test(p.name));
  const wholeCakes = groups.cakes.filter((p) => p.variants.length > 1);
  const cheapest = lowestPrice([...wholeCakes].sort((a, b) => lowestPrice(a) - lowestPrice(b))[0] ?? wholeCakes[0] ?? availableProducts[0]);
  const treats = availableProducts.filter((p) => p.category !== 'puffs' && p.category !== 'snacks' && p.variants.length === 1 && lowestPrice(p) <= POCKET_MONEY_PAISE);
  const chai = [...groups.biscuits, ...groups.breads, ...groups.snacks];
  const promos = storeConfig.promoCodes.filter((p) => p.active !== false).slice(0, 3);
  const lead = Math.max(2, ...cool.map((p) => p.leadTimeHours));

  const shelf = (id: string, title: string, line: string | null, more: ReactNode, body: ReactNode, className = '') => (
    <section className={`shelf ${className}`} aria-labelledby={`${id}-title`}>
      <div className="wrap">
        <div className="shelf-head">
          <h2 id={`${id}-title`}>{title}</h2>
          {line && <p className="lead">{line}</p>}
          {more}
        </div>
        {body}
      </div>
    </section>
  );
  const seeAll = (c: ProductCategory, en: string, te: string, nextDiet: Diet = 'all') => (
    <a {...link(c, nextDiet)} className="link shelf-more">
      {t(en, te)}
    </a>
  );

  return (
    <>
      <HeroSlider products={availableProducts} isOpen={storeConfig.isOpen} lang={lang} builtAt={builtAt} onAdd={onHeroAdd} onQuickAdd={onQuickAdd} onMoreCakes={() => open('cool_cakes')} />
      {paused}
      <div className="wrap">{rail}</div>

      {recentOrders.length > 0 && (
        <section className="again wrap" aria-labelledby="again-title">
          <h2 id="again-title">{t('Same again?', 'మళ్లీ అదేనా?')}</h2>
          <ul>
            {recentOrders.slice(0, 4).map((order) => (
              <li key={order.orderNumber}>
                <p className="again-items">{order.items.map((i) => `${i.quantity} × ${displayName(i.productName, lang)}`).join(', ')}</p>
                <p className="quiet nums">
                  {order.orderNumber}, {formatINR(order.totalPaise)}
                </p>
                <div>
                  <button type="button" className="soft on-petal" onClick={() => onReorder(order)}>
                    {t('Order again', 'మళ్లీ ఆర్డర్')}
                  </button>
                  <button type="button" className="link" onClick={() => onTrackOrder(order.orderNumber, order.trackingToken)}>
                    {t('Track', 'ట్రాక్')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div id="menu">
        {shelf(
          'cool',
          t('Cut the cake tonight', 'ఈ రాత్రికే కేక్ కట్ చేద్దాం'),
          t(`Order by ${clockHour(lastSameDayOrderHour(lead))} and it is ready this evening.`, `${clockHour(lastSameDayOrderHour(lead), lang)} లోపు ఆర్డర్ చేస్తే సాయంత్రానికి రెడీ.`),
          seeAll('cool_cakes', `See all ${cool.length} cool cakes`, `అన్ని ${cool.length} కూల్ కేక్స్`),
          <div className="tiles">
            {tiles(pick(cool, ['black-forest-cool-cake', 'red-velvet-cool-cake', 'chocolate-eggless-cool-cake', 'blueberry-cool-cake', 'mango-cool-cake', 'vanilla-cool-cake', 'strawberry-cool-cake', 'butterscotch-eggless-cool-cake'], 8))}
          </div>,
          'cool'
        )}

        {shelf(
          'puffs',
          t(`Hot puffs from ${from(groups.puffs)}`, `వేడి పఫ్స్ ${from(groups.puffs)} నుంచి`),
          t('Crisp outside, steaming inside. One for now, one for the way home.', 'బయట క్రిస్పీ, లోపల వేడి వేడి. ఇప్పుడొకటి, దారిలో ఇంకోటి.'),
          seeAll('puffs', 'See the puffs', 'పఫ్స్ చూడండి'),
          <div className="tiles small">{tiles(groups.puffs.slice(0, 6), { sizes: '(min-width: 64rem) 240px, 30vw' })}</div>,
          'band'
        )}

        {treats.length > 3 &&
          shelf(
            'treats',
            t('Pocket money treats', 'పాకెట్ మనీ ట్రీట్స్'),
            t(`Everything here is ${formatINR(POCKET_MONEY_PAISE)} or less.`, `ఇక్కడ అన్నీ ${formatINR(POCKET_MONEY_PAISE)} లోపే.`),
            seeAll('pastries', 'See all pastries', 'అన్ని పేస్ట్రీస్'),
            <div className="tiles round">
              {tiles(pick(treats, ['dark-chocolate-doughnut', 'cupcake-4-pieces', 'cream-bun-1-piece', 'jam-roll', 'strawberry-cake-1-piece', 'chocolate-cake-1-piece', 'vanilla-roll', 'pineapple-cake-1-piece', 'vanilla-cake-1-piece', 'dilkush-1-piece'], 10), { sizes: '(min-width: 64rem) 220px, 38vw' })}
            </div>,
            'treats'
          )}

        {promos.length > 0 && (
          <section className="offers wrap" aria-label={t('Coupons', 'కూపన్లు')}>
            {promos.map((promo) => {
              const on = promoCode.toUpperCase() === promo.code.toUpperCase();
              const amount = promo.type === 'PERCENT' ? `${promo.value}%` : formatINR(promo.value);
              return (
                <div key={promo.code} className="ticket">
                  <p>
                    <strong className="nums">{t(`${amount} off`, `${amount} తగ్గింపు`)}</strong>
                    <span className="nums">
                      {t(`on orders of ${formatINR(promo.minSubtotalPaise)} or more`, `${formatINR(promo.minSubtotalPaise)} పైన ఆర్డర్లకు`)}
                      {promo.maxDiscountPaise ? t(`, up to ${formatINR(promo.maxDiscountPaise)}`, `, ${formatINR(promo.maxDiscountPaise)} వరకు`) : ''}
                    </span>
                  </p>
                  <button type="button" className="soft" aria-pressed={on} onClick={() => setPromoCode(on ? '' : promo.code)}>
                    {on ? t('In your bag', 'బ్యాగ్‌లో ఉంది') : t(`Use ${promo.code}`, `${promo.code} వాడండి`)}
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {eggless.length > 3 &&
          shelf(
            'eggless',
            t('No egg, all cake', 'ఎగ్ లేదు, రుచి ఫుల్'),
            t('Every cake here is made without egg.', 'ఇక్కడి కేక్స్ అన్నీ ఎగ్ లేకుండా చేసినవే.'),
            seeAll('cakes', 'See all eggless cakes', 'అన్ని ఎగ్‌లెస్ కేక్స్', 'eggless'),
            <div className="tiles">
              {tiles(pick(eggless, ['strawberry-eggless-cool-cake', 'eggless-chocolate-cake', 'green-apple-eggless-cool-cake', 'eggless-vanilla-cake'], 4))}
            </div>
          )}

        {wholeCakes.length > 3 &&
          shelf(
            'cakes',
            t(`A whole cake for ${formatINR(cheapest)}`, `${formatINR(cheapest)}కే ఫుల్ కేక్`),
            t('Small birthdays and big cravings, sorted.', 'చిన్న పుట్టినరోజుకైనా, పెద్ద కోరికకైనా.'),
            seeAll('cakes', `See all ${groups.cakes.length} cakes`, `అన్ని ${groups.cakes.length} కేక్స్`),
            <div className="tiles">
              {tiles(pick(wholeCakes.filter((p) => lowestPrice(p) === cheapest), ['mango-cake', 'chocolate-cake', 'kiwi-cake', 'orange-cake'], 4))}
            </div>,
            'cream'
          )}

        {shelf(
          'chai',
          t('Something for the chai', 'చాయ్‌తో ఏదైనా కావాలా?'),
          null,
          <p className="shelf-more links">
            {seeAll('biscuits', 'Biscuits', 'బిస్కెట్లు')}
            {seeAll('breads', 'Breads and rusks', 'బ్రెడ్స్, రస్క్స్')}
            {seeAll('snacks', 'Snacks', 'స్నాక్స్')}
          </p>,
          <div className="tiles bento">
            {tiles(pick(chai, ['osmania-biscuits-250-grams', 'karachi-biscuits-250-grams', 'fruit-rusk-200-g', 'butter-biscuits-200-grams', 'samosa-chips-75-g', 'coconut-cookie-250-grams', 'vamu-rusk-200-grams'], 7), { sizes: '(min-width: 64rem) 420px, 92vw' })}
          </div>
        )}

        <div className="wrap">
          <details className="rates" onToggle={(event) => setRatesOpen(event.currentTarget.open)}>
            <summary>{t(`Full price list, all ${availableProducts.length} bakes`, `పూర్తి ధరల పట్టిక, మొత్తం ${availableProducts.length}`)}</summary>
            {ratesOpen && <RateCard products={availableProducts} lang={lang} grouped onSelect={onSelect} onQuickAdd={onQuickAdd} />}
          </details>
        </div>
      </div>

      <BakeryDetails storeConfig={storeConfig} lang={lang} onOpenBulkInquiry={onOpenBulkInquiry} />
    </>
  );
}
