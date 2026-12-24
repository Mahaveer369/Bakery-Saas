import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { isValidImageDataUrl } from '../lib/imageUpload.js';
import {
  cleanName,
  cleanText,
  inRange,
  isCalendarDay,
  isEmail,
  isName,
  isPhone,
  MAX,
  RANGE,
  toNumber,
} from '../lib/inputRules.js';
import {
  calculateOrderPricing,
  CATEGORY_ORDER,
  GST_RATE_BPS,
  isDeliverySlotValid,
  MAX_LINE_QUANTITY,
  sanitizeInscription,
  validatePinCode,
} from '../lib/pricing.js';
import {
  computeHmacSha256,
  isValidAdminTransition,
  sanitizeCsvCell,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../lib/razorpay.js';
import type {
  FulfillmentStatus,
  FulfillmentType,
  InquiryStatus,
  PaymentMethod,
  ProductCategory,
} from '../lib/types.js';
import {
  claimInitialAdminPassword,
  getAdminAuthStatus,
  hashClientIp,
  isValidAdminBearer,
  loginAdmin,
  requireAdminAuth,
  revokeAdminSession,
  sameSecret,
} from './adminAuth.js';
import {
  acknowledgeAllOrdersForAdmin,
  acknowledgeOrderForAdmin,
  bulkAdjustCategoryPricing,
  checkDatabaseHealth,
  ConcurrencyConflictError,
  consumeRateLimit,
  createBulkInquiry,
  createDraftOrder,
  createProduct,
  deleteProduct,
  generateNextOrderNumber,
  getAdminSetting,
  getCatalogMeta,
  getCatalogVersion,
  getOrderAccess,
  getOrderById,
  getOrderByRazorpayOrderId,
  getStoreConfig,
  getVariantsWithProductsByIds,
  listAdminAuditLogs,
  listAdminOrders,
  listAdminOrdersPaginated,
  listBulkInquiries,
  listPriceAuditLogs,
  listProducts,
  logAdminAudit,
  markOrderPaidAtCounter,
  pingDatabase,
  processRazorpayWebhookEvent,
  setAdminSettingIfMissing,
  toggleProductAvailability,
  updateBulkInquiryStatus,
  updateOrderFulfillmentStatus,
  updateProductImage,
  updateStoreConfig,
  updateVariantPricing,
  updateVariantStock,
} from './db.js';
import { isAuthorizedKeepaliveRequest, KeepaliveThrottle } from './keepalive.js';
import { apiErrors, isRealPhoto, jsonBody, jsonOnly, refuseOtherSites } from './requestGuards.js';

const SANDBOX_KEY_ID = 'rzp_test_gurukrupa';
const IS_SERVERLESS = Boolean(process.env.VERCEL);
const keepaliveThrottle = new KeepaliveThrottle(10_000);

// Real-time Server-Sent Events (SSE) hub used in persistent Node runtimes.
// On Vercel serverless, clients automatically switch to lightweight /api/menu-version sync.
const sseClients = new Set<Response>();

let cachedSandboxSecrets: { keySecret: string; webhookSecret: string } | null = null;

async function getOrCreateSandboxSecrets(): Promise<{
  keySecret: string;
  webhookSecret: string;
}> {
  if (cachedSandboxSecrets) return cachedSandboxSecrets;

  const generatedKey = crypto.randomBytes(32).toString('hex');
  const generatedWebhook = crypto.randomBytes(32).toString('hex');

  await setAdminSettingIfMissing('sandbox_rzp_key_secret', generatedKey);
  await setAdminSettingIfMissing('sandbox_rzp_webhook_secret', generatedWebhook);

  const keySecret = (await getAdminSetting('sandbox_rzp_key_secret')) ?? generatedKey;
  const webhookSecret = (await getAdminSetting('sandbox_rzp_webhook_secret')) ?? generatedWebhook;

  cachedSandboxSecrets = { keySecret, webhookSecret };
  return cachedSandboxSecrets;
}

async function getRazorpayRuntimeConfig() {
  const liveKeyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
  const liveKeySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  const liveWebhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim();
  const isLiveConfigured = Boolean(liveKeyId && liveKeySecret);

  if (isLiveConfigured) {
    return {
      mode: 'razorpay' as const,
      keyId: liveKeyId,
      keySecret: liveKeySecret,
      webhookSecret: liveWebhookSecret,
    };
  }

  const sandbox = await getOrCreateSandboxSecrets();
  return {
    mode: 'sandbox' as const,
    keyId: SANDBOX_KEY_ID,
    keySecret: sandbox.keySecret,
    webhookSecret: liveWebhookSecret || sandbox.webhookSecret,
  };
}

function broadcastMenuUpdate(version: number, summary: string): void {
  if (!IS_SERVERLESS && sseClients.size > 0) {
    const payload = JSON.stringify({
      type: 'menu_updated',
      version,
      summary,
      updatedAt: new Date().toISOString(),
    });
    for (const client of sseClients) {
      try {
        client.write(`event: menu_updated\ndata: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  }
}

/** PII-free wake-up ping so open /adminmama tabs fetch orders immediately (never includes name/phone/orderNumber). */
function broadcastOrderAlert(): void {
  if (!IS_SERVERLESS && sseClients.size > 0) {
    const payload = JSON.stringify({
      type: 'order_alert',
      updatedAt: new Date().toISOString(),
    });
    for (const client of sseClients) {
      try {
        client.write(`event: order_alert\ndata: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  }
}

function parseOptionalExpectedVersion(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const parsed = toNumber(raw);
  if (!Number.isInteger(parsed) || parsed < 1) return undefined;
  return parsed;
}

/** Counts this caller's tries in the shared database, so a limit holds across serverless instances. Answers 429 once it is used up. */
async function tooManyTries(
  req: Request,
  res: Response,
  limit: { bucket: string; max: number; minutes: number; error: string; requiresContactVerification?: boolean }
): Promise<boolean> {
  const { bucket, max, minutes, ...answer } = limit;
  const rl = await consumeRateLimit({
    bucketKey: `${bucket}:${hashClientIp(req.ip ?? 'unknown')}`,
    maxRequests: max,
    windowMs: minutes * 60 * 1000,
  });
  if (rl.allowed) return false;
  res.setHeader('Retry-After', String(rl.retryAfterSec));
  res.status(429).json(answer);
  return true;
}

/** `setupHints` names the database setting that is wrong. Only the health and keep-alive checks ask for it; customers get the plain message. */
function sendRouteError(res: Response, error: unknown, fallbackMessage: string, setupHints = false): void {
  if (error instanceof ConcurrencyConflictError) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(409).json({
      ok: false,
      code: 'CONCURRENCY_CONFLICT',
      currentVersion: error.currentVersion,
      error: error.message,
    });
    return;
  }

  const message = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  // Never leak raw connection strings, SQL, or stack traces to API callers.
  // Classify safe diagnostic reason codes so /api/health pinpoints Vercel/Supabase setup issues.
  const isMissingEnv = message.includes('PostgreSQL connection string missing');
  const isSslError =
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    message.toLowerCase().includes('self-signed certificate');
  const isAuthError = code === '28P01' || code === '28000';
  const isConnUnavailable =
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    code === '57P03' ||
    code === '08006' ||
    code === '08001';

  // Postgres repeats the offending value in "data exception" messages (class 22), and that value can be a customer's.
  console.error(fallbackMessage, {
    code: code || undefined,
    message: code.startsWith('22') ? undefined : message.slice(0, 300),
  });

  if (!setupHints) {
    const databaseDown = isMissingEnv || isSslError || isAuthError || isConnUnavailable;
    res.status(databaseDown ? 503 : 500).json({ ok: false, error: fallbackMessage });
    return;
  }

  if (isMissingEnv) {
    res.status(503).json({
      ok: false,
      code: 'DB_MISSING_ENV',
      error:
        'Database URL is missing. Connect Supabase/Postgres in Vercel Environment Variables and redeploy.',
    });
    return;
  }

  if (isSslError) {
    res.status(503).json({
      ok: false,
      code: 'DB_SSL_ERROR',
      error: 'Database TLS verification failed. Check DATABASE_SSL_REJECT_UNAUTHORIZED and connection string.',
    });
    return;
  }

  if (isAuthError) {
    res.status(503).json({
      ok: false,
      code: 'DB_AUTH_FAILED',
      error: 'Database credentials were rejected. Re-sync Supabase credentials in Vercel and redeploy.',
    });
    return;
  }

  if (isConnUnavailable) {
    res.status(503).json({
      ok: false,
      code: 'DB_UNREACHABLE',
      error:
        'Database connection is not reachable. Verify Supabase project is active and POSTGRES_URL/DATABASE_URL is configured.',
    });
    return;
  }

  res.status(500).json({ ok: false, error: fallbackMessage });
}

/** A built-in picture key, a real photo, a file of this site, or an https picture elsewhere. Never SVG, never another scheme. */
function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) {
    return isValidImageDataUrl(trimmed) && isRealPhoto(trimmed);
  }
  if (trimmed.length > MAX.imageUrl || /\.svgz?(?:[?#]|$)/i.test(trimmed)) return false;
  if (/^[a-z0-9_]+$/i.test(trimmed)) return true;
  // Browsers read "/\host" and "//host" as another website, so a path is spelled out here.
  if (/^(?:\/[\w.-]+)+$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !/[\s\\<>"]/.test(trimmed);
  } catch {
    return false;
  }
}

/**
 * What is wrong with new store settings, or null. The settings code quietly swaps a value it cannot use for the
 * default, so a mistyped amount has to be stopped here.
 */
function storeConfigProblem(body: Record<string, unknown>): string | null {
  const badPaise = (paise: unknown, range: { min: number; max: number }) =>
    paise !== undefined && !(typeof paise === 'number' && inRange(paise / 100, range));

  if (body.isOpen !== undefined && typeof body.isOpen !== 'boolean') return 'Choose open or paused.';
  if (badPaise(body.deliveryFeePaise, RANGE.deliveryFeeRupees)) return 'Delivery fee must be between ₹0 and ₹500.';
  if (badPaise(body.freeDeliveryThresholdPaise, RANGE.freeDeliveryRupees)) {
    return 'Free delivery must start between ₹0 and ₹10,000.';
  }
  if (body.promoCodes === undefined) return null;
  if (!Array.isArray(body.promoCodes) || body.promoCodes.length > 12) return 'Keep at most 12 promo codes.';
  for (const promo of body.promoCodes as Array<Record<string, unknown> | null>) {
    if (typeof promo?.code !== 'string' || !/^[A-Z0-9_-]{3,20}$/i.test(promo.code)) {
      return 'A promo code needs 3 to 20 letters, digits, "-" or "_".';
    }
    const percent = promo.type === 'PERCENT' && typeof promo.value === 'number' && inRange(promo.value, RANGE.promoPercent);
    const flat = promo.type === 'FLAT' && promo.value !== undefined && !badPaise(promo.value, RANGE.promoRupees);
    if (!percent && !flat) return `${promo.code}: take off 1 to 80 percent, or ₹1 to ₹2,000.`;
    if (promo.minSubtotalPaise === undefined || badPaise(promo.minSubtotalPaise, RANGE.promoMinRupees)) {
      return `${promo.code}: the smallest order must be between ₹0 and ₹10,000.`;
    }
  }
  return null;
}

async function createRazorpayOrderUpstream(params: {
  amountPaise: number;
  receipt: string;
  keyId: string;
  keySecret: string;
}): Promise<string> {
  const authHeader = Buffer.from(`${params.keyId}:${params.keySecret}`).toString('base64');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: 'INR',
        receipt: params.receipt,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Razorpay API responded with status ${resp.status}`);
    }
    const data = (await resp.json()) as { id?: string };
    if (!data.id) throw new Error('Razorpay API did not return an order ID');
    return data.id;
  } finally {
    clearTimeout(timeout);
  }
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.set('query parser', 'simple'); // ?a[b]=c stays text and never becomes an object
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // The API answers with data only: never kept by default, never shown in a frame, never run as a page.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  });

  // ---------------------------------------------------------------------------
  // 0. HEALTH & READINESS CHECK (Safe for uptime monitors & Vercel checks)
  // ---------------------------------------------------------------------------
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      const [health, version] = await Promise.all([checkDatabaseHealth(), getCatalogVersion()]);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        ok: true,
        database: health.database,
        provider: health.provider,
        poolMode: health.poolMode,
        latencyMs: health.latencyMs,
        catalogItems: health.catalogItems,
        version,
        runtime: IS_SERVERLESS ? 'vercel-serverless' : 'node',
      });
    } catch (error) {
      sendRouteError(res, error, 'Health check failed.', true);
    }
  });

  // Lightweight PostgreSQL keep-alive pinger (prevents Supabase 7-day pause & reduces Neon cold starts)
  const handleKeepalive = async (req: Request, res: Response) => {
    try {
      const authorized = isAuthorizedKeepaliveRequest({
        cronSecret: process.env.CRON_SECRET,
        authorizationHeader: req.header('authorization'),
        cronSecretHeader: req.header('x-cron-secret'),
      });
      if (!authorized) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(401).json({ ok: false, error: 'Unauthorized keepalive request.' });
        return;
      }

      const isAuthenticatedCron =
        Boolean((process.env.CRON_SECRET ?? '').trim()) && authorized;
      const result = await keepaliveThrottle.run(async () => {
        const ping = await pingDatabase({ forceWrite: isAuthenticatedCron });
        return {
          ...ping,
          timestamp: new Date().toISOString(),
        };
      });

      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.status(200).json(result);
    } catch (error) {
      sendRouteError(res, error, 'Database keepalive ping failed.', true);
    }
  };

  app.get('/api/cron/keepalive', handleKeepalive);
  app.head('/api/cron/keepalive', handleKeepalive);
  app.get('/api/ping', handleKeepalive);
  app.head('/api/ping', handleKeepalive);

  // ---------------------------------------------------------------------------
  // 1. RAZORPAY WEBHOOK ENDPOINT (Raw body BEFORE express.json!)
  // ---------------------------------------------------------------------------
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req: Request, res: Response) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : '');
        const signature = req.header('x-razorpay-signature');
        const eventId = req.header('x-razorpay-event-id');
        const { webhookSecret } = await getRazorpayRuntimeConfig();

        if (!webhookSecret) {
          res.status(503).json({ error: 'Razorpay webhook secret is not configured.' });
          return;
        }

        if (!verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)) {
          res.status(400).json({ error: 'Invalid Razorpay webhook signature.' });
          return;
        }

        const rawText = rawBody.toString('utf8');
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          res.status(400).json({ error: 'Malformed webhook JSON payload.' });
          return;
        }

        const eventType = typeof parsed.event === 'string' ? parsed.event : '';
        if (!eventType) {
          res.status(400).json({ error: 'Missing webhook event type.' });
          return;
        }

        const payloadObj = (parsed.payload ?? {}) as Record<
          string,
          Record<string, Record<string, unknown>>
        >;
        const orderEntity = payloadObj.order?.entity;
        const paymentEntity = payloadObj.payment?.entity;
        const refundEntity = payloadObj.refund?.entity;

        const razorpayOrderId =
          (typeof orderEntity?.id === 'string' && orderEntity.id) ||
          (typeof paymentEntity?.order_id === 'string' && paymentEntity.order_id) ||
          undefined;
        const razorpayPaymentId =
          (typeof paymentEntity?.id === 'string' && paymentEntity.id) ||
          (typeof refundEntity?.payment_id === 'string' && refundEntity.payment_id) ||
          undefined;

        const effectiveEventId =
          eventId && eventId.trim()
            ? eventId.trim()
            : `evt_${computeHmacSha256(rawText, webhookSecret).slice(0, 24)}`;

        const result = await processRazorpayWebhookEvent({
          eventId: effectiveEventId,
          eventType,
          rawPayloadJson: rawText,
          razorpayOrderId,
          razorpayPaymentId,
        });

        if (eventType === 'order.paid' && !result.deduplicated && result.catalogVersion !== null) {
          broadcastMenuUpdate(result.catalogVersion, 'Stock updated after confirmed order');
          broadcastOrderAlert();
        }

        res.status(200).json({
          received: true,
          deduplicated: result.deduplicated,
          orderNumber: result.updatedOrderNumber,
          version: result.catalogVersion,
        });
      } catch (error) {
        sendRouteError(res, error, 'Webhook processing failed.');
      }
    }
  );

  // From here on only our own pages may send anything, and only as JSON. Each limit sits just above the largest
  // genuine request, and a photo-sized body is read only once the kitchen login has been checked.
  app.use('/api', refuseOtherSites, jsonOnly);
  app.use('/api/admin/auth', jsonBody('4kb'));
  app.use('/api/admin/products', requireAdminAuth, jsonBody('700kb'));
  app.use('/api', jsonBody('32kb'));

  // Every id is made by this server, from letters, digits, "-" and "_".
  app.param('id', (_req, res, next, id: string) => {
    if (/^[\w-]{1,80}$/.test(id)) return next();
    res.status(404).json({ error: 'Not found.' });
  });

  // ---------------------------------------------------------------------------
  // 2. LIVE MENU VERSION, SSE STREAM & VERSION-ADDRESSED PUBLIC CATALOG
  // ---------------------------------------------------------------------------
  app.get('/api/menu-version', async (req: Request, res: Response) => {
    try {
      const meta = await getCatalogMeta();
      const etag = `W/"menu-v${meta.version}"`;
      // Short Edge CDN TTL coalesces concurrent mobile polls without delaying admin menu updates beyond a few seconds.
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=5, stale-while-revalidate=15');
      res.setHeader('ETag', etag);
      if (req.header('if-none-match') === etag) {
        res.status(304).end();
        return;
      }
      res.json({
        version: meta.version,
        updatedAt: meta.updatedAt,
        liveStream: !IS_SERVERLESS,
      });
    } catch (error) {
      sendRouteError(res, error, 'Unable to check menu version.');
    }
  });

  app.get('/api/events/menu', async (req: Request, res: Response) => {
    try {
      const version = await getCatalogVersion();

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

      // On Vercel serverless, close cleanly after announcing poll mode so lambdas never hang
      if (IS_SERVERLESS) {
        res.write(
          `retry: 30000\nevent: connected\ndata: ${JSON.stringify({
            version,
            mode: 'versioned-cdn',
            connectedAt: new Date().toISOString(),
          })}\n\n`
        );
        res.end();
        return;
      }

      if (sseClients.size >= 200) {
        res.status(503).json({ error: 'Too many live listeners' });
        return;
      }

      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      sseClients.add(res);
      res.write(
        `event: connected\ndata: ${JSON.stringify({
          version,
          mode: 'sse',
          connectedAt: new Date().toISOString(),
        })}\n\n`
      );

      const heartbeat = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
        } catch {
          clearInterval(heartbeat);
          sseClients.delete(res);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        sseClients.delete(res);
      });
    } catch (error) {
      sendRouteError(res, error, 'Unable to open live menu stream.');
    }
  });

  app.get('/api/products', async (req: Request, res: Response) => {
    try {
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const dietary = typeof req.query.dietary === 'string' ? req.query.dietary : undefined;
      const search = cleanText(req.query.search, { max: MAX.search });
      if (category && category !== 'all' && !CATEGORY_ORDER.includes(category as ProductCategory)) {
        res.status(400).json({ error: 'There is no such category.' });
        return;
      }
      const bypassCache = req.query.fresh === '1';
      const rawRequestedVersion = typeof req.query.v === 'string' ? Number(req.query.v) : NaN;
      const requestedVersion =
        Number.isInteger(rawRequestedVersion) && rawRequestedVersion > 0
          ? rawRequestedVersion
          : null;

      const meta = await getCatalogMeta();
      const filterKey = `${category ?? 'all'}:${dietary ?? 'all'}:${search.toLowerCase()}`;
      const etag = `"catalog-v${meta.version}-${crypto.createHash('sha1').update(filterKey).digest('hex').slice(0, 8)}"`;

      // Version-addressed requests (/api/products?v=<current>) are immutable at the Edge CDN
      // so admin edits immediately switch every client to ?v=<current+1> with zero stale lag
      // while 99%+ of public traffic still hits Vercel Edge CDN with zero DB/lambda pressure.
      const setCatalogCacheHeaders = () => {
        res.setHeader('ETag', etag);
        res.setHeader('X-Catalog-Version', String(meta.version));
        if (bypassCache) {
          res.setHeader('Cache-Control', 'no-store');
        } else if (requestedVersion !== null && requestedVersion === meta.version) {
          res.setHeader(
            'Cache-Control',
            'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
          );
        } else if (requestedVersion !== null) {
          // Requested version does not match current DB revision: never poison CDN cache for that key
          res.setHeader('Cache-Control', 'no-store');
        } else {
          // Direct unversioned /api/products hits revalidate fast so stale rates never linger
          res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=60');
        }
      };

      setCatalogCacheHeaders();
      if (!bypassCache && req.header('if-none-match') === etag) {
        res.status(304).end();
        return;
      }

      const [products, storeConfig] = await Promise.all([
        listProducts({ category, dietary, search, includeUnavailable: true }),
        getStoreConfig(),
      ]);
      res.json({ products, storeConfig, version: meta.version, updatedAt: meta.updatedAt });
    } catch (error) {
      sendRouteError(res, error, 'Unable to load bakery menu.');
    }
  });

  app.get('/api/store-config', async (_req: Request, res: Response) => {
    try {
      const storeConfig = await getStoreConfig();
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=60');
      res.json({ storeConfig });
    } catch (error) {
      sendRouteError(res, error, 'Unable to load store settings.');
    }
  });

  app.get('/api/delivery/check-pin', (req: Request, res: Response) => {
    const pin = typeof req.query.pin === 'string' ? req.query.pin : '';
    res.json(validatePinCode(pin));
  });

  // ---------------------------------------------------------------------------
  // 3. SERVER-AUTHORITATIVE CHECKOUT & RAZORPAY ORDER CREATION
  // ---------------------------------------------------------------------------
  app.post('/api/checkout/create-order', async (req: Request, res: Response) => {
    try {
      const error = 'Too many order attempts. Please wait a few minutes and try again.';
      if (await tooManyTries(req, res, { bucket: 'checkout_rl', max: 20, minutes: 10, error })) return;

      const storeConfig = await getStoreConfig();
      if (!storeConfig.isOpen) {
        res.status(503).json({
          code: 'STORE_PAUSED',
          error: storeConfig.closedMessage,
        });
        return;
      }

      // Only the fields named below are read. A price, discount or total sent along is ignored: they are worked out here.
      const body = req.body as Record<string, unknown>;
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0 || rawItems.length > 25) {
        res.status(400).json({ error: 'Your bag must contain between 1 and 25 items.' });
        return;
      }

      const customerName = cleanName(body.customerName);
      const customerEmail = cleanText(body.customerEmail);
      const customerPhone = cleanText(body.customerPhone);
      const paymentMethod = (body.paymentMethod ?? 'ONLINE') as PaymentMethod;
      const requestedType = (body.fulfillmentType ?? 'DELIVERY') as FulfillmentType;
      const fulfillmentType: FulfillmentType =
        paymentMethod === 'PAY_AT_PICKUP' ? 'PICKUP' : requestedType;
      // The pages send toISOString(). Date() alone would also take "2026 (anything at all)".
      const deliverySlot =
        typeof body.deliverySlot === 'string' && /^\d{4}(?:-\d{2}){2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(body.deliverySlot)
          ? body.deliverySlot
          : '';
      const promoCode = cleanText(body.promoCode, { max: MAX.promo });

      if (!isName(customerName)) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }
      if (paymentMethod === 'PAY_AT_PICKUP') {
        if (customerEmail !== '' && !isEmail(customerEmail)) {
          res.status(400).json({ error: 'Please enter a valid email address.' });
          return;
        }
      } else if (!isEmail(customerEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!isPhone(customerPhone)) {
        res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
        return;
      }
      if (
        !['ONLINE', 'PAY_AT_PICKUP'].includes(paymentMethod) ||
        !['DELIVERY', 'PICKUP'].includes(requestedType)
      ) {
        res.status(400).json({ error: 'Please choose delivery or pickup, and how you will pay.' });
        return;
      }

      let deliveryAddress = null;
      if (fulfillmentType === 'DELIVERY') {
        const addr = (body.deliveryAddress ?? {}) as Record<string, unknown>;
        const line1 = cleanText(addr.line1);
        const landmark = cleanText(addr.landmark, { max: MAX.landmark });
        const city = cleanText(addr.city, { max: MAX.city }) || 'Chirala';
        const pinCode = cleanText(addr.pinCode);

        if (line1.length < 5 || line1.length > MAX.address || !/[\p{L}\p{N}]/u.test(line1)) {
          res.status(400).json({ error: 'Please enter a complete street address for delivery.' });
          return;
        }
        const pinCheck = validatePinCode(pinCode);
        if (!pinCheck.serviceable) {
          res.status(400).json({ error: pinCheck.message });
          return;
        }
        deliveryAddress = { line1, landmark, city, pinCode };
      }

      const resolvedItems: Array<{
        productId: string;
        variantId: string;
        productNameSnapshot: string;
        variantLabelSnapshot: string;
        unitPricePaise: number;
        taxRateBps: number;
        quantity: number;
        isEggless: boolean;
        customMessage: string | null;
      }> = [];

      const parsedRequestedItems: Array<{
        variantId: string;
        quantity: number;
        isEggless: boolean;
        customMessage: string;
      }> = [];

      for (const rawItem of rawItems) {
        const { variantId, quantity, isEggless = false, customMessage } = (rawItem ?? {}) as Record<string, unknown>;
        if (
          typeof variantId !== 'string' ||
          !/^[\w-]{1,80}$/.test(variantId) ||
          typeof quantity !== 'number' ||
          !Number.isInteger(quantity) ||
          quantity <= 0 ||
          quantity > MAX_LINE_QUANTITY ||
          typeof isEggless !== 'boolean' ||
          (customMessage != null && typeof customMessage !== 'string')
        ) {
          res.status(400).json({ error: 'Invalid item or quantity in bag.' });
          return;
        }
        parsedRequestedItems.push({
          variantId,
          quantity,
          isEggless,
          customMessage: cleanText(customMessage),
        });
      }

      // Single batch query to fetch live authoritative DB rates, availability, and stock
      const variantLookup = await getVariantsWithProductsByIds(
        parsedRequestedItems.map((i) => i.variantId)
      );

      const requestedQtyByVariant = new Map<string, number>();
      let maxLeadTimeHours = 2;

      for (const reqItem of parsedRequestedItems) {
        const found = variantLookup.get(reqItem.variantId);
        if (!found) {
          res.status(400).json({ error: 'One of the items in your bag is no longer on the menu.' });
          return;
        }
        if (!found.product.isAvailable) {
          res.status(400).json({ error: `${found.product.name} is currently Sold Out Today.` });
          return;
        }

        const totalForVariant = (requestedQtyByVariant.get(reqItem.variantId) ?? 0) + reqItem.quantity;
        if (
          found.variant.stockRemaining !== null &&
          totalForVariant > found.variant.stockRemaining
        ) {
          res.status(400).json({
            error: `Only ${found.variant.stockRemaining} left today for ${found.product.name} (${found.variant.label}).`,
          });
          return;
        }
        requestedQtyByVariant.set(reqItem.variantId, totalForVariant);

        if (reqItem.isEggless && !found.product.isEgglessAvailable) {
          res.status(400).json({
            error: `${found.product.name} is not available in an eggless preparation.`,
          });
          return;
        }

        const inscription = sanitizeInscription(reqItem.customMessage);
        maxLeadTimeHours = Math.max(maxLeadTimeHours, found.product.leadTimeHours);

        resolvedItems.push({
          productId: found.product.id,
          variantId: found.variant.id,
          productNameSnapshot: found.product.name,
          variantLabelSnapshot: found.variant.label,
          unitPricePaise: found.variant.pricePaise,
          taxRateBps: found.variant.taxRateBps,
          quantity: reqItem.quantity,
          isEggless: reqItem.isEggless,
          customMessage: inscription || null,
        });
      }

      if (!isDeliverySlotValid(deliverySlot, maxLeadTimeHours)) {
        res.status(400).json({
          error: `Selected slot does not meet the minimum ${maxLeadTimeHours}-hour bakehouse notice required for your order.`,
        });
        return;
      }

      const pricing = calculateOrderPricing({
        items: resolvedItems.map((item) => {
          const found = variantLookup.get(item.variantId);
          return {
            unitPricePaise: item.unitPricePaise,
            quantity: item.quantity,
            taxRateBps: item.taxRateBps,
            productId: item.productId,
            category: found?.product.category,
            variantLabel: item.variantLabelSnapshot,
          };
        }),
        fulfillmentType,
        promoCode,
        storeConfig,
      });

      const deliverySlotIso = new Date(deliverySlot).toISOString();
      const orderNumber = await generateNextOrderNumber();
      const trackingToken = crypto.randomBytes(16).toString('hex');

      if (paymentMethod === 'PAY_AT_PICKUP') {
        const order = await createDraftOrder({
          orderNumber,
          trackingToken,
          customerName,
          customerEmail,
          customerPhone,
          fulfillmentType: 'PICKUP',
          paymentMethod: 'PAY_AT_PICKUP',
          deliveryAddress: null,
          deliverySlot: deliverySlotIso,
          promoCode: pricing.appliedPromo,
          discountPaise: pricing.discountPaise,
          subtotalPaise: pricing.subtotalPaise,
          taxPaise: pricing.taxPaise,
          deliveryFeePaise: 0,
          totalPaise: pricing.totalPaise,
          razorpayOrderId: null,
          items: resolvedItems,
        });
        const nextVersion = await getCatalogVersion();
        broadcastMenuUpdate(nextVersion, 'Stock updated after confirmed order');
        broadcastOrderAlert();
        res.status(201).json({
          orderId: order.id,
          orderNumber: order.orderNumber,
          trackingToken,
          paymentMethod: 'PAY_AT_PICKUP',
          amountPaise: order.totalPaise,
          currency: 'INR',
          mode: 'pay_at_pickup',
          pricing,
          order,
        });
        return;
      }

      const rzpConfig = await getRazorpayRuntimeConfig();

      let razorpayOrderId: string;
      if (rzpConfig.mode === 'razorpay') {
        razorpayOrderId = await createRazorpayOrderUpstream({
          amountPaise: pricing.totalPaise,
          receipt: orderNumber,
          keyId: rzpConfig.keyId,
          keySecret: rzpConfig.keySecret,
        });
      } else {
        razorpayOrderId = `order_sandbox_${crypto.randomBytes(8).toString('hex')}`;
      }

      const draftOrder = await createDraftOrder({
        orderNumber,
        trackingToken,
        customerName,
        customerEmail,
        customerPhone,
        fulfillmentType,
        paymentMethod: 'ONLINE',
        deliveryAddress,
        deliverySlot: deliverySlotIso,
        promoCode: pricing.appliedPromo,
        discountPaise: pricing.discountPaise,
        subtotalPaise: pricing.subtotalPaise,
        taxPaise: pricing.taxPaise,
        deliveryFeePaise: pricing.deliveryFeePaise,
        totalPaise: pricing.totalPaise,
        razorpayOrderId,
        items: resolvedItems,
      });

      res.status(201).json({
        orderId: draftOrder.id,
        orderNumber: draftOrder.orderNumber,
        trackingToken,
        paymentMethod: 'ONLINE',
        razorpayOrderId,
        amountPaise: draftOrder.totalPaise,
        currency: 'INR',
        keyId: rzpConfig.keyId,
        mode: rzpConfig.mode,
        pricing,
      });
    } catch (error) {
      sendRouteError(res, error, 'Could not initialize order checkout. Please try again.');
    }
  });

  app.post('/api/inquiries/bulk-cake', async (req: Request, res: Response) => {
    try {
      const error = 'Too many requests submitted. Please call us directly or retry shortly.';
      if (await tooManyTries(req, res, { bucket: 'inquiry_rl', max: 5, minutes: 15, error })) return;

      const body = req.body as Record<string, unknown>;
      const customerName = cleanName(body.customerName);
      const customerPhone = cleanText(body.customerPhone);
      const occasion = cleanText(body.occasion, { max: MAX.occasion }) || 'Birthday';
      const eventDate = cleanText(body.eventDate);
      const kg = Number(/^(\d{1,2}(?:\.\d{1,2})?) ?kg$/i.exec(cleanText(body.weightKg ?? '2 Kg'))?.[1]);
      const { egglessRequired = false } = body;
      const notes = cleanText(body.notes, { lines: true, max: MAX.notes });

      if (!isName(customerName)) {
        res.status(400).json({ error: 'Please enter your name.' });
        return;
      }
      if (!isPhone(customerPhone)) {
        res.status(400).json({ error: 'Please enter a valid phone / WhatsApp number.' });
        return;
      }
      // From yesterday, because the day changes at another hour elsewhere, up to two years ahead.
      const daysAhead = (Date.parse(eventDate) - Date.now()) / (24 * 60 * 60 * 1000);
      if (!isCalendarDay(eventDate) || !inRange(daysAhead, { min: -2, max: 731 })) {
        res.status(400).json({ error: 'Please select a valid event date.' });
        return;
      }
      if (!inRange(kg, RANGE.cakeKg)) {
        res.status(400).json({ error: 'Please enter a cake weight between 0.5 and 50 kg.' });
        return;
      }
      if (typeof egglessRequired !== 'boolean') {
        res.status(400).json({ error: 'Please choose egg or eggless.' });
        return;
      }

      const inquiry = await createBulkInquiry({
        customerName,
        customerPhone,
        occasion,
        eventDate,
        weightKg: `${kg} Kg`,
        egglessRequired,
        notes,
      });
      res.status(201).json({ inquiry });
    } catch (error) {
      sendRouteError(res, error, 'Unable to submit bulk cake request.');
    }
  });

  const payLimit = { bucket: 'pay_rl', max: 30, minutes: 10, error: 'Too many tries. Please wait a few minutes.' };

  app.post('/api/checkout/verify', async (req: Request, res: Response) => {
    try {
      if (await tooManyTries(req, res, payLimit)) return;
      const body = req.body as Record<string, unknown>;
      const razorpayOrderId =
        typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : '';
      const razorpayPaymentId =
        typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
      const razorpaySignature =
        typeof body.razorpay_signature === 'string' ? body.razorpay_signature : '';

      const { keySecret } = await getRazorpayRuntimeConfig();
      const verified = verifyRazorpayCheckoutSignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
        keySecret
      );
      if (!verified) {
        res.status(400).json({ verified: false, error: 'Payment signature mismatch.' });
        return;
      }

      const order = await getOrderByRazorpayOrderId(razorpayOrderId);
      res.json({
        verified: true,
        orderNumber: order?.orderNumber ?? null,
        paymentStatus: order?.paymentStatus ?? 'PENDING_PAYMENT',
        fulfillmentStatus: order?.fulfillmentStatus ?? 'AWAITING_PAYMENT',
      });
    } catch (error) {
      sendRouteError(res, error, 'Unable to verify payment right now.');
    }
  });

  app.post('/api/checkout/sandbox-complete', async (req: Request, res: Response) => {
    try {
      const rzpConfig = await getRazorpayRuntimeConfig();
      if (rzpConfig.mode !== 'sandbox') {
        res
          .status(403)
          .json({ error: 'Sandbox payment simulation is disabled in live Razorpay mode.' });
        return;
      }
      if (await tooManyTries(req, res, payLimit)) return;

      const body = req.body as Record<string, unknown>;
      const razorpayOrderId =
        typeof body.razorpayOrderId === 'string' && /^\w{1,60}$/.test(body.razorpayOrderId) ? body.razorpayOrderId : '';
      const outcome = body.outcome === 'failed' ? 'failed' : 'paid';

      const order = await getOrderByRazorpayOrderId(razorpayOrderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const paymentId = `pay_sandbox_${crypto.randomBytes(6).toString('hex')}`;
      const eventId = `evt_sandbox_${crypto.randomBytes(8).toString('hex')}`;
      const eventType = outcome === 'paid' ? 'order.paid' : 'payment.failed';

      const webhookBody = JSON.stringify({
        event: eventType,
        payload: {
          order: {
            entity: { id: razorpayOrderId, receipt: order.orderNumber, amount: order.totalPaise },
          },
          payment: {
            entity: {
              id: paymentId,
              order_id: razorpayOrderId,
              amount: order.totalPaise,
              currency: 'INR',
              status: outcome === 'paid' ? 'captured' : 'failed',
            },
          },
        },
      });

      const webhookSignature = computeHmacSha256(webhookBody, rzpConfig.webhookSecret);
      if (!verifyRazorpayWebhookSignature(webhookBody, webhookSignature, rzpConfig.webhookSecret)) {
        res.status(500).json({ error: 'Internal webhook signature verification error.' });
        return;
      }

      const webhookResult = await processRazorpayWebhookEvent({
        eventId,
        eventType,
        rawPayloadJson: webhookBody,
        razorpayOrderId,
        razorpayPaymentId: paymentId,
      });

      if (outcome === 'paid' && webhookResult.catalogVersion !== null) {
        broadcastMenuUpdate(webhookResult.catalogVersion, 'Stock updated after confirmed order');
        broadcastOrderAlert();
      }

      const checkoutSignature = computeHmacSha256(
        `${razorpayOrderId}|${paymentId}`,
        rzpConfig.keySecret
      );
      const updatedOrder = await getOrderById(order.id);

      res.json({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: checkoutSignature,
        order: updatedOrder,
      });
    } catch (error) {
      sendRouteError(res, error, 'Sandbox payment processing failed.');
    }
  });

  // ---------------------------------------------------------------------------
  // 4. CUSTOMER LIVE ORDER TRACKING
  // ---------------------------------------------------------------------------
  app.get('/api/orders/:orderNumber', async (req: Request, res: Response) => {
    try {
      const orderNumber = cleanText(req.params.orderNumber);
      const access = /^[a-z0-9-]{4,30}$/i.test(orderNumber) ? await getOrderAccess(orderNumber) : null;
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      const contact = cleanText(req.query.contact).toLowerCase();
      const isAdmin = await isValidAdminBearer(req.headers.authorization);

      // Only seeded local demo orders (with explicit demo-track- token prefix) skip contact check.
      // Real production orders with any orderNumber always require token, contact, or admin session.
      const isSeededDemoOrder = access?.trackingToken.startsWith('demo-track-');

      if (!isAdmin && !isSeededDemoOrder && !sameSecret(token, access?.trackingToken ?? crypto.randomUUID())) {
        // Order numbers run in sequence, so from here on the answer is the same whether or not this one exists.
        if (!contact) {
          res.status(403).json({
            error: 'Enter the email or phone number used at checkout to view this order.',
            requiresContactVerification: true,
          });
          return;
        }
        const error = 'Too many tries. Please wait a few minutes.';
        const limit = { bucket: 'track_rl', max: 30, minutes: 10, error, requiresContactVerification: true };
        if (await tooManyTries(req, res, limit)) return;

        const lastTen = (phone: string) => phone.replace(/\D/g, '').slice(-10);
        const contactMatches =
          access !== null &&
          (sameSecret(contact, access.customerEmail.toLowerCase()) ||
            (isPhone(contact) && sameSecret(lastTen(contact), lastTen(access.customerPhone))));
        if (!contactMatches) {
          res.status(404).json({
            error: 'We could not find an order with that number and that phone or email.',
            requiresContactVerification: true,
          });
          return;
        }
      }

      const order = access && (await getOrderById(access.id));
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      res.json({ order });
    } catch (error) {
      sendRouteError(res, error, 'Unable to look up order status.');
    }
  });

  // ---------------------------------------------------------------------------
  // 5. KITCHEN ADMIN AUTH & PROTECTED OPERATIONS
  // ---------------------------------------------------------------------------
  app.get('/api/admin/auth/status', async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await getAdminAuthStatus());
    } catch (error) {
      sendRouteError(res, error, 'Unable to verify admin setup status.');
    }
  });

  app.post('/api/admin/auth/claim', async (req: Request, res: Response) => {
    try {
      const error = 'Too many tries. Please wait a few minutes.';
      if (await tooManyTries(req, res, { bucket: 'claim_rl', max: 5, minutes: 15, error })) return;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const result = await claimInitialAdminPassword(password, req.ip ?? 'unknown');
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ token: result.token, expiresAt: result.expiresAt });
    } catch (error) {
      sendRouteError(res, error, 'Unable to set up admin password.');
    }
  });

  app.post('/api/admin/auth/login', async (req: Request, res: Response) => {
    try {
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const clientIp = req.ip ?? 'unknown';
      const result = await loginAdmin(password, clientIp);
      if (!result.ok) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        res.status(result.statusCode ?? 401).json({ error: result.error });
        return;
      }
      res.json({ token: result.token, expiresAt: result.expiresAt });
    } catch (error) {
      sendRouteError(res, error, 'Unable to sign in right now.');
    }
  });

  app.post('/api/admin/auth/logout', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
      await revokeAdminSession(token, req.ip ?? 'unknown');
      res.json({ ok: true });
    } catch (error) {
      sendRouteError(res, error, 'Unable to sign out right now.');
    }
  });

  app.get('/api/admin/orders', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const includeUnpaid = req.query.includeUnpaid === 'true';
      const search = cleanText(req.query.search, { max: MAX.search });
      const status = typeof req.query.status === 'string' ? req.query.status : '';
      const dateFrom = cleanText(req.query.dateFrom);
      const dateTo = cleanText(req.query.dateTo);
      if ([dateFrom, dateTo].some((day) => day && !isCalendarDay(day))) {
        res.status(400).json({ error: 'Choose a day that exists.' });
        return;
      }
      const page = toNumber(req.query.page ?? 1);
      const pageSize = toNumber(req.query.pageSize ?? 20);
      const result = await listAdminOrdersPaginated({
        includeUnpaid,
        search,
        status,
        dateFrom,
        dateTo,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      sendRouteError(res, error, 'Unable to load orders.');
    }
  });

  app.post('/api/admin/orders/acknowledge-all', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const count = await acknowledgeAllOrdersForAdmin();
      await logAdminAudit({
        action: 'ORDERS_ACKNOWLEDGED_ALL',
        target: `${count}`,
        actorIpHash: hashClientIp(req.ip ?? 'unknown'),
        details: `Acknowledged ${count} unseen order(s).`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, count });
    } catch (error) {
      sendRouteError(res, error, 'Unable to acknowledge orders.');
    }
  });

  app.patch('/api/admin/orders/:id', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const orderId = String(req.params.id ?? '');
      const order = await getOrderById(orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const action = typeof req.body?.action === 'string' ? req.body.action : 'status';
      const ipHash = hashClientIp(req.ip ?? 'unknown');

      if (action === 'acknowledge') {
        const updated = await acknowledgeOrderForAdmin(order.id);
        await logAdminAudit({
          action: 'ORDER_ACKNOWLEDGED',
          target: order.orderNumber,
          actorIpHash: ipHash,
          details: 'Admin acknowledged new order alert.',
        });
        res.setHeader('Cache-Control', 'no-store');
        res.json({ order: updated });
        return;
      }

      if (action === 'mark_paid') {
        const updated = await markOrderPaidAtCounter(order.id);
        await logAdminAudit({
          action: 'ORDER_MARKED_PAID',
          target: order.orderNumber,
          actorIpHash: ipHash,
          details: 'Counter payment collected for pickup order.',
        });
        res.json({ order: updated });
        return;
      }

      if (action === 'refund') {
        if (order.paymentStatus !== 'PAID') {
          res.status(400).json({ error: 'Only paid orders can be refunded.' });
          return;
        }
        const eventId = `evt_refund_${crypto.randomBytes(8).toString('hex')}`;
        const payload = JSON.stringify({
          event: 'refund.processed',
          payload: {
            order: { entity: { id: order.razorpayOrderId } },
            refund: { entity: { payment_id: order.razorpayPaymentId, amount: order.totalPaise } },
          },
        });
        await processRazorpayWebhookEvent({
          eventId,
          eventType: 'refund.processed',
          rawPayloadJson: payload,
          razorpayOrderId: order.razorpayOrderId ?? undefined,
          razorpayPaymentId: order.razorpayPaymentId ?? undefined,
        });
        await logAdminAudit({
          action: 'ORDER_REFUNDED',
          target: order.orderNumber,
          actorIpHash: ipHash,
          details: `Refunded ₹${(order.totalPaise / 100).toFixed(2)}.`,
        });
        res.json({ order: await getOrderById(order.id) });
        return;
      }

      const nextStatus = req.body?.fulfillmentStatus as FulfillmentStatus | undefined;
      if (!nextStatus || !isValidAdminTransition(order.fulfillmentStatus, nextStatus)) {
        res.status(400).json({ error: `This order is ${order.fulfillmentStatus} and cannot be changed to that.` });
        return;
      }

      const updated = await updateOrderFulfillmentStatus(order.id, nextStatus);
      await logAdminAudit({
        action: 'ORDER_STATUS',
        target: order.orderNumber,
        actorIpHash: ipHash,
        details: `${order.fulfillmentStatus} -> ${nextStatus}`,
      });
      res.json({ order: updated });
    } catch (error) {
      sendRouteError(res, error, 'Unable to update order status.');
    }
  });

  app.get('/api/admin/orders/export.csv', requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const orders = await listAdminOrders(false);
      const header = [
        'Order Number',
        'Delivery Slot',
        'Fulfillment Type',
        'Payment Status',
        'Kitchen Status',
        'Customer Name',
        'Customer Phone',
        'Items',
        'Subtotal (INR)',
        'Delivery (INR)',
        'Total (INR)',
      ];
      const rows = orders.map((o) => [
        o.orderNumber,
        new Date(o.deliverySlot).toLocaleString('en-IN'),
        o.fulfillmentType,
        o.paymentStatus,
        o.fulfillmentStatus,
        o.customerName,
        o.customerPhone,
        o.items
          .map(
            (i) =>
              `${i.quantity}x ${i.productNameSnapshot} (${i.variantLabelSnapshot}${i.isEggless ? ', Eggless' : ''}${i.customMessage ? ` — "${i.customMessage}"` : ''})`
          )
          .join(' | '),
        (o.subtotalPaise / 100).toFixed(2),
        (o.deliveryFeePaise / 100).toFixed(2),
        (o.totalPaise / 100).toFixed(2),
      ]);

      const csv = [header, ...rows]
        .map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','))
        .join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="gurukrupa-bakery-orders.csv"');
      res.send(csv);
    } catch (error) {
      sendRouteError(res, error, 'Unable to export orders.');
    }
  });

  // Live Admin Price & Stock Management
  app.patch('/api/admin/variants/:id', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const variantId = String(req.params.id ?? '');
      const body = req.body as Record<string, unknown>;

      let pricePaise: number | undefined;
      if (body.priceRupees !== undefined) {
        const parsedRupees = toNumber(body.priceRupees);
        if (!inRange(parsedRupees, RANGE.priceRupees)) {
          res.status(400).json({ error: 'Base price must be between ₹1 and ₹50,000.' });
          return;
        }
        pricePaise = Math.round(parsedRupees * 100);
      } else if (body.pricePaise !== undefined) {
        const parsedPaise = toNumber(body.pricePaise);
        if (!Number.isInteger(parsedPaise) || !inRange(parsedPaise / 100, RANGE.priceRupees)) {
          res.status(400).json({ error: 'Base price must be between ₹1 and ₹50,000.' });
          return;
        }
        pricePaise = parsedPaise;
      }

      let taxRateBps: number | undefined;
      if (body.taxRatePercent !== undefined) {
        const parsedPct = toNumber(body.taxRatePercent);
        if (!inRange(parsedPct, RANGE.taxPercent)) {
          res.status(400).json({ error: 'Tax rate must be between 0% and 28%.' });
          return;
        }
        taxRateBps = Math.round(parsedPct * 100);
      }

      let stockRemaining: number | null | undefined;
      if (body.stockRemaining !== undefined) {
        const rawStock = body.stockRemaining;
        stockRemaining = rawStock === null || rawStock === '' ? null : toNumber(rawStock);
        if (stockRemaining !== null && !(Number.isInteger(stockRemaining) && inRange(stockRemaining, RANGE.stock))) {
          res.status(400).json({ error: 'Stock must be an integer between 0 and 999.' });
          return;
        }
      }

      const reason = cleanText(body.reason, { max: MAX.reason }) || undefined;
      const expectedVersion = parseOptionalExpectedVersion(body.expectedVersion);
      const updated = await updateVariantPricing({
        variantId,
        pricePaise,
        taxRateBps,
        stockRemaining,
        reason,
        expectedVersion,
      });

      if (!updated) {
        res.status(404).json({ error: 'Menu variant not found.' });
        return;
      }

      if (updated.changed) {
        broadcastMenuUpdate(
          updated.catalogVersion,
          `Updated rate for ${updated.productName} (${updated.variant.label})`
        );
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        variant: updated.variant,
        version: updated.catalogVersion,
        auditEntry: updated.auditEntry,
      });
    } catch (error) {
      sendRouteError(res, error, 'Unable to update variant rate.');
    }
  });

  app.post('/api/admin/pricing/bulk', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const categoryRaw = typeof body.category === 'string' ? body.category : 'all';
      if (categoryRaw !== 'all' && !CATEGORY_ORDER.includes(categoryRaw as ProductCategory)) {
        res.status(400).json({ error: 'Invalid category for bulk rate revision.' });
        return;
      }
      const mode = body.mode ?? 'percent';
      if (mode !== 'percent' && mode !== 'flat_rupees') {
        res.status(400).json({ error: 'Choose a change in percent or in rupees.' });
        return;
      }
      const amount = toNumber(body.amount);
      if (!Number.isFinite(amount) || amount === 0) {
        res.status(400).json({ error: 'Enter a non-zero price adjustment amount.' });
        return;
      }
      if (mode === 'percent' && !inRange(amount, RANGE.bulkPercent)) {
        res.status(400).json({ error: 'Percentage change must be between -50% and +100%.' });
        return;
      }
      if (mode === 'flat_rupees' && !inRange(amount, RANGE.bulkRupees)) {
        res.status(400).json({ error: 'Flat adjustment must be between -₹500 and +₹2,000.' });
        return;
      }

      const roundToNearestRupee = body.roundToNearestRupee === 5 ? 5 : 1;
      const reason = cleanText(body.reason, { max: MAX.reason }) || undefined;

      const result = await bulkAdjustCategoryPricing({
        category: categoryRaw as 'all' | ProductCategory,
        mode,
        amount,
        roundToNearestRupee,
        reason,
      });

      if (result.updatedCount > 0) {
        broadcastMenuUpdate(
          result.catalogVersion,
          `Bulk rate revision applied to ${result.updatedCount} variants`
        );
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        updatedCount: result.updatedCount,
        updatedVariantIds: result.updatedVariantIds,
        version: result.catalogVersion,
      });
    } catch (error) {
      sendRouteError(res, error, 'Unable to apply bulk pricing.');
    }
  });

  app.get('/api/admin/pricing/audit', requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ logs: await listPriceAuditLogs(50) });
    } catch (error) {
      sendRouteError(res, error, 'Unable to load pricing audit logs.');
    }
  });

  app.patch(
    '/api/admin/products/:id/availability',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const productId = String(req.params.id ?? '');
        const isAvailable: unknown = req.body?.isAvailable;
        if (typeof isAvailable !== 'boolean') {
          res.status(400).json({ error: 'Choose available or sold out.' });
          return;
        }
        const expectedVersion = parseOptionalExpectedVersion(req.body?.expectedVersion);
        const updated = await toggleProductAvailability(productId, isAvailable, expectedVersion);
        if (!updated) {
          res.status(404).json({ error: 'Product not found.' });
          return;
        }
        broadcastMenuUpdate(
          updated.catalogVersion,
          `${updated.product.name} marked ${isAvailable ? 'Available' : 'Sold Out Today'}`
        );
        res.setHeader('Cache-Control', 'no-store');
        res.json({ product: updated.product, version: updated.catalogVersion });
      } catch (error) {
        sendRouteError(res, error, 'Unable to update item availability.');
      }
    }
  );

  app.patch(
    '/api/admin/variants/:id/stock',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const variantId = String(req.params.id ?? '');
        const rawStock = req.body?.stockRemaining;
        const stockRemaining = rawStock === null || rawStock === '' ? null : toNumber(rawStock);
        if (stockRemaining !== null && !(Number.isInteger(stockRemaining) && inRange(stockRemaining, RANGE.stock))) {
          res.status(400).json({
            error: 'Stock must be an integer between 0 and 999, or blank for unlimited.',
          });
          return;
        }
        const expectedVersion = parseOptionalExpectedVersion(req.body?.expectedVersion);
        const updated = await updateVariantStock(variantId, stockRemaining, expectedVersion);
        if (!updated) {
          res.status(404).json({ error: 'Variant not found.' });
          return;
        }
        broadcastMenuUpdate(updated.catalogVersion, 'Variant stock updated');
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, variant: updated.variant, version: updated.catalogVersion });
      } catch (error) {
        sendRouteError(res, error, 'Unable to update variant stock.');
      }
    }
  );

  app.post('/api/admin/products', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const name = cleanText(body.name);
      const description = cleanText(body.description);
      const category = body.category as ProductCategory;
      const imageUrl =
        typeof body.imageUrl === 'string' ? body.imageUrl.trim() : 'red_velvet_cake';
      const leadTimeHours = toNumber(body.leadTimeHours ?? 2);
      const tastingNotes = cleanText(body.tastingNotes, { max: MAX.tastingNotes });
      const variantLabel = cleanText(body.variantLabel, { max: MAX.sizeLabel }) || 'Standard';
      const priceRupees = toNumber(body.priceRupees);
      const taxRatePercent =
        body.taxRatePercent !== undefined ? toNumber(body.taxRatePercent) : GST_RATE_BPS / 100;
      const stockRemainingRaw = body.stockRemaining;
      const stockRemaining =
        stockRemainingRaw === null || stockRemainingRaw === '' || stockRemainingRaw === undefined
          ? null
          : toNumber(stockRemainingRaw);
      const { isEgglessAvailable = false, isVegan = false, isGlutenFree = false } = body;

      if (name.length < 3 || name.length > MAX.productName) {
        res.status(400).json({ error: 'Product name must be between 3 and 90 characters.' });
        return;
      }
      if (description.length < 10 || description.length > MAX.description) {
        res.status(400).json({ error: 'Description must be between 10 and 400 characters.' });
        return;
      }
      if (!CATEGORY_ORDER.includes(category)) {
        res.status(400).json({ error: 'Invalid category.' });
        return;
      }
      if (!isSafeImageUrl(imageUrl)) {
        res.status(400).json({ error: 'Invalid image selection.' });
        return;
      }
      if (!inRange(priceRupees, RANGE.newPriceRupees)) {
        res.status(400).json({ error: 'Price must be between ₹5 and ₹50,000.' });
        return;
      }
      if (!inRange(taxRatePercent, RANGE.taxPercent)) {
        res.status(400).json({ error: 'Tax rate must be between 0% and 28%.' });
        return;
      }
      if (!Number.isInteger(leadTimeHours) || !inRange(leadTimeHours, RANGE.leadHours)) {
        res.status(400).json({ error: 'Lead time must be between 1 and 72 hours.' });
        return;
      }
      if (stockRemaining !== null && !(Number.isInteger(stockRemaining) && inRange(stockRemaining, RANGE.stock))) {
        res.status(400).json({ error: 'Stock must be an integer between 0 and 999.' });
        return;
      }
      if (typeof isEgglessAvailable !== 'boolean' || typeof isVegan !== 'boolean' || typeof isGlutenFree !== 'boolean') {
        res.status(400).json({ error: 'Eggless, vegan and gluten-free are yes or no.' });
        return;
      }

      const created = await createProduct({
        name,
        description,
        category,
        imageUrl,
        isEgglessAvailable,
        isVegan,
        isGlutenFree,
        leadTimeHours,
        tastingNotes,
        variants: [
          {
            label: variantLabel,
            pricePaise: Math.round(priceRupees * 100),
            taxRateBps: Math.round(taxRatePercent * 100),
            stockRemaining,
          },
        ],
      });
      broadcastMenuUpdate(created.catalogVersion, `Added ${created.product.name} to daily menu`);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ product: created.product, version: created.catalogVersion });
    } catch (error) {
      sendRouteError(res, error, 'Unable to add menu item.');
    }
  });

  app.patch(
    '/api/admin/products/:id/image',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const productId = String(req.params.id ?? '');
        const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
        if (!isSafeImageUrl(imageUrl)) {
          res.status(400).json({
            error: 'Invalid image. Upload a JPG, PNG, or WebP photo under 450 KB after compression.',
          });
          return;
        }
        const expectedVersion = parseOptionalExpectedVersion(req.body?.expectedVersion);
        const updated = await updateProductImage(productId, imageUrl, expectedVersion);
        if (!updated) {
          res.status(404).json({ error: 'Product not found.' });
          return;
        }
        await logAdminAudit({
          action: 'PRODUCT_IMAGE_UPDATED',
          target: updated.product.name,
          actorIpHash: hashClientIp(req.ip ?? 'unknown'),
          details: imageUrl.startsWith('data:') ? 'Uploaded custom shop photo.' : `Set image key ${imageUrl}.`,
        });
        broadcastMenuUpdate(updated.catalogVersion, `Updated photo for ${updated.product.name}`);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ product: updated.product, version: updated.catalogVersion });
      } catch (error) {
        sendRouteError(res, error, 'Unable to update item photo.');
      }
    }
  );

  app.get('/api/admin/store-config', requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ storeConfig: await getStoreConfig() });
    } catch (error) {
      sendRouteError(res, error, 'Unable to load store settings.');
    }
  });

  app.put('/api/admin/store-config', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const problem = storeConfigProblem(body);
      if (problem) {
        res.status(400).json({ error: problem });
        return;
      }
      const updated = await updateStoreConfig({
        isOpen: typeof body.isOpen === 'boolean' ? body.isOpen : undefined,
        closedMessage: cleanText(body.closedMessage, { max: MAX.closedMessage }) || undefined,
        deliveryFeePaise:
          typeof body.deliveryFeePaise === 'number' ? Math.round(body.deliveryFeePaise) : undefined,
        freeDeliveryThresholdPaise:
          typeof body.freeDeliveryThresholdPaise === 'number'
            ? Math.round(body.freeDeliveryThresholdPaise)
            : undefined,
        promoCodes: Array.isArray(body.promoCodes) ? (body.promoCodes as never[]) : undefined,
        defaultQrPromoCode:
          typeof body.defaultQrPromoCode === 'string'
            ? body.defaultQrPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || undefined
            : undefined,
      });
      await logAdminAudit({
        action: 'STORE_CONFIG_UPDATED',
        target: 'store_config',
        actorIpHash: hashClientIp(req.ip ?? 'unknown'),
        details: `Store ${updated.config.isOpen ? 'OPEN' : 'PAUSED'}, delivery ₹${Math.round(updated.config.deliveryFeePaise / 100)}, free >= ₹${Math.round(updated.config.freeDeliveryThresholdPaise / 100)}, ${updated.config.promoCodes.length} promos.`,
      });
      broadcastMenuUpdate(
        updated.catalogVersion,
        updated.config.isOpen ? 'Store settings updated' : 'Store orders temporarily paused'
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ storeConfig: updated.config, version: updated.catalogVersion });
    } catch (error) {
      sendRouteError(res, error, 'Unable to update store settings.');
    }
  });

  app.get('/api/admin/audit-logs', requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ logs: await listAdminAuditLogs(80) });
    } catch (error) {
      sendRouteError(res, error, 'Unable to load security audit logs.');
    }
  });

  app.get('/api/admin/inquiries', requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ inquiries: await listBulkInquiries(60) });
    } catch (error) {
      sendRouteError(res, error, 'Unable to load bulk cake inquiries.');
    }
  });

  app.patch('/api/admin/inquiries/:id', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id ?? '');
      const status = cleanText(req.body?.status).toUpperCase() as InquiryStatus;
      if (!['NEW', 'CONTACTED', 'COMPLETED'].includes(status)) {
        res.status(400).json({ error: 'Invalid inquiry status.' });
        return;
      }
      const updated = await updateBulkInquiryStatus(id, status);
      if (!updated) {
        res.status(404).json({ error: 'Inquiry not found.' });
        return;
      }
      await logAdminAudit({
        action: 'INQUIRY_STATUS',
        target: `#${updated.id.slice(0, 8).toUpperCase()}`, // the reference the customer was given, not their name
        actorIpHash: hashClientIp(req.ip ?? 'unknown'),
        details: `Bulk cake request marked ${status}.`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ inquiry: updated });
    } catch (error) {
      sendRouteError(res, error, 'Unable to update inquiry status.');
    }
  });

  app.delete('/api/admin/products/:id', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const removed = await deleteProduct(String(req.params.id ?? ''));
      if (!removed.deleted || removed.catalogVersion === null) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      await logAdminAudit({
        action: 'PRODUCT_DELETED',
        target: String(req.params.id ?? ''),
        actorIpHash: hashClientIp(req.ip ?? 'unknown'),
        details: 'Menu item deleted from catalog.',
      });
      broadcastMenuUpdate(removed.catalogVersion, 'Menu item removed');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, version: removed.catalogVersion });
    } catch (error) {
      sendRouteError(res, error, 'Unable to remove menu item.');
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found.' });
  });
  app.use('/api', apiErrors);

  return app;
}
