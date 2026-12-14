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
import { INITIAL_STATIC_CATALOG } from './lib/staticCatalog';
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
  const [products, setProducts] = useState<Product[]>(() => INITIAL_STATIC_CATALOG);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [liveSyncBanner, setLiveSyncBanner] = useState<string | null>(null);

  const [trackedOrderNumber, setTrackedOrderNumber] = useState('');
  const [trackedToken, setTrackedToken] = useState('');
  const lastCatalogVersionRef = useRef<number | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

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

  const fetchCatalog = useCallback(async (options?: { silent?: boolean; fresh?: boolean }) => {
    if (!options?.silent) {
      setLoadingProducts(true);
    }
    setProductsError(null);
    try {
      const url = options?.fresh ? '/api/products?fresh=1' : '/api/products';
      const resp = await fetch(url, options?.fresh ? { cache: 'no-store' } : undefined);
      if (!resp.ok) throw new Error('Unable to fetch live menu.');
      const data = (await resp.json()) as { products: Product[]; version?: number };
      const freshProducts = data.products ?? [];
      if (freshProducts.length > 0) {
        if (typeof data.version === 'number') {
          lastCatalogVersionRef.current = data.version;
        }
        lastFetchedAtRef.current = Date.now();
        setProducts(freshProducts);
        useCartStore.getState().syncCatalogPrices(freshProducts);
      }
    } catch {
      // Keep bundled catalog visible smoothly even if remote API is waking up
      if (!options?.silent && products.length === 0) {
        setProductsError('Unable to load menu right now.');
      }
    } finally {
      if (!options?.silent) {
        setLoadingProducts(false);
      }
    }
  }, [products.length]);

  // Silently sync live Supabase rates/stock once on mount (UI already displays all 84 items immediately)
  useEffect(() => {
    void fetchCatalog({ silent: true });
  }, [fetchCatalog]);

  // Zero-pressure live sync:
  // - On local persistent Node (localhost), use instant SSE push.
  // - On Vercel production, avoid background polling timers and only re-check when returning to the tab after 2+ minutes.
  useEffect(() => {
    let hideTimer: number | undefined;
    let source: EventSource | null = null;

    const showBanner = (notice: string) => {
      setLiveSyncBanner(notice);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setLiveSyncBanner(null), 5000);
    };

    const isLocalPersistentServer =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalPersistentServer && typeof EventSource !== 'undefined') {
      source = new EventSource('/api/events/menu');

      const handleMenuUpdate = (event: MessageEvent) => {
        void fetchCatalog({ silent: true, fresh: true });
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

      source.addEventListener('menu_updated', handleMenuUpdate as EventListener);
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const elapsedMs = Date.now() - lastFetchedAtRef.current;
        if (elapsedMs > 120_000) {
          void fetchCatalog({ silent: true });
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearTimeout(hideTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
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
    void fetchCatalog({ silent: true, fresh: true });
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
          <KitchenAdminView onMenuChanged={() => void fetchCatalog({ silent: true, fresh: true })} />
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
            className="flex h-[52px] w-full items-center justify-between gap-4 rounded-2xl bg-[#2C1E1A] px-4 text-[#FAF7F2] shadow-xl ring-1 ring-[#FAF7F2]/12 transition-colors duration-150 hover:bg-[#B85D3B] active:scale-[0.98] sm:h-auto sm:w-auto sm:min-w-[300px] sm:rounded-xl sm:px-5 sm:py-3 cursor-pointer"
          >
            <div className="flex items-center gap-3 text-left">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#B85D3B] text-xs font-bold text-[#FAF7F2] tabular-nums sm:rounded-lg">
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
