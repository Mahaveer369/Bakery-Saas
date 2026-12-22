import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Info,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER, DEFAULT_STORE_CONFIG, formatINR, SHOP_INFO } from '../lib/pricing';
import { BakeryHero } from './BakeryHero';
import { BakeryDetails } from './BakeryDetails';
import type {
  Product,
  ProductCategory,
  ProductVariant,
  RecentOrderSummary,
  StoreConfig,
} from '../lib/types';
import { ProductCard } from './ProductCard';

interface StorefrontViewProps {
  products: Product[];
  loading: boolean;
  error: string | null;
  storeConfig?: StoreConfig;
  activeCategory?: 'all' | ProductCategory;
  onCategoryChange?: (category: 'all' | ProductCategory) => void;
  lang?: 'en' | 'te';
  onLangChange?: (lang: 'en' | 'te') => void;
  recentOrders?: RecentOrderSummary[];
  onReorder?: (summary: RecentOrderSummary) => void;
  onTrackRecentOrder?: (orderNumber: string, trackingToken: string) => void;
  onOpenBulkInquiry?: () => void;
  onRetryLoad: () => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variant: ProductVariant) => void;
}

const DIETARY_FILTERS: Array<{ key: 'all' | 'eggless' | 'vegan'; label: string; teLabel: string }> = [
  { key: 'all', label: 'All Items', teLabel: 'అన్నీ' },
  { key: 'eggless', label: 'Eggless / Veg', teLabel: 'ఎగ్‌లెస్' },
  { key: 'vegan', label: 'Vegan', teLabel: 'వీగన్' },
];

type SortMode = 'menu' | 'price_asc' | 'price_desc';
type DisplayMode = 'cards' | 'ledger';

const INITIAL_ALL_LIMIT = 18;

export function StorefrontView({
  products,
  loading,
  error,
  storeConfig = DEFAULT_STORE_CONFIG,
  activeCategory,
  onCategoryChange,
  lang = 'en',
  onLangChange,
  recentOrders = [],
  onReorder,
  onTrackRecentOrder,
  onOpenBulkInquiry,
  onRetryLoad,
  onSelectProduct,
  onQuickAdd,
}: StorefrontViewProps) {
  const [internalCategory, setInternalCategory] = useState<'all' | ProductCategory>('all');
  const category = activeCategory ?? internalCategory;
  const setCategory = useCallback(
    (next: 'all' | ProductCategory) => {
      if (onCategoryChange) {
        onCategoryChange(next);
      } else {
        setInternalCategory(next);
      }
    },
    [onCategoryChange]
  );

  const [dietary, setDietary] = useState<'all' | 'eggless' | 'vegan'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('menu');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('cards');
  const [showAllInAllTab, setShowAllInAllTab] = useState(false);

  // Horizontal category rail drag-to-scroll + dynamic chevron arrows (works on mouse & touch)
  const categoryRailRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    scrollStart: 0,
    moved: false,
  });
  const [isDraggingRail, setIsDraggingRail] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateRailScrollState = useCallback(() => {
    const rail = categoryRailRef.current;
    if (!rail) return;
    const maxScroll = rail.scrollWidth - rail.clientWidth;
    setCanScrollLeft(rail.scrollLeft > 4);
    setCanScrollRight(maxScroll - rail.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const rail = categoryRailRef.current;
    if (!rail) return;
    updateRailScrollState();

    const onScroll = () => updateRailScrollState();
    rail.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', updateRailScrollState);

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updateRailScrollState());
      resizeObserver.observe(rail);
    }

    return () => {
      rail.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateRailScrollState);
      resizeObserver?.disconnect();
    };
  }, [updateRailScrollState, products.length, lang]);

  const scrollCategoryRailBy = (delta: number) => {
    categoryRailRef.current?.scrollBy({ left: delta, behavior: 'auto' });
  };

  const handleRailMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const rail = categoryRailRef.current;
    if (!rail || rail.scrollWidth <= rail.clientWidth + 2) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      scrollStart: rail.scrollLeft,
      moved: false,
    };
    setIsDraggingRail(true);
  };

  const handleRailMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const rail = categoryRailRef.current;
    if (!rail) return;
    const dx = e.clientX - dragStateRef.current.startX;
    if (Math.abs(dx) > 5) {
      dragStateRef.current.moved = true;
    }
    if (dragStateRef.current.moved) {
      e.preventDefault();
      rail.scrollLeft = dragStateRef.current.scrollStart - dx;
    }
  };

  const endRailDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDraggingRail(false);
    // Reset moved flag after the click event loop finishes so genuine clicks still register
    window.setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 0);
  };

  const handleCategoryTabClick = (nextCategory: 'all' | ProductCategory, el?: HTMLButtonElement | null) => {
    if (dragStateRef.current.moved) return;
    setCategory(nextCategory);
    if (nextCategory === 'all') {
      setShowAllInAllTab(false);
    }
    el?.scrollIntoView({ behavior: 'auto', inline: 'nearest', block: 'nearest' });
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: products.length };
    for (const cat of CATEGORY_ORDER) {
      counts[cat] = 0;
    }
    for (const p of products) {
      counts[p.category] = (counts[p.category] ?? 0) + 1;
    }
    return counts;
  }, [products]);

  const heroSignature = useMemo(
    () =>
      products.find((p) => p.slug === 'red-velvet-cool-cake') ??
      products.find((p) => p.isFeatured) ??
      products[0],
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((product) => {
      if (category !== 'all' && product.category !== category) return false;
      if (dietary === 'eggless' && !product.isEgglessAvailable) return false;
      if (dietary === 'vegan' && !product.isVegan) return false;
      if (q) {
        const variantMatch = product.variants.some((v) => v.label.toLowerCase().includes(q));
        const catLabel = CATEGORY_META[product.category]?.label.toLowerCase() ?? '';
        if (
          !product.name.toLowerCase().includes(q) &&
          !product.description.toLowerCase().includes(q) &&
          !product.tastingNotes.toLowerCase().includes(q) &&
          !catLabel.includes(q) &&
          !variantMatch
        ) {
          return false;
        }
      }
      return true;
    });

    if (sortMode === 'price_asc') {
      return [...list].sort(
        (a, b) =>
          Math.min(...a.variants.map((v) => v.pricePaise)) -
          Math.min(...b.variants.map((v) => v.pricePaise))
      );
    }
    if (sortMode === 'price_desc') {
      return [...list].sort(
        (a, b) =>
          Math.min(...b.variants.map((v) => v.pricePaise)) -
          Math.min(...a.variants.map((v) => v.pricePaise))
      );
    }

    if (category === 'all' && !q && dietary === 'all') {
      const featured = list.filter((p) => p.isFeatured);
      const rest = list.filter((p) => !p.isFeatured);
      return [...featured, ...rest];
    }
    return list;
  }, [products, category, dietary, searchQuery, sortMode]);

  const shouldPaginate =
    displayMode === 'cards' &&
    category === 'all' &&
    dietary === 'all' &&
    searchQuery.trim() === '' &&
    !showAllInAllTab &&
    filteredProducts.length > INITIAL_ALL_LIMIT;

  const visibleProducts = shouldPaginate ? filteredProducts.slice(0, INITIAL_ALL_LIMIT) : filteredProducts;

  const totalVariantsCount = useMemo(
    () => products.reduce((sum, p) => sum + p.variants.length, 0),
    [products]
  );

  const browse = (mode: DisplayMode) => {
    setDisplayMode(mode);
    document.getElementById('menu-heading')?.focus({ preventScroll: true });
    document.getElementById('menu')?.scrollIntoView();
  };

  const isTe = lang === 'te';

  return (
    <main>
      {/* Store Paused Banner */}
      {!storeConfig.isOpen && (
        <div
          role="status"
          className="store-banner"
        >
          <span>
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{storeConfig.closedMessage}</span>
          </span>
        </div>
      )}

      <BakeryHero
        product={heroSignature}
        storeConfig={storeConfig}
        isTe={isTe}
        onSelectProduct={onSelectProduct}
        onBrowse={browse}
      />

      {/* Recent Orders Quick Strip (local repeat ordering) */}
      {recentOrders.length > 0 && (
        <section aria-labelledby="recent-heading" className="bakery-width recent-orders">
          <div className="recent-head">
            <h2 id="recent-heading">{isTe ? 'మీ ఇటీవలి ఆర్డర్లు' : 'Recent orders on this device'}</h2>
            <p>{isTe ? 'ఒక్క ట్యాప్‌తో మళ్లీ ఆర్డర్ చేయండి' : 'Track or reorder in one tap'}</p>
          </div>
          <div className="recent-rail no-scrollbar">
            {recentOrders.slice(0, 4).map((ro) => (
              <div key={ro.orderNumber} className="recent-ticket">
                <p className="recent-number">
                  <span>{ro.orderNumber}</span>
                  <strong>{formatINR(ro.totalPaise)}</strong>
                </p>
                <p className="recent-items">
                  {ro.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                </p>
                <div className="recent-actions">
                  <button type="button" onClick={() => onReorder?.(ro)} className="counter-button">
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>{isTe ? 'మళ్లీ ఆర్డర్' : 'Reorder'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTrackRecentOrder?.(ro.orderNumber, ro.trackingToken)}
                    className="quiet-button"
                  >
                    {isTe ? 'ట్రాక్' : 'Track'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* The counter book: today's full menu */}
      <section id="menu" aria-labelledby="menu-heading" className="counter-book">
        <div className="bakery-width">
          <div className="book-head">
            <h2 id="menu-heading" tabIndex={-1}>
              {isTe ? 'ఈరోజు తాజా బేక్స్' : 'Fresh today at the Chirala counter'}
            </h2>
            <p className="book-count">
              <strong>{products.length || 84}</strong> bakes in <strong>{totalVariantsCount || 118}</strong> sizes,
              at direct counter rates
            </p>
            {/* Search, Sort & View Mode Controls (16px inputs prevent iOS Safari zoom) */}
            <div className="book-tools">
              <label className="book-search">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search full bakery menu"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search cakes, puffs, biscuits"
                />
              </label>
              <select
                aria-label="Sort menu items"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="book-sort"
              >
                <option value="menu">Popular order</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
              </select>
              <div className="book-view" role="group" aria-label="Menu view">
                <button
                  type="button"
                  aria-label="Gallery card view"
                  aria-pressed={displayMode === 'cards'}
                  onClick={() => setDisplayMode('cards')}
                >
                  <LayoutGrid size={16} aria-hidden="true" />
                  <span>Menu</span>
                </button>
                <button
                  type="button"
                  aria-label="Menu rate card ledger view"
                  aria-pressed={displayMode === 'ledger'}
                  onClick={() => setDisplayMode('ledger')}
                >
                  <List size={16} aria-hidden="true" />
                  <span>Rates</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="category-strip">
          <div className="bakery-width category-rail">
            {canScrollLeft && (
              <button
                type="button"
                aria-label="Scroll categories left"
                onClick={() => scrollCategoryRailBy(-180)}
                className="rail-arrow"
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            )}

            <div
              ref={categoryRailRef}
              role="tablist"
              aria-label="Bakery categories"
              onMouseDown={handleRailMouseDown}
              onMouseMove={handleRailMouseMove}
              onMouseUp={endRailDrag}
              onMouseLeave={endRailDrag}
              className="no-scrollbar"
              data-dragging={isDraggingRail || undefined}
            >
              {(['all', ...CATEGORY_ORDER] as const).map((cat) => (
                <button
                  key={cat}
                  role="tab"
                  type="button"
                  aria-selected={category === cat}
                  onClick={(e) => handleCategoryTabClick(cat, e.currentTarget)}
                >
                  <span>
                    {cat === 'all'
                      ? isTe
                        ? 'అన్నీ'
                        : 'All'
                      : isTe
                        ? CATEGORY_META[cat].teShortLabel
                        : CATEGORY_META[cat].shortLabel}
                  </span>
                  <span className="tab-count">{categoryCounts[cat] ?? 0}</span>
                </button>
              ))}
            </div>

            {canScrollRight && (
              <button
                type="button"
                aria-label="Scroll categories right"
                onClick={() => scrollCategoryRailBy(180)}
                className="rail-arrow"
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="bakery-width">
          {/* Dietary Filter Row + Language Toggle + Item Count */}
          <div className="menu-filters">
            <div className="chip-row" role="group" aria-label="Dietary filters">
              {DIETARY_FILTERS.map((f) => {
                const active = dietary === f.key;
                return (
                  <button key={f.key} type="button" aria-pressed={active} onClick={() => setDietary(f.key)}>
                    {isTe ? f.teLabel : f.label}
                  </button>
                );
              })}
            </div>
            <div className="filter-end">
              {onLangChange && (
                <div className="chip-row lang-switch" role="group" aria-label="Menu language">
                  <button type="button" aria-pressed={lang === 'en'} onClick={() => onLangChange('en')}>
                    EN
                  </button>
                  <button type="button" aria-pressed={lang === 'te'} onClick={() => onLangChange('te')}>
                    తెలుగు
                  </button>
                </div>
              )}
              <span role="status" className="item-count">
                {filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Active Category Editorial Note */}
          {category !== 'all' && (
            <p className="category-note">
              <strong>{isTe ? CATEGORY_META[category].teLabel : CATEGORY_META[category].label}</strong>
              <span>{CATEGORY_META[category].description}</span>
            </p>
          )}

          {/* Product Grid / Ledger States */}
          {loading ? (
            <div className="product-grid" aria-busy="true">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="bake-card is-loading" aria-hidden="true">
                  <div className="bake-photo" />
                  <div className="load-line" />
                  <div className="load-line short" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="menu-state">
              <p className="menu-state-title">Could not load today’s menu</p>
              <p>{error}</p>
              <button type="button" onClick={onRetryLoad} className="counter-button">
                Retry
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="menu-state">
              <p className="menu-state-title">No bakes match those filters</p>
              <p>
                {category !== 'all' && dietary !== 'all'
                  ? `No ${DIETARY_FILTERS.find((f) => f.key === dietary)?.label.toLowerCase()} items in ${CATEGORY_META[category].label}. Clear the dietary filter or browse all ${products.length} fresh bakes.`
                  : `Try clearing your search or switching categories to see all ${products.length} fresh items.`}
              </p>
              <div className="menu-state-actions">
                {category !== 'all' && dietary !== 'all' && (
                  <button type="button" onClick={() => setDietary('all')} className="counter-button">
                    Show all {CATEGORY_META[category].shortLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCategory('all');
                    setDietary('all');
                    setSearchQuery('');
                  }}
                  className="quiet-button"
                >
                  Reset filters
                </button>
              </div>
            </div>
          ) : displayMode === 'ledger' ? (
            /* Printed rate card (direct net counter rates) */
            <div className="rate-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Item name</th>
                    <th scope="col">Variant</th>
                    <th scope="col" className="rate-cat">Category</th>
                    <th scope="col" className="rate-num">Price (₹)</th>
                    <th scope="col" className="rate-num">Order</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.flatMap((product) =>
                    product.variants.map((variant) => {
                      const soldOut =
                        !product.isAvailable ||
                        (variant.stockRemaining !== null && variant.stockRemaining <= 0);
                      return (
                        <tr key={variant.id}>
                          <td>
                            <button type="button" onClick={() => onSelectProduct(product)} className="rate-name">
                              {product.name}
                            </button>
                            <span className="rate-diet">
                              {product.isVegan
                                ? 'Vegan'
                                : product.isEgglessAvailable
                                  ? 'Eggless'
                                  : product.name.toLowerCase().includes('chicken')
                                    ? 'Non-Veg'
                                    : 'With Egg'}
                            </span>
                          </td>
                          <td className="rate-variant">{variant.label}</td>
                          <td className="rate-cat">{CATEGORY_META[product.category]?.shortLabel}</td>
                          <td className="rate-num rate-price">{formatINR(variant.pricePaise)}</td>
                          <td className="rate-num">
                            <button
                              type="button"
                              disabled={soldOut}
                              onClick={() => onQuickAdd(product, variant)}
                              className="rate-add"
                            >
                              {soldOut ? 'Sold out' : 'Add'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              <div className="product-grid" key={`${category}-${dietary}-${sortMode}`}>
                {visibleProducts.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    index={index}
                    product={product}
                    onSelect={onSelectProduct}
                    onQuickAdd={onQuickAdd}
                  />
                ))}
              </div>

              {shouldPaginate && (
                <div className="menu-more">
                  <p>
                    Showing {visibleProducts.length} of {filteredProducts.length} fresh bakes
                  </p>
                  <div className="menu-state-actions">
                    <button type="button" onClick={() => setShowAllInAllTab(true)} className="counter-button">
                      Show all {filteredProducts.length} items
                    </button>
                    <button type="button" onClick={() => browse('ledger')} className="quiet-button">
                      Open full rate card
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <p className="menu-caption">
            <Info size={16} aria-hidden="true" />
            <span>{SHOP_INFO.imageDisclaimer}</span>
          </p>
        </div>
      </section>

      <section aria-label="Bakery services" className="service-strip">
        <div className="bakery-width service-grid">
          <p className="service-statement">Cool cakes, eggless cakes, hot puffs, biscuits and rusks.</p>
          <dl>
            <div>
              <dt>Direct counter rates</dt>
              <dd>Honest INR prices straight from our kitchen, with no extra charges.</dd>
            </div>
            <div>
              <dt>100% eggless range</dt>
              <dd>Dedicated eggless cool cakes, biscuits and veg puffs.</dd>
            </div>
            <div>
              <dt>Chirala delivery and pickup</dt>
              <dd>Muntha Vari Centre, Perala, Epurupalem and Vetapalem.</dd>
            </div>
          </dl>
        </div>
      </section>
      <BakeryDetails storeConfig={storeConfig} isTe={isTe} onOpenBulkInquiry={onOpenBulkInquiry} />
    </main>
  );
}
