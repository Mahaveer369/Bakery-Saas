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
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  applyProductPatch,
  applyVariantPatch,
  type CatalogMutationPatch,
  publishCrossTabCatalogSignal,
  removeProductFromList,
} from '../lib/catalogSync';
import { compressImageFileToDataUrl } from '../lib/imageUpload';
import {
  formatAlertTitle,
  getNextOrderAction,
  getOrderStatusLabel,
  isOrderUnseenByAdmin,
  playShopOrderBell,
  sendBrowserOrderNotification,
  triggerOrderVibration,
} from '../lib/orderAlert';
import {
  buildCustomerWhatsAppUrl,
  CATEGORY_META,
  CATEGORY_ORDER,
  DEFAULT_STORE_CONFIG,
  formatINR,
  SHOP_INFO,
} from '../lib/pricing';
import { PRODUCT_IMAGE_CHOICES, resolveProductImage } from '../lib/productImages';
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
import { NewOrderAlertBanner } from './NewOrderAlertBanner';

interface KitchenAdminViewProps {
  onMenuChanged: (patch?: CatalogMutationPatch) => void;
}

interface RateDraft {
  priceRupees: string;
}

interface FlatVariantRow {
  product: Product;
  variant: ProductVariant;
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
  const [unacknowledgedOrders, setUnacknowledgedOrders] = useState<OrderRecord[]>([]);
  const [orderSummary, setOrderSummary] = useState<{
    activePaidCount: number;
    paidRevenuePaise: number;
  }>({ activePaidCount: 0, paidRevenuePaise: 0 });
  const [showMoreOrderFilters, setShowMoreOrderFilters] = useState(false);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [acknowledgingAll, setAcknowledgingAll] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [auditLogs, setAuditLogs] = useState<PriceAuditLogEntry[]>([]);
  const [securityLogs, setSecurityLogs] = useState<AdminAuditLogEntry[]>([]);
  const [inquiries, setInquiries] = useState<BulkInquiryRecord[]>([]);
  const [storeConfig, setStoreConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [savingSettings, setSavingSettings] = useState(false);
  const [kotOrder, setKotOrder] = useState<OrderRecord | null>(null);
  const [uploadingProductId, setUploadingProductId] = useState<string | null>(null);

  // Bell ON by default so father never forgets to turn alerts on after signing in
  const [chimeEnabled, setChimeEnabled] = useState(true);
  const [muteUntilMs, setMuteUntilMs] = useState<number>(0);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [browserNotifyEnabled, setBrowserNotifyEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
    return Notification.permission === 'granted';
  });
  const audioCtxRef = useRef<AudioContext | null>(null);
  const notifiedOrderIdsRef = useRef<Set<string>>(new Set());
  const originalTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title : 'Gurukrupa Bakery Admin'
  );
  const isTemporarilyMuted = muteUntilMs > Date.now();
  const isBellMuted = !chimeEnabled || isTemporarilyMuted;

  const [loadingData, setLoadingData] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [boardNotice, setBoardNotice] = useState<string | null>(null);
  const ordersRequestIdRef = useRef(0);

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
  const [newImageKey, setNewImageKey] = useState(PRODUCT_IMAGE_CHOICES[0].key);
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

  const ensureAudioReady = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtor();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current
        .resume()
        .then(() => setSoundBlocked(false))
        .catch(() => setSoundBlocked(true));
    }
    return audioCtxRef.current;
  }, []);

  const ringBellOnce = useCallback((): boolean => {
    const ctx = ensureAudioReady();
    const played = playShopOrderBell(ctx);
    setSoundBlocked(!played);
    return played;
  }, [ensureAudioReady]);

  const applyOrdersPayload = useCallback(
    (ordersData: Partial<PaginatedOrdersResponse>) => {
      const nextOrders = Array.isArray(ordersData.orders) ? ordersData.orders : [];
      const nextTotal =
        typeof ordersData.total === 'number' ? ordersData.total : nextOrders.length;
      const nextUnseen = Array.isArray(ordersData.unacknowledgedOrders)
        ? ordersData.unacknowledgedOrders
        : nextOrders.filter(isOrderUnseenByAdmin);

      // Send browser popup + vibration only once per newly detected unseen order
      for (const order of nextUnseen) {
        if (!notifiedOrderIdsRef.current.has(order.id)) {
          notifiedOrderIdsRef.current.add(order.id);
          triggerOrderVibration();
          if (browserNotifyEnabled) {
            sendBrowserOrderNotification(order);
          }
        }
      }

      setOrders(nextOrders);
      setUnacknowledgedOrders(nextUnseen);
      setOrderTotal(nextTotal);
      if (ordersData.summary) {
        setOrderSummary(ordersData.summary);
      }
      setOrdersError(null);

      // Prevent getting trapped on an empty page after filtering or deletions
      if (nextTotal > 0 && nextOrders.length === 0 && orderPage > 1) {
        setOrderPage(1);
      }
    },
    [browserNotifyEnabled, orderPage]
  );

  const safeParseJson = async <T,>(resp: Response): Promise<T | null> => {
    try {
      return (await resp.json()) as T;
    } catch {
      return null;
    }
  };

  const loadOrdersOnly = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!adminToken) return;
      const reqId = ++ordersRequestIdRef.current;
      try {
        const headers = { Authorization: `Bearer ${adminToken}` };
        const ordersResp = await fetch(`/api/admin/orders?${buildOrdersQuery()}`, {
          headers,
          cache: 'no-store',
        });
        if (reqId !== ordersRequestIdRef.current) return;
        if (ordersResp.status === 401) {
          setAdminToken(null);
          setAuthError('Your session expired. Please sign in again.');
          return;
        }
        const ordersData = await safeParseJson<
          Partial<PaginatedOrdersResponse> & { error?: string }
        >(ordersResp);
        if (!ordersResp.ok || !ordersData) {
          const message =
            ordersData?.error || `Could not load orders (HTTP ${ordersResp.status}).`;
          setOrdersError(message);
          if (!options?.silent) {
            setBoardError(message);
          }
          return;
        }
        applyOrdersPayload(ordersData);
        if (!options?.silent) {
          setBoardError(null);
        }
      } catch {
        if (reqId !== ordersRequestIdRef.current) return;
        const message = 'Could not reach the server to load orders. Please retry.';
        setOrdersError(message);
        if (!options?.silent) {
          setBoardError(message);
        }
      }
    },
    [adminToken, buildOrdersQuery, applyOrdersPayload]
  );

  const loadKitchenData = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!adminToken) return;
      const reqId = ++ordersRequestIdRef.current;
      if (!options?.silent) setLoadingData(true);
      setBoardError(null);
      try {
        const headers = { Authorization: `Bearer ${adminToken}` };
        const [
          ordersResult,
          productsResult,
          auditResult,
          storeCfgResult,
          inquiriesResult,
          secLogsResult,
        ] = await Promise.allSettled([
          fetch(`/api/admin/orders?${buildOrdersQuery()}`, { headers, cache: 'no-store' }),
          fetch('/api/products?fresh=1', { cache: 'no-store' }),
          fetch('/api/admin/pricing/audit', { headers, cache: 'no-store' }),
          fetch('/api/admin/store-config', { headers, cache: 'no-store' }),
          fetch('/api/admin/inquiries', { headers, cache: 'no-store' }),
          fetch('/api/admin/audit-logs', { headers, cache: 'no-store' }),
        ]);

        // Only abort session if auth actually returned 401
        if (
          (ordersResult.status === 'fulfilled' && ordersResult.value.status === 401) ||
          (auditResult.status === 'fulfilled' && auditResult.value.status === 401)
        ) {
          setAdminToken(null);
          setAuthError('Your session expired. Please sign in again.');
          return;
        }

        // Orders are isolated so secondary endpoint errors never wipe or hide the queue
        if (reqId === ordersRequestIdRef.current) {
          if (ordersResult.status === 'fulfilled') {
            const ordersResp = ordersResult.value;
            const ordersData = await safeParseJson<
              Partial<PaginatedOrdersResponse> & { error?: string }
            >(ordersResp);
            if (!ordersResp.ok || !ordersData) {
              const message =
                ordersData?.error || `Could not load orders (HTTP ${ordersResp.status}).`;
              setOrdersError(message);
              setBoardError(message);
            } else {
              applyOrdersPayload(ordersData);
            }
          } else {
            const message = 'Could not reach the server to load orders. Please retry.';
            setOrdersError(message);
            setBoardError(message);
          }
        }

        if (productsResult.status === 'fulfilled' && productsResult.value.ok) {
          const productsData = await safeParseJson<{ products?: Product[] }>(productsResult.value);
          if (Array.isArray(productsData?.products)) {
            setProducts(productsData.products);
          }
        }
        if (auditResult.status === 'fulfilled' && auditResult.value.ok) {
          const auditData = await safeParseJson<{ logs?: PriceAuditLogEntry[] }>(auditResult.value);
          if (Array.isArray(auditData?.logs)) {
            setAuditLogs(auditData.logs);
          }
        }
        if (storeCfgResult.status === 'fulfilled' && storeCfgResult.value.ok) {
          const cfgData = await safeParseJson<{ storeConfig?: StoreConfig }>(storeCfgResult.value);
          if (cfgData?.storeConfig) setStoreConfig(cfgData.storeConfig);
        }
        if (inquiriesResult.status === 'fulfilled' && inquiriesResult.value.ok) {
          const inqData = await safeParseJson<{ inquiries?: BulkInquiryRecord[] }>(
            inquiriesResult.value
          );
          if (Array.isArray(inqData?.inquiries)) setInquiries(inqData.inquiries);
        }
        if (secLogsResult.status === 'fulfilled' && secLogsResult.value.ok) {
          const secData = await safeParseJson<{ logs?: AdminAuditLogEntry[] }>(secLogsResult.value);
          if (Array.isArray(secData?.logs)) setSecurityLogs(secData.logs);
        }
      } catch {
        if (!options?.silent) {
          setBoardError('Could not refresh shop board. Please retry.');
        }
      } finally {
        if (!options?.silent) setLoadingData(false);
      }
    },
    [adminToken, buildOrdersQuery, applyOrdersPayload]
  );

  useEffect(() => {
    if (adminToken) {
      void loadKitchenData();
    }
  }, [adminToken, loadKitchenData]);

  // Unlock browser AudioContext automatically on father's first tap/click inside admin
  useEffect(() => {
    if (!adminToken) return;
    const unlock = () => {
      const ctx = ensureAudioReady();
      if (ctx && ctx.state === 'running') {
        setSoundBlocked(false);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [adminToken, ensureAudioReady]);

  // Always-on lightweight 10s order poll while signed in (even if father is on Prices/QR tabs)
  useEffect(() => {
    if (!adminToken) return;
    const timer = window.setInterval(() => {
      void loadOrdersOnly({ silent: true });
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [adminToken, loadOrdersOnly]);

  // Instant <1s wake-up via SSE whenever a customer places an order
  useEffect(() => {
    if (!adminToken || typeof EventSource === 'undefined') return;
    let source: EventSource | null = null;
    try {
      source = new EventSource('/api/events/menu');
      const onOrderWakeup = () => {
        void loadOrdersOnly({ silent: true });
      };
      source.addEventListener('order_alert', onOrderWakeup);
    } catch {
      // Polling fallback above continues reliably
    }
    return () => {
      source?.close();
    };
  }, [adminToken, loadOrdersOnly]);

  // Auto-unmute after 5-minute snooze expires so unacknowledged orders ring again
  useEffect(() => {
    if (muteUntilMs <= 0) return;
    const remaining = muteUntilMs - Date.now();
    if (remaining <= 0) {
      setMuteUntilMs(0);
      return;
    }
    const timer = window.setTimeout(() => setMuteUntilMs(0), remaining + 50);
    return () => window.clearTimeout(timer);
  }, [muteUntilMs]);

  // Repeat loud warm shop bell + vibration every 5 seconds UNTIL every new order is acknowledged
  useEffect(() => {
    if (!adminToken || unacknowledgedOrders.length === 0 || isBellMuted) return;
    ringBellOnce();
    const timer = window.setInterval(() => {
      ringBellOnce();
      triggerOrderVibration();
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [adminToken, unacknowledgedOrders.length, isBellMuted, ringBellOnce]);

  // Flash browser tab title while any order is waiting unseen
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const baseTitle = originalTitleRef.current || 'Gurukrupa Bakery Admin';
    if (!adminToken || unacknowledgedOrders.length === 0) {
      document.title = baseTitle;
      return;
    }
    let flip = false;
    document.title = formatAlertTitle(unacknowledgedOrders.length, true, baseTitle);
    const timer = window.setInterval(() => {
      flip = !flip;
      document.title = formatAlertTitle(unacknowledgedOrders.length, flip, baseTitle);
    }, 1_100);
    return () => {
      window.clearInterval(timer);
      document.title = baseTitle;
    };
  }, [adminToken, unacknowledgedOrders.length]);

  const handleToggleChime = () => {
    if (!chimeEnabled || isTemporarilyMuted) {
      setChimeEnabled(true);
      setMuteUntilMs(0);
      ringBellOnce();
    } else {
      setChimeEnabled(false);
    }
  };

  const handleSnoozeBell5m = () => {
    if (isBellMuted) {
      setChimeEnabled(true);
      setMuteUntilMs(0);
      ringBellOnce();
    } else {
      setMuteUntilMs(Date.now() + 5 * 60 * 1000);
    }
  };

  const handleEnableBrowserNotify = async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setBoardNotice('Browser popups are not supported on this device — use the loud Bell alert instead.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      const granted = perm === 'granted';
      setBrowserNotifyEnabled(granted);
      setBoardNotice(
        granted
          ? 'Phone popup alerts enabled for new orders.'
          : 'Popup permission blocked — the screen alert bar and bell will still notify you.'
      );
    } catch {
      setBoardNotice('Popup alerts unavailable here — screen alert bar and bell stay active.');
    }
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
    setUnacknowledgedOrders([]);
    setAuditLogs([]);
    notifiedOrderIdsRef.current.clear();
  };

  const handleAcknowledgeOrder = async (orderId: string) => {
    if (!adminToken) return;
    setAcknowledgingId(orderId);
    setBoardError(null);
    // Stop ringing immediately on tap
    const nowIso = new Date().toISOString();
    setUnacknowledgedOrders((prev) => prev.filter((o) => o.id !== orderId));
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, adminAcknowledgedAt: o.adminAcknowledgedAt ?? nowIso } : o))
    );
    try {
      const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'acknowledge' }),
      });
      if (!resp.ok) {
        const err = (await resp.json()) as { error?: string };
        setBoardError(err.error ?? 'Could not mark order as seen.');
        await loadOrdersOnly({ silent: true });
      }
    } catch {
      setBoardError('Network error while marking order seen.');
      await loadOrdersOnly({ silent: true });
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleAcknowledgeAllOrders = async () => {
    if (!adminToken || unacknowledgedOrders.length === 0) return;
    setAcknowledgingAll(true);
    setBoardError(null);
    const nowIso = new Date().toISOString();
    setUnacknowledgedOrders([]);
    setOrders((prev) =>
      prev.map((o) => (isOrderUnseenByAdmin(o) ? { ...o, adminAcknowledgedAt: nowIso } : o))
    );
    try {
      const resp = await fetch('/api/admin/orders/acknowledge-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!resp.ok) {
        setBoardError('Could not mark all orders as seen.');
        await loadOrdersOnly({ silent: true });
      }
    } catch {
      setBoardError('Network error while acknowledging orders.');
      await loadOrdersOnly({ silent: true });
    } finally {
      setAcknowledgingAll(false);
    }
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

      const statusLabel = nextAvailable ? 'Visible on website' : 'Hidden from website';
      const summary = `${committedProduct.name} is now ${statusLabel}`;
      if (typeof data.version === 'number') {
        publishCrossTabCatalogSignal({
          version: data.version,
          summary,
          updatedAt: new Date().toISOString(),
        });
      }
      setBoardNotice(`${summary}.`);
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
        <div className="rounded-3xl bg-white p-8 shadow-sm ring-1 ring-[#3B1F27]/10">
          <div className="flex items-center gap-2 text-xs font-bold text-[#B5355D]">
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>Shop Admin Login</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-[#3B1F27]">
            {authStatus.needsSetup ? 'Set Admin Password' : 'Gurukrupa Admin'}
          </h1>
          <p className="mt-2 text-sm text-[#6E4A55]">
            {authStatus.needsSetup
              ? 'Create a password (at least 8 characters) to manage prices, menu items, orders, and offers.'
              : 'Enter your admin password to check orders, change prices, hide items, and manage QR offers.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-[#3B1F27]">
                {authStatus.needsSetup ? 'New Password' : 'Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={authStatus.needsSetup ? 8 : 1}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter password"
                className="mt-1.5 h-11 w-full rounded-xl bg-[#FFF5F8] px-3.5 text-sm text-[#3B1F27] ring-1 ring-[#3B1F27]/15 focus:outline-none focus:ring-2 focus:ring-[#D44A74]"
              />
            </div>

            {authStatus.needsSetup && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-semibold text-[#3B1F27]"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter password"
                  className="mt-1.5 h-11 w-full rounded-xl bg-[#FFF5F8] px-3.5 text-sm text-[#3B1F27] ring-1 ring-[#3B1F27]/15 focus:outline-none focus:ring-2 focus:ring-[#D44A74]"
                />
              </div>
            )}

            {authError && (
              <p role="alert" className="text-xs font-semibold text-[#9B2C2C]">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting || !authStatus.loaded}
              className="h-11 w-full rounded-full bg-[#D44A74] text-sm font-bold text-white transition-colors hover:bg-[#B5355D] cursor-pointer"
            >
              {authSubmitting
                ? 'Checking...'
                : authStatus.needsSetup
                  ? 'Save Password & Sign In'
                  : 'Sign In'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // Group orders by delivery slot window (safe against malformed timestamps)
  const groupedOrders = orders.reduce<Record<string, OrderRecord[]>>((acc, order) => {
    const parsedSlot = new Date(order.deliverySlot);
    const slotKey = Number.isNaN(parsedSlot.getTime())
      ? 'Pickup Time Pending'
      : parsedSlot.toLocaleString('en-IN', {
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

  return (
    <section className="mx-auto max-w-6xl px-3.5 py-6 sm:px-6 sm:py-10 lg:px-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3B1522]/10 pb-5">
        <div>
          <p className="text-xs font-medium text-[#663E4B]">
            {SHOP_INFO.name} · {SHOP_INFO.shortLocation}
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#3B1522] sm:text-3xl">
            Shop Counter
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSaveStoreConfig({ ...storeConfig, isOpen: !storeConfig.isOpen })}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer ${
              storeConfig.isOpen
                ? 'bg-[#1F7A3E] text-white hover:bg-[#176130]'
                : 'bg-[#9B2C2C] text-white hover:bg-[#7F2222]'
            }`}
          >
            <span>{storeConfig.isOpen ? 'Shop Open' : 'Shop Paused'}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleChime}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold cursor-pointer ring-1 ${
              !isBellMuted
                ? 'bg-[#FFF1F5] text-[#B43662] ring-[#B43662]/50'
                : 'bg-white text-[#663E4B] ring-[#3B1522]/15'
            }`}
          >
            {!isBellMuted ? (
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{!isBellMuted ? 'Bell On' : isTemporarilyMuted ? 'Muted 5m' : 'Bell Off'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              ringBellOnce();
              setBoardNotice('Test bell played — new orders ring every 5s until you tap Got It.');
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#3B1522] ring-1 ring-[#3B1522]/15 hover:bg-[#FFF1F5] cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5 text-[#B43662]" aria-hidden="true" />
            <span>Test Bell</span>
          </button>
          {!browserNotifyEnabled && (
            <button
              type="button"
              onClick={() => void handleEnableBrowserNotify()}
              className="hidden h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#3B1522] ring-1 ring-[#3B1522]/15 hover:bg-[#FFF1F5] cursor-pointer sm:inline-flex"
            >
              <span>Phone Popup</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadKitchenData()}
            aria-label="Refresh orders and menu"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#3B1522] ring-1 ring-[#3B1522]/15 hover:bg-[#FFF1F5] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            aria-label="Download orders CSV"
            className="hidden h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#3B1522] ring-1 ring-[#3B1522]/15 hover:bg-[#FFF1F5] cursor-pointer sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#663E4B] ring-1 ring-[#3B1522]/15 hover:text-[#9B2C2C] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>

      {/* Persistent Unmissable New Order Alert Banner (visible on EVERY tab until father taps Got It) */}
      <NewOrderAlertBanner
        orders={unacknowledgedOrders}
        soundMuted={isBellMuted}
        soundBlocked={soundBlocked}
        onUnlockSound={() => ringBellOnce()}
        onToggleMute={handleSnoozeBell5m}
        onAcknowledgeOne={(id) => void handleAcknowledgeOrder(id)}
        onAcknowledgeAll={() => void handleAcknowledgeAllOrders()}
        onPrintKot={(order) => setKotOrder(order)}
        onViewOrderInQueue={(orderNum) => {
          setActiveTab('queue');
          setOrderSearch(orderNum);
          setOrderStatusFilter('ALL');
          setOrderPage(1);
        }}
        acknowledgingId={acknowledgingId}
        acknowledgingAll={acknowledgingAll}
      />

      {/* Simple 4-Number Summary Strip */}
      <div className="mt-5 grid grid-cols-2 gap-3 border-b border-[#3B1522]/10 pb-5 sm:grid-cols-4 sm:gap-4">
        <button
          type="button"
          onClick={() => {
            setActiveTab('queue');
            setOrderStatusFilter('CONFIRMED');
            setOrderSearch('');
            setOrderPage(1);
          }}
          className={`rounded-2xl p-3.5 text-left transition-colors cursor-pointer ring-1 ${
            unacknowledgedOrders.length > 0
              ? 'bg-[#FFF1F5] ring-[#B43662]/45'
              : 'bg-white ring-[#3B1522]/10 hover:bg-[#FFF9FB]'
          }`}
        >
          <p className="text-xs font-semibold text-[#663E4B]">New (Unseen)</p>
          <p
            className={`mt-1 text-2xl font-extrabold tabular-nums ${
              unacknowledgedOrders.length > 0 ? 'text-[#B43662]' : 'text-[#3B1522]'
            }`}
          >
            {unacknowledgedOrders.length}
          </p>
        </button>
        <div className="rounded-2xl bg-white p-3.5 ring-1 ring-[#3B1522]/10">
          <p className="text-xs font-semibold text-[#663E4B]">Active Orders</p>
          <p className="mt-1 text-2xl font-extrabold text-[#3B1522] tabular-nums">
            {orderSummary.activePaidCount}
          </p>
        </div>
        <div className="rounded-2xl bg-white p-3.5 ring-1 ring-[#3B1522]/10">
          <p className="text-xs font-semibold text-[#663E4B]">Paid Revenue</p>
          <p className="mt-1 text-2xl font-extrabold text-[#3B1522] tabular-nums">
            {formatINR(orderSummary.paidRevenuePaise)}
          </p>
        </div>
        <div className="rounded-2xl bg-white p-3.5 ring-1 ring-[#3B1522]/10">
          <p className="text-xs font-semibold text-[#663E4B]">Items Shown</p>
          <p className="mt-1 text-2xl font-extrabold text-[#1F7A3E] tabular-nums">
            {products.filter((p) => p.isAvailable).length}
            <span className="text-sm font-semibold text-[#663E4B]">
              {' '}/ {products.length}
            </span>
          </p>
        </div>
      </div>

      {/* Simple Big-Tap Navigation Tabs */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-white p-1.5 shadow-sm ring-1 ring-[#3B1522]/10 no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              activeTab === 'queue'
                ? 'bg-[#4A1C2A] text-white'
                : 'text-[#3B1522] hover:bg-[#FFF1F5]'
            }`}
          >
            <span>Orders</span>
            <span
              className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                unacknowledgedOrders.length > 0
                  ? 'bg-[#B43662] text-white'
                  : activeTab === 'queue'
                    ? 'bg-white/25 text-white'
                    : 'bg-[#FFF1F5] text-[#B43662]'
              }`}
            >
              {unacknowledgedOrders.length > 0
                ? unacknowledgedOrders.length
                : orderSummary.activePaidCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pricing')}
            className={`inline-flex h-10 items-center gap-1 rounded-full px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              activeTab === 'pricing'
                ? 'bg-[#4A1C2A] text-white'
                : 'text-[#3B1522] hover:bg-[#FFF1F5]'
            }`}
          >
            <IndianRupee className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Prices</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`h-10 rounded-full px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              activeTab === 'menu'
                ? 'bg-[#4A1C2A] text-white'
                : 'text-[#3B1522] hover:bg-[#FFF1F5]'
            }`}
          >
            Show / Hide
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              activeTab === 'settings'
                ? 'bg-[#4A1C2A] text-white'
                : 'text-[#3B1522] hover:bg-[#FFF1F5]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Offers &amp; QR</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inquiries')}
            className={`h-10 rounded-full px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              activeTab === 'inquiries'
                ? 'bg-[#4A1C2A] text-white'
                : 'text-[#3B1522] hover:bg-[#FFF1F5]'
            }`}
          >
            Bulk Cakes ({inquiries.filter((i) => i.status === 'NEW').length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              activeTab === 'security'
                ? 'bg-[#4A1C2A] text-white'
                : 'text-[#3B1522] hover:bg-[#FFF1F5]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Activity</span>
          </button>
        </div>

        {activeTab === 'queue' && (
          <button
            type="button"
            onClick={() => setShowMoreOrderFilters((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#663E4B] ring-1 ring-[#3B1522]/15 hover:text-[#3B1522] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showMoreOrderFilters ? 'Hide Filters' : 'More Filters'}</span>
          </button>
        )}

        {activeTab === 'pricing' && (
          <button
            type="button"
            onClick={() => setShowBulkPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 border border-[#3B1F27]/20 bg-white px-4 py-2 text-xs font-semibold text-[#3B1F27] hover:border-[#D44A74] hover:text-[#D44A74] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showBulkPanel ? 'Hide Bulk Adjustment' : 'Bulk Category Rate Revision'}</span>
          </button>
        )}

        {activeTab === 'menu' && (
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 bg-[#D44A74] px-4 py-2 text-xs font-semibold text-[#FFF9FB] hover:bg-[#B5355D] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showAddForm ? 'Close Form' : 'Add Bake'}</span>
          </button>
        )}
      </div>

      {boardError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#A63A24]/30 bg-[#A63A24]/8 px-4 py-3 text-sm font-medium text-[#A63A24]"
        >
          <span>{boardError}</span>
          <button
            type="button"
            onClick={() => void loadKitchenData()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#A63A24] px-3.5 text-xs font-bold text-white hover:bg-[#8A2E1B] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {boardNotice && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between gap-4 border border-[#4F614C]/30 bg-[#4F614C]/10 px-4 py-3 text-xs font-medium text-[#3B1F27]"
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

      {/* TAB 1: SIMPLE ORDERS QUEUE */}
      {activeTab === 'queue' && (
        <div className="mt-5 space-y-5">
          {/* Quick Search + Simple Status Filter Pills */}
          <div className="space-y-3 rounded-2xl border border-[#3B1522]/10 bg-white p-3.5 sm:p-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#663E4B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search orders by order number, customer name, or phone"
                  value={orderSearch}
                  onChange={(e) => {
                    setOrderSearch(e.target.value);
                    setOrderPage(1);
                  }}
                  placeholder="Search order #, name, or mobile"
                  className="h-11 w-full rounded-full border border-[#3B1522]/15 bg-[#FFF9FB] pl-10 pr-4 text-sm text-[#3B1522] focus:border-[#B43662] focus:outline-none sm:h-10 sm:text-xs"
                />
              </div>

              {(orderSearch || orderStatusFilter !== 'ALL' || orderDateFrom || orderDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderSearch('');
                    setOrderStatusFilter('ALL');
                    setOrderDateFrom('');
                    setOrderDateTo('');
                    setOrderPage(1);
                  }}
                  className="h-9 shrink-0 rounded-full bg-[#FFF1F5] px-4 text-xs font-bold text-[#B43662] hover:bg-[#F7B7C9]/60 cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              {(
                [
                  { key: 'ALL', label: 'All Orders' },
                  { key: 'CONFIRMED', label: 'New' },
                  { key: 'BAKING', label: 'Preparing' },
                  { key: 'OUT_FOR_DELIVERY', label: 'Ready for Pickup' },
                  { key: 'DELIVERED', label: 'Picked Up' },
                ] as const
              ).map((chip) => {
                const active = orderStatusFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => {
                      setOrderStatusFilter(chip.key);
                      setOrderPage(1);
                    }}
                    className={`h-9 shrink-0 rounded-full px-4 text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#B43662] text-white'
                        : 'bg-[#FFF5F8] text-[#663E4B] hover:text-[#3B1522]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {showMoreOrderFilters && (
              <div className="grid grid-cols-1 gap-3 border-t border-[#3B1522]/10 pt-3 sm:grid-cols-3">
                <label className="text-[11px] font-semibold text-[#663E4B]">
                  From date
                  <input
                    type="date"
                    aria-label="Filter orders from date"
                    value={orderDateFrom}
                    onChange={(e) => {
                      setOrderDateFrom(e.target.value);
                      setOrderPage(1);
                    }}
                    className="mt-1 h-10 w-full rounded-xl border border-[#3B1522]/15 bg-[#FFF9FB] px-3 text-xs text-[#3B1522]"
                  />
                </label>
                <label className="text-[11px] font-semibold text-[#663E4B]">
                  To date
                  <input
                    type="date"
                    aria-label="Filter orders to date"
                    value={orderDateTo}
                    onChange={(e) => {
                      setOrderDateTo(e.target.value);
                      setOrderPage(1);
                    }}
                    className="mt-1 h-10 w-full rounded-xl border border-[#3B1522]/15 bg-[#FFF9FB] px-3 text-xs text-[#3B1522]"
                  />
                </label>
                <label className="flex items-center gap-2 self-end pb-2 text-xs text-[#663E4B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeUnpaid}
                    onChange={(e) => setIncludeUnpaid(e.target.checked)}
                    className="h-4 w-4 accent-[#B43662]"
                  />
                  <span>Show unpaid online carts</span>
                </label>
              </div>
            )}
          </div>

          {loadingData && orders.length === 0 ? (
            <p className="text-sm text-[#663E4B]">Loading orders...</p>
          ) : ordersError && orders.length === 0 ? (
            <div className="rounded-2xl border border-[#A63A24]/30 bg-white p-8 text-center">
              <p className="text-lg font-extrabold text-[#A63A24]">Could not load orders</p>
              <p className="mt-1 text-xs text-[#663E4B]">{ordersError}</p>
              <button
                type="button"
                onClick={() => void loadOrdersOnly()}
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-[#B43662] px-5 text-xs font-bold text-white hover:bg-[#992B52] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Try Again</span>
              </button>
            </div>
          ) : Object.keys(groupedOrders).length === 0 ? (
            <div className="rounded-2xl border border-[#3B1522]/10 bg-white p-10 text-center">
              <p className="font-serif-editorial text-xl text-[#3B1522]">
                {orderSearch || orderStatusFilter !== 'ALL' || orderDateFrom || orderDateTo
                  ? 'No orders match this filter'
                  : 'No orders here yet'}
              </p>
              <p className="mt-1 text-xs text-[#663E4B]">
                {orderSearch || orderStatusFilter !== 'ALL' || orderDateFrom || orderDateTo
                  ? 'Clear your search or status filter to see all placed orders.'
                  : 'New customer pickup orders will pop up at the top and ring automatically.'}
              </p>
              {(orderSearch || orderStatusFilter !== 'ALL' || orderDateFrom || orderDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderSearch('');
                    setOrderStatusFilter('ALL');
                    setOrderDateFrom('');
                    setOrderDateTo('');
                    setOrderPage(1);
                  }}
                  className="mt-4 inline-flex h-10 items-center rounded-full bg-[#4A1C2A] px-5 text-xs font-bold text-white hover:bg-[#3B1522] cursor-pointer"
                >
                  Show All Orders
                </button>
              )}
            </div>
          ) : (
            Object.entries(groupedOrders).map(([slotLabel, slotOrders]) => (
              <div key={slotLabel}>
                <h2 className="border-b border-[#3B1522]/12 pb-2 text-sm font-extrabold text-[#3B1522]">
                  {slotLabel}{' '}
                  <span className="font-normal text-[#663E4B] tabular-nums">
                    ({slotOrders.length})
                  </span>
                </h2>

                <div className="mt-3 space-y-3">
                  {slotOrders.map((order) => {
                    const nextAction = getNextOrderAction(
                      order.fulfillmentStatus,
                      order.fulfillmentType
                    );
                    const statusLabel = getOrderStatusLabel(
                      order.fulfillmentStatus,
                      order.fulfillmentType
                    );
                    const isPayAtPickupUnpaid =
                      order.paymentMethod === 'PAY_AT_PICKUP' && order.paymentStatus !== 'PAID';
                    const isUnseen = isOrderUnseenByAdmin(order);
                    const canAdvance =
                      (order.paymentStatus === 'PAID' || order.paymentMethod === 'PAY_AT_PICKUP') &&
                      Boolean(nextAction);
                    return (
                      <div
                        key={order.id}
                        className={`flex flex-col justify-between gap-4 rounded-2xl border bg-white p-4 transition-colors sm:p-5 lg:flex-row lg:items-center ${
                          isUnseen
                            ? 'border-2 border-[#B43662] bg-[#FFF9FB] shadow-[0_8px_22px_rgba(180,54,98,0.12)]'
                            : 'border-[#3B1522]/10'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#663E4B]">
                            {isUnseen && (
                              <span className="rounded-full bg-[#B43662] px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
                                NEW
                              </span>
                            )}
                            <span className="font-mono font-bold text-[#3B1522]">
                              {order.orderNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                order.paymentStatus === 'PAID'
                                  ? 'font-bold text-[#1F7A3E]'
                                  : isPayAtPickupUnpaid
                                    ? 'font-bold text-[#8A5A1A]'
                                    : 'font-bold text-[#A63A24]'
                              }
                            >
                              {isPayAtPickupUnpaid ? 'Pay at Shop' : order.paymentStatus}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-bold text-[#B43662]">{statusLabel}</span>
                          </div>

                          <p className="text-base font-bold text-[#3B1522]">
                            {order.customerName}{' '}
                            <span className="text-sm font-medium text-[#663E4B] tabular-nums">
                              · {order.customerPhone}
                            </span>
                          </p>

                          <ul className="space-y-0.5 text-sm text-[#3B1522]">
                            {order.items.map((item) => (
                              <li key={item.id}>
                                <span className="font-extrabold tabular-nums">{item.quantity}×</span>{' '}
                                {item.productNameSnapshot}{' '}
                                <span className="text-xs text-[#663E4B]">
                                  ({item.variantLabelSnapshot}
                                  {item.isEggless ? ', Eggless' : ''})
                                </span>
                                {item.customMessage && (
                                  <span className="ml-1.5 text-xs font-semibold italic text-[#B43662]">
                                    — “{item.customMessage}”
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>

                          {order.deliveryAddress && (
                            <p className="text-xs text-[#663E4B]">
                              Deliver to: {order.deliveryAddress.line1}, {order.deliveryAddress.pinCode}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="mr-1 text-base font-extrabold text-[#3B1522] tabular-nums">
                            {formatINR(order.totalPaise)}
                          </span>

                          {isUnseen && (
                            <button
                              type="button"
                              disabled={acknowledgingId === order.id}
                              onClick={() => void handleAcknowledgeOrder(order.id)}
                              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1F7A3E] px-4 text-xs font-extrabold text-white hover:bg-[#176130] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Got It</span>
                            </button>
                          )}

                          <a
                            href={`tel:${order.customerPhone}`}
                            aria-label={`Call ${order.customerName}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#3B1522]/18 bg-white text-[#3B1522] hover:border-[#4A1C2A]"
                          >
                            <Phone className="h-4 w-4" aria-hidden="true" />
                          </a>

                          <a
                            href={buildCustomerWhatsAppUrl(
                              order.customerPhone,
                              `Hi ${order.customerName}! Update on ${SHOP_INFO.name} order ${order.orderNumber}: ${statusLabel}.`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Message ${order.customerName} on WhatsApp`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#1F7A3E]/35 bg-white text-[#1F7A3E] hover:bg-[#1F7A3E]/5"
                          >
                            <MessageCircle className="h-4 w-4" aria-hidden="true" />
                          </a>

                          <button
                            type="button"
                            onClick={() => {
                              setKotOrder(order);
                              if (isUnseen) void handleAcknowledgeOrder(order.id);
                            }}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#3B1522]/18 bg-white px-3.5 text-xs font-bold text-[#3B1522] hover:border-[#4A1C2A] cursor-pointer whitespace-nowrap"
                          >
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Print Slip</span>
                          </button>

                          {isPayAtPickupUnpaid && order.fulfillmentStatus !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() => void handleMarkOrderPaid(order.id)}
                              className="h-10 rounded-full bg-[#4F614C] px-4 text-xs font-bold text-white hover:bg-[#3D4C3A] cursor-pointer whitespace-nowrap"
                            >
                              Mark Paid
                            </button>
                          )}

                          {canAdvance && nextAction && (
                            <button
                              type="button"
                              onClick={() => void handleAdvanceStatus(order.id, nextAction.next)}
                              className="h-10 rounded-full bg-[#4A1C2A] px-4 text-xs font-bold text-[#FFF9FB] transition-colors hover:bg-[#3B1522] cursor-pointer whitespace-nowrap"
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
                                className="h-10 rounded-full border border-[#3B1522]/15 px-3.5 text-xs font-semibold text-[#663E4B] hover:border-[#A63A24] hover:text-[#A63A24] cursor-pointer whitespace-nowrap"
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
            <div className="flex items-center justify-between border-t border-[#3B1F27]/10 pt-4 text-xs text-[#6E4A55]">
              <span className="tabular-nums">
                Page {orderPage} of {Math.max(1, Math.ceil(orderTotal / orderPageSize))} · {orderTotal} total order(s)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={orderPage <= 1}
                  onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#3B1F27]/20 bg-white px-3 font-semibold text-[#3B1F27] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={orderPage * orderPageSize >= orderTotal}
                  onClick={() => setOrderPage((p) => p + 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#3B1F27]/20 bg-white px-3 font-semibold text-[#3B1F27] disabled:opacity-40 cursor-pointer"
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
              className="border border-[#D44A74]/30 bg-[#FDE9EE]/70 p-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-serif-editorial text-xl font-semibold text-[#3B1F27]">
                    Bulk Category Rate Revision
                  </h2>
                  <p className="mt-0.5 text-xs text-[#663E4B]">
                    Change prices for an entire category in one tap and update the website right away.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#D44A74] tabular-nums">
                  Affects {bulkTargetCount} SKU{bulkTargetCount === 1 ? '' : 's'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label htmlFor="bulk-cat" className="block text-xs font-semibold text-[#3B1F27]">
                    Category Scope
                  </label>
                  <select
                    id="bulk-cat"
                    value={bulkCategory}
                    onChange={(e) => setBulkCategory(e.target.value as 'all' | ProductCategory)}
                    className="mt-1 h-10 w-full border border-[#3B1F27]/20 bg-white px-3 text-xs text-[#3B1F27]"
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
                  <label htmlFor="bulk-mode" className="block text-xs font-semibold text-[#3B1F27]">
                    Adjustment Type
                  </label>
                  <select
                    id="bulk-mode"
                    value={bulkMode}
                    onChange={(e) => setBulkMode(e.target.value as 'percent' | 'flat_rupees')}
                    className="mt-1 h-10 w-full border border-[#3B1F27]/20 bg-white px-3 text-xs text-[#3B1F27]"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="flat_rupees">Flat Amount (₹)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="bulk-amt" className="block text-xs font-semibold text-[#3B1F27]">
                    {bulkMode === 'percent' ? 'Change (% e.g. 5 or -5)' : 'Change (₹ e.g. 10 or -10)'}
                  </label>
                  <input
                    id="bulk-amt"
                    type="number"
                    step="any"
                    required
                    value={bulkAmount}
                    onChange={(e) => setBulkAmount(e.target.value)}
                    className="mt-1 h-10 w-full border border-[#3B1F27]/20 bg-white px-3 text-xs text-[#3B1F27] tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="bulk-round" className="block text-xs font-semibold text-[#3B1F27]">
                    Rounding Rule
                  </label>
                  <select
                    id="bulk-round"
                    value={bulkRound}
                    onChange={(e) => setBulkRound(Number(e.target.value) === 5 ? 5 : 1)}
                    className="mt-1 h-10 w-full border border-[#3B1F27]/20 bg-white px-3 text-xs text-[#3B1F27]"
                  >
                    <option value={1}>Nearest ₹1</option>
                    <option value={5}>Nearest ₹5</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="bulk-reason" className="block text-xs font-semibold text-[#3B1F27]">
                    Audit Reason
                  </label>
                  <input
                    id="bulk-reason"
                    type="text"
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    placeholder="Reason for revision"
                    className="mt-1 h-10 w-full border border-[#3B1F27]/20 bg-white px-3 text-xs text-[#3B1F27]"
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={bulkApplying}
                  className="bg-[#D44A74] px-5 py-2.5 text-xs font-semibold text-[#FFF9FB] hover:bg-[#B5355D] disabled:opacity-60 cursor-pointer"
                >
                  {bulkApplying ? 'Applying Revision...' : `Apply to ${bulkTargetCount} SKUs`}
                </button>
              </div>
            </form>
          )}

          {/* Filter & Reason Toolbar */}
          <div className="flex flex-col justify-between gap-3 border border-[#3B1F27]/12 bg-white p-4 md:flex-row md:items-center">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-72">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E4A55]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search rate card items"
                  value={rateSearch}
                  onChange={(e) => setRateSearch(e.target.value)}
                  placeholder="Search SKU (e.g. Red Velvet, Paneer Puff)..."
                  className="h-9 w-full border border-[#3B1F27]/20 bg-[#FFF9FB] pl-9 pr-3 text-xs text-[#3B1F27] focus:border-[#D44A74] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter rate card by category"
                value={rateCategory}
                onChange={(e) => setRateCategory(e.target.value as 'all' | ProductCategory)}
                className="h-9 border border-[#3B1F27]/20 bg-[#FFF9FB] px-3 text-xs font-medium text-[#3B1F27]"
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
              <label htmlFor="rate-audit-reason" className="text-xs text-[#6E4A55] whitespace-nowrap">
                Audit note:
              </label>
              <input
                id="rate-audit-reason"
                type="text"
                value={rateReason}
                onChange={(e) => setRateReason(e.target.value)}
                placeholder="Reason logged on save"
                className="h-9 w-48 border border-[#3B1F27]/20 bg-[#FFF9FB] px-3 text-xs text-[#3B1F27] focus:border-[#D44A74] focus:outline-none"
              />
            </div>
          </div>

          {/* Live Editable Rate Table (Direct Net INR Counter Rates) */}
          <div className="overflow-x-auto rounded-xl border border-[#3B1F27]/12 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#3B1F27]/15 bg-[#FDE9EE]/80 font-semibold text-[#3B1F27]">
                  <th className="px-4 py-3">Item & Variant</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Menu Price (₹)</th>
                  <th className="px-4 py-3 text-right">Live Display</th>
                  <th className="px-4 py-3 text-right">Publish</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3B1F27]/10">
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
                        dirty ? 'bg-[#D44A74]/[0.05]' : 'hover:bg-[#FFF9FB]'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-serif-editorial text-sm font-semibold text-[#3B1F27]">
                          {product.name}
                        </p>
                        <p className="text-[11px] text-[#6E4A55]">
                          {variant.label}
                          {!product.isAvailable && (
                            <span className="ml-2 font-semibold text-[#A63A24]">· Sold Out</span>
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#6E4A55] whitespace-nowrap">
                        {CATEGORY_META[product.category]?.shortLabel}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="0.5"
                          min={1}
                          max={50000}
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
                          className="h-8 w-24 rounded-md border border-[#3B1F27]/20 bg-white px-2 text-right font-semibold text-[#3B1F27] tabular-nums focus:border-[#D44A74] focus:outline-none"
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#3B1F27] tabular-nums whitespace-nowrap">
                        {formatINR(Math.max(0, draftPricePaise))}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {justSaved ? (
                          <span className="inline-flex items-center gap-1 font-bold text-[#1F7A3E]">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Saved</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!dirty || isSaving}
                            onClick={() => void handleSaveVariantRate(product, variant)}
                            className={`rounded-full px-4 py-1.5 font-bold transition-colors ${
                              dirty
                                ? 'bg-[#D44A74] text-white hover:bg-[#B5355D] cursor-pointer'
                                : 'bg-[#FFF5F8] text-[#6E4A55]/60 cursor-not-allowed'
                            }`}
                          >
                            {isSaving ? 'Saving...' : 'Save'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredRateRows.length === 0 && (
              <div className="p-8 text-center text-sm text-[#6E4A55]">
                No menu SKUs match “{rateSearch}”.
              </div>
            )}
          </div>

          {/* Immutable Price Revision Audit Log */}
          <div className="rounded-xl border border-[#3B1F27]/12 bg-white p-6">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#D44A74]" aria-hidden="true" />
              <h2 className="font-serif-editorial text-xl font-semibold text-[#3B1F27]">
                Recent Rate Revision Audit Log
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#663E4B]">
              Every price change is saved here with the old price, new price, and time.
            </p>

            {auditLogs.length === 0 ? (
              <p className="mt-4 text-xs text-[#6E4A55]">
                No rate revisions recorded yet. Edit any item price above to see live audit history here.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#3B1F27]/12 text-[#6E4A55]">
                      <th className="py-2 pr-4 font-semibold">Item & Variant</th>
                      <th className="py-2 pr-4 font-semibold">Rate Change</th>
                      <th className="py-2 pr-4 font-semibold">Reason</th>
                      <th className="py-2 font-semibold text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#3B1F27]/10">
                    {auditLogs.slice(0, 15).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-4 font-medium text-[#3B1F27]">
                          {log.productName}{' '}
                          <span className="text-[#6E4A55]">({log.variantLabel})</span>
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums">
                          <span className="text-[#6E4A55] line-through">
                            {formatINR(log.oldPricePaise, { showDecimals: true })}
                          </span>{' '}
                          <span className="font-semibold text-[#D44A74]">
                            → {formatINR(log.newPricePaise, { showDecimals: true })}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[#6E4A55]">{log.reason}</td>
                        <td className="py-2.5 text-right text-[#6E4A55] tabular-nums whitespace-nowrap">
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
              className="grid grid-cols-1 gap-4 border border-[#3B1F27]/15 bg-white p-6 sm:grid-cols-2"
            >
              <h2 className="sm:col-span-2 font-serif-editorial text-xl font-semibold text-[#3B1F27]">
                Add New Menu Item
              </h2>
              <div>
                <label htmlFor="new-prod-name" className="block text-xs font-semibold text-[#3B1F27]">
                  Bake Name
                </label>
                <input
                  id="new-prod-name"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Belgian Truffle Cool Cake"
                  className="mt-1 h-10 w-full border border-[#3B1F27]/20 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-category" className="block text-xs font-semibold text-[#3B1F27]">
                  Category
                </label>
                <select
                  id="new-prod-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ProductCategory)}
                  className="mt-1 h-10 w-full border border-[#3B1F27]/20 bg-white px-3 text-sm"
                >
                  {CATEGORY_ORDER.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="new-prod-desc" className="block text-xs font-semibold text-[#3B1F27]">
                  Description
                </label>
                <textarea
                  id="new-prod-desc"
                  required
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Silky chocolate sponge layered with chilled truffle ganache."
                  className="mt-1 w-full border border-[#3B1F27]/20 p-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-variant" className="block text-xs font-semibold text-[#3B1F27]">
                  Variant Label
                </label>
                <input
                  id="new-prod-variant"
                  required
                  value={newVariantLabel}
                  onChange={(e) => setNewVariantLabel(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#3B1F27]/20 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-price" className="block text-xs font-semibold text-[#3B1F27]">
                  Menu Price (₹)
                </label>
                <input
                  id="new-prod-price"
                  type="number"
                  required
                  min={5}
                  value={newPriceRupees}
                  onChange={(e) => setNewPriceRupees(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#3B1F27]/20 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="new-prod-stock" className="block text-xs font-semibold text-[#3B1F27]">
                  Daily Stock Limit (blank = unlimited)
                </label>
                <input
                  id="new-prod-stock"
                  type="number"
                  min={0}
                  value={newStock}
                  onChange={(e) => setNewStock(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#3B1F27]/20 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="new-prod-lead" className="block text-xs font-semibold text-[#3B1F27]">
                  Lead Time (Hours)
                </label>
                <input
                  id="new-prod-lead"
                  type="number"
                  min={1}
                  max={72}
                  value={newLeadHours}
                  onChange={(e) => setNewLeadHours(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#3B1F27]/20 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="new-prod-image" className="block text-xs font-semibold text-[#3B1F27]">
                  Studio Photograph
                </label>
                <select
                  id="new-prod-image"
                  value={newImageKey}
                  onChange={(e) => setNewImageKey(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#3B1F27]/20 bg-white px-3 text-sm"
                >
                  {PRODUCT_IMAGE_CHOICES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-4 text-xs text-[#3B1F27]">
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
                  className="bg-[#3B1F27] px-6 py-2.5 text-xs font-semibold text-[#FFF9FB] hover:bg-[#D44A74] cursor-pointer"
                >
                  Save to Daily Menu
                </button>
              </div>
            </form>
          )}

          {/* Filter bar for stock tab */}
          <div className="flex flex-wrap items-center gap-2.5 border border-[#3B1F27]/12 bg-white p-4">
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E4A55]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter daily stock items"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Search 84 items for stock / sold-out toggle..."
                className="h-9 w-full border border-[#3B1F27]/20 bg-[#FFF9FB] pl-9 pr-3 text-xs text-[#3B1F27] focus:border-[#D44A74] focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter stock list by category"
              value={menuCategory}
              onChange={(e) => setMenuCategory(e.target.value as 'all' | ProductCategory)}
              className="h-9 border border-[#3B1F27]/20 bg-[#FFF9FB] px-3 text-xs font-medium text-[#3B1F27]"
            >
              <option value="all">All Categories ({products.length})</option>
              {CATEGORY_ORDER.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#3B1F27]/10 border border-[#3B1F27]/10 bg-white">
            {filteredMenuProducts.map((product) => (
              <div
                key={product.id}
                className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="shrink-0">
                    <img
                      src={resolveProductImage(product.imageUrl)}
                      alt={product.name}
                      className="h-14 w-14 rounded-lg border border-[#3B1F27]/10 bg-[#FDE9EE] object-cover"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E4A55]">
                      <span>{CATEGORY_META[product.category]?.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{product.leadTimeHours}h notice</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          product.isAvailable
                            ? 'font-bold text-[#1F7A3E]'
                            : 'font-bold text-[#9B2C2C]'
                        }
                      >
                        {product.isAvailable ? 'Visible on site' : 'Hidden from site'}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#3B1F27]">
                      {product.name}
                    </h3>
                  <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#6E4A55]">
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
                            min={0}
                            max={999}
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
                            className="h-8 w-16 rounded-lg bg-[#FFF5F8] px-2 text-xs text-[#3B1F27] tabular-nums ring-1 ring-[#3B1F27]/15 focus:outline-none focus:ring-2 focus:ring-[#D44A74]"
                          />
                        </div>
                      );
                    })}
                  </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#3B1F27] ring-1 ring-[#3B1F27]/15 hover:bg-[#FDE9EE] cursor-pointer whitespace-nowrap">
                    <ImagePlus className="h-3.5 w-3.5 text-[#D44A74]" aria-hidden="true" />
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
                    className={`rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                      product.isAvailable
                        ? 'bg-[#FDE9EE] text-[#9B2C2C] ring-1 ring-[#9B2C2C]/25 hover:bg-[#9B2C2C] hover:text-white'
                        : 'bg-[#1F7A3E] text-white hover:bg-[#176130]'
                    }`}
                  >
                    {togglingProductId === product.id
                      ? 'Saving...'
                      : product.isAvailable
                        ? 'Hide on site'
                        : 'Show on site'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${product.name}`}
                    onClick={() => void handleDeleteProduct(product)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3B1F27]/15 text-[#6E4A55] hover:border-[#A63A24] hover:text-[#A63A24] cursor-pointer"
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
