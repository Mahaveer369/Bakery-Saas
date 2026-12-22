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
          className="border-b border-berry/25 bg-berry/10 px-4 py-2.5 text-center text-xs font-medium text-ink"
        >
          <span className="inline-flex items-center justify-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
        <section aria-label="Recent orders" className="mx-auto max-w-6xl px-3.5 pt-1 pb-2 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-ink/10 bg-paper/80 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                {isTe ? 'మీ ఇటీవలి ఆర్డర్లు' : 'Recent Orders on This Device'}
              </p>
              <span className="text-[11px] text-muted">
                {isTe ? 'ఒక్క ట్యాప్‌తో మళ్లీ ఆర్డర్ చేయండి' : 'Track or reorder in one tap'}
              </span>
            </div>
            <div className="mt-2.5 flex gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
              {recentOrders.slice(0, 4).map((ro) => (
                <div
                  key={ro.orderNumber}
                  className="flex min-w-[235px] shrink-0 flex-col justify-between rounded-xl border border-ink/12 bg-whip p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-ink">{ro.orderNumber}</span>
                      <span className="font-semibold text-ink tabular-nums">
                        {formatINR(ro.totalPaise)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted">
                      {ro.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                    </p>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onReorder?.(ro)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-berry px-2.5 text-[11px] font-semibold text-whip hover:bg-ink cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>{isTe ? 'మళ్లీ ఆర్డర్' : 'Reorder'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTrackRecentOrder?.(ro.orderNumber, ro.trackingToken)}
                      className="inline-flex h-8 items-center justify-center rounded-lg border border-ink/20 bg-paper px-2.5 text-[11px] font-semibold text-ink hover:border-ink cursor-pointer"
                    >
                      {isTe ? 'ట్రాక్' : 'Track'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 2: Today's Full Bake Menu */}
      <section id="menu" aria-labelledby="menu-heading" className="bakery-width bake-menu">
        <div className="menu-heading-row">
          <h2 id="menu-heading" tabIndex={-1}>
            {isTe ? 'ఈరోజు తాజా బేక్స్' : 'Today’s Fresh Bakes'}
          </h2>
          {/* Search, Sort & View Mode Controls (16px mobile inputs prevent iOS Safari zoom) */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search full bakery menu"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cakes, puffs, biscuits..."
                className="h-11 w-full rounded-xl border border-ink/18 bg-paper pl-10 pr-3 text-base text-ink placeholder:text-muted/65 focus:border-berry focus:outline-none sm:h-10 sm:rounded-lg sm:pl-9 sm:text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <select
                aria-label="Sort menu items"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="h-11 flex-1 rounded-xl border border-ink/18 bg-paper px-3 text-base font-medium text-ink focus:border-berry focus:outline-none sm:h-10 sm:flex-none sm:rounded-lg sm:px-2.5 sm:text-xs"
              >
                <option value="menu">Popular Order</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>

              <div className="inline-flex h-11 shrink-0 rounded-xl border border-ink/18 bg-paper p-1 sm:h-10 sm:rounded-lg sm:p-0.5">
                <button
                  type="button"
                  aria-label="Gallery card view"
                  aria-pressed={displayMode === 'cards'}
                  onClick={() => setDisplayMode('cards')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer sm:rounded-md ${
                    displayMode === 'cards' ? 'bg-ink text-whip' : 'text-muted hover:text-ink'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Menu</span>
                </button>
                <button
                  type="button"
                  aria-label="Menu rate card ledger view"
                  aria-pressed={displayMode === 'ledger'}
                  onClick={() => setDisplayMode('ledger')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer sm:rounded-md ${
                    displayMode === 'ledger' ? 'bg-ink text-whip' : 'text-muted hover:text-ink'
                  }`}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rates</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="category-strip">
          <div className="relative flex items-center gap-1.5">
            {canScrollLeft && (
              <button
                type="button"
                aria-label="Scroll categories left"
                onClick={() => scrollCategoryRailBy(-180)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink/18 bg-paper text-ink shadow-xs transition-colors hover:border-berry hover:text-berry cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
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
              className={`flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar select-none ${
                isDraggingRail ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              {(['all', ...CATEGORY_ORDER] as const).map((cat) => (
                <button
                  key={cat}
                  role="tab"
                  type="button"
                  aria-selected={category === cat}
                  onClick={(e) => handleCategoryTabClick(cat, e.currentTarget)}
                >
                  {cat === 'all' ? (
                    <LayoutGrid size={22} aria-hidden="true" />
                  ) : (
                    <img src={`/bakes/category-${cat}.webp`} alt="" draggable={false} />
                  )}
                  <span>
                    {cat === 'all'
                      ? isTe
                        ? 'అన్నీ'
                        : 'All'
                      : isTe
                        ? CATEGORY_META[cat].teShortLabel
                        : CATEGORY_META[cat].shortLabel}{' '}
                    ({categoryCounts[cat] ?? 0})
                  </span>
                </button>
              ))}
            </div>

            {canScrollRight && (
              <button
                type="button"
                aria-label="Scroll categories right"
                onClick={() => scrollCategoryRailBy(180)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink/18 bg-paper text-ink shadow-xs transition-colors hover:border-berry hover:text-berry cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Non-Sticky Dietary Filter Row + Language Toggle + Item Count */}
        <div className="menu-filters">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Dietary filters">
            {DIETARY_FILTERS.map((f) => {
              const active = dietary === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDietary(f.key)}
                  className={`inline-flex h-9 items-center rounded-xl px-3.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer sm:h-8 sm:rounded-lg sm:px-3 ${
                    active
                      ? 'bg-berry text-whip'
                      : 'border border-ink/15 bg-paper text-muted hover:border-berry hover:text-ink'
                  }`}
                >
                  {isTe ? f.teLabel : f.label}
                </button>
              );
            })}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {onLangChange && (
              <div
                className="inline-flex h-8 items-center rounded-lg border border-ink/15 bg-paper p-0.5 text-[11px] font-semibold"
                role="group"
                aria-label="Menu language"
              >
                <button
                  type="button"
                  aria-pressed={lang === 'en'}
                  onClick={() => onLangChange('en')}
                  className={`h-full rounded-md px-2 cursor-pointer ${
                    lang === 'en' ? 'bg-ink text-whip' : 'text-muted'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  aria-pressed={lang === 'te'}
                  onClick={() => onLangChange('te')}
                  className={`h-full rounded-md px-2 cursor-pointer ${
                    lang === 'te' ? 'bg-ink text-whip' : 'text-muted'
                  }`}
                >
                  తెలుగు
                </button>
              </div>
            )}
            <span role="status" className="shrink-0 text-sm font-medium text-muted tabular-nums">
              {filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <p className="menu-caption">
          <Info size={15} aria-hidden="true" />
          <span>
            {isTe ? 'లైవ్ మెనూ & ధరల పట్టిక' : 'Live Menu & Rate Card'} · {SHOP_INFO.imageDisclaimer}
          </span>
        </p>

        {/* Active Category Editorial Note */}
        {category !== 'all' && (
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 sm:mt-5">
            <p className="text-xs text-muted sm:text-sm">
              <span className="font-bake text-base font-semibold text-ink mr-2 sm:text-lg">
                {isTe ? CATEGORY_META[category].teLabel : CATEGORY_META[category].label}
              </span>
              {CATEGORY_META[category].description}
            </p>
          </div>
        )}

        {/* Product Grid / Ledger States */}
        {loading ? (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:mt-10 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-12 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="animate-pulse">
                <div className="h-28 w-full rounded-xl bg-petal sm:aspect-[4/5] sm:h-auto" />
                <div className="mt-3 h-4 w-1/3 rounded bg-petal" />
                <div className="mt-2 h-5 w-3/4 rounded bg-petal" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-xl border border-berry/25 bg-paper p-8 text-center">
            <p className="font-bake text-xl text-ink">Could not load today’s menu</p>
            <p className="mt-2 text-sm text-muted">{error}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-5 rounded-lg bg-berry px-5 py-2.5 text-xs font-semibold text-whip hover:bg-ink cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="mt-4 pb-24 sm:mt-6 sm:pb-0">
            <div className="rounded-xl border border-ink/10 bg-blush/55 px-5 py-7 text-center sm:px-6 sm:py-10">
              <p className="font-bake text-xl text-ink">No bakes match those filters</p>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted">
                {category !== 'all' && dietary !== 'all'
                  ? `No ${DIETARY_FILTERS.find((f) => f.key === dietary)?.label.toLowerCase()} items in ${CATEGORY_META[category].label}. Clear the dietary filter or browse all ${products.length} fresh bakes.`
                  : `Try clearing your search or switching categories to see all ${products.length} fresh items.`}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {category !== 'all' && dietary !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setDietary('all')}
                    className="rounded-lg bg-berry px-5 py-2.5 text-xs font-semibold text-whip transition-colors hover:bg-ink cursor-pointer"
                  >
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
                  className="rounded-lg border border-ink/25 bg-paper px-5 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            </div>
          </div>
        ) : displayMode === 'ledger' ? (
          /* Editorial Menu Rate Card Table (Direct Net Counter Rates) */
          <div className="rate-table mt-6 overflow-x-auto rounded-xl border border-ink/12 bg-paper sm:mt-8">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-ink/15 bg-blush/80 text-xs font-semibold text-ink">
                  <th className="px-3 py-3 sm:px-4">Item Name</th>
                  <th className="px-3 py-3 sm:px-4">Variant</th>
                  <th className="hidden px-4 py-3 md:table-cell">Category</th>
                  <th className="px-3 py-3 text-right sm:px-4">Price (₹)</th>
                  <th className="px-3 py-3 text-right sm:px-4">Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {filteredProducts.flatMap((product) =>
                  product.variants.map((variant) => {
                    const soldOut =
                      !product.isAvailable ||
                      (variant.stockRemaining !== null && variant.stockRemaining <= 0);
                    return (
                      <tr key={variant.id} className="hover:bg-whip">
                        <td className="px-3 py-3 sm:px-4">
                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="font-bake text-sm font-medium text-ink hover:text-berry cursor-pointer text-left sm:text-base"
                          >
                            {product.name}
                          </button>
                          <p className="text-[10px] text-berry sm:text-[11px]">
                            {product.isVegan
                              ? 'Vegan'
                              : product.isEgglessAvailable
                                ? 'Eggless'
                                : product.name.toLowerCase().includes('chicken')
                                  ? 'Non-Veg'
                                  : 'With Egg'}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-xs text-muted whitespace-nowrap sm:px-4">
                          {variant.label}
                        </td>
                        <td className="hidden px-4 py-3 text-xs text-muted whitespace-nowrap md:table-cell">
                          {CATEGORY_META[product.category]?.shortLabel}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-ink tabular-nums whitespace-nowrap sm:px-4">
                          {formatINR(variant.pricePaise)}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap sm:px-4">
                          <button
                            type="button"
                            disabled={soldOut}
                            onClick={() => onQuickAdd(product, variant)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                              soldOut
                                ? 'border border-ink/15 text-muted cursor-not-allowed'
                                : 'bg-berry text-whip hover:bg-ink cursor-pointer'
                            }`}
                          >
                            {soldOut ? 'Sold Out' : '+ Add'}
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
            <div className="product-grid">
              {visibleProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onSelect={onSelectProduct}
                  onQuickAdd={onQuickAdd}
                />
              ))}
            </div>

            {shouldPaginate && (
              <div className="mt-8 flex flex-col items-center border-t border-ink/10 pt-6 text-center sm:mt-10 sm:pt-8">
                <p className="text-xs text-muted tabular-nums">
                  Showing {visibleProducts.length} of {filteredProducts.length} fresh bakes
                </p>
                <div className="mt-4 flex w-full flex-col items-stretch justify-center gap-2.5 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAllInAllTab(true)}
                    className="h-11 rounded-xl bg-ink px-6 text-xs font-semibold tracking-wide text-whip transition-colors hover:bg-berry cursor-pointer sm:rounded-lg"
                  >
                    Show All {filteredProducts.length} Items
                  </button>
                  <button
                    type="button"
                    onClick={() => browse('ledger')}
                    className="h-11 rounded-xl border border-ink/25 bg-paper px-6 text-xs font-semibold tracking-wide text-ink transition-colors hover:border-ink cursor-pointer sm:rounded-lg"
                  >
                    Open Full Rate Card
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section aria-label="Bakery services" className="bakery-width service-strip">
        <div className="min-w-0">
          <p className="text-base font-semibold text-ink tabular-nums">
            {products.length || 84} Items · {totalVariantsCount || 118} Sizes
          </p>
          <p className="mt-0.5 text-sm text-muted sm:mt-1">
            Cool cakes, eggless cakes, hot puffs, biscuits & rusks.
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-base font-semibold text-ink">Direct Counter Rates</p>
          <p className="mt-0.5 text-sm text-muted sm:mt-1">
            Honest INR prices straight from our kitchen — no extra charges.
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-base font-semibold text-ink">100% Eggless Range</p>
          <p className="mt-0.5 text-sm text-muted sm:mt-1">
            Dedicated eggless cool cakes, biscuits & veg puffs.
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-base font-semibold text-ink">Chirala Delivery & Pickup</p>
          <p className="mt-0.5 text-sm text-muted sm:mt-1">
            Muntha Vari Centre, Perala, Epurupalem & Vetapalem.
          </p>
        </div>
      </section>
      <BakeryDetails storeConfig={storeConfig} isTe={isTe} onOpenBulkInquiry={onOpenBulkInquiry} />
    </main>
  );
}
