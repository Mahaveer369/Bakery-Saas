import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CakeSlice,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  LayoutGrid,
  List,
  MapPin,
  MessageCircle,
  Phone,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  CATEGORY_META,
  CATEGORY_ORDER,
  DEFAULT_STORE_CONFIG,
  formatINR,
  SHOP_INFO,
} from '../lib/pricing';
import { HERO_FEATURE_IMAGES } from '../lib/productImages';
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
  onGoToTrack: () => void;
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
  onGoToTrack,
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
  }, [updateRailScrollState, products.length]);

  const scrollCategoryRailBy = (delta: number) => {
    categoryRailRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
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

  const handleCategoryTabClick = (
    nextCategory: 'all' | ProductCategory,
    el?: HTMLButtonElement | null
  ) => {
    if (dragStateRef.current.moved) return;
    setCategory(nextCategory);
    if (nextCategory === 'all') {
      setShowAllInAllTab(false);
    }
    el?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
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

  const visibleProducts = shouldPaginate
    ? filteredProducts.slice(0, INITIAL_ALL_LIMIT)
    : filteredProducts;

  const totalVariantsCount = useMemo(
    () => products.reduce((sum, p) => sum + p.variants.length, 0),
    [products]
  );

  const scrollToMenu = () => {
    const el = document.getElementById('menu');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const heroPricePaise = heroSignature?.variants[0]?.pricePaise ?? 45000;

  const activePromoCodes = storeConfig.promoCodes
    .filter((p) => p.active !== false)
    .map((p) => p.code);

  const isTe = lang === 'te';

  return (
    <main>
      {/* Store Paused Banner */}
      {!storeConfig.isOpen && (
        <div
          role="status"
          className="border-b border-[#A63A24]/25 bg-[#A63A24]/10 px-4 py-2.5 text-center text-xs font-medium text-[#7A2414]"
        >
          <span className="inline-flex items-center justify-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{storeConfig.closedMessage}</span>
          </span>
        </div>
      )}

      {/* SECTION 1: Editorial Split Hero (compact above-the-fold on mobile, full split on desktop) */}
      <section className="mx-auto max-w-6xl px-3.5 pt-3.5 pb-5 sm:px-6 sm:pt-8 sm:pb-10 lg:px-8 lg:pt-10 lg:pb-12">
        <div className="grid grid-cols-1 items-stretch gap-4 sm:gap-6 lg:grid-cols-12 lg:gap-12">
          {/* Left editorial column */}
          <div className="flex flex-col justify-between py-0.5 lg:col-span-6">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium tracking-wide text-[#6A5850] sm:gap-x-4 sm:text-xs">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#B85D3B]" aria-hidden="true" />
                  <span>Opp. HDFC Bank, {SHOP_INFO.shortLocation}</span>
                </span>
                <a
                  href={`tel:+91${SHOP_INFO.phoneRaw}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#2C1E1A] transition-colors hover:text-[#B85D3B] tabular-nums"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-[#B85D3B]" aria-hidden="true" />
                  <span>{SHOP_INFO.phone}</span>
                </a>
              </div>

              <h1
                className="mt-2 font-serif-editorial font-semibold leading-[1.08] tracking-tight text-[#2C1E1A] sm:mt-4"
                style={{ fontSize: 'clamp(1.65rem, 4.2vw, 3.35rem)' }}
              >
                Chirala’s favourite cool cakes, hot puffs & fresh biscuits.
              </h1>
              <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-[#6A5850] sm:mt-4 sm:text-base">
                Fresh 500g & 1 Kg cool cakes, 100% eggless celebration sponges, hot oven puffs, Osmania biscuits & snacks straight from {SHOP_INFO.name}.
              </p>

              <div className="mt-4 flex items-center gap-2.5 sm:mt-7 sm:gap-5">
                <button
                  type="button"
                  onClick={scrollToMenu}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#B85D3B] px-5 text-sm font-semibold tracking-wide text-[#FAF7F2] transition-colors duration-150 hover:bg-[#9B4B2E] active:scale-[0.98] cursor-pointer whitespace-nowrap sm:h-12 sm:flex-none sm:rounded-lg sm:px-7"
                >
                  <span>Order Fresh Now</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href={`tel:+91${SHOP_INFO.phoneRaw}`}
                  aria-label={`Call ${SHOP_INFO.name} at ${SHOP_INFO.phone}`}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#2C1E1A]/20 bg-white px-4 text-xs font-semibold text-[#2C1E1A] transition-colors hover:border-[#B85D3B] hover:text-[#B85D3B] active:scale-[0.98] whitespace-nowrap sm:hidden"
                >
                  <Phone className="h-4 w-4 text-[#B85D3B]" aria-hidden="true" />
                  <span>Call</span>
                </a>
                <button
                  type="button"
                  onClick={onGoToTrack}
                  className="hidden text-sm font-semibold text-[#2C1E1A] underline decoration-[#2C1E1A]/30 underline-offset-4 transition-colors hover:text-[#B85D3B] hover:decoration-[#B85D3B] cursor-pointer whitespace-nowrap sm:inline"
                >
                  Track an Order
                </button>
              </div>
            </div>

            <div className="mt-4 border-t border-[#2C1E1A]/10 pt-3 text-[11px] leading-relaxed text-[#6A5850] sm:mt-8 sm:pt-4 sm:text-xs">
              <span className="font-semibold text-[#2C1E1A]">
                {isTe ? 'చీరాల ఉచిత డెలివరీ' : 'Free Chirala Delivery'}
              </span>{' '}
              above {formatINR(storeConfig.freeDeliveryThresholdPaise)} · Daily {SHOP_INFO.hours}
              {activePromoCodes.length > 0 && (
                <>
                  {' '}
                  · {isTe ? 'కోడ్స్' : 'Codes'}{' '}
                  {activePromoCodes.slice(0, 2).map((code, idx) => (
                    <span key={code}>
                      {idx > 0 ? ' & ' : ''}
                      <span className="font-mono font-medium text-[#B85D3B]">{code}</span>
                    </span>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Right editorial photography */}
          <div className="lg:col-span-6">
            <figure className="relative h-[196px] overflow-hidden rounded-2xl bg-[#F3EDE3] sm:h-[380px] lg:h-[490px]">
              <img
                src={HERO_FEATURE_IMAGES.primary}
                alt={heroSignature?.name ?? 'Red Velvet Cool Cake from Gurukrupa Bakery Chirala'}
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-[#2C1E1A]/85 via-[#2C1E1A]/45 to-transparent px-3.5 pt-10 pb-3.5 text-[#FAF7F2] sm:px-6 sm:pt-14 sm:pb-5">
                <div className="min-w-0">
                  <p className="font-serif-editorial text-base font-medium truncate sm:text-lg">
                    {heroSignature?.name ?? 'Red Velvet Cool Cake'}
                  </p>
                  <p className="mt-0.5 text-xs text-[#FAF7F2]/90 tabular-nums">
                    {heroSignature?.variants[0]?.label ?? '500 Grams'} · {formatINR(heroPricePaise)}
                  </p>
                </div>
                {heroSignature && (
                  <button
                    type="button"
                    onClick={() => onSelectProduct(heroSignature)}
                    className="inline-flex h-10 shrink-0 items-center rounded-xl bg-[#FAF7F2] px-4 text-xs font-semibold text-[#2C1E1A] transition-colors hover:bg-[#B85D3B] hover:text-[#FAF7F2] active:scale-[0.98] cursor-pointer sm:h-9 sm:rounded-lg"
                  >
                    Order Now
                  </button>
                )}
              </figcaption>
            </figure>
          </div>
        </div>

        {/* Bakehouse standards strip: compact horizontal scroll on mobile, 4-col grid on desktop */}
        <div className="mt-5 -mx-3.5 flex gap-3 overflow-x-auto no-scrollbar border-y border-[#2C1E1A]/10 px-3.5 py-3 sm:mx-0 sm:mt-9 sm:grid sm:grid-cols-2 sm:gap-6 sm:overflow-visible sm:px-0 sm:py-5 lg:grid-cols-4">
          <div className="min-w-[175px] shrink-0 sm:min-w-0">
            <p className="text-xs font-semibold text-[#2C1E1A] tabular-nums sm:text-sm">
              {products.length || 84} Items · {totalVariantsCount || 118} Sizes
            </p>
            <p className="mt-0.5 text-[11px] text-[#6A5850] sm:mt-1 sm:text-xs">
              Cool cakes, eggless cakes, hot puffs, biscuits & rusks.
            </p>
          </div>
          <div className="min-w-[175px] shrink-0 sm:min-w-0">
            <p className="text-xs font-semibold text-[#2C1E1A] sm:text-sm">Direct Counter Rates</p>
            <p className="mt-0.5 text-[11px] text-[#6A5850] sm:mt-1 sm:text-xs">
              Honest INR prices straight from our kitchen — no extra charges.
            </p>
          </div>
          <div className="min-w-[175px] shrink-0 sm:min-w-0">
            <p className="text-xs font-semibold text-[#2C1E1A] sm:text-sm">100% Eggless Range</p>
            <p className="mt-0.5 text-[11px] text-[#6A5850] sm:mt-1 sm:text-xs">
              Dedicated eggless cool cakes, biscuits & veg puffs.
            </p>
          </div>
          <div className="min-w-[175px] shrink-0 sm:min-w-0">
            <p className="text-xs font-semibold text-[#2C1E1A] sm:text-sm">Chirala Delivery & Pickup</p>
            <p className="mt-0.5 text-[11px] text-[#6A5850] sm:mt-1 sm:text-xs">
              Muntha Vari Centre, Perala, Epurupalem & Vetapalem.
            </p>
          </div>
        </div>
      </section>

      {/* Recent Orders Quick Strip (local repeat ordering) */}
      {recentOrders.length > 0 && (
        <section aria-label="Recent orders" className="mx-auto max-w-6xl px-3.5 pt-1 pb-2 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-[#2C1E1A]/10 bg-white/80 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#2C1E1A]">
                {isTe ? 'మీ ఇటీవలి ఆర్డర్లు' : 'Recent Orders on This Device'}
              </p>
              <span className="text-[11px] text-[#6A5850]">
                {isTe ? 'ఒక్క ట్యాప్‌తో మళ్లీ ఆర్డర్ చేయండి' : 'Track or reorder in one tap'}
              </span>
            </div>
            <div className="mt-2.5 flex gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
              {recentOrders.slice(0, 4).map((ro) => (
                <div
                  key={ro.orderNumber}
                  className="flex min-w-[235px] shrink-0 flex-col justify-between rounded-xl border border-[#2C1E1A]/12 bg-[#FAF7F2] p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-[#2C1E1A]">{ro.orderNumber}</span>
                      <span className="font-semibold text-[#2C1E1A] tabular-nums">
                        {formatINR(ro.totalPaise)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[#6A5850]">
                      {ro.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                    </p>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onReorder?.(ro)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#B85D3B] px-2.5 text-[11px] font-semibold text-[#FAF7F2] hover:bg-[#9B4B2E] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>{isTe ? 'మళ్లీ ఆర్డర్' : 'Reorder'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTrackRecentOrder?.(ro.orderNumber, ro.trackingToken)}
                      className="inline-flex h-8 items-center justify-center rounded-lg border border-[#2C1E1A]/20 bg-white px-2.5 text-[11px] font-semibold text-[#2C1E1A] hover:border-[#2C1E1A] cursor-pointer"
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
      <section
        id="menu"
        aria-labelledby="menu-heading"
        className="scroll-mt-14 mx-auto max-w-6xl px-3.5 py-4 sm:scroll-mt-16 sm:px-6 sm:py-12 lg:px-8 lg:py-14"
      >
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-medium text-[#6A5850]">
              {SHOP_INFO.name} · {isTe ? 'లైవ్ మెనూ & ధరల పట్టిక' : 'Live Menu & Rate Card'}
            </p>
            <h2
              id="menu-heading"
              className="mt-0.5 font-serif-editorial text-2xl font-semibold text-[#2C1E1A] sm:mt-1 sm:text-4xl"
            >
              {isTe ? 'ఈరోజు తాజా బేక్స్' : 'Today’s Fresh Bakes'}
            </h2>
            <p className="mt-1 inline-flex items-start gap-1.5 text-[11px] leading-snug text-[#6A5850] sm:mt-1.5 sm:items-center sm:text-xs">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B85D3B] sm:mt-0" aria-hidden="true" />
              <span>{SHOP_INFO.imageDisclaimer}</span>
            </p>
          </div>

          {/* Search, Sort & View Mode Controls (16px mobile inputs prevent iOS Safari zoom) */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A5850]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search full bakery menu"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cakes, puffs, biscuits..."
                className="h-11 w-full rounded-xl border border-[#2C1E1A]/18 bg-white pl-10 pr-3 text-base text-[#2C1E1A] placeholder:text-[#6A5850]/65 focus:border-[#B85D3B] focus:outline-none sm:h-10 sm:rounded-lg sm:pl-9 sm:text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <select
                aria-label="Sort menu items"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="h-11 flex-1 rounded-xl border border-[#2C1E1A]/18 bg-white px-3 text-base font-medium text-[#2C1E1A] focus:border-[#B85D3B] focus:outline-none sm:h-10 sm:flex-none sm:rounded-lg sm:px-2.5 sm:text-xs"
              >
                <option value="menu">Popular Order</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>

              <div className="inline-flex h-11 shrink-0 rounded-xl border border-[#2C1E1A]/18 bg-white p-1 sm:h-10 sm:rounded-lg sm:p-0.5">
                <button
                  type="button"
                  aria-label="Gallery card view"
                  aria-pressed={displayMode === 'cards'}
                  onClick={() => setDisplayMode('cards')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer sm:rounded-md ${
                    displayMode === 'cards'
                      ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                      : 'text-[#6A5850] hover:text-[#2C1E1A]'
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
                    displayMode === 'ledger'
                      ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                      : 'text-[#6A5850] hover:text-[#2C1E1A]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rates</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Slim Single-Row Sticky Category Rail (keeps total sticky top <= 12% of mobile viewport) */}
        <div className="sticky top-[52px] z-30 -mx-3.5 mt-3 border-y border-[#2C1E1A]/10 bg-[#FAF7F2]/95 backdrop-blur-md px-3.5 py-2 shadow-[0_1px_0_rgba(44,30,26,0.04)] sm:static sm:mx-0 sm:mt-6 sm:border-b-0 sm:bg-transparent sm:backdrop-blur-none sm:px-0 sm:pt-4 sm:pb-2 sm:shadow-none">
          <div className="relative flex items-center gap-1.5">
            {canScrollLeft && (
              <button
                type="button"
                aria-label="Scroll categories left"
                onClick={() => scrollCategoryRailBy(-180)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2C1E1A]/18 bg-white text-[#2C1E1A] shadow-xs transition-colors hover:border-[#B85D3B] hover:text-[#B85D3B] cursor-pointer lg:hidden"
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
              } lg:flex-wrap lg:overflow-visible lg:cursor-default`}
            >
              <button
                role="tab"
                type="button"
                aria-selected={category === 'all'}
                onClick={(e) => handleCategoryTabClick('all', e.currentTarget)}
                className={`inline-flex h-9 items-center rounded-xl px-3.5 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums sm:rounded-lg ${
                  category === 'all'
                    ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                    : 'border border-[#2C1E1A]/12 bg-white text-[#6A5850] hover:bg-[#F3EDE3] hover:text-[#2C1E1A] lg:border-transparent lg:bg-transparent'
                }`}
              >
                {isTe ? 'అన్నీ' : 'All'} ({categoryCounts.all ?? 0})
              </button>
              {CATEGORY_ORDER.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={(e) => handleCategoryTabClick(cat, e.currentTarget)}
                    className={`inline-flex h-9 items-center rounded-xl px-3.5 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums sm:rounded-lg ${
                      active
                        ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                        : 'border border-[#2C1E1A]/12 bg-white text-[#6A5850] hover:bg-[#F3EDE3] hover:text-[#2C1E1A] lg:border-transparent lg:bg-transparent'
                    }`}
                  >
                    {isTe ? CATEGORY_META[cat].teShortLabel : CATEGORY_META[cat].shortLabel} (
                    {categoryCounts[cat] ?? 0})
                  </button>
                );
              })}
            </div>

            {canScrollRight && (
              <button
                type="button"
                aria-label="Scroll categories right"
                onClick={() => scrollCategoryRailBy(180)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2C1E1A]/18 bg-white text-[#2C1E1A] shadow-xs transition-colors hover:border-[#B85D3B] hover:text-[#B85D3B] cursor-pointer lg:hidden"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Non-Sticky Dietary Filter Row + Language Toggle + Item Count */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pb-1 sm:border-b sm:border-[#2C1E1A]/10 sm:pb-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" aria-label="Dietary filters">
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
                      ? 'bg-[#4F614C] text-[#FAF7F2]'
                      : 'border border-[#2C1E1A]/15 bg-white text-[#6A5850] hover:border-[#4F614C] hover:text-[#2C1E1A]'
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
                className="inline-flex h-8 items-center rounded-lg border border-[#2C1E1A]/15 bg-white p-0.5 text-[11px] font-semibold"
                role="group"
                aria-label="Menu language"
              >
                <button
                  type="button"
                  aria-pressed={lang === 'en'}
                  onClick={() => onLangChange('en')}
                  className={`h-full rounded-md px-2 cursor-pointer ${
                    lang === 'en' ? 'bg-[#2C1E1A] text-[#FAF7F2]' : 'text-[#6A5850]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  aria-pressed={lang === 'te'}
                  onClick={() => onLangChange('te')}
                  className={`h-full rounded-md px-2 cursor-pointer ${
                    lang === 'te' ? 'bg-[#2C1E1A] text-[#FAF7F2]' : 'text-[#6A5850]'
                  }`}
                >
                  తెలుగు
                </button>
              </div>
            )}
            <span className="shrink-0 text-xs font-medium text-[#6A5850] tabular-nums">
              {filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {/* Active Category Editorial Note */}
        {category !== 'all' && (
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 sm:mt-5">
            <p className="text-xs text-[#6A5850] sm:text-sm">
              <span className="font-serif-editorial text-base font-semibold text-[#2C1E1A] mr-2 sm:text-lg">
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
                <div className="h-28 w-full rounded-xl bg-[#EFE8DC] sm:aspect-[4/5] sm:h-auto" />
                <div className="mt-3 h-4 w-1/3 rounded bg-[#EFE8DC]" />
                <div className="mt-2 h-5 w-3/4 rounded bg-[#EFE8DC]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-xl border border-[#A63A24]/25 bg-white p-8 text-center">
            <p className="font-serif-editorial text-xl text-[#2C1E1A]">Could not load today’s menu</p>
            <p className="mt-2 text-sm text-[#6A5850]">{error}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-5 rounded-lg bg-[#B85D3B] px-5 py-2.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#9B4B2E] cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="mt-4 pb-24 sm:mt-6 sm:pb-0">
            <div className="rounded-xl border border-[#2C1E1A]/10 bg-[#F3EDE3]/55 px-5 py-7 text-center sm:px-6 sm:py-10">
              <p className="font-serif-editorial text-xl text-[#2C1E1A]">
                No bakes match those filters
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#6A5850]">
                {category !== 'all' && dietary !== 'all'
                  ? `No ${DIETARY_FILTERS.find((f) => f.key === dietary)?.label.toLowerCase()} items in ${CATEGORY_META[category].label}. Clear the dietary filter or browse all ${products.length} fresh bakes.`
                  : `Try clearing your search or switching categories to see all ${products.length} fresh items.`}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {category !== 'all' && dietary !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setDietary('all')}
                    className="rounded-lg bg-[#B85D3B] px-5 py-2.5 text-xs font-semibold text-[#FAF7F2] transition-colors hover:bg-[#9B4B2E] cursor-pointer"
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
                  className="rounded-lg border border-[#2C1E1A]/25 bg-white px-5 py-2.5 text-xs font-semibold text-[#2C1E1A] transition-colors hover:border-[#2C1E1A] cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            </div>
          </div>
        ) : displayMode === 'ledger' ? (
          /* Editorial Menu Rate Card Table (Direct Net Counter Rates) */
          <div className="mt-6 overflow-x-auto rounded-xl border border-[#2C1E1A]/12 bg-white sm:mt-8">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#2C1E1A]/15 bg-[#F3EDE3]/80 text-xs font-semibold text-[#2C1E1A]">
                  <th className="px-3 py-3 sm:px-4">Item Name</th>
                  <th className="px-3 py-3 sm:px-4">Variant</th>
                  <th className="hidden px-4 py-3 md:table-cell">Category</th>
                  <th className="px-3 py-3 text-right sm:px-4">Price (₹)</th>
                  <th className="px-3 py-3 text-right sm:px-4">Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2C1E1A]/10">
                {filteredProducts.flatMap((product) =>
                  product.variants.map((variant) => {
                    const soldOut =
                      !product.isAvailable ||
                      (variant.stockRemaining !== null && variant.stockRemaining <= 0);
                    return (
                      <tr key={variant.id} className="hover:bg-[#FAF7F2]">
                        <td className="px-3 py-3 sm:px-4">
                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="font-serif-editorial text-sm font-medium text-[#2C1E1A] hover:text-[#B85D3B] cursor-pointer text-left sm:text-base"
                          >
                            {product.name}
                          </button>
                          <p className="text-[10px] text-[#4F614C] sm:text-[11px]">
                            {product.isVegan
                              ? 'Vegan'
                              : product.isEgglessAvailable
                                ? 'Eggless'
                                : product.name.toLowerCase().includes('chicken')
                                  ? 'Non-Veg'
                                  : 'With Egg'}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-xs text-[#6A5850] whitespace-nowrap sm:px-4">
                          {variant.label}
                        </td>
                        <td className="hidden px-4 py-3 text-xs text-[#6A5850] whitespace-nowrap md:table-cell">
                          {CATEGORY_META[product.category]?.shortLabel}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-[#2C1E1A] tabular-nums whitespace-nowrap sm:px-4">
                          {formatINR(variant.pricePaise)}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap sm:px-4">
                          <button
                            type="button"
                            disabled={soldOut}
                            onClick={() => onQuickAdd(product, variant)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                              soldOut
                                ? 'border border-[#2C1E1A]/15 text-[#6A5850] cursor-not-allowed'
                                : 'bg-[#B85D3B] text-[#FAF7F2] hover:bg-[#9B4B2E] cursor-pointer'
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
            <div className="mt-3.5 grid grid-cols-1 gap-3 sm:mt-9 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-12 lg:grid-cols-3">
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
              <div className="mt-8 flex flex-col items-center border-t border-[#2C1E1A]/10 pt-6 text-center sm:mt-10 sm:pt-8">
                <p className="text-xs text-[#6A5850] tabular-nums">
                  Showing {visibleProducts.length} of {filteredProducts.length} fresh bakes
                </p>
                <div className="mt-4 flex w-full flex-col items-stretch justify-center gap-2.5 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAllInAllTab(true)}
                    className="h-11 rounded-xl bg-[#2C1E1A] px-6 text-xs font-semibold tracking-wide text-[#FAF7F2] transition-colors hover:bg-[#B85D3B] cursor-pointer sm:rounded-lg"
                  >
                    Show All {filteredProducts.length} Items
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('ledger')}
                    className="h-11 rounded-xl border border-[#2C1E1A]/25 bg-white px-6 text-xs font-semibold tracking-wide text-[#2C1E1A] transition-colors hover:border-[#2C1E1A] cursor-pointer sm:rounded-lg"
                  >
                    Open Full Rate Card
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* SECTION 3: Visit Gurukrupa Bakery, Chirala */}
      <section
        id="craft"
        aria-labelledby="craft-heading"
        className="scroll-mt-16 border-t border-[#2C1E1A]/10 bg-[#F3EDE3]/55"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-5">
            <div className="h-[260px] overflow-hidden rounded-2xl bg-[#EFE8DC] sm:h-[340px] lg:h-full">
              <img
                src={HERO_FEATURE_IMAGES.secondary}
                alt="Fresh golden puffs baked hot at Gurukrupa Bakery Chirala"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-medium text-[#6A5850]">{SHOP_INFO.name} · Chirala</p>
            <h2
              id="craft-heading"
              className="mt-2 font-serif-editorial text-2xl font-semibold text-[#2C1E1A] sm:text-4xl"
            >
              Fresh batches from dawn, honest rates at every counter.
            </h2>

            <div className="mt-6 space-y-5 border-t border-[#2C1E1A]/10 pt-5 sm:mt-8 sm:space-y-6 sm:pt-6">
              <div>
                <h3 className="font-serif-editorial text-lg font-semibold text-[#2C1E1A]">
                  01. Chilled Cool Cakes & 100% Eggless Celebration Sponges
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#6A5850]">
                  Red Velvet, Black Forest, Blueberry, Mango, Green Apple, Butterscotch, and Chocolate cool cakes whipped fresh in 500g and 1 Kg with dedicated eggless options.
                </p>
              </div>
              <div>
                <h3 className="font-serif-editorial text-lg font-semibold text-[#2C1E1A]">
                  02. Hot Oven Puffs, Osmania Biscuits & Evening Snacks
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#6A5850]">
                  Flaky paneer, curry, egg, chicken, boost, and sweet puffs leave the deck hot every hour alongside Osmania, Karachi, ragi, butter biscuits, dilpasand, tea rusks, and crispy gottalu.
                </p>
              </div>
              <div>
                <h3 className="font-serif-editorial text-lg font-semibold text-[#2C1E1A]">
                  03. Visit or Call Our Chirala Counter
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#6A5850]">
                  {SHOP_INFO.fullAddress}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-[#2C1E1A]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#B85D3B]" aria-hidden="true" />
                    <span>Open daily {SHOP_INFO.hours}</span>
                  </span>
                  <a
                    href={`tel:+91${SHOP_INFO.phoneRaw}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#B85D3B] hover:underline tabular-nums"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{SHOP_INFO.phone}</span>
                  </a>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  {onOpenBulkInquiry && (
                    <button
                      type="button"
                      onClick={onOpenBulkInquiry}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#B85D3B] px-4 text-xs font-semibold text-[#FAF7F2] hover:bg-[#9B4B2E] cursor-pointer sm:rounded-lg"
                    >
                      <CakeSlice className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isTe ? 'బల్క్ / కస్టమ్ కేక్ ఆర్డర్' : 'Request Custom / Bulk Cake'}</span>
                    </button>
                  )}
                  <a
                    href={buildWhatsAppUrl(
                      `Hi ${SHOP_INFO.name}! I have a question about today's fresh menu or cake availability.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#256D46]/40 bg-white px-4 text-xs font-semibold text-[#256D46] hover:bg-[#256D46]/5 sm:rounded-lg"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>WhatsApp Counter</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
