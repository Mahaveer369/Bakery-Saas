import { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CakeSlice,
  ChevronDown,
  Clock,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Tag,
  X,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  CATEGORY_META,
  CATEGORY_ORDER,
  DEFAULT_STORE_CONFIG,
  describePromoScope,
  formatINR,
  SHOP_INFO,
  validatePinCode,
} from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
import type {
  Product,
  ProductCategory,
  ProductVariant,
  PromoRule,
  RecentOrderSummary,
  StoreConfig,
} from '../lib/types';
import { buildCartLineKey, useCartStore } from '../store/useCartStore';
import { EditorialHero } from './EditorialHero';
import { HeroCakeBuilder } from './HeroCakeBuilder';
import { ProductCard } from './ProductCard';

interface StorefrontViewProps {
  products: Product[];
  loading: boolean;
  error: string | null;
  storeConfig?: StoreConfig;
  activeCategory?: 'all' | ProductCategory;
  onCategoryChange?: (category: 'all' | ProductCategory) => void;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  lang?: 'en' | 'te';
  activePromoRule?: PromoRule | null;
  onClearPromo?: () => void;
  recentOrders?: RecentOrderSummary[];
  onReorder?: (summary: RecentOrderSummary) => void;
  onTrackRecentOrder?: (orderNumber: string, trackingToken: string) => void;
  onOpenBulkInquiry?: () => void;
  onRetryLoad: () => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variant: ProductVariant) => void;
  onHeroAddToBag: (payload: {
    product: Product;
    variant: ProductVariant;
    quantity: number;
    isEggless: boolean;
    customMessage: string;
  }) => void;
  onGoToTrack: () => void;
  onOpenQrPage?: () => void;
}

type SortMode = 'menu' | 'price_asc' | 'price_desc';
type DisplayMode = 'pictures' | 'list';

const INITIAL_ALL_LIMIT = 18;

export function StorefrontView({
  products,
  loading,
  error,
  storeConfig = DEFAULT_STORE_CONFIG,
  activeCategory,
  onCategoryChange,
  searchQuery: externalSearch,
  onSearchQueryChange,
  lang = 'en',
  activePromoRule = null,
  onClearPromo,
  recentOrders = [],
  onReorder,
  onTrackRecentOrder,
  onOpenBulkInquiry,
  onRetryLoad,
  onSelectProduct,
  onQuickAdd,
  onHeroAddToBag,
  onGoToTrack,
  onOpenQrPage,
}: StorefrontViewProps) {
  const [internalCategory, setInternalCategory] = useState<'all' | ProductCategory>('cool_cakes');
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

  const [internalSearch, setInternalSearch] = useState('');
  const searchQuery = externalSearch ?? internalSearch;
  const setSearchQuery = onSearchQueryChange ?? setInternalSearch;

  const [egglessOnly, setEgglessOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('menu');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('pictures');
  const [showAllInAllTab, setShowAllInAllTab] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinResult, setPinResult] = useState<ReturnType<typeof validatePinCode> | null>(null);

  const cartItems = useCartStore((s) => s.items);
  const updateCartQty = useCartStore((s) => s.updateQuantity);

  // Strictly hide items that father switched OFF in /adminmama
  const availableProducts = useMemo(
    () => products.filter((p) => p.isAvailable),
    [products]
  );

  // Category circles using live real product thumbnails (only show categories with visible items)
  const visibleCategories = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => {
      const catItems = availableProducts.filter((p) => p.category === cat);
      return {
        category: cat,
        items: catItems,
        thumb: catItems[0] ? resolveProductImage(catItems[0].imageUrl) : '',
      };
    }).filter((entry) => entry.items.length > 0);
  }, [availableProducts]);

  // If the currently selected category becomes empty after father hides items, fall back gracefully
  const effectiveCategory: 'all' | ProductCategory = useMemo(() => {
    if (searchQuery.trim()) return 'all';
    if (category === 'all') return 'all';
    if (visibleCategories.some((c) => c.category === category)) return category;
    return visibleCategories[0]?.category ?? 'all';
  }, [category, searchQuery, visibleCategories]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = availableProducts.filter((p) => {
      if (effectiveCategory !== 'all' && p.category !== effectiveCategory) return false;
      if (egglessOnly && !(p.isVegan || p.isEgglessAvailable)) return false;
      if (q) {
        const hay = `${p.name} ${p.description} ${CATEGORY_META[p.category]?.label ?? ''} ${p.tastingNotes}`.toLowerCase();
        if (!hay.includes(q)) return false;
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
    return list;
  }, [availableProducts, effectiveCategory, egglessOnly, searchQuery, sortMode]);

  const displayedProducts = useMemo(() => {
    if (
      effectiveCategory === 'all' &&
      !searchQuery.trim() &&
      !egglessOnly &&
      !showAllInAllTab
    ) {
      return filteredProducts.slice(0, INITIAL_ALL_LIMIT);
    }
    return filteredProducts;
  }, [effectiveCategory, searchQuery, egglessOnly, showAllInAllTab, filteredProducts]);

  const minPricePaise = useMemo(() => {
    const prices = filteredProducts.flatMap((p) => p.variants.map((v) => v.pricePaise));
    return prices.length > 0 ? Math.min(...prices) : 0;
  }, [filteredProducts]);

  const scrollToMenu = () => {
    document.getElementById('menu')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const sectionTitle = searchQuery.trim()
    ? lang === 'te'
      ? `"${searchQuery.trim()}" ఫలితాలు`
      : `Results for "${searchQuery.trim()}"`
    : effectiveCategory === 'all'
      ? lang === 'te'
        ? 'చిరాలలో మా పూర్తి మెనూ'
        : 'Full Menu in Chirala'
      : lang === 'te'
        ? `${CATEGORY_META[effectiveCategory].teShortLabel} — చిరాల`
        : `${CATEGORY_META[effectiveCategory].shortLabel} in Chirala`;

  const sectionDesc = searchQuery.trim()
    ? `${filteredProducts.length} fresh item${filteredProducts.length === 1 ? '' : 's'} found`
    : effectiveCategory === 'all'
      ? lang === 'te'
        ? 'తాజా కేక్స్, పఫ్స్, బ్రెడ్స్ మరియు బిస్కెట్లు.'
        : 'Freshly baked cakes, hot puffs, breads and biscuits daily.'
      : CATEGORY_META[effectiveCategory].description;

  const handlePinCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setPinResult(validatePinCode(pinInput));
  };

  return (
    <div className="bg-[#FFF9FB] min-h-screen">
      {/* Store paused notice (only when father pauses orders in admin) */}
      {!storeConfig.isOpen && (
        <div
          role="alert"
          className="relative z-30 mx-auto max-w-[1200px] px-4 pt-3 sm:px-6"
        >
          <div className="flex items-start gap-2.5 rounded-2xl bg-[#3B1F27] px-4 py-3 text-sm text-white shadow-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F7B7C9]" aria-hidden="true" />
            <p className="leading-snug">{storeConfig.closedMessage}</p>
          </div>
        </div>
      )}

      {/* WOW Editorial Patisserie Hero */}
      <EditorialHero
        availableProducts={availableProducts}
        storeConfig={storeConfig}
        lang={lang}
        onExploreMenu={scrollToMenu}
        onViewRateCard={() => {
          setDisplayMode('list');
          scrollToMenu();
        }}
        onSelectFeaturedCake={onSelectProduct}
      />

      {/* Slim active QR Offer confirmation bar (shown only when a promo code is active) */}
      {activePromoRule && (
        <div className="mx-auto max-w-[1200px] px-4 pt-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FDE9EE] px-4 py-2.5 ring-1 ring-[#F7B7C9]">
            <div className="flex items-center gap-2.5 text-sm text-[#3B1F27]">
              <Tag className="h-4 w-4 shrink-0 text-[#B5355D]" aria-hidden="true" />
              <span>
                <strong className="font-bold text-[#B5355D]">{activePromoRule.code}</strong>{' '}
                applied — {activePromoRule.label}{' '}
                <span className="text-[#6E4A55]">
                  ({describePromoScope(activePromoRule)})
                </span>
              </span>
            </div>
            {onClearPromo && (
              <button
                type="button"
                onClick={onClearPromo}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[#6E4A55] hover:bg-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
        </div>
      )}

      {/* Circular Category Strip matching attached mockup */}
      <section
        id="menu"
        aria-label="Menu categories"
        className="scroll-mt-[58px] sm:scroll-mt-[72px] border-b border-[#3B1522]/8 bg-[#FFF9FB] pt-6 pb-5"
      >
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="no-scrollbar flex items-start gap-4 overflow-x-auto pb-1 sm:justify-center sm:gap-7">
            {visibleCategories.map(({ category: cat, thumb }) => {
              const active = effectiveCategory === cat && !searchQuery.trim();
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategory(cat);
                    setShowAllInAllTab(false);
                  }}
                  className="group flex shrink-0 flex-col items-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D44A74]"
                >
                  <span
                    className={`h-[66px] w-[66px] overflow-hidden rounded-full bg-[#FDE9EE] p-0.5 transition-all sm:h-[76px] sm:w-[76px] ${
                      active
                        ? 'ring-[2.5px] ring-[#D44A74] ring-offset-2 ring-offset-white'
                        : 'ring-1 ring-[#3B1F27]/12 group-hover:ring-[#EB6B8F]'
                    }`}
                  >
                    <img
                      src={thumb}
                      alt=""
                      loading="eager"
                      className="h-full w-full rounded-full object-cover"
                    />
                  </span>
                  <span
                    className={`whitespace-nowrap text-[12px] leading-none sm:text-[13px] ${
                      active ? 'font-bold text-[#B5355D]' : 'font-medium text-[#3B1F27]'
                    }`}
                  >
                    {lang === 'te'
                      ? CATEGORY_META[cat].teShortLabel
                      : CATEGORY_META[cat].shortLabel}
                  </span>
                </button>
              );
            })}

            {visibleCategories.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategory('all');
                }}
                className="group flex shrink-0 flex-col items-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D44A74]"
              >
                <span
                  className={`flex h-[66px] w-[66px] items-center justify-center rounded-full bg-[#FFF5F8] text-xs font-bold text-[#B5355D] transition-all sm:h-[76px] sm:w-[76px] sm:text-sm ${
                    effectiveCategory === 'all' && !searchQuery.trim()
                      ? 'ring-[2.5px] ring-[#D44A74] ring-offset-2 ring-offset-white'
                      : 'ring-1 ring-[#3B1F27]/12 group-hover:ring-[#EB6B8F]'
                  }`}
                >
                  {availableProducts.length}
                </span>
                <span
                  className={`whitespace-nowrap text-[12px] leading-none sm:text-[13px] ${
                    effectiveCategory === 'all' && !searchQuery.trim()
                      ? 'font-bold text-[#B5355D]'
                      : 'font-medium text-[#3B1F27]'
                  }`}
                >
                  {lang === 'te' ? 'అన్నీ' : 'All items'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Category Catalog Section */}
      <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 sm:py-11 lg:px-8">
        <div className="flex flex-col gap-2">
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#3B1F27] sm:text-[36px]">
            {sectionTitle}
          </h2>
          <p className="max-w-2xl text-[14px] leading-relaxed text-[#6E4A55] sm:text-[15px]">
            {sectionDesc}
            {minPricePaise > 0 && !searchQuery.trim() && (
              <> From <strong className="font-semibold text-[#3B1F27] tabular-nums">{formatINR(minPricePaise)}</strong>.</>
            )}
          </p>
        </div>

        {/* Clean Filter, Search & View Bar */}
        <div className="mt-5 flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Compact inline search */}
          <div className="relative w-full sm:w-[230px]">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E4A55]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'te' ? 'మెనూలో వెతకండి' : 'Search cakes, puffs…'}
              aria-label="Search menu items"
              className="min-h-[42px] w-full rounded-full bg-white pl-9 pr-8 text-xs font-medium text-[#3B1522] placeholder:text-[#6E4A55]/75 shadow-[0_2px_10px_rgba(59,21,34,0.05)] ring-1 ring-[#3B1522]/10 focus:outline-none focus:ring-2 focus:ring-[#B43662]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[#6E4A55] hover:bg-[#FDE9EE] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Everything / Eggless */}
          <div
            className="inline-flex rounded-full bg-white p-1 shadow-[0_2px_10px_rgba(59,31,39,0.05)] ring-1 ring-[#3B1F27]/10"
            role="group"
            aria-label="Filter eggless items"
          >
            <button
              type="button"
              onClick={() => setEgglessOnly(false)}
              className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                !egglessOnly
                  ? 'bg-[#FDE9EE] text-[#B5355D]'
                  : 'text-[#3B1F27] hover:bg-[#FFF5F8]'
              }`}
            >
              {lang === 'te' ? 'అన్నీ' : 'Everything'}
            </button>
            <button
              type="button"
              onClick={() => setEgglessOnly(true)}
              className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                egglessOnly
                  ? 'bg-[#FDE9EE] text-[#B5355D]'
                  : 'text-[#3B1F27] hover:bg-[#FFF5F8]'
              }`}
            >
              {lang === 'te' ? 'ఎగ్‌లెస్' : 'Eggless'}
            </button>
          </div>

          {/* Sort select with balanced chevron spacing */}
          <div className="relative">
            <select
              aria-label="Sort menu items"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="min-h-[42px] appearance-none rounded-full bg-white pl-4 pr-9 text-xs font-semibold text-[#3B1F27] shadow-[0_2px_10px_rgba(59,31,39,0.05)] ring-1 ring-[#3B1F27]/10 focus:outline-none focus:ring-2 focus:ring-[#D44A74] cursor-pointer"
            >
              <option value="menu">{lang === 'te' ? 'మెనూ వరుస' : 'Menu order'}</option>
              <option value="price_asc">{lang === 'te' ? 'తక్కువ ధర ముందు' : 'Price: Low to high'}</option>
              <option value="price_desc">{lang === 'te' ? 'ఎక్కువ ధర ముందు' : 'Price: High to low'}</option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E4A55]"
              aria-hidden="true"
            />
          </div>

          {/* Pictures / Price list */}
          <div
            className="inline-flex rounded-full bg-white p-1 shadow-[0_2px_10px_rgba(59,31,39,0.05)] ring-1 ring-[#3B1F27]/10"
            role="group"
            aria-label="Toggle display mode"
          >
            <button
              type="button"
              onClick={() => setDisplayMode('pictures')}
              className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                displayMode === 'pictures'
                  ? 'bg-[#FDE9EE] text-[#B5355D]'
                  : 'text-[#3B1F27] hover:bg-[#FFF5F8]'
              }`}
            >
              {lang === 'te' ? 'ఫోటోలు' : 'Pictures'}
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('list')}
              className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                displayMode === 'list'
                  ? 'bg-[#FDE9EE] text-[#B5355D]'
                  : 'text-[#3B1F27] hover:bg-[#FFF5F8]'
              }`}
            >
              {lang === 'te' ? 'ధరల పట్టిక' : 'Price list'}
            </button>
          </div>

          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#FDE9EE] px-3.5 text-xs font-semibold text-[#B5355D] hover:bg-[#F7B7C9]/60 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear search
            </button>
          )}
        </div>

        {/* Content states */}
        {loading ? (
          <div className="mt-7 grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="animate-pulse">
                <div className="aspect-[4/3.6] w-full rounded-2xl bg-[#FDE9EE]" />
                <div className="mt-2.5 h-4 w-3/4 rounded bg-[#FDE9EE]" />
                <div className="mt-1.5 h-3.5 w-1/3 rounded bg-[#FDE9EE]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl bg-white p-8 text-center ring-1 ring-[#3B1F27]/10">
            <p className="text-base font-bold text-[#3B1F27]">Could not load today’s menu</p>
            <p className="mt-1 text-sm text-[#6E4A55]">{error}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-4 inline-flex h-10 items-center rounded-full bg-[#D44A74] px-5 text-sm font-semibold text-white hover:bg-[#B5355D] cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="mt-8 rounded-2xl bg-white p-10 text-center ring-1 ring-[#3B1F27]/10">
            <p className="text-lg font-bold text-[#3B1F27]">No items match right now</p>
            <p className="mt-1 text-sm text-[#6E4A55]">
              {searchQuery.trim()
                ? 'Try another search word or clear filters.'
                : 'Check back soon or pick another category above.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setEgglessOnly(false);
                setCategory('all');
              }}
              className="mt-4 inline-flex h-10 items-center rounded-full bg-[#FDE9EE] px-5 text-sm font-semibold text-[#B5355D] hover:bg-[#F7B7C9]/70 cursor-pointer"
            >
              Show full menu
            </button>
          </div>
        ) : displayMode === 'pictures' ? (
          <div className="mt-7 grid grid-cols-2 gap-x-3.5 gap-y-6 sm:gap-x-6 sm:gap-y-8 md:grid-cols-3">
            {displayedProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onSelect={onSelectProduct}
                onQuickAdd={onQuickAdd}
              />
            ))}
          </div>
        ) : (
          /* Clean tabular Price List view */
          <div className="mt-7 overflow-hidden rounded-2xl bg-white shadow-[0_6px_24px_rgba(59,31,39,0.06)] ring-1 ring-[#3B1F27]/8">
            <div className="divide-y divide-[#3B1F27]/8">
              {displayedProducts.map((product) => {
                const isVeg = product.isVegan || product.isEgglessAvailable;
                return (
                  <div
                    key={product.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={resolveProductImage(product.imageUrl)}
                        alt=""
                        loading="lazy"
                        className="h-12 w-12 shrink-0 rounded-xl object-cover bg-[#FDE9EE]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[2px] border ${
                              isVeg ? 'border-[#1F7A3E]' : 'border-[#9B2C2C]'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isVeg ? 'bg-[#1F7A3E]' : 'bg-[#9B2C2C]'
                              }`}
                            />
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="truncate text-left text-sm font-bold text-[#3B1F27] hover:text-[#B5355D] cursor-pointer"
                          >
                            {product.name}
                          </button>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#6E4A55]">
                          {CATEGORY_META[product.category].shortLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      {product.variants.map((variant) => {
                        const out = variant.stockRemaining !== null && variant.stockRemaining <= 0;
                        const defaultEggless = product.isVegan || product.isEgglessAvailable;
                        const lineKey = buildCartLineKey(variant.id, defaultEggless, '');
                        const line = cartItems.find((i) => i.key === lineKey);
                        return (
                          <div
                            key={variant.id}
                            className="flex items-center gap-2 rounded-full bg-[#FFF5F8] py-1 pl-3 pr-1 ring-1 ring-[#3B1F27]/8"
                          >
                            <span className="text-xs font-medium text-[#6E4A55]">
                              {variant.label}
                            </span>
                            <span className="text-xs font-bold text-[#3B1F27] tabular-nums">
                              {formatINR(variant.pricePaise)}
                            </span>
                            {out ? (
                              <span className="px-2 text-[11px] font-medium text-[#6E4A55]">Out</span>
                            ) : line ? (
                              <div className="inline-flex h-7 items-center rounded-full bg-[#D44A74] text-white">
                                <button
                                  type="button"
                                  aria-label={`Remove one ${product.name} ${variant.label}`}
                                  onClick={() => updateCartQty(line.key, -1)}
                                  className="flex h-7 w-7 items-center justify-center rounded-l-full hover:bg-[#B5355D] cursor-pointer"
                                >
                                  <Minus className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <span className="min-w-[1rem] text-center text-xs font-bold tabular-nums">
                                  {line.quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Add one ${product.name} ${variant.label}`}
                                  onClick={() => updateCartQty(line.key, 1)}
                                  className="flex h-7 w-7 items-center justify-center rounded-r-full hover:bg-[#B5355D] cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onQuickAdd(product, variant)}
                                className="inline-flex h-7 items-center rounded-full bg-white px-3 text-[11px] font-bold text-[#3B1F27] ring-1 ring-[#3B1F27]/10 hover:bg-[#D44A74] hover:text-white cursor-pointer"
                              >
                                Add
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Load remaining items button for All tab */}
        {effectiveCategory === 'all' &&
          !searchQuery.trim() &&
          !egglessOnly &&
          !showAllInAllTab &&
          filteredProducts.length > INITIAL_ALL_LIMIT && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setShowAllInAllTab(true)}
                className="inline-flex h-11 items-center rounded-full bg-white px-6 text-sm font-bold text-[#3B1F27] shadow-sm ring-1 ring-[#3B1F27]/15 transition-colors hover:bg-[#FDE9EE] hover:text-[#B5355D] cursor-pointer"
              >
                Show all {filteredProducts.length} items
              </button>
            </div>
          )}
      </section>

      {/* Interactive Birthday Cake Name Builder (sleek below-menu feature) */}
      <HeroCakeBuilder
        availableProducts={availableProducts}
        lang={lang}
        storeOpen={storeConfig.isOpen}
        onAddToBag={onHeroAddToBag}
        onScrollToMenu={scrollToMenu}
      />

      {/* Recent orders quick reorder */}
      {recentOrders.length > 0 && onReorder && (
        <section className="mx-auto max-w-[1200px] px-4 pb-10 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-[#FDE9EE]/70 p-5 ring-1 ring-[#F7B7C9] sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-[#3B1F27]">Order again</h2>
              <button
                type="button"
                onClick={onGoToTrack}
                className="text-xs font-semibold text-[#B5355D] hover:underline cursor-pointer"
              >
                Track order
              </button>
            </div>
            <div className="no-scrollbar mt-4 flex gap-3 overflow-x-auto pb-1">
              {recentOrders.slice(0, 4).map((ro) => (
                <div
                  key={ro.orderNumber}
                  className="flex min-w-[240px] flex-col justify-between rounded-2xl bg-white p-4 ring-1 ring-[#3B1F27]/8"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#3B1F27]">
                        {ro.orderNumber}
                      </span>
                      <span className="text-xs font-bold text-[#3B1F27] tabular-nums">
                        {formatINR(ro.totalPaise)}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-[#6E4A55]">
                      {ro.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onReorder(ro)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-[#D44A74] text-xs font-semibold text-white hover:bg-[#B5355D] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Reorder
                    </button>
                    {onTrackRecentOrder && (
                      <button
                        type="button"
                        onClick={() => onTrackRecentOrder(ro.orderNumber, ro.trackingToken)}
                        className="inline-flex h-8 items-center rounded-full bg-[#FFF5F8] px-3 text-xs font-semibold text-[#3B1F27] ring-1 ring-[#3B1F27]/10 hover:bg-[#FDE9EE] cursor-pointer"
                      >
                        Status
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Visit us & Local Delivery Check */}
      <section
        id="visit-us"
        className="scroll-mt-20 border-t border-[#3B1F27]/8 bg-white py-12 sm:py-16"
      >
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 px-4 sm:px-6 md:grid-cols-12 lg:px-8">
          <div className="md:col-span-7">
            <h2 className="text-2xl font-extrabold tracking-tight text-[#3B1F27] sm:text-3xl">
              {lang === 'te' ? 'చిరాలలో మా బేకరీని సందర్శించండి' : 'Visit Gurukrupa Bakery'}
            </h2>
            <p className="mt-2.5 flex items-start gap-2 text-sm leading-relaxed text-[#6E4A55] sm:text-base">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-[#D44A74]" aria-hidden="true" />
              <span>{SHOP_INFO.fullAddress}</span>
            </p>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#3B1F27]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#D44A74]" aria-hidden="true" />
                Open daily {SHOP_INFO.hours}
              </span>
              <a
                href={`tel:+91${SHOP_INFO.phoneRaw}`}
                className="inline-flex items-center gap-1.5 font-semibold hover:text-[#B5355D]"
              >
                <Phone className="h-4 w-4 text-[#D44A74]" aria-hidden="true" />
                <span className="tabular-nums">{SHOP_INFO.phone}</span>
              </a>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="https://www.google.com/maps/search/?api=1&query=Gurukrupa+Bakery+Opp+HDFC+Bank+Muntha+Vari+Centre+Chirala+523155"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-[#3B1F27] px-5 text-sm font-semibold text-white hover:bg-[#522C37]"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Get directions
              </a>
              <a
                href={buildWhatsAppUrl(`Hi ${SHOP_INFO.name}! I'd like to place an order.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1F7A3E] px-5 text-sm font-semibold text-white hover:bg-[#176130]"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                WhatsApp us
              </a>
              {onOpenBulkInquiry && (
                <button
                  type="button"
                  onClick={onOpenBulkInquiry}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-[#FDE9EE] px-5 text-sm font-semibold text-[#B5355D] hover:bg-[#F7B7C9]/70 cursor-pointer"
                >
                  <CakeSlice className="h-4 w-4" aria-hidden="true" />
                  Bulk / wedding cakes
                </button>
              )}
            </div>
          </div>

          {/* Chirala Delivery PIN Checker + Direct Website QR */}
          <div className="space-y-4 md:col-span-5">
            <div className="rounded-3xl bg-[#FFF5F8] p-5 ring-1 ring-[#F7B7C9] sm:p-6">
              <h3 className="text-base font-bold text-[#3B1522]">Check Chirala delivery PIN</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#6E4A55]">
                Free delivery above {formatINR(storeConfig.freeDeliveryThresholdPaise)}. Pickup at Muntha Vari Centre is always free.
              </p>
              <form onSubmit={handlePinCheck} className="mt-3.5 flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="e.g. 523155"
                  aria-label="Chirala delivery PIN code"
                  className="h-11 flex-1 rounded-full bg-white px-4 text-sm font-medium text-[#3B1522] ring-1 ring-[#3B1522]/12 focus:outline-none focus:ring-2 focus:ring-[#B43662]"
                />
                <button
                  type="submit"
                  className="h-11 rounded-full bg-[#4A1C2A] px-5 text-sm font-bold text-white hover:bg-[#3B1522] cursor-pointer"
                >
                  Check
                </button>
              </form>
              {pinResult && (
                <p
                  className={`mt-3 text-xs font-semibold ${
                    pinResult.serviceable ? 'text-[#1F7A3E]' : 'text-[#9B2C2C]'
                  }`}
                >
                  {pinResult.message}
                </p>
              )}
            </div>

            {/* Scannable Website QR Card */}
            <div className="flex items-center gap-4 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-[#3B1522]/10">
              <img
                src="/gurukrupa-website-qr.png"
                alt="QR code to open gurukrupabakery.in"
                loading="lazy"
                className="h-20 w-20 shrink-0 rounded-xl bg-[#FFF6F9] p-1 ring-1 ring-[#3B1522]/10"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-[#3B1522]">Shop QR Code</p>
                <p className="mt-0.5 text-xs text-[#6E4A55]">
                  Scan to open gurukrupabakery.in on any phone.
                </p>
                {onOpenQrPage && (
                  <button
                    type="button"
                    onClick={onOpenQrPage}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#B43662] hover:underline cursor-pointer"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    Download or print poster →
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
