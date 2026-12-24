import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  ImagePlus,
  IndianRupee,
  Lock,
  LogOut,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  applyProductPatch,
  applyVariantPatch,
  type CatalogMutationPatch,
  publishCrossTabCatalogSignal,
  removeProductFromList,
} from '../lib/catalogSync';
import { bakePhoto } from '../lib/counterImages';
import { compressImageFileToDataUrl } from '../lib/imageUpload';
import { MAX, RANGE } from '../lib/inputRules';
import {
  buildWhatsAppUrl,
  CATEGORY_META,
  CATEGORY_ORDER,
  DEFAULT_STORE_CONFIG,
  formatINR,
  SHOP_INFO,
} from '../lib/pricing';
import { PRODUCT_IMAGE_CHOICES } from '../lib/productImages';
import type {
  AdminAuditLogEntry,
  BulkInquiryRecord,
  FulfillmentStatus,
  InquiryStatus,
  OrderRecord,
  PaginatedOrdersResponse,
  PriceAuditLogEntry,
  Product,
  ProductCategory,
  ProductVariant,
  StoreConfig,
} from '../lib/types';
import {
  AdminInquiriesTab,
  AdminSecurityLogsTab,
  AdminStoreSettingsTab,
} from './AdminExtraTabs';
import { KotReceiptModal } from './KotReceiptModal';

function playNewOrderChime(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };
    playTone(587.33, now, 0.22); // D5
    playTone(880, now + 0.16, 0.34); // A5
  } catch {
    // Ignore autoplay errors
  }
}

interface KitchenAdminViewProps {
  onMenuChanged: (patch?: CatalogMutationPatch) => void;
}

const NEXT_STATUS_ACTION: Partial<
  Record<FulfillmentStatus, { next: FulfillmentStatus; label: string }>
> = {
  CONFIRMED: { next: 'BAKING', label: 'Start Baking' },
  BAKING: { next: 'OUT_FOR_DELIVERY', label: 'Dispatch Order' },
  OUT_FOR_DELIVERY: { next: 'DELIVERED', label: 'Mark Delivered' },
};

const STATUS_LABELS: Record<FulfillmentStatus, string> = {
  AWAITING_PAYMENT: 'Pending Payment',
  CONFIRMED: 'Confirmed',
  BAKING: 'Baking',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

interface RateDraft {
  priceRupees: string;
}

interface FlatVariantRow {
  product: Product;
  variant: ProductVariant;
}

/** The photo customers see for this item. */
export function MenuPhoto({ product }: { product: Product }) {
  return (
    <img
      src={bakePhoto(product)?.src}
      alt={product.name}
      className="h-14 w-14 rounded-lg border border-[#2C1E1A]/10 bg-[#F3EDE3] object-cover"
    />
  );
}

export function KitchenAdminView({ onMenuChanged }: KitchenAdminViewProps) {
  // Keep admin Bearer token strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    needsSetup: boolean;
    configuredViaEnv: boolean;
  }>({ loaded: false, needsSetup: false, configuredViaEnv: false });

  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'queue' | 'pricing' | 'menu' | 'inquiries' | 'settings' | 'security'
  >('queue');
  const [includeUnpaid, setIncludeUnpaid] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | FulfillmentStatus>('ALL');
  const [orderDateFrom, setOrderDateFrom] = useState('');
  const [orderDateTo, setOrderDateTo] = useState('');
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotal, setOrderTotal] = useState(0);
  const [orderPageSize] = useState(15);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [auditLogs, setAuditLogs] = useState<PriceAuditLogEntry[]>([]);
  const [securityLogs, setSecurityLogs] = useState<AdminAuditLogEntry[]>([]);
  const [inquiries, setInquiries] = useState<BulkInquiryRecord[]>([]);
  const [storeConfig, setStoreConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [savingSettings, setSavingSettings] = useState(false);
  const [kotOrder, setKotOrder] = useState<OrderRecord | null>(null);
  const [uploadingProductId, setUploadingProductId] = useState<string | null>(null);

  const [chimeEnabled, setChimeEnabled] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedOrdersOnceRef = useRef(false);

  const [loadingData, setLoadingData] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [boardNotice, setBoardNotice] = useState<string | null>(null);

  // Rate Card Manager state
  const [rateSearch, setRateSearch] = useState('');
  const [rateCategory, setRateCategory] = useState<'all' | ProductCategory>('all');
  const [rateDrafts, setRateDrafts] = useState<Record<string, RateDraft>>({});
  const [savingVariantId, setSavingVariantId] = useState<string | null>(null);
  const [savedVariantId, setSavedVariantId] = useState<string | null>(null);
  const [rateReason, setRateReason] = useState('Menu rate update');

  // Bulk Rate Revision state
  const [showBulkPanel, setShowBulkPanel] = useState(false);
  const [bulkCategory, setBulkCategory] = useState<'all' | ProductCategory>('all');
  const [bulkMode, setBulkMode] = useState<'percent' | 'flat_rupees'>('percent');
  const [bulkAmount, setBulkAmount] = useState('5');
  const [bulkRound, setBulkRound] = useState<1 | 5>(5);
  const [bulkReason, setBulkReason] = useState('Seasonal ingredient rate adjustment');
  const [bulkApplying, setBulkApplying] = useState(false);

  // Daily Menu & Stock filter + inline mutation state + Add Product form state
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategory, setMenuCategory] = useState<'all' | ProductCategory>('all');
  const [togglingProductId, setTogglingProductId] = useState<string | null>(null);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [savingStockVariantId, setSavingStockVariantId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategory>('cool_cakes');
  const [newImageKey, setNewImageKey] = useState('');
  const [newVariantLabel, setNewVariantLabel] = useState('500 Grams');
  const [newPriceRupees, setNewPriceRupees] = useState('400');
  const [newStock, setNewStock] = useState('12');
  const [newLeadHours, setNewLeadHours] = useState('4');
  const [newEggless, setNewEggless] = useState(true);
  const [newVegan, setNewVegan] = useState(false);
  const [newGlutenFree, setNewGlutenFree] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const resp = await fetch('/api/admin/auth/status');
        const data = (await resp.json()) as { needsSetup: boolean; configuredViaEnv: boolean };
        setAuthStatus({
          loaded: true,
          needsSetup: data.needsSetup,
          configuredViaEnv: data.configuredViaEnv,
        });
      } catch {
        setAuthStatus({ loaded: true, needsSetup: false, configuredViaEnv: false });
      }
    })();
  }, []);

  const buildOrdersQuery = useCallback(() => {
    const params = new URLSearchParams();
    params.set('includeUnpaid', includeUnpaid ? 'true' : 'false');
    params.set('page', String(orderPage));
    params.set('pageSize', String(orderPageSize));
    if (orderSearch.trim()) params.set('search', orderSearch.trim());
    if (orderStatusFilter !== 'ALL') params.set('status', orderStatusFilter);
    if (orderDateFrom) params.set('dateFrom', orderDateFrom);
    if (orderDateTo) params.set('dateTo', orderDateTo);
    return params.toString();
  }, [includeUnpaid, orderPage, orderPageSize, orderSearch, orderStatusFilter, orderDateFrom, orderDateTo]);

  const loadKitchenData = useCallback(async (options?: { silent?: boolean }) => {
    if (!adminToken) return;
    if (!options?.silent) setLoadingData(true);
    setBoardError(null);
    try {
      const headers = { Authorization: `Bearer ${adminToken}` };
      const [ordersResp, productsResp, auditResp, storeCfgResp, inquiriesResp, secLogsResp] =
        await Promise.all([
          fetch(`/api/admin/orders?${buildOrdersQuery()}`, { headers }),
          fetch('/api/products?fresh=1', { cache: 'no-store' }),
          fetch('/api/admin/pricing/audit', { headers }),
          fetch('/api/admin/store-config', { headers }),
          fetch('/api/admin/inquiries', { headers }),
          fetch('/api/admin/audit-logs', { headers }),
        ]);

      if (ordersResp.status === 401 || auditResp.status === 401) {
        setAdminToken(null);
        setAuthError('Your kitchen session expired. Please sign in again.');
        return;
      }

      const ordersData = (await ordersResp.json()) as Partial<PaginatedOrdersResponse> & {
        error?: string;
      };
      const productsData = (await productsResp.json()) as { products?: Product[] };
      const auditData = (await auditResp.json()) as { logs?: PriceAuditLogEntry[] };
      const cfgData = (await storeCfgResp.json()) as { storeConfig?: StoreConfig };
      const inqData = (await inquiriesResp.json()) as { inquiries?: BulkInquiryRecord[] };
      const secData = (await secLogsResp.json()) as { logs?: AdminAuditLogEntry[] };

      const nextOrders = ordersData.orders ?? [];
      if (hasLoadedOrdersOnceRef.current && chimeEnabled) {
        const hasNew = nextOrders.some((o) => !seenOrderIdsRef.current.has(o.id));
        if (hasNew) {
          playNewOrderChime(audioCtxRef.current);
          setBoardNotice('New order received in queue!');
        }
      }
      for (const o of nextOrders) {
        seenOrderIdsRef.current.add(o.id);
      }
      hasLoadedOrdersOnceRef.current = true;

      setOrders(nextOrders);
      setOrderTotal(typeof ordersData.total === 'number' ? ordersData.total : nextOrders.length);
      setProducts(productsData.products ?? []);
      setAuditLogs(auditData.logs ?? []);
      if (cfgData.storeConfig) setStoreConfig(cfgData.storeConfig);
      if (inqData.inquiries) setInquiries(inqData.inquiries);
      if (secData.logs) setSecurityLogs(secData.logs);
    } catch {
      if (!options?.silent) {
        setBoardError('Could not refresh kitchen board. Please retry.');
      }
    } finally {
      if (!options?.silent) setLoadingData(false);
    }
  }, [adminToken, buildOrdersQuery, chimeEnabled]);

  useEffect(() => {
    if (adminToken) {
      void loadKitchenData();
    }
  }, [adminToken, loadKitchenData]);

  // Gentle 30s order poll ONLY while admin tab is signed in, chime enabled, and page visible
  useEffect(() => {
    if (!adminToken || !chimeEnabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadKitchenData({ silent: true });
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [adminToken, chimeEnabled, loadKitchenData]);

  const handleToggleChime = () => {
    setChimeEnabled((prev) => {
      const next = !prev;
      if (next && typeof window !== 'undefined') {
        const AudioCtor =
          window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor && !audioCtxRef.current) {
          audioCtxRef.current = new AudioCtor();
        }
        playNewOrderChime(audioCtxRef.current);
      }
      return next;
    });
  };

  const flatVariants = useMemo<FlatVariantRow[]>(() => {
    const rows: FlatVariantRow[] = [];
    for (const product of products) {
      for (const variant of product.variants) {
        rows.push({ product, variant });
      }
    }
    return rows;
  }, [products]);

  const filteredRateRows = useMemo(() => {
    const q = rateSearch.trim().toLowerCase();
    return flatVariants.filter(({ product, variant }) => {
      if (rateCategory !== 'all' && product.category !== rateCategory) return false;
      if (
        q &&
        !product.name.toLowerCase().includes(q) &&
        !variant.label.toLowerCase().includes(q) &&
        !(CATEGORY_META[product.category]?.label.toLowerCase() ?? '').includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [flatVariants, rateCategory, rateSearch]);

  const filteredMenuProducts = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return products.filter((product) => {
      if (menuCategory !== 'all' && product.category !== menuCategory) return false;
      if (q && !product.name.toLowerCase().includes(q) && !product.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, menuCategory, menuSearch]);

  const bulkTargetCount = useMemo(
    () =>
      flatVariants.filter((r) => bulkCategory === 'all' || r.product.category === bulkCategory)
        .length,
    [flatVariants, bulkCategory]
  );

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (authStatus.needsSetup && passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus.needsSetup ? '/api/admin/auth/claim' : '/api/admin/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error ?? 'Authentication failed.');
        return;
      }
      setAdminToken(data.token);
      setAuthStatus((prev) => ({ ...prev, needsSetup: false }));
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch {
      setAuthError('Unable to connect to authentication server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => undefined);
    }
    setAdminToken(null);
    setOrders([]);
    setAuditLogs([]);
  };

  const handleAdvanceStatus = async (orderId: string, nextStatus: FulfillmentStatus) => {
    if (!adminToken) return;
    setBoardError(null);
    const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fulfillmentStatus: nextStatus }),
    });
    if (!resp.ok) {
      const err = (await resp.json()) as { error?: string };
      setBoardError(err.error ?? 'Failed to update status.');
      return;
    }
    await loadKitchenData();
  };

  const handleRefundOrder = async (orderId: string) => {
    if (!adminToken) return;
    setBoardError(null);
    const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'refund' }),
    });
    if (!resp.ok) {
      const err = (await resp.json()) as { error?: string };
      setBoardError(err.error ?? 'Failed to process refund.');
      return;
    }
    await loadKitchenData();
  };

  const handleMarkOrderPaid = async (orderId: string) => {
    if (!adminToken) return;
    setBoardError(null);
    setBoardNotice(null);
    const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'mark_paid' }),
    });
    const data = (await resp.json()) as { error?: string };
    if (!resp.ok) {
      setBoardError(data.error ?? 'Failed to mark order as paid.');
      return;
    }
    setBoardNotice('Order marked PAID at counter.');
    await loadKitchenData();
  };

  const handleSaveStoreConfig = async (nextConfig: StoreConfig) => {
    if (!adminToken) return;
    setSavingSettings(true);
    setBoardError(null);
    setBoardNotice(null);
    try {
      const resp = await fetch('/api/admin/store-config', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(nextConfig),
      });
      const data = (await resp.json()) as { storeConfig?: StoreConfig; error?: string };
      if (!resp.ok) {
        setBoardError(data.error ?? 'Failed to save store settings.');
        return;
      }
      if (data.storeConfig) {
        setStoreConfig(data.storeConfig);
      }
      setBoardNotice(
        data.storeConfig?.isOpen === false
          ? 'Store paused — customers cannot place new orders.'
          : 'Store settings & promo codes saved.'
      );
      onMenuChanged({ forceReload: true, summary: 'Store settings updated' });
    } catch {
      setBoardError('Network error while saving store settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateInquiryStatus = async (id: string, status: InquiryStatus) => {
    if (!adminToken) return;
    setBoardError(null);
    const resp = await fetch(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status }),
    });
    if (!resp.ok) {
      const err = (await resp.json()) as { error?: string };
      setBoardError(err.error ?? 'Failed to update inquiry.');
      return;
    }
    setInquiries((prev) => prev.map((i) => (i.id === id ? { ...i, status } : i)));
  };

  const handleUploadProductPhoto = async (product: Product, file: File) => {
    if (!adminToken) return;
    setUploadingProductId(product.id);
    setBoardError(null);
    setBoardNotice(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      const resp = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}/image`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ imageUrl: dataUrl }),
      });
      const data = (await resp.json()) as {
        product?: Product;
        version?: number;
        error?: string;
      };
      if (!resp.ok) {
        setBoardError(data.error ?? 'Failed to upload product photo.');
        return;
      }
      if (data.product) {
        const committed = data.product;
        setProducts((prev) => applyProductPatch(prev, committed));
        if (typeof data.version === 'number') {
          publishCrossTabCatalogSignal({
            version: data.version,
            summary: `${committed.name} photo updated`,
            updatedAt: new Date().toISOString(),
          });
        }
        onMenuChanged({
          version: data.version,
          product: committed,
          summary: `${committed.name} photo updated`,
        });
      }
      setBoardNotice(`Updated photo for ${product.name}.`);
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Could not process image file.');
    } finally {
      setUploadingProductId(null);
    }
  };

  const handleExportCsv = async () => {
    if (!adminToken) return;
    const resp = await fetch('/api/admin/orders/export.csv', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!resp.ok) return;
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'gurukrupa-bakery-orders.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const getVariantDraft = (variant: ProductVariant): RateDraft => {
    const existing = rateDrafts[variant.id];
    if (existing) return existing;
    return {
      priceRupees: (variant.pricePaise / 100).toFixed(variant.pricePaise % 100 === 0 ? 0 : 2),
    };
  };

  const updateVariantDraft = (variant: ProductVariant, patch: Partial<RateDraft>) => {
    const base = getVariantDraft(variant);
    setRateDrafts((prev) => ({
      ...prev,
      [variant.id]: { ...base, ...patch },
    }));
  };

  const isRowDirty = (variant: ProductVariant): boolean => {
    const draft = rateDrafts[variant.id];
    if (!draft) return false;
    const nextPaise = Math.round(Number(draft.priceRupees) * 100);
    return Number.isFinite(nextPaise) && nextPaise !== variant.pricePaise;
  };

  const handleSaveVariantRate = async (product: Product, variant: ProductVariant) => {
    if (!adminToken) return;
    const draft = getVariantDraft(variant);
    const parsedPrice = Number(draft.priceRupees);

    if (!Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 50000) {
      setBoardError('Menu price must be between ₹1 and ₹50,000.');
      return;
    }

    setBoardError(null);
    setBoardNotice(null);
    setSavingVariantId(variant.id);
    try {
      const resp = await fetch(`/api/admin/variants/${encodeURIComponent(variant.id)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          priceRupees: parsedPrice,
          taxRatePercent: 0,
          reason: rateReason.trim() || 'Admin rate update',
          expectedVersion: variant.rowVersion,
        }),
      });
      const data = (await resp.json()) as {
        variant?: ProductVariant;
        version?: number;
        auditEntry?: PriceAuditLogEntry | null;
        error?: string;
      };
      if (!resp.ok) {
        setBoardError(data.error ?? 'Could not save rate.');
        if (resp.status === 409) {
          await loadKitchenData();
        }
        return;
      }

      // Clear draft and immediately apply committed DB variant in-place (zero extra round trips)
      setRateDrafts((prev) => {
        const next = { ...prev };
        delete next[variant.id];
        return next;
      });
      if (data.variant) {
        const committedVariant = data.variant;
        setProducts((prev) => applyVariantPatch(prev, committedVariant));
      }
      if (data.auditEntry) {
        const entry = data.auditEntry;
        setAuditLogs((prev) => [entry, ...prev.slice(0, 49)]);
      }

      const summary = `${product.name} (${variant.label}) -> ₹${parsedPrice.toFixed(parsedPrice % 1 === 0 ? 0 : 2)}`;
      if (typeof data.version === 'number') {
        publishCrossTabCatalogSignal({
          version: data.version,
          summary,
          updatedAt: new Date().toISOString(),
        });
      }

      setSavedVariantId(variant.id);
      setBoardNotice(`Saved live rate for ${summary}. Storefront synced immediately.`);
      window.setTimeout(() => {
        setSavedVariantId((cur) => (cur === variant.id ? null : cur));
      }, 2400);

      onMenuChanged({
        version: data.version,
        variant: data.variant,
        summary,
      });
    } catch {
      setBoardError('Network error while saving rate.');
    } finally {
      setSavingVariantId(null);
    }
  };

  const handleApplyBulkRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const parsedAmount = Number(bulkAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount === 0) {
      setBoardError('Enter a non-zero bulk adjustment amount.');
      return;
    }
    setBoardError(null);
    setBoardNotice(null);
    setBulkApplying(true);
    try {
      const resp = await fetch('/api/admin/pricing/bulk', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          category: bulkCategory,
          mode: bulkMode,
          amount: parsedAmount,
          roundToNearestRupee: bulkRound,
          reason: bulkReason.trim() || 'Bulk category rate revision',
        }),
      });
      const data = (await resp.json()) as {
        updatedCount?: number;
        version?: number;
        error?: string;
      };
      if (!resp.ok) {
        setBoardError(data.error ?? 'Bulk revision failed.');
        return;
      }
      setRateDrafts({});
      const summary = `Bulk rate revision applied to ${data.updatedCount ?? 0} SKU(s)`;
      if (typeof data.version === 'number') {
        publishCrossTabCatalogSignal({
          version: data.version,
          summary,
          updatedAt: new Date().toISOString(),
        });
      }
      setBoardNotice(`${summary}. Storefront synced immediately.`);
      await loadKitchenData();
      onMenuChanged({ version: data.version, summary, forceReload: true });
    } catch {
      setBoardError('Network error while applying bulk rate revision.');
    } finally {
      setBulkApplying(false);
    }
  };

  const handleToggleAvailability = async (product: Product) => {
    if (!adminToken || togglingProductId === product.id) return;
    const nextAvailable = !product.isAvailable;
    setBoardError(null);
    setBoardNotice(null);
    setTogglingProductId(product.id);

    // Optimistic flip for instant 0ms UI feedback
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, isAvailable: nextAvailable } : p))
    );

    try {
      const resp = await fetch(
        `/api/admin/products/${encodeURIComponent(product.id)}/availability`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            isAvailable: nextAvailable,
            expectedVersion: product.rowVersion,
          }),
        }
      );
      const data = (await resp.json()) as {
        product?: Product;
        version?: number;
        error?: string;
      };
      if (!resp.ok) {
        // Roll back optimistic state and surface actionable error
        setProducts((prev) =>
          prev.map((p) => (p.id === product.id ? product : p))
        );
        setBoardError(data.error ?? 'Could not update item availability.');
        if (resp.status === 409) {
          await loadKitchenData();
        }
        return;
      }

      const committedProduct = data.product ?? { ...product, isAvailable: nextAvailable };
      setProducts((prev) => applyProductPatch(prev, committedProduct));

      const statusLabel = nextAvailable ? 'Available Today' : 'Sold Out Today';
      const summary = `${committedProduct.name} marked ${statusLabel}`;
      if (typeof data.version === 'number') {
        publishCrossTabCatalogSignal({
          version: data.version,
          summary,
          updatedAt: new Date().toISOString(),
        });
      }
      setBoardNotice(`${summary} — live on storefront immediately.`);
      onMenuChanged({
        version: data.version,
        product: committedProduct,
        summary,
      });
    } catch {
      setProducts((prev) => prev.map((p) => (p.id === product.id ? product : p)));
      setBoardError('Network error while updating item availability.');
    } finally {
      setTogglingProductId(null);
    }
  };

  const getStockDraftValue = (variant: ProductVariant): string => {
    if (Object.prototype.hasOwnProperty.call(stockDrafts, variant.id)) {
      return stockDrafts[variant.id];
    }
    return variant.stockRemaining === null ? '' : String(variant.stockRemaining);
  };

  const handleStockCommit = async (product: Product, variant: ProductVariant, rawInput: string) => {
    if (!adminToken) return;
    const trimmed = rawInput.trim();
    const nextStock = trimmed === '' ? null : Number(trimmed);

    if (nextStock === variant.stockRemaining) {
      setStockDrafts((prev) => {
        const next = { ...prev };
        delete next[variant.id];
        return next;
      });
      return;
    }

    if (
      nextStock !== null &&
      (!Number.isInteger(nextStock) || nextStock < 0 || nextStock > 999)
    ) {
      setBoardError('Stock must be a whole number between 0 and 999, or blank for unlimited.');
      return;
    }

    setBoardError(null);
    setBoardNotice(null);
    setSavingStockVariantId(variant.id);
    try {
      const resp = await fetch(`/api/admin/variants/${encodeURIComponent(variant.id)}/stock`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          stockRemaining: nextStock,
          expectedVersion: variant.rowVersion,
        }),
      });
      const data = (await resp.json()) as {
        variant?: ProductVariant;
        version?: number;
        error?: string;
      };
      if (!resp.ok) {
        setBoardError(data.error ?? 'Could not update stock.');
        if (resp.status === 409) {
          await loadKitchenData();
        }
        return;
      }

      setStockDrafts((prev) => {
        const next = { ...prev };
        delete next[variant.id];
        return next;
      });
      if (data.variant) {
        const committedVariant = data.variant;
        setProducts((prev) => applyVariantPatch(prev, committedVariant));
      }
      const stockText = nextStock === null ? 'Unlimited' : `${nextStock} left`;
      const summary = `${product.name} (${variant.label}) stock set to ${stockText}`;
      if (typeof data.version === 'number') {
        publishCrossTabCatalogSignal({
          version: data.version,
          summary,
          updatedAt: new Date().toISOString(),
        });
      }
      setBoardNotice(`${summary} — synced live.`);
      onMenuChanged({
        version: data.version,
        variant: data.variant,
        summary,
      });
    } catch {
      setBoardError('Network error while updating stock.');
    } finally {
      setSavingStockVariantId(null);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBoardError(null);
    setBoardNotice(null);
    const resp = await fetch('/api/admin/products', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: newName,
        description: newDescription,
        category: newCategory,
        imageUrl: newImageKey,
        variantLabel: newVariantLabel,
        priceRupees: Number(newPriceRupees),
        taxRatePercent: 0,
        stockRemaining: newStock.trim() === '' ? null : Number(newStock),
        leadTimeHours: Number(newLeadHours),
        isEgglessAvailable: newEggless,
        isVegan: newVegan,
        isGlutenFree: newGlutenFree,
        tastingNotes: 'Fresh kitchen release',
      }),
    });
    const data = (await resp.json()) as {
      product?: Product;
      version?: number;
      error?: string;
    };
    if (!resp.ok) {
      setBoardError(data.error ?? 'Could not add product.');
      return;
    }
    const createdName = data.product?.name ?? newName;
    if (data.product) {
      const committed = data.product;
      setProducts((prev) => applyProductPatch(prev, committed));
    }
    const summary = `Added ${createdName} to daily menu`;
    if (typeof data.version === 'number') {
      publishCrossTabCatalogSignal({
        version: data.version,
        summary,
        updatedAt: new Date().toISOString(),
      });
    }
    setNewName('');
    setNewDescription('');
    setNewImageKey('');
    setShowAddForm(false);
    setBoardNotice(`${summary} — live on storefront immediately.`);
    onMenuChanged({ version: data.version, product: data.product, summary });
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!adminToken) return;
    setBoardError(null);
    setBoardNotice(null);
    const resp = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data = (await resp.json()) as { version?: number; error?: string };
    if (!resp.ok) {
      setBoardError(data.error ?? 'Could not remove product.');
      return;
    }
    setProducts((prev) => removeProductFromList(prev, product.id));
    const summary = `Removed ${product.name} from menu`;
    if (typeof data.version === 'number') {
      publishCrossTabCatalogSignal({
        version: data.version,
        summary,
        updatedAt: new Date().toISOString(),
      });
    }
    setBoardNotice(`${summary} — live on storefront.`);
    onMenuChanged({ version: data.version, deletedProductId: product.id, summary });
  };

  // Unauthenticated View (First-Run Setup or Password Sign-In)
  if (!adminToken) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <div className="border border-[#2C1E1A]/12 bg-white p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B85D3B]">
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>Bakery Admin Access</span>
          </div>
          <h1 className="mt-2 font-serif-editorial text-2xl font-semibold text-[#2C1E1A]">
            {authStatus.needsSetup ? 'Set Kitchen Admin Password' : 'Kitchen Board Sign In'}
          </h1>
          <p className="mt-2 text-sm text-[#6A5850]">
            {authStatus.needsSetup
              ? 'First-time setup: create a kitchen admin password (minimum 8 characters) to lock and manage menu prices, stock, and paid orders.'
              : 'Sign in with your bakehouse admin password to manage live item rates, stock, and incoming orders.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-[#2C1E1A]">
                {authStatus.needsSetup ? 'New Kitchen Admin Password' : 'Admin Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoComplete={authStatus.needsSetup ? 'new-password' : 'current-password'}
                minLength={authStatus.needsSetup ? 8 : 1}
                maxLength={authStatus.needsSetup ? MAX.password : undefined}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter password"
                className="mt-1.5 h-11 w-full border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3.5 text-sm text-[#2C1E1A] focus:border-[#B85D3B] focus:outline-none"
              />
            </div>

            {authStatus.needsSetup && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-semibold text-[#2C1E1A]"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={MAX.password}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter password"
                  className="mt-1.5 h-11 w-full border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3.5 text-sm text-[#2C1E1A] focus:border-[#B85D3B] focus:outline-none"
                />
              </div>
            )}

            {authError && (
              <p role="alert" className="text-xs text-[#A63A24]">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting || !authStatus.loaded}
              className="h-11 w-full bg-[#2C1E1A] text-sm font-semibold text-[#FAF7F2] transition-colors hover:bg-[#B85D3B] cursor-pointer"
            >
              {authSubmitting
                ? 'Verifying...'
                : authStatus.needsSetup
                  ? 'Save Password & Enter Kitchen'
                  : 'Enter Kitchen Board'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // Group orders by delivery slot window
  const groupedOrders = orders.reduce<Record<string, OrderRecord[]>>((acc, order) => {
    const slotKey = new Date(order.deliverySlot).toLocaleString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
    if (!acc[slotKey]) acc[slotKey] = [];
    acc[slotKey].push(order);
    return acc;
  }, {});

  const paidRevenuePaise = orders
    .filter((o) => o.paymentStatus === 'PAID')
    .reduce((sum, o) => sum + o.totalPaise, 0);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#2C1E1A]/10 pb-6">
        <div>
          <p className="text-xs font-medium text-[#6A5850]">
            {SHOP_INFO.name} ({SHOP_INFO.shortLocation}) · Live Database & SSE Sync
          </p>
          <h1 className="mt-1 font-serif-editorial text-3xl font-semibold text-[#2C1E1A]">
            Kitchen & Rate Card Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSaveStoreConfig({ ...storeConfig, isOpen: !storeConfig.isOpen })}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer ${
              storeConfig.isOpen
                ? 'bg-[#4F614C] text-[#FAF7F2] hover:bg-[#3D4C3A]'
                : 'bg-[#A63A24] text-white hover:bg-[#8A2E1C]'
            }`}
          >
            <span>{storeConfig.isOpen ? 'Store OPEN' : 'Store PAUSED'}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleChime}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
              chimeEnabled
                ? 'border-[#B85D3B] bg-[#B85D3B]/10 text-[#B85D3B]'
                : 'border-[#2C1E1A]/20 bg-white text-[#6A5850]'
            }`}
          >
            {chimeEnabled ? (
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{chimeEnabled ? 'Chime On' : 'Chime Off'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadKitchenData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C1E1A]/20 bg-white px-3 py-2 text-xs font-semibold text-[#2C1E1A] hover:border-[#2C1E1A] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C1E1A]/20 bg-white px-3 py-2 text-xs font-semibold text-[#2C1E1A] hover:border-[#2C1E1A] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C1E1A]/20 px-3 py-2 text-xs font-semibold text-[#6A5850] hover:border-[#A63A24] hover:text-[#A63A24] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Compact Metrics Strip */}
      <div className="mt-6 grid grid-cols-2 gap-4 border-b border-[#2C1E1A]/10 pb-6 sm:grid-cols-4">
        <div>
          <p className="text-xs text-[#6A5850]">Active Paid Orders</p>
          <p className="mt-1 font-serif-editorial text-2xl font-semibold text-[#2C1E1A] tabular-nums">
            {orders.filter((o) => o.paymentStatus === 'PAID' && o.fulfillmentStatus !== 'DELIVERED').length}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#6A5850]">Paid Revenue</p>
          <p className="mt-1 font-serif-editorial text-2xl font-semibold text-[#2C1E1A] tabular-nums">
            {formatINR(paidRevenuePaise)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#6A5850]">Menu Items / Priced SKUs</p>
          <p className="mt-1 font-serif-editorial text-2xl font-semibold text-[#4F614C] tabular-nums">
            {products.length} / {flatVariants.length}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#6A5850]">Logged Rate Revisions</p>
          <p className="mt-1 font-serif-editorial text-2xl font-semibold text-[#B85D3B] tabular-nums">
            {auditLogs.length}
          </p>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap border border-[#2C1E1A]/15 bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              activeTab === 'queue'
                ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                : 'text-[#6A5850] hover:text-[#2C1E1A]'
            }`}
          >
            Orders Queue
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pricing')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              activeTab === 'pricing'
                ? 'bg-[#B85D3B] text-[#FAF7F2]'
                : 'text-[#6A5850] hover:text-[#2C1E1A]'
            }`}
          >
            <IndianRupee className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pricing & Rate Card</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              activeTab === 'menu'
                ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                : 'text-[#6A5850] hover:text-[#2C1E1A]'
            }`}
          >
            Daily Menu & Stock
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inquiries')}
            className={`px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              activeTab === 'inquiries'
                ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                : 'text-[#6A5850] hover:text-[#2C1E1A]'
            }`}
          >
            Bulk Inquiries ({inquiries.filter((i) => i.status === 'NEW').length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              activeTab === 'settings'
                ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                : 'text-[#6A5850] hover:text-[#2C1E1A]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Store & Promos</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              activeTab === 'security'
                ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                : 'text-[#6A5850] hover:text-[#2C1E1A]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Security Log</span>
          </button>
        </div>

        {activeTab === 'queue' && (
          <label className="inline-flex items-center gap-2 text-xs text-[#6A5850] cursor-pointer">
            <input
              type="checkbox"
              checked={includeUnpaid}
              onChange={(e) => setIncludeUnpaid(e.target.checked)}
              className="accent-[#B85D3B]"
            />
            <span>Include unpaid / abandoned carts</span>
          </label>
        )}

        {activeTab === 'pricing' && (
          <button
            type="button"
            onClick={() => setShowBulkPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 border border-[#2C1E1A]/20 bg-white px-4 py-2 text-xs font-semibold text-[#2C1E1A] hover:border-[#B85D3B] hover:text-[#B85D3B] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showBulkPanel ? 'Hide Bulk Adjustment' : 'Bulk Category Rate Revision'}</span>
          </button>
        )}

        {activeTab === 'menu' && (
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 bg-[#B85D3B] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#9B4B2E] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showAddForm ? 'Close Form' : 'Add Bake'}</span>
          </button>
        )}
      </div>

      {boardError && (
        <div
          role="alert"
          className="mt-4 border border-[#A63A24]/30 bg-[#A63A24]/8 px-4 py-3 text-sm text-[#A63A24]"
        >
          {boardError}
        </div>
      )}

      {boardNotice && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between gap-4 border border-[#4F614C]/30 bg-[#4F614C]/10 px-4 py-3 text-xs font-medium text-[#2C1E1A]"
        >
          <span>{boardNotice}</span>
          <button
            type="button"
            onClick={() => setBoardNotice(null)}
            className="text-[#4F614C] underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: ORDERS QUEUE GROUPED BY DELIVERY SLOT */}
      {activeTab === 'queue' && (
        <div className="mt-6 space-y-6">
          {/* Search, Status & Date Range Filters */}
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#2C1E1A]/12 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A5850]"
                aria-hidden="true"
              />
              <input
                type="search"
                maxLength={MAX.search}
                aria-label="Search orders by order number, customer name, or phone"
                value={orderSearch}
                onChange={(e) => {
                  setOrderSearch(e.target.value);
                  setOrderPage(1);
                }}
                placeholder="Search BAK-..., name, or phone"
                className="h-9 w-full rounded-lg border border-[#2C1E1A]/20 bg-[#FAF7F2] pl-9 pr-3 text-xs"
              />
            </div>
            <select
              aria-label="Filter orders by fulfillment status"
              value={orderStatusFilter}
              onChange={(e) => {
                setOrderStatusFilter(e.target.value as 'ALL' | FulfillmentStatus);
                setOrderPage(1);
              }}
              className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-[#FAF7F2] px-2.5 text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="BAKING">Baking</option>
              <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
              <option value="DELIVERED">Delivered</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <input
              type="date"
              aria-label="Filter orders from date"
              value={orderDateFrom}
              onChange={(e) => {
                setOrderDateFrom(e.target.value);
                setOrderPage(1);
              }}
              className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-[#FAF7F2] px-2.5 text-xs"
            />
            <input
              type="date"
              aria-label="Filter orders to date"
              value={orderDateTo}
              onChange={(e) => {
                setOrderDateTo(e.target.value);
                setOrderPage(1);
              }}
              className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-[#FAF7F2] px-2.5 text-xs"
            />
          </div>

          {loadingData && orders.length === 0 ? (
            <p className="text-sm text-[#6A5850]">Loading kitchen orders...</p>
          ) : Object.keys(groupedOrders).length === 0 ? (
            <div className="rounded-xl border border-[#2C1E1A]/10 bg-white p-10 text-center">
              <p className="font-serif-editorial text-xl text-[#2C1E1A]">
                No matching orders in queue
              </p>
              <p className="mt-1 text-xs text-[#6A5850]">
                Try clearing search/date filters. Confirmed online and Pay at Pickup orders appear here automatically.
              </p>
            </div>
          ) : (
            Object.entries(groupedOrders).map(([slotLabel, slotOrders]) => (
              <div key={slotLabel}>
                <h2 className="border-b border-[#2C1E1A]/12 pb-2 font-serif-editorial text-lg font-semibold text-[#2C1E1A]">
                  Slot: {slotLabel}{' '}
                  <span className="font-sans text-xs font-normal text-[#6A5850] tabular-nums">
                    ({slotOrders.length} {slotOrders.length === 1 ? 'order' : 'orders'})
                  </span>
                </h2>

                <div className="mt-4 divide-y divide-[#2C1E1A]/10 rounded-xl border border-[#2C1E1A]/10 bg-white">
                  {slotOrders.map((order) => {
                    const nextAction = NEXT_STATUS_ACTION[order.fulfillmentStatus];
                    const isPayAtPickupUnpaid =
                      order.paymentMethod === 'PAY_AT_PICKUP' && order.paymentStatus !== 'PAID';
                    const canAdvance =
                      (order.paymentStatus === 'PAID' || order.paymentMethod === 'PAY_AT_PICKUP') &&
                      Boolean(nextAction);
                    return (
                      <div
                        key={order.id}
                        className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#6A5850]">
                            <span className="font-mono font-semibold text-[#2C1E1A]">
                              {order.orderNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                order.paymentStatus === 'PAID'
                                  ? 'font-semibold text-[#4F614C]'
                                  : isPayAtPickupUnpaid
                                    ? 'font-semibold text-[#8A5A1A]'
                                    : 'font-semibold text-[#A63A24]'
                              }
                            >
                              {isPayAtPickupUnpaid ? 'PAY AT PICKUP' : order.paymentStatus}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#B85D3B]">
                              {STATUS_LABELS[order.fulfillmentStatus]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{order.fulfillmentType}</span>
                          </div>

                          <p className="text-sm font-semibold text-[#2C1E1A]">
                            {order.customerName}{' '}
                            <span className="font-normal text-[#6A5850] tabular-nums">
                              ({order.customerPhone})
                            </span>
                          </p>

                          <ul className="space-y-0.5 text-xs text-[#2C1E1A]">
                            {order.items.map((item) => (
                              <li key={item.id}>
                                <span className="font-semibold tabular-nums">{item.quantity}×</span>{' '}
                                {item.productNameSnapshot} ({item.variantLabelSnapshot}
                                {item.isEggless ? ', Eggless' : ', Classic'})
                                {item.customMessage && (
                                  <span className="ml-1.5 italic text-[#B85D3B]">
                                    — Plaque: “{item.customMessage}”
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>

                          {order.deliveryAddress && (
                            <p className="text-xs text-[#6A5850]">
                              Deliver to: {order.deliveryAddress.line1}, {order.deliveryAddress.pinCode}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="mr-1 font-semibold text-sm text-[#2C1E1A] tabular-nums">
                            {formatINR(order.totalPaise, { showDecimals: true })}
                          </span>

                          <button
                            type="button"
                            onClick={() => setKotOrder(order)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2C1E1A]/20 bg-white px-2.5 text-xs font-semibold text-[#2C1E1A] hover:border-[#2C1E1A] cursor-pointer whitespace-nowrap"
                          >
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>KOT</span>
                          </button>

                          <a
                            href={buildWhatsAppUrl(
                              `Hi ${order.customerName}! Update on ${SHOP_INFO.name} order ${order.orderNumber}: status is now ${STATUS_LABELS[order.fulfillmentStatus]}.`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Message ${order.customerName} on WhatsApp`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#256D46]/35 text-[#256D46] hover:bg-[#256D46]/5"
                          >
                            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>

                          {isPayAtPickupUnpaid && order.fulfillmentStatus !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() => void handleMarkOrderPaid(order.id)}
                              className="h-8 rounded-lg bg-[#4F614C] px-3 text-xs font-semibold text-white hover:bg-[#3D4C3A] cursor-pointer whitespace-nowrap"
                            >
                              Mark Paid
                            </button>
                          )}

                          {canAdvance && nextAction && (
                            <button
                              type="button"
                              onClick={() => void handleAdvanceStatus(order.id, nextAction.next)}
                              className="h-8 rounded-lg bg-[#B85D3B] px-3.5 text-xs font-semibold text-[#FAF7F2] transition-colors hover:bg-[#9B4B2E] cursor-pointer whitespace-nowrap"
                            >
                              {nextAction.label}
                            </button>
                          )}

                          {order.paymentStatus === 'PAID' &&
                            order.fulfillmentStatus !== 'DELIVERED' &&
                            order.fulfillmentStatus !== 'CANCELLED' && (
                              <button
                                type="button"
                                onClick={() => void handleRefundOrder(order.id)}
                                className="h-8 rounded-lg border border-[#2C1E1A]/20 px-3 text-xs font-semibold text-[#6A5850] hover:border-[#A63A24] hover:text-[#A63A24] cursor-pointer whitespace-nowrap"
                              >
                                Refund
                              </button>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}

          {/* Pagination Controls */}
          {orderTotal > orderPageSize && (
            <div className="flex items-center justify-between border-t border-[#2C1E1A]/10 pt-4 text-xs text-[#6A5850]">
              <span className="tabular-nums">
                Page {orderPage} of {Math.max(1, Math.ceil(orderTotal / orderPageSize))} · {orderTotal} total order(s)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={orderPage <= 1}
                  onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2C1E1A]/20 bg-white px-3 font-semibold text-[#2C1E1A] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={orderPage * orderPageSize >= orderTotal}
                  onClick={() => setOrderPage((p) => p + 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2C1E1A]/20 bg-white px-3 font-semibold text-[#2C1E1A] disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PRICING & RATE CARD MANAGER */}
      {activeTab === 'pricing' && (
        <div className="mt-6 space-y-8">
          {/* Collapsible Bulk Category Rate Revision Panel */}
          {showBulkPanel && (
            <form
              onSubmit={handleApplyBulkRevision}
              className="border border-[#B85D3B]/30 bg-[#F3EDE3]/70 p-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-serif-editorial text-xl font-semibold text-[#2C1E1A]">
                    Bulk Category Rate Revision
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6A5850]">
                    Atomically adjust base prices across a category in a single row-locked ACID transaction, log every SKU change, and sync live to the storefront.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#B85D3B] tabular-nums">
                  Affects {bulkTargetCount} SKU{bulkTargetCount === 1 ? '' : 's'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label htmlFor="bulk-cat" className="block text-xs font-semibold text-[#2C1E1A]">
                    Category Scope
                  </label>
                  <select
                    id="bulk-cat"
                    value={bulkCategory}
                    onChange={(e) => setBulkCategory(e.target.value as 'all' | ProductCategory)}
                    className="mt-1 h-10 w-full border border-[#2C1E1A]/20 bg-white px-3 text-xs text-[#2C1E1A]"
                  >
                    <option value="all">All Categories ({flatVariants.length} SKUs)</option>
                    {CATEGORY_ORDER.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="bulk-mode" className="block text-xs font-semibold text-[#2C1E1A]">
                    Adjustment Type
                  </label>
                  <select
                    id="bulk-mode"
                    value={bulkMode}
                    onChange={(e) => setBulkMode(e.target.value as 'percent' | 'flat_rupees')}
                    className="mt-1 h-10 w-full border border-[#2C1E1A]/20 bg-white px-3 text-xs text-[#2C1E1A]"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="flat_rupees">Flat Amount (₹)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="bulk-amt" className="block text-xs font-semibold text-[#2C1E1A]">
                    {bulkMode === 'percent' ? 'Change (% e.g. 5 or -5)' : 'Change (₹ e.g. 10 or -10)'}
                  </label>
                  <input
                    id="bulk-amt"
                    type="number"
                    step="any"
                    required
                    {...(bulkMode === 'percent' ? RANGE.bulkPercent : RANGE.bulkRupees)}
                    value={bulkAmount}
                    onChange={(e) => setBulkAmount(e.target.value)}
                    className="mt-1 h-10 w-full border border-[#2C1E1A]/20 bg-white px-3 text-xs text-[#2C1E1A] tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="bulk-round" className="block text-xs font-semibold text-[#2C1E1A]">
                    Rounding Rule
                  </label>
                  <select
                    id="bulk-round"
                    value={bulkRound}
                    onChange={(e) => setBulkRound(Number(e.target.value) === 5 ? 5 : 1)}
                    className="mt-1 h-10 w-full border border-[#2C1E1A]/20 bg-white px-3 text-xs text-[#2C1E1A]"
                  >
                    <option value={1}>Nearest ₹1</option>
                    <option value={5}>Nearest ₹5</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="bulk-reason" className="block text-xs font-semibold text-[#2C1E1A]">
                    Audit Reason
                  </label>
                  <input
                    id="bulk-reason"
                    type="text"
                    maxLength={MAX.reason}
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    placeholder="Reason for revision"
                    className="mt-1 h-10 w-full border border-[#2C1E1A]/20 bg-white px-3 text-xs text-[#2C1E1A]"
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={bulkApplying}
                  className="bg-[#B85D3B] px-5 py-2.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#9B4B2E] disabled:opacity-60 cursor-pointer"
                >
                  {bulkApplying ? 'Applying Revision...' : `Apply to ${bulkTargetCount} SKUs`}
                </button>
              </div>
            </form>
          )}

          {/* Filter & Reason Toolbar */}
          <div className="flex flex-col justify-between gap-3 border border-[#2C1E1A]/12 bg-white p-4 md:flex-row md:items-center">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-72">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A5850]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  maxLength={MAX.search}
                  aria-label="Search rate card items"
                  value={rateSearch}
                  onChange={(e) => setRateSearch(e.target.value)}
                  placeholder="Search SKU (e.g. Red Velvet, Paneer Puff)..."
                  className="h-9 w-full border border-[#2C1E1A]/20 bg-[#FAF7F2] pl-9 pr-3 text-xs text-[#2C1E1A] focus:border-[#B85D3B] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter rate card by category"
                value={rateCategory}
                onChange={(e) => setRateCategory(e.target.value as 'all' | ProductCategory)}
                className="h-9 border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3 text-xs font-medium text-[#2C1E1A]"
              >
                <option value="all">All Categories ({flatVariants.length} SKUs)</option>
                {CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="rate-audit-reason" className="text-xs text-[#6A5850] whitespace-nowrap">
                Audit note:
              </label>
              <input
                id="rate-audit-reason"
                type="text"
                maxLength={MAX.reason}
                value={rateReason}
                onChange={(e) => setRateReason(e.target.value)}
                placeholder="Reason logged on save"
                className="h-9 w-48 border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3 text-xs text-[#2C1E1A] focus:border-[#B85D3B] focus:outline-none"
              />
            </div>
          </div>

          {/* Live Editable Rate Table (Direct Net INR Counter Rates) */}
          <div className="overflow-x-auto rounded-xl border border-[#2C1E1A]/12 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#2C1E1A]/15 bg-[#F3EDE3]/80 font-semibold text-[#2C1E1A]">
                  <th className="px-4 py-3">Item & Variant</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Menu Price (₹)</th>
                  <th className="px-4 py-3 text-right">Live Display</th>
                  <th className="px-4 py-3 text-right">Publish</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2C1E1A]/10">
                {filteredRateRows.map(({ product, variant }) => {
                  const draft = getVariantDraft(variant);
                  const draftPricePaise = Number.isFinite(Number(draft.priceRupees))
                    ? Math.round(Number(draft.priceRupees) * 100)
                    : variant.pricePaise;
                  const dirty = isRowDirty(variant);
                  const isSaving = savingVariantId === variant.id;
                  const justSaved = savedVariantId === variant.id;

                  return (
                    <tr
                      key={variant.id}
                      className={`transition-colors ${
                        dirty ? 'bg-[#B85D3B]/[0.05]' : 'hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-serif-editorial text-sm font-semibold text-[#2C1E1A]">
                          {product.name}
                        </p>
                        <p className="text-[11px] text-[#6A5850]">
                          {variant.label}
                          {!product.isAvailable && (
                            <span className="ml-2 font-semibold text-[#A63A24]">· Sold Out</span>
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#6A5850] whitespace-nowrap">
                        {CATEGORY_META[product.category]?.shortLabel}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="0.5"
                          {...RANGE.priceRupees}
                          aria-label={`Menu price in rupees for ${product.name} ${variant.label}`}
                          value={draft.priceRupees}
                          onChange={(e) =>
                            updateVariantDraft(variant, { priceRupees: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && dirty) {
                              e.preventDefault();
                              void handleSaveVariantRate(product, variant);
                            }
                          }}
                          className="h-8 w-24 rounded-md border border-[#2C1E1A]/20 bg-white px-2 text-right font-semibold text-[#2C1E1A] tabular-nums focus:border-[#B85D3B] focus:outline-none"
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#2C1E1A] tabular-nums whitespace-nowrap">
                        {formatINR(Math.max(0, draftPricePaise))}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {justSaved ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#4F614C]">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Live</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!dirty || isSaving}
                            onClick={() => void handleSaveVariantRate(product, variant)}
                            className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                              dirty
                                ? 'bg-[#B85D3B] text-[#FAF7F2] hover:bg-[#9B4B2E] cursor-pointer'
                                : 'border border-[#2C1E1A]/15 text-[#6A5850]/60 cursor-not-allowed'
                            }`}
                          >
                            {isSaving ? 'Saving...' : 'Save Rate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredRateRows.length === 0 && (
              <div className="p-8 text-center text-sm text-[#6A5850]">
                No menu SKUs match “{rateSearch}”.
              </div>
            )}
          </div>

          {/* Immutable Price Revision Audit Log */}
          <div className="rounded-xl border border-[#2C1E1A]/12 bg-white p-6">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#B85D3B]" aria-hidden="true" />
              <h2 className="font-serif-editorial text-xl font-semibold text-[#2C1E1A]">
                Recent Rate Revision Audit Log
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#6A5850]">
              Every price update is recorded atomically inside the database transaction alongside the live catalog version bump.
            </p>

            {auditLogs.length === 0 ? (
              <p className="mt-4 text-xs text-[#6A5850]">
                No rate revisions recorded yet. Edit any item price above to see live audit history here.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#2C1E1A]/12 text-[#6A5850]">
                      <th className="py-2 pr-4 font-semibold">Item & Variant</th>
                      <th className="py-2 pr-4 font-semibold">Rate Change</th>
                      <th className="py-2 pr-4 font-semibold">Reason</th>
                      <th className="py-2 font-semibold text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2C1E1A]/10">
                    {auditLogs.slice(0, 15).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-4 font-medium text-[#2C1E1A]">
                          {log.productName}{' '}
                          <span className="text-[#6A5850]">({log.variantLabel})</span>
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums">
                          <span className="text-[#6A5850] line-through">
                            {formatINR(log.oldPricePaise, { showDecimals: true })}
                          </span>{' '}
                          <span className="font-semibold text-[#B85D3B]">
                            → {formatINR(log.newPricePaise, { showDecimals: true })}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[#6A5850]">{log.reason}</td>
                        <td className="py-2.5 text-right text-[#6A5850] tabular-nums whitespace-nowrap">
                          {new Date(log.changedAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DAILY MENU & STOCK */}
      {activeTab === 'menu' && (
        <div className="mt-6 space-y-6">
          {showAddForm && (
            <form
              onSubmit={handleCreateProduct}
              className="grid grid-cols-1 gap-4 border border-[#2C1E1A]/15 bg-white p-6 sm:grid-cols-2"
            >
              <h2 className="sm:col-span-2 font-serif-editorial text-xl font-semibold text-[#2C1E1A]">
                Add New Menu Item
              </h2>
              <div>
                <label htmlFor="new-prod-name" className="block text-xs font-semibold text-[#2C1E1A]">
                  Bake Name
                </label>
                <input
                  id="new-prod-name"
                  required
                  minLength={3}
                  maxLength={MAX.productName}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Belgian Truffle Cool Cake"
                  className="mt-1 h-10 w-full border border-[#2C1E1A]/20 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-category" className="block text-xs font-semibold text-[#2C1E1A]">
                  Category
                </label>
                <select
                  id="new-prod-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ProductCategory)}
                  className="mt-1 h-10 w-full border border-[#2C1E1A]/20 bg-white px-3 text-sm"
                >
                  {CATEGORY_ORDER.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="new-prod-desc" className="block text-xs font-semibold text-[#2C1E1A]">
                  Description
                </label>
                <textarea
                  id="new-prod-desc"
                  required
                  minLength={10}
                  maxLength={MAX.description}
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Silky chocolate sponge layered with chilled truffle ganache."
                  className="mt-1 w-full border border-[#2C1E1A]/20 p-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-variant" className="block text-xs font-semibold text-[#2C1E1A]">
                  Variant Label
                </label>
                <input
                  id="new-prod-variant"
                  required
                  maxLength={MAX.sizeLabel}
                  value={newVariantLabel}
                  onChange={(e) => setNewVariantLabel(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#2C1E1A]/20 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-price" className="block text-xs font-semibold text-[#2C1E1A]">
                  Menu Price (₹)
                </label>
                <input
                  id="new-prod-price"
                  type="number"
                  required
                  {...RANGE.newPriceRupees}
                  value={newPriceRupees}
                  onChange={(e) => setNewPriceRupees(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#2C1E1A]/20 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="new-prod-stock" className="block text-xs font-semibold text-[#2C1E1A]">
                  Daily Stock Limit (blank = unlimited)
                </label>
                <input
                  id="new-prod-stock"
                  type="number"
                  {...RANGE.stock}
                  value={newStock}
                  onChange={(e) => setNewStock(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#2C1E1A]/20 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="new-prod-lead" className="block text-xs font-semibold text-[#2C1E1A]">
                  Lead Time (Hours)
                </label>
                <input
                  id="new-prod-lead"
                  type="number"
                  {...RANGE.leadHours}
                  value={newLeadHours}
                  onChange={(e) => setNewLeadHours(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#2C1E1A]/20 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="new-prod-image" className="block text-xs font-semibold text-[#2C1E1A]">
                  Studio Photograph
                </label>
                <select
                  id="new-prod-image"
                  required
                  value={newImageKey}
                  onChange={(e) => setNewImageKey(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#2C1E1A]/20 bg-white px-3 text-sm"
                >
                  <option value="">Choose a photo</option>
                  {PRODUCT_IMAGE_CHOICES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-4 text-xs text-[#2C1E1A]">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newEggless}
                    onChange={(e) => setNewEggless(e.target.checked)}
                    className="accent-[#4F614C]"
                  />
                  Eggless Available
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newVegan}
                    onChange={(e) => setNewVegan(e.target.checked)}
                    className="accent-[#4F614C]"
                  />
                  Vegan
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newGlutenFree}
                    onChange={(e) => setNewGlutenFree(e.target.checked)}
                    className="accent-[#4F614C]"
                  />
                  Gluten-Free
                </label>
              </div>
              <div className="sm:col-span-2 pt-2">
                <button
                  type="submit"
                  className="bg-[#2C1E1A] px-6 py-2.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#B85D3B] cursor-pointer"
                >
                  Save to Daily Menu
                </button>
              </div>
            </form>
          )}

          {/* Filter bar for stock tab */}
          <div className="flex flex-wrap items-center gap-2.5 border border-[#2C1E1A]/12 bg-white p-4">
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A5850]"
                aria-hidden="true"
              />
              <input
                type="search"
                maxLength={MAX.search}
                aria-label="Filter daily stock items"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Search 84 items for stock / sold-out toggle..."
                className="h-9 w-full border border-[#2C1E1A]/20 bg-[#FAF7F2] pl-9 pr-3 text-xs text-[#2C1E1A] focus:border-[#B85D3B] focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter stock list by category"
              value={menuCategory}
              onChange={(e) => setMenuCategory(e.target.value as 'all' | ProductCategory)}
              className="h-9 border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3 text-xs font-medium text-[#2C1E1A]"
            >
              <option value="all">All Categories ({products.length})</option>
              {CATEGORY_ORDER.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#2C1E1A]/10 border border-[#2C1E1A]/10 bg-white">
            {filteredMenuProducts.map((product) => (
              <div
                key={product.id}
                className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="shrink-0">
                    <MenuPhoto product={product} />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6A5850]">
                      <span>{CATEGORY_META[product.category]?.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{product.leadTimeHours}h notice</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          product.isAvailable
                            ? 'font-semibold text-[#4F614C]'
                            : 'font-semibold text-[#A63A24]'
                        }
                      >
                        {product.isAvailable ? 'Available Today' : 'Sold Out Today'}
                      </span>
                    </div>
                    <h3 className="font-serif-editorial text-lg font-semibold text-[#2C1E1A]">
                      {product.name}
                    </h3>
                  <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#6A5850]">
                    {product.variants.map((v) => {
                      const stockVal = getStockDraftValue(v);
                      const isSavingStock = savingStockVariantId === v.id;
                      return (
                        <div key={v.id} className="inline-flex items-center gap-2">
                          <span>
                            {v.label} ({formatINR(v.pricePaise)}) — Stock:
                          </span>
                          <input
                            type="number"
                            {...RANGE.stock}
                            placeholder="∞"
                            disabled={isSavingStock}
                            aria-label={`Stock for ${product.name} ${v.label} (blank for unlimited)`}
                            value={stockVal}
                            onChange={(e) =>
                              setStockDrafts((prev) => ({
                                ...prev,
                                [v.id]: e.target.value,
                              }))
                            }
                            onBlur={(e) => {
                              void handleStockCommit(product, v, e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleStockCommit(product, v, stockVal);
                              }
                            }}
                            className="h-8 w-16 rounded border border-[#2C1E1A]/20 bg-white px-2 text-xs text-[#2C1E1A] tabular-nums focus:border-[#B85D3B] focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2C1E1A]/20 bg-white px-3 text-xs font-semibold text-[#2C1E1A] hover:border-[#B85D3B] cursor-pointer whitespace-nowrap">
                    <ImagePlus className="h-3.5 w-3.5 text-[#B85D3B]" aria-hidden="true" />
                    <span>{uploadingProductId === product.id ? 'Uploading...' : 'Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={uploadingProductId === product.id}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          void handleUploadProductPhoto(product, file);
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={togglingProductId === product.id}
                    onClick={() => void handleToggleAvailability(product)}
                    className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                      product.isAvailable
                        ? 'border border-[#A63A24]/40 text-[#A63A24] hover:bg-[#A63A24] hover:text-white'
                        : 'bg-[#4F614C] text-[#FAF7F2] hover:bg-[#3D4C3A]'
                    }`}
                  >
                    {togglingProductId === product.id
                      ? 'Updating...'
                      : product.isAvailable
                        ? 'Mark Sold Out Today'
                        : 'Restock for Today'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${product.name}`}
                    onClick={() => void handleDeleteProduct(product)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2C1E1A]/15 text-[#6A5850] hover:border-[#A63A24] hover:text-[#A63A24] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'inquiries' && (
        <AdminInquiriesTab
          inquiries={inquiries}
          onUpdateStatus={handleUpdateInquiryStatus}
        />
      )}

      {activeTab === 'settings' && (
        <AdminStoreSettingsTab
          storeConfig={storeConfig}
          saving={savingSettings}
          onSave={handleSaveStoreConfig}
        />
      )}

      {activeTab === 'security' && (
        <AdminSecurityLogsTab logs={securityLogs} />
      )}

      <KotReceiptModal
        order={kotOrder}
        onClose={() => setKotOrder(null)}
      />
    </section>
  );
}
