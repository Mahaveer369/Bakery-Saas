import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Shield, ShoppingBag } from 'lucide-react';
import { BulkInquiryModal } from './components/BulkInquiryModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { Footer } from './components/Footer';
import { Header, type AppView } from './components/Header';
import { KitchenAdminView } from './components/KitchenAdminView';
import { OrderTrackingView } from './components/OrderTrackingView';
import { ProductCustomizerModal } from './components/ProductCustomizerModal';
import { StorefrontView } from './components/StorefrontView';
import {
  applyProductPatch,
  applyVariantPatch,
  buildCatalogUrl,
  type CatalogMutationPatch,
  readCachedCatalogSnapshot,
  removeProductFromList,
  subscribeCrossTabCatalogSignal,
  writeCachedCatalogSnapshot,
} from './lib/catalogSync';
import {
  calculateOrderPricing,
  DEFAULT_STORE_CONFIG,
  formatINR,
  SHOP_INFO,
} from './lib/pricing';
import { readRecentOrders } from './lib/recentOrders';
import {
  buildLiveJsonLdGraph,
  buildPageMeta,
  getCategoryPath,
  parseCategorySlugFromPath,
  PRIMARY_ORIGIN,
  serializeJsonLdSafely,
} from './lib/seoSchema';
import { INITIAL_STATIC_CATALOG } from './lib/staticCatalog';
import type {
  Product,
  ProductCategory,
  ProductVariant,
  RecentOrderSummary,
  StoreConfig,
} from './lib/types';
import { useCartStore } from './store/useCartStore';

function isAdminPath(pathname: string): boolean {
  return /^\/adminmama\/?$/i.test(pathname);
}

export function App() {
  const initialSnapshotRef = useRef(readCachedCatalogSnapshot());
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [activeView, setActiveView] = useState<AppView>('storefront');
  const [products, setProducts] = useState<Product[]>(
    () => initialSnapshotRef.current?.products ?? INITIAL_STATIC_CATALOG
  );
  const [storeConfig, setStoreConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [lang, setLang] = useState<'en' | 'te'>(() => {
    if (typeof window === 'undefined') return 'en';
    try {
      return window.localStorage.getItem('gurukrupa_lang') === 'te' ? 'te' : 'en';
    } catch {
      return 'en';
    }
  });
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>(() => readRecentOrders());
  const [bulkModalOpen, setBulkModalOpen] = useState(false);

  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [liveSyncBanner, setLiveSyncBanner] = useState<string | null>(null);

  const [trackedOrderNumber, setTrackedOrderNumber] = useState('');
  const [trackedToken, setTrackedToken] = useState('');
  const lastCatalogVersionRef = useRef<number>(initialSnapshotRef.current?.version ?? 0);
  const hasVerifiedServerVersionRef = useRef<boolean>(false);
  const lastVersionCheckAtRef = useRef<number>(0);

  const { items, isDrawerOpen, fulfillmentType, promoCode, openDrawer, addItem } = useCartStore();
  const cartItemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const adminRoute = isAdminPath(pathname);
  const routeCategory = adminRoute ? null : parseCategorySlugFromPath(pathname);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleLangChange = useCallback((next: 'en' | 'te') => {
    setLang(next);
    try {
      window.localStorage.setItem('gurukrupa_lang', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Keep canonical URL, meta description, title, and live DB-synced JSON-LD synchronized
  useEffect(() => {
    const meta = buildPageMeta(routeCategory, adminRoute);
    const canonicalUrl = `${PRIMARY_ORIGIN}${meta.canonicalPath}`;

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;

    const descMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (descMeta) {
      descMeta.content = meta.description;
    }

    const ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrl) ogUrl.content = canonicalUrl;
    const ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = meta.title;
    const ogDesc = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    if (ogDesc) ogDesc.content = meta.description;
    const twTitle = document.querySelector<HTMLMetaElement>('meta[name="twitter:title"]');
    if (twTitle) twTitle.content = meta.title;
    const twDesc = document.querySelector<HTMLMetaElement>('meta[name="twitter:description"]');
    if (twDesc) twDesc.content = meta.description;

    const robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robotsMeta) {
      robotsMeta.content = adminRoute ? 'noindex, nofollow' : 'index, follow, max-image-preview:large';
    }

    document.title = meta.title;

    if (!adminRoute) {
      const scriptId = 'gurukrupa-live-jsonld';
      let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.id = scriptId;
        scriptEl.type = 'application/ld+json';
        document.head.appendChild(scriptEl);
      }
      scriptEl.textContent = serializeJsonLdSafely(buildLiveJsonLdGraph(products, routeCategory));
    }
  }, [adminRoute, routeCategory, products]);

  const navigatePath = useCallback((nextPath: string, options?: { scrollTop?: boolean }) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
    }
    if (options?.scrollTop !== false) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleCategoryChange = useCallback(
    (nextCategory: 'all' | ProductCategory) => {
      navigatePath(getCategoryPath(nextCategory), { scrollTop: false });
    },
    [navigatePath]
  );

  // Derive selectedProduct from latest products array so live rate updates immediately reflect inside open modal
  const selectedProduct = selectedProductId
    ? products.find((p) => p.id === selectedProductId) ?? null
    : null;

  const fetchCatalog = useCallback(
    async (options?: { silent?: boolean; fresh?: boolean; version?: number | null }) => {
      if (!options?.silent) {
        setLoadingProducts(true);
      }
      setProductsError(null);
      try {
        const url = buildCatalogUrl({
          version: options?.version,
          fresh: options?.fresh,
        });
        const resp = await fetch(url, options?.fresh ? { cache: 'no-store' } : undefined);
        if (!resp.ok) throw new Error('Unable to fetch live menu.');
        const data = (await resp.json()) as {
          products: Product[];
          version?: number;
          updatedAt?: string;
          storeConfig?: StoreConfig;
        };
        if (data.storeConfig) {
          setStoreConfig(data.storeConfig);
        }
        const freshProducts = data.products ?? [];
        if (freshProducts.length > 0) {
          const nextVersion =
            typeof data.version === 'number' && data.version > 0
              ? data.version
              : lastCatalogVersionRef.current || 1;
          lastCatalogVersionRef.current = nextVersion;
          hasVerifiedServerVersionRef.current = true;
          lastVersionCheckAtRef.current = Date.now();
          setProducts(freshProducts);
          writeCachedCatalogSnapshot(nextVersion, freshProducts, data.updatedAt);
          useCartStore.getState().syncCatalogPrices(freshProducts);
        }
      } catch {
        // Keep bundled/cached catalog visible smoothly even if remote API is waking up
        if (!options?.silent && products.length === 0) {
          setProductsError('Unable to load menu right now.');
        }
      } finally {
        if (!options?.silent) {
          setLoadingProducts(false);
        }
      }
    },
    [products.length]
  );

  // Check tiny 40-byte /api/menu-version (no-store) and fetch Edge-cached /api/products?v=<N> ONLY when version changed.
  // Guarantees 0 stale CDN lag after admin edits while keeping 99%+ of menu JSON bytes on Vercel Edge CDN.
  const syncCatalogWithServer = useCallback(
    async (options?: { silent?: boolean; forceCheck?: boolean }) => {
      const now = Date.now();
      if (!options?.forceCheck && now - lastVersionCheckAtRef.current < 3000) {
        return;
      }
      lastVersionCheckAtRef.current = now;
      try {
        const resp = await fetch('/api/menu-version', { cache: 'no-store' });
        if (!resp.ok) {
          if (!hasVerifiedServerVersionRef.current) {
            await fetchCatalog({ silent: options?.silent ?? true });
          }
          return;
        }
        const meta = (await resp.json()) as { version?: number };
        const serverVersion = typeof meta.version === 'number' && meta.version > 0 ? meta.version : 1;
        const needsDownload =
          serverVersion !== lastCatalogVersionRef.current ||
          (!hasVerifiedServerVersionRef.current && initialSnapshotRef.current === null);

        if (needsDownload) {
          await fetchCatalog({ silent: options?.silent ?? true, version: serverVersion });
        } else {
          hasVerifiedServerVersionRef.current = true;
        }
      } catch {
        if (!hasVerifiedServerVersionRef.current) {
          await fetchCatalog({ silent: options?.silent ?? true });
        }
      }
    },
    [fetchCatalog]
  );

  // Immediately verify latest DB catalog version on mount (UI already renders instantly from snapshot/static catalog)
  useEffect(() => {
    void syncCatalogWithServer({ silent: true, forceCheck: true });
  }, [syncCatalogWithServer]);

  // Zero-pressure instant live sync:
  // 1) Cross-tab BroadcastChannel + localStorage signal: <5ms instant sync between /adminmama and / in same browser (works on Vercel!).
  // 2) Localhost persistent Node: instant SSE push.
  // 3) Tab return / focus / mobile bfcache restore: 40-byte /api/menu-version check (3s cooldown, zero idle polling timers).
  useEffect(() => {
    let hideTimer: number | undefined;
    let source: EventSource | null = null;

    const showBanner = (notice: string) => {
      setLiveSyncBanner(notice);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setLiveSyncBanner(null), 5000);
    };

    const unsubscribeCrossTab = subscribeCrossTabCatalogSignal((signal) => {
      if (signal.version > lastCatalogVersionRef.current) {
        void fetchCatalog({ silent: true, version: signal.version });
        if (signal.summary) {
          showBanner(signal.summary);
        }
      }
    });

    const isLocalPersistentServer =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalPersistentServer && typeof EventSource !== 'undefined') {
      source = new EventSource('/api/events/menu');

      const handleMenuUpdate = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(event.data || '{}')) as {
            summary?: string;
            reason?: string;
            version?: number;
          };
          const nextVersion = typeof parsed.version === 'number' ? parsed.version : null;
          void fetchCatalog({
            silent: true,
            version: nextVersion,
            fresh: nextVersion === null,
          });
          const notice = parsed.summary || parsed.reason;
          if (notice) showBanner(notice);
        } catch {
          void fetchCatalog({ silent: true, fresh: true });
        }
      };

      source.addEventListener('menu_updated', handleMenuUpdate as EventListener);
    }

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncCatalogWithServer({ silent: true });
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void syncCatalogWithServer({ silent: true, forceCheck: true });
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      window.clearTimeout(hideTimer);
      unsubscribeCrossTab();
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pageshow', onPageShow);
      source?.close();
    };
  }, [fetchCatalog, syncCatalogWithServer]);

  const handleOpenCart = useCallback(() => {
    openDrawer();
    void syncCatalogWithServer({ silent: true });
  }, [openDrawer, syncCatalogWithServer]);

  const handleAdminMenuChanged = useCallback(
    (patch?: CatalogMutationPatch) => {
      if (patch?.product || patch?.variant || patch?.deletedProductId) {
        setProducts((prev) => {
          let next = prev;
          if (patch.product) {
            next = applyProductPatch(next, patch.product);
          }
          if (patch.variant) {
            next = applyVariantPatch(next, patch.variant);
          }
          if (patch.deletedProductId) {
            next = removeProductFromList(next, patch.deletedProductId);
          }
          const nextVersion =
            typeof patch.version === 'number' && patch.version > 0
              ? patch.version
              : lastCatalogVersionRef.current + 1;
          lastCatalogVersionRef.current = nextVersion;
          hasVerifiedServerVersionRef.current = true;
          lastVersionCheckAtRef.current = Date.now();
          writeCachedCatalogSnapshot(nextVersion, next);
          useCartStore.getState().syncCatalogPrices(next);
          return next;
        });
      }

      if (!patch || patch.forceReload) {
        void fetchCatalog({
          silent: true,
          version: patch?.version ?? null,
          fresh: !patch?.version,
        });
      }
    },
    [fetchCatalog]
  );

  const handleNavigate = (view: AppView, sectionId?: string) => {
    setActiveView(view);
    if (view === 'storefront' && sectionId) {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'auto' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleQuickAdd = (product: Product, variant: ProductVariant) => {
    addItem(
      {
        productId: product.id,
        productSlug: product.slug,
        productName: product.name,
        category: product.category,
        imageUrl: product.imageUrl,
        variantId: variant.id,
        variantLabel: variant.label,
        unitPricePaise: variant.pricePaise,
        taxRateBps: variant.taxRateBps,
        quantity: 1,
        isEggless: product.isVegan || product.isEgglessAvailable,
        customMessage: '',
        leadTimeHours: product.leadTimeHours,
        stockRemaining: variant.stockRemaining,
      },
      { openDrawer: false }
    );
  };

  const handleOrderConfirmed = (orderNumber: string, trackingToken: string) => {
    setTrackedOrderNumber(orderNumber);
    setTrackedToken(trackingToken);
    setActiveView('track');
    void fetchCatalog({ silent: true, fresh: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleReorder = (summary: RecentOrderSummary) => {
    let addedCount = 0;
    let skippedCount = 0;
    for (const prevItem of summary.items) {
      const product = products.find((p) => p.id === prevItem.productId);
      const variant = product?.variants.find((v) => v.id === prevItem.variantId);
      const soldOut =
        !product ||
        !variant ||
        !product.isAvailable ||
        (variant.stockRemaining !== null && variant.stockRemaining <= 0);
      if (soldOut) {
        skippedCount += 1;
        continue;
      }
      addItem(
        {
          productId: product.id,
          productSlug: product.slug,
          productName: product.name,
          category: product.category,
          imageUrl: product.imageUrl,
          variantId: variant.id,
          variantLabel: variant.label,
          unitPricePaise: variant.pricePaise,
          taxRateBps: variant.taxRateBps,
          quantity: prevItem.quantity,
          isEggless: prevItem.isEggless,
          customMessage: prevItem.customMessage ?? '',
          leadTimeHours: product.leadTimeHours,
          stockRemaining: variant.stockRemaining,
        },
        { openDrawer: false }
      );
      addedCount += 1;
    }
    if (addedCount > 0) {
      openDrawer();
      setLiveSyncBanner(
        skippedCount > 0
          ? `Added ${addedCount} item(s) at live rates (${skippedCount} currently unavailable).`
          : `Reordered ${addedCount} item(s) from ${summary.orderNumber} at live rates.`
      );
    } else {
      setLiveSyncBanner(`Items from ${summary.orderNumber} are currently sold out.`);
    }
  };

  const handleTrackRecentOrder = (orderNumber: string, trackingToken: string) => {
    setTrackedOrderNumber(orderNumber);
    setTrackedToken(trackingToken);
    setActiveView('track');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Dedicated standalone Admin Console route: /adminmama (completely separated from customer navigation)
  if (adminRoute) {
    return (
      <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#2C1E1A]">
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Playfair+Display:ital,wght@0,400..700;1,400..600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
        <header className="sticky top-0 z-40 border-b border-[#FAF7F2]/15 bg-[#2C1E1A] text-[#FAF7F2]">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className="h-4 w-4 shrink-0 text-[#E6A484]" aria-hidden="true" />
              <span className="font-serif-editorial text-lg font-semibold tracking-tight truncate">
                {SHOP_INFO.name}
              </span>
              <span className="hidden text-xs text-[#FAF7F2]/65 sm:inline">
                · Admin Console
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigatePath('/')}
              className="inline-flex items-center gap-1.5 border border-[#FAF7F2]/25 px-3 py-1.5 text-xs font-semibold text-[#FAF7F2] transition-colors hover:bg-[#FAF7F2] hover:text-[#2C1E1A] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Storefront</span>
            </button>
          </div>
        </header>

        <main className="flex-1">
          <KitchenAdminView onMenuChanged={handleAdminMenuChanged} />
        </main>
      </div>
    );
  }

  const bagPreviewPricing =
    cartItemCount > 0
      ? calculateOrderPricing({
          items: items.map((i) => ({
            unitPricePaise: i.unitPricePaise,
            quantity: i.quantity,
            taxRateBps: i.taxRateBps,
          })),
          fulfillmentType,
          promoCode,
          storeConfig,
        })
      : null;

  return (
    <div className="shop flex min-h-screen flex-col bg-whip text-ink">
      <Header
        activeView={activeView}
        cartItemCount={cartItemCount}
        onNavigate={handleNavigate}
        onOpenCart={handleOpenCart}
      />

      {liveSyncBanner && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-berry/25 bg-berry/10 px-4 py-2 text-center text-xs font-medium text-ink"
        >
          <span>{liveSyncBanner}</span>
        </div>
      )}

      <div className="flex-1">
        {activeView === 'storefront' && (
          <StorefrontView
            products={products}
            loading={loadingProducts}
            error={productsError}
            storeConfig={storeConfig}
            activeCategory={routeCategory ?? 'all'}
            onCategoryChange={handleCategoryChange}
            lang={lang}
            onLangChange={handleLangChange}
            recentOrders={recentOrders}
            onReorder={handleReorder}
            onTrackRecentOrder={handleTrackRecentOrder}
            onOpenBulkInquiry={() => setBulkModalOpen(true)}
            onRetryLoad={() => void fetchCatalog()}
            onSelectProduct={(product) => setSelectedProductId(product.id)}
            onQuickAdd={handleQuickAdd}
          />
        )}

        {activeView === 'checkout' && (
          <CheckoutView
            storeConfig={storeConfig}
            onRecentOrdersUpdated={setRecentOrders}
            onBackToMenu={() => handleNavigate('storefront', 'menu')}
            onOrderConfirmed={handleOrderConfirmed}
          />
        )}

        {activeView === 'track' && (
          <OrderTrackingView
            initialOrderNumber={trackedOrderNumber}
            initialTrackingToken={trackedToken}
            onBackToMenu={() => handleNavigate('storefront', 'menu')}
          />
        )}
      </div>

      <Footer
        onNavigate={handleNavigate}
        onOpenBulkInquiry={() => setBulkModalOpen(true)}
      />

      {/* Sticky Floating Bag Bar for effortless thumb-first ordering on mobile & desktop */}
      {activeView === 'storefront' && cartItemCount > 0 && !isDrawerOpen && bagPreviewPricing && (
        <div
          className="fixed inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:right-6 sm:bottom-6"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <button
            type="button"
            onClick={handleOpenCart}
            aria-label={`View bag with ${cartItemCount} items, subtotal ${formatINR(
              bagPreviewPricing.taxablePaise
            )}`}
            className="flex h-[52px] w-full items-center justify-between gap-4 rounded-2xl bg-ink px-4 text-whip shadow-xl ring-1 ring-whip/12 transition-colors duration-150 hover:bg-berry active:scale-[0.98] sm:h-auto sm:w-auto sm:min-w-[300px] sm:rounded-xl sm:px-5 sm:py-3 cursor-pointer"
          >
            <div className="flex items-center gap-3 text-left">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-berry text-xs font-bold text-whip tabular-nums sm:rounded-lg">
                {cartItemCount}
              </span>
              <div className="leading-tight">
                <p className="text-xs font-semibold tabular-nums">
                  {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'} in bag
                </p>
                <p className="mt-0.5 text-[11px] text-whip/85 tabular-nums">
                  {formatINR(bagPreviewPricing.taxablePaise)}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide whitespace-nowrap">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>View Bag →</span>
            </span>
          </button>
        </div>
      )}

      <ProductCustomizerModal
        product={selectedProduct}
        onClose={() => setSelectedProductId(null)}
        onAddToBag={(payload) => addItem(payload, { openDrawer: true })}
      />

      <CartDrawer
        storeConfig={storeConfig}
        onProceedToCheckout={() => handleNavigate('checkout')}
      />

      <BulkInquiryModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
      />
    </div>
  );
}

export default App;
