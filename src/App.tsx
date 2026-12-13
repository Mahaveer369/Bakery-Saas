import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Shield, ShoppingBag } from 'lucide-react';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { Footer } from './components/Footer';
import { Header, type AppView } from './components/Header';
import { KitchenAdminView } from './components/KitchenAdminView';
import { OrderTrackingView } from './components/OrderTrackingView';
import { ProductCustomizerModal } from './components/ProductCustomizerModal';
import { StorefrontView } from './components/StorefrontView';
import { calculateOrderPricing, formatINR, SHOP_INFO } from './lib/pricing';
import type { Product, ProductVariant } from './lib/types';
import { useCartStore } from './store/useCartStore';

function isAdminPath(pathname: string): boolean {
  return /^\/adminmama\/?$/i.test(pathname);
}

export function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [activeView, setActiveView] = useState<AppView>('storefront');
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [liveSyncBanner, setLiveSyncBanner] = useState<string | null>(null);

  const [trackedOrderNumber, setTrackedOrderNumber] = useState('');
  const [trackedToken, setTrackedToken] = useState('');
  const lastCatalogVersionRef = useRef<number | null>(null);

  const { items, isDrawerOpen, fulfillmentType, promoCode, openDrawer, addItem } = useCartStore();
  const cartItemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const adminRoute = isAdminPath(pathname);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep canonical URL accurate for SEO and block search indexing on standalone /adminmama route
  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${adminRoute ? '/adminmama' : '/'}`;
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;

    const robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robotsMeta) {
      robotsMeta.content = adminRoute ? 'noindex, nofollow' : 'index, follow, max-image-preview:large';
    }
  }, [adminRoute]);

  const navigatePath = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Derive selectedProduct from latest products array so live rate updates immediately reflect inside open modal
  const selectedProduct = selectedProductId
    ? products.find((p) => p.id === selectedProductId) ?? null
    : null;

  const fetchCatalog = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoadingProducts(true);
    }
    setProductsError(null);
    try {
      const resp = await fetch('/api/products', { cache: 'no-store' });
      if (!resp.ok) throw new Error('Unable to fetch daily bake menu.');
      const data = (await resp.json()) as { products: Product[]; version?: number };
      const freshProducts = data.products ?? [];
      if (typeof data.version === 'number') {
        lastCatalogVersionRef.current = data.version;
      }
      setProducts(freshProducts);
      useCartStore.getState().syncCatalogPrices(freshProducts);
    } catch (err) {
      if (!options?.silent) {
        setProductsError(err instanceof Error ? err.message : 'Unable to load menu.');
      }
    } finally {
      if (!options?.silent) {
        setLoadingProducts(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  // Hybrid live menu sync: SSE on persistent Node servers + lightweight version check on Vercel serverless
  useEffect(() => {
    let hideTimer: number | undefined;
    let pollTimer: number | undefined;
    let source: EventSource | null = null;
    let cancelled = false;

    const showBanner = (notice: string) => {
      setLiveSyncBanner(notice);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setLiveSyncBanner(null), 5000);
    };

    const checkVersionAndRefresh = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      try {
        const resp = await fetch('/api/menu-version', { cache: 'no-store' });
        if (!resp.ok) return;
        const data = (await resp.json()) as { version?: number };
        if (
          typeof data.version === 'number' &&
          lastCatalogVersionRef.current !== null &&
          data.version > lastCatalogVersionRef.current
        ) {
          lastCatalogVersionRef.current = data.version;
          await fetchCatalog({ silent: true });
          showBanner('Daily rates and stock refreshed');
        }
      } catch {
        // Ignore transient offline errors during background check
      }
    };

    const startPollingFallback = () => {
      if (pollTimer !== undefined) return;
      pollTimer = window.setInterval(() => {
        void checkVersionAndRefresh();
      }, 20000);
    };

    if (typeof EventSource !== 'undefined') {
      source = new EventSource('/api/events/menu');

      const handleConnected = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(event.data || '{}')) as {
            mode?: string;
            version?: number;
          };
          if (typeof parsed.version === 'number' && lastCatalogVersionRef.current === null) {
            lastCatalogVersionRef.current = parsed.version;
          }
          // In serverless deployments (Vercel), close EventSource cleanly and poll /api/menu-version
          if (parsed.mode === 'poll') {
            source?.close();
            source = null;
            startPollingFallback();
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      const handleMenuUpdate = (event: MessageEvent) => {
        void fetchCatalog({ silent: true });
        try {
          const parsed = JSON.parse(String(event.data || '{}')) as {
            summary?: string;
            reason?: string;
            version?: number;
          };
          if (typeof parsed.version === 'number') {
            lastCatalogVersionRef.current = parsed.version;
          }
          const notice = parsed.summary || parsed.reason;
          if (notice) showBanner(notice);
        } catch {
          // Ignore malformed payloads
        }
      };

      source.addEventListener('connected', handleConnected as EventListener);
      source.addEventListener('menu_updated', handleMenuUpdate as EventListener);
    } else {
      startPollingFallback();
    }

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkVersionAndRefresh();
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      cancelled = true;
      window.clearTimeout(hideTimer);
      if (pollTimer !== undefined) window.clearInterval(pollTimer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      source?.close();
    };
  }, [fetchCatalog]);

  const handleNavigate = (view: AppView, sectionId?: string) => {
    setActiveView(view);
    if (view === 'storefront' && sectionId) {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
    void fetchCatalog({ silent: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Dedicated standalone Admin Console route: /adminmama (completely separated from customer navigation)
  if (adminRoute) {
    return (
      <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#2C1E1A]">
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
          <KitchenAdminView onMenuChanged={() => void fetchCatalog({ silent: true })} />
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
        })
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#2C1E1A]">
      <Header
        activeView={activeView}
        cartItemCount={cartItemCount}
        onNavigate={handleNavigate}
        onOpenCart={openDrawer}
      />

      {liveSyncBanner && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-[#4F614C]/25 bg-[#4F614C]/10 px-4 py-2 text-center text-xs font-medium text-[#2C1E1A]"
        >
          <span>Menu rates updated live: {liveSyncBanner}</span>
        </div>
      )}

      <div className="flex-1">
        {activeView === 'storefront' && (
          <StorefrontView
            products={products}
            loading={loadingProducts}
            error={productsError}
            onRetryLoad={() => void fetchCatalog()}
            onSelectProduct={(product) => setSelectedProductId(product.id)}
            onQuickAdd={handleQuickAdd}
            onGoToTrack={() => handleNavigate('track')}
          />
        )}

        {activeView === 'checkout' && (
          <CheckoutView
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

      <Footer onNavigate={handleNavigate} />

      {/* Sticky Floating Bag Bar for effortless thumb-first ordering on mobile & desktop */}
      {activeView === 'storefront' && cartItemCount > 0 && !isDrawerOpen && bagPreviewPricing && (
        <div
          className="fixed inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:right-6 sm:bottom-6"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <button
            type="button"
            onClick={openDrawer}
            aria-label={`View bag with ${cartItemCount} items, subtotal ${formatINR(
              bagPreviewPricing.taxablePaise
            )}`}
            className="flex w-full items-center justify-between gap-4 rounded-xl bg-[#2C1E1A] px-4 py-3 text-[#FAF7F2] shadow-xl ring-1 ring-[#FAF7F2]/12 transition-colors duration-150 hover:bg-[#B85D3B] active:scale-[0.99] sm:w-auto sm:min-w-[300px] sm:px-5 cursor-pointer"
          >
            <div className="flex items-center gap-3 text-left">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#B85D3B] text-xs font-bold text-[#FAF7F2] tabular-nums">
                {cartItemCount}
              </span>
              <div className="leading-tight">
                <p className="text-xs font-semibold tabular-nums">
                  {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'} in bag
                </p>
                <p className="mt-0.5 text-[11px] text-[#FAF7F2]/85 tabular-nums">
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

      <CartDrawer onProceedToCheckout={() => handleNavigate('checkout')} />
    </div>
  );
}

export default App;
