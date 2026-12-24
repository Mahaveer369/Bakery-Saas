import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { BagBar } from './components/BagBar';
import { CartDrawer } from './components/CartDrawer';
import { Footer } from './components/Footer';
import { Header, type AppView } from './components/Header';
import { later } from './components/later';
import { ProductSheet } from './components/ProductCustomizerModal';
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
import { type Lang, isVariantInStock } from './lib/display';
import { flyToBag, prefersReducedMotion } from './lib/motion';
import { calculateOrderPricing, DEFAULT_STORE_CONFIG } from './lib/pricing';
import { readRecentOrders } from './lib/recentOrders';
import {
  buildLiveJsonLdGraph,
  buildPageMeta,
  getCategoryPath,
  parseCategorySlugFromPath,
  PRIMARY_ORIGIN,
  serializeJsonLdSafely,
  teluguTitle,
} from './lib/seoSchema';
import { INITIAL_STATIC_CATALOG } from './lib/staticCatalog';
import { say } from './lib/telugu';
import type {
  Product,
  ProductCategory,
  ProductVariant,
  RecentOrderSummary,
  StoreConfig,
} from './lib/types';
import { useCartStore } from './store/useCartStore';

const CheckoutView = later(() => import('./components/CheckoutView').then((m) => m.CheckoutView));
const OrderTrackingView = later(() => import('./components/OrderTrackingView').then((m) => m.OrderTrackingView));
const BulkInquiryModal = later(() => import('./components/BulkInquiryModal').then((m) => m.BulkInquiryModal));
const AdminConsole = later(() => import('./components/AdminConsole').then((m) => m.AdminConsole));
const WebsiteQrView = later(() => import('./components/WebsiteQrView').then((m) => m.WebsiteQrView));

const LANG_KEY = 'gurukrupa_lang';

interface HistoryEntry {
  view?: AppView;
  y?: number;
}

function isAdminPath(pathname: string): boolean {
  return /^\/adminmama\/?$/i.test(pathname);
}

function isQrPath(pathname: string): boolean {
  return /^\/qr\/?$/i.test(pathname);
}

function viewOf(entry: HistoryEntry | null): AppView {
  return entry?.view === 'checkout' || entry?.view === 'track' ? entry.view : 'storefront';
}

function cartLine(product: Product, variant: ProductVariant, quantity: number, isEggless: boolean, customMessage: string) {
  return {
    productId: product.id,
    productSlug: product.slug,
    productName: product.name,
    category: product.category,
    imageUrl: product.imageUrl,
    variantId: variant.id,
    variantLabel: variant.label,
    unitPricePaise: variant.pricePaise,
    taxRateBps: variant.taxRateBps,
    quantity,
    isEggless,
    customMessage,
    leadTimeHours: product.leadTimeHours,
    stockRemaining: variant.stockRemaining,
  };
}

export function App({ initialPath, builtAt }: { initialPath: string; builtAt: number }) {
  const [pathname, setPathname] = useState(initialPath);
  const [activeView, setActiveView] = useState<AppView>('storefront');
  // The first render uses the bundled menu in English, exactly like the prerendered page.
  // What this device remembers (newer prices, language, past orders) is applied right after.
  const [products, setProducts] = useState<Product[]>(INITIAL_STATIC_CATALOG);
  const [storeConfig, setStoreConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [lang, setLang] = useState<Lang>('en');
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>([]);
  const [query, setQuery] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);

  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ id: string; picture: HTMLImageElement | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [trackedOrderNumber, setTrackedOrderNumber] = useState('');
  const [trackedToken, setTrackedToken] = useState('');
  const hadSnapshotRef = useRef(false);
  const lastCatalogVersionRef = useRef<number>(0);
  const hasVerifiedServerVersionRef = useRef<boolean>(false);
  const lastVersionCheckAtRef = useRef<number>(0);
  const noticeTimerRef = useRef<number | undefined>(undefined);

  const { items, isDrawerOpen, fulfillmentType, promoCode, openDrawer, addItem } = useCartStore();
  const cartItemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const adminRoute = isAdminPath(pathname);
  const qrRoute = !adminRoute && isQrPath(pathname);
  const routeCategory = adminRoute || qrRoute ? null : parseCategorySlugFromPath(pathname);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 5000);
  }, []);

  useLayoutEffect(() => {
    const snapshot = readCachedCatalogSnapshot();
    if (snapshot) {
      hadSnapshotRef.current = true;
      lastCatalogVersionRef.current = snapshot.version;
      setProducts(snapshot.products);
    }
    setRecentOrders(readRecentOrders());
    try {
      if (window.localStorage.getItem(LANG_KEY) === 'te') setLang('te');
    } catch {
      // Storage can be blocked; English stays.
    }
    // Auto-apply promo code from QR landing URL (e.g. /?offer=QR10 or ?promo=QR10)
    try {
      const params = new URLSearchParams(window.location.search);
      const rawOffer = (params.get('offer') ?? params.get('promo') ?? '').trim().toUpperCase();
      if (rawOffer && /^[A-Z0-9_-]{2,20}$/.test(rawOffer)) {
        useCartStore.getState().setPromoCode(rawOffer);
        showNotice(`Offer ${rawOffer} applied to your bag`);
      } else if (isQrPath(window.location.pathname)) {
        useCartStore.getState().setPromoCode('QR10');
      }
    } catch {
      // ignore URL parsing errors
    }
  }, [showNotice]);

  // Carry out taps made before this script arrived, one at a time so each sees the result of the last.
  useEffect(() => {
    const taps = window.earlyTaps ?? [];
    window.earlyTaps = null;
    const next = () => {
      const button = taps.shift();
      if (!button) return;
      button.removeAttribute('aria-busy');
      button.click();
      window.setTimeout(next);
    };
    window.setTimeout(next);
  }, []);

  const handleLangChange = useCallback((next: Lang) => {
    setLang(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  /** Swap the page in one short crossfade, or at once when motion is reduced. */
  const turnPage = useCallback((update: () => void) => {
    const apply = () => flushSync(update);
    if (typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
      document.startViewTransition(apply);
    } else {
      apply();
    }
  }, []);

  // Back and forward restore the page, the view and the place on the page.
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    const onPopState = (event: PopStateEvent) => {
      const entry = event.state as HistoryEntry | null;
      flushSync(() => {
        setPathname(window.location.pathname);
        setActiveView(viewOf(entry));
        setQuery('');
        setSelected(null);
      });
      window.scrollTo(0, entry?.y ?? 0);
    };
    const onPageHide = () => {
      window.history.replaceState({ ...window.history.state, y: window.scrollY }, '');
    };
    const remembered = (window.history.state as HistoryEntry | null)?.y;
    if (remembered) window.scrollTo(0, remembered);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('pagehide', onPageHide);
    };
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

    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.content = content;
    };
    setMeta('meta[name="description"]', meta.description);
    setMeta('meta[property="og:url"]', canonicalUrl);
    setMeta('meta[property="og:title"]', meta.title);
    setMeta('meta[property="og:description"]', meta.description);
    setMeta('meta[name="twitter:title"]', meta.title);
    setMeta('meta[name="twitter:description"]', meta.description);
    setMeta('meta[name="robots"]', adminRoute ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
    const telugu = lang === 'te' && !adminRoute;
    document.title = telugu ? teluguTitle(routeCategory) : meta.title;
    document.documentElement.lang = telugu ? 'te' : 'en-IN';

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
  }, [adminRoute, routeCategory, products, lang]);

  /** Every page change goes through here: remember the scroll place, push one entry, go to the top. */
  const go = useCallback(
    (nextPath: string, view: AppView, afterwards?: () => void) => {
      const samePlace = window.location.pathname === nextPath && viewOf(window.history.state) === view;
      if (!samePlace) {
        window.history.replaceState({ ...window.history.state, y: window.scrollY }, '');
        window.history.pushState({ view }, '', nextPath);
      }
      turnPage(() => {
        setPathname(nextPath);
        setActiveView(view);
        setQuery('');
        window.scrollTo(0, 0);
      });
      afterwards?.();
    },
    [turnPage]
  );

  const handleNavigate = useCallback(
    async (view: AppView, sectionId?: string) => {
      try {
        if (view === 'checkout') await CheckoutView.fetch();
        if (view === 'track') await OrderTrackingView.fetch();
      } catch {
        showNotice('That page did not load. Please check your connection and try again.');
        return;
      }
      if (view !== 'storefront') {
        go(window.location.pathname, view);
        return;
      }
      // The visit and delivery blocks live on the home page only.
      const path = sectionId === 'menu' ? window.location.pathname : '/';
      go(path, 'storefront', () => {
        if (sectionId) document.getElementById(sectionId)?.scrollIntoView({ behavior: 'auto' });
      });
    },
    [go, showNotice]
  );

  const handleCategoryChange = useCallback(
    (next: 'all' | ProductCategory) => go(getCategoryPath(next), 'storefront'),
    [go]
  );

  const handleQueryChange = useCallback(
    (next: string) => {
      setQuery(next);
      if (next && activeView !== 'storefront') setActiveView('storefront');
    },
    [activeView]
  );

  const openBulkInquiry = useCallback(() => {
    BulkInquiryModal.fetch().then(
      () => setBulkOpen(true),
      () => showNotice('That form did not load. Please check your connection and try again.')
    );
  }, [showNotice]);

  // The views behind the first screen are small; fetch them once the page has settled.
  useEffect(() => {
    if (adminRoute) return;
    const id = window.setTimeout(() => {
      for (const view of [CheckoutView, OrderTrackingView, BulkInquiryModal]) view.fetch().catch(() => undefined);
    }, 6000);
    return () => window.clearTimeout(id);
  }, [adminRoute]);

  // Derived from the latest list, so a live price change shows inside an open sheet at once.
  const selectedProduct = selected ? (products.find((p) => p.id === selected.id) ?? null) : null;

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
        // Keep the bundled or remembered menu on screen even if the API is waking up.
        if (!options?.silent && products.length === 0) {
          setProductsError('Unable to load the menu right now.');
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
          (!hasVerifiedServerVersionRef.current && !hadSnapshotRef.current);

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

  // Verify the latest menu on mount; the page is already showing the bundled or remembered one.
  useEffect(() => {
    void syncCatalogWithServer({ silent: true, forceCheck: true });
  }, [syncCatalogWithServer]);

  // Live sync without polling:
  // 1) Cross-tab BroadcastChannel + localStorage signal between /adminmama and / in the same browser.
  // 2) Localhost persistent Node: instant SSE push.
  // 3) Tab return / focus / mobile bfcache restore: 40-byte /api/menu-version check (3s cooldown).
  useEffect(() => {
    let source: EventSource | null = null;

    const unsubscribeCrossTab = subscribeCrossTabCatalogSignal((signal) => {
      if (signal.version > lastCatalogVersionRef.current) {
        void fetchCatalog({ silent: true, version: signal.version });
        if (signal.summary) showNotice(signal.summary);
      }
    });

    const isLocalPersistentServer =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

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
          const text = parsed.summary || parsed.reason;
          if (text) showNotice(text);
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
      unsubscribeCrossTab();
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pageshow', onPageShow);
      source?.close();
    };
  }, [fetchCatalog, showNotice, syncCatalogWithServer]);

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

  if (adminRoute) {
    return (
      <AdminConsole
        onMenuChanged={handleAdminMenuChanged}
        onExit={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  if (qrRoute) {
    return (
      <WebsiteQrView
        storeConfig={storeConfig}
        onBackToMenu={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  const handleQuickAdd = (product: Product, variant: ProductVariant, picture: HTMLImageElement | null) => {
    void flyToBag(picture);
    addItem(cartLine(product, variant, 1, product.isVegan || product.isEgglessAvailable, ''), { openDrawer: false });
  };

  const handleHeroAdd = (
    product: Product,
    variant: ProductVariant,
    message: string,
    eggless: boolean,
    picture: HTMLImageElement | null
  ) => {
    addItem(cartLine(product, variant, 1, eggless, message), { openDrawer: false });
    void flyToBag(picture).then(handleOpenCart);
  };

  const handleReorder = (summary: RecentOrderSummary) => {
    let added = 0;
    let skipped = 0;
    for (const previous of summary.items) {
      const product = products.find((p) => p.id === previous.productId);
      const variant = product?.variants.find((v) => v.id === previous.variantId);
      if (!product || !variant || !isVariantInStock(product, variant)) {
        skipped += 1;
        continue;
      }
      addItem(cartLine(product, variant, previous.quantity, previous.isEggless, previous.customMessage ?? ''), {
        openDrawer: false,
      });
      added += 1;
    }
    if (added > 0) {
      handleOpenCart();
      if (skipped > 0) showNotice(`${skipped} of those bakes ${skipped === 1 ? 'is' : 'are'} sold out today. The rest are in your bag.`);
    } else {
      showNotice(`Everything from ${summary.orderNumber} is sold out today.`);
    }
  };

  const showOrder = (orderNumber: string, trackingToken: string) => {
    setTrackedOrderNumber(orderNumber);
    setTrackedToken(trackingToken);
    void handleNavigate('track');
  };

  const pricing = calculateOrderPricing({
    items: items.map((i) => ({
      unitPricePaise: i.unitPricePaise,
      quantity: i.quantity,
      taxRateBps: i.taxRateBps,
      productId: i.productId,
      category: i.category,
      variantLabel: i.variantLabel,
    })),
    fulfillmentType,
    promoCode,
    storeConfig,
  });

  return (
    <div className="shop" lang={lang}>
      <Header
        activeView={activeView}
        pathname={pathname}
        cartItemCount={cartItemCount}
        bagTotalPaise={pricing.taxablePaise}
        lang={lang}
        query={query}
        onQueryChange={handleQueryChange}
        onLangChange={handleLangChange}
        onNavigate={(view, sectionId) => void handleNavigate(view, sectionId)}
        onOpenCart={handleOpenCart}
      />

      <p role="status" aria-live="polite" className="toast" data-show={notice !== null || undefined}>
        {notice && say(notice, lang, 'మెనూ ఇప్పుడే మారింది.')}
      </p>

      <main id="main">
        {activeView === 'storefront' && (
          <StorefrontView
            products={products}
            loading={loadingProducts}
            error={productsError}
            storeConfig={storeConfig}
            category={routeCategory}
            query={query}
            lang={lang}
            builtAt={builtAt}
            recentOrders={recentOrders}
            onQueryChange={handleQueryChange}
            onCategoryChange={handleCategoryChange}
            onReorder={handleReorder}
            onTrackOrder={showOrder}
            onOpenBulkInquiry={openBulkInquiry}
            onRetryLoad={() => void fetchCatalog()}
            onHeroAdd={handleHeroAdd}
            onSelect={(product, picture) => setSelected({ id: product.id, picture })}
            onQuickAdd={handleQuickAdd}
          />
        )}

        {activeView === 'checkout' && (
          <CheckoutView
            storeConfig={storeConfig}
            lang={lang}
            onRecentOrdersUpdated={setRecentOrders}
            onBackToMenu={() => void handleNavigate('storefront', 'menu')}
            onOrderConfirmed={(orderNumber, trackingToken) => {
              void fetchCatalog({ silent: true, fresh: true });
              showOrder(orderNumber, trackingToken);
            }}
          />
        )}

        {activeView === 'track' && (
          <OrderTrackingView
            initialOrderNumber={trackedOrderNumber}
            initialTrackingToken={trackedToken}
            lang={lang}
            onBackToMenu={() => void handleNavigate('storefront', 'menu')}
          />
        )}
      </main>

      <Footer lang={lang} onNavigate={(view, sectionId) => void handleNavigate(view, sectionId)} onOpenBulkInquiry={openBulkInquiry} />

      {activeView === 'storefront' && cartItemCount > 0 && !isDrawerOpen && (
        <BagBar
          lang={lang}
          totalPaise={pricing.taxablePaise}
          freeOverPaise={fulfillmentType === 'DELIVERY' ? storeConfig.freeDeliveryThresholdPaise : null}
          onOpen={handleOpenCart}
        />
      )}

      <ProductSheet
        product={selectedProduct}
        origin={selected?.picture ?? null}
        lang={lang}
        onClose={() => setSelected(null)}
        onAdd={(product, variant, quantity, eggless, message) => {
          addItem(cartLine(product, variant, quantity, eggless, message), { openDrawer: false });
          setSelected(null);
          handleOpenCart();
        }}
      />

      <CartDrawer storeConfig={storeConfig} lang={lang} onProceedToCheckout={() => void handleNavigate('checkout')} />

      {bulkOpen && <BulkInquiryModal open lang={lang} onClose={() => setBulkOpen(false)} />}
    </div>
  );
}

export default App;
