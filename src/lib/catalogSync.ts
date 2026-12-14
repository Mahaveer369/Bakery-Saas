import type { Product, ProductVariant } from './types';

const SYNC_CHANNEL_NAME = 'gurukrupa-catalog-sync-v1';
const SYNC_STORAGE_KEY = 'gurukrupa-catalog-sync-signal-v1';
const SNAPSHOT_STORAGE_KEY = 'gurukrupa-catalog-snapshot-v1';

export interface CatalogSyncSignal {
  version: number;
  summary?: string;
  updatedAt: string;
}

export interface CatalogMutationPatch {
  version?: number;
  summary?: string;
  product?: Product;
  variant?: ProductVariant;
  deletedProductId?: string;
  forceReload?: boolean;
}

export interface CachedCatalogSnapshot {
  version: number;
  updatedAt: string;
  products: Product[];
}

/**
 * Builds the optimal catalog URL for version-addressed Edge CDN caching:
 * - fresh=1 bypasses all caches (admin & recovery reads)
 * - v=<N> addresses an immutable revision at Vercel Edge CDN (0 stale lag after admin edits)
 */
export function buildCatalogUrl(options?: { version?: number | null; fresh?: boolean }): string {
  if (options?.fresh) {
    return '/api/products?fresh=1';
  }
  if (
    typeof options?.version === 'number' &&
    Number.isInteger(options.version) &&
    options.version > 0
  ) {
    return `/api/products?v=${options.version}`;
  }
  return '/api/products';
}

export function applyProductPatch(products: Product[], updated: Product): Product[] {
  const exists = products.some((p) => p.id === updated.id);
  if (!exists) {
    return [...products, updated];
  }
  return products.map((p) => (p.id === updated.id ? updated : p));
}

export function applyVariantPatch(products: Product[], updated: ProductVariant): Product[] {
  let touched = false;
  const next = products.map((product) => {
    if (product.id !== updated.productId) return product;
    const hasVariant = product.variants.some((v) => v.id === updated.id);
    if (!hasVariant) return product;
    touched = true;
    return {
      ...product,
      variants: product.variants.map((v) => (v.id === updated.id ? updated : v)),
    };
  });
  return touched ? next : products;
}

export function removeProductFromList(products: Product[], productId: string): Product[] {
  return products.filter((p) => p.id !== productId);
}

export function readCachedCatalogSnapshot(): CachedCatalogSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedCatalogSnapshot>;
    if (
      typeof parsed.version === 'number' &&
      parsed.version > 0 &&
      Array.isArray(parsed.products) &&
      parsed.products.length > 0
    ) {
      return {
        version: parsed.version,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
        products: parsed.products,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeCachedCatalogSnapshot(
  version: number,
  products: Product[],
  updatedAt?: string
): void {
  if (typeof window === 'undefined' || products.length === 0) return;
  try {
    const payload: CachedCatalogSnapshot = {
      version,
      updatedAt: updatedAt ?? new Date().toISOString(),
      products,
    };
    window.localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function publishCrossTabCatalogSignal(signal: CatalogSyncSignal): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.postMessage(signal);
      channel.close();
    }
  } catch {
    // Fallback to localStorage storage event below
  }
  try {
    window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(signal));
  } catch {
    // Ignore storage errors
  }
}

export function subscribeCrossTabCatalogSignal(
  onSignal: (signal: CatalogSyncSignal) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as Partial<CatalogSyncSignal> | null;
        if (data && typeof data.version === 'number' && data.version > 0) {
          onSignal({
            version: data.version,
            summary: typeof data.summary === 'string' ? data.summary : undefined,
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
          });
        }
      };
    }
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== SYNC_STORAGE_KEY || !event.newValue) return;
    try {
      const data = JSON.parse(event.newValue) as Partial<CatalogSyncSignal>;
      if (typeof data.version === 'number' && data.version > 0) {
        onSignal({
          version: data.version,
          summary: typeof data.summary === 'string' ? data.summary : undefined,
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
        });
      }
    } catch {
      // Ignore malformed storage entries
    }
  };

  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('storage', onStorage);
    channel?.close();
  };
}
