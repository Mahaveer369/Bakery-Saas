import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  calculateOrderPricing,
  CATEGORY_ORDER,
  GST_RATE_BPS,
  isDeliverySlotValid,
  MAX_LINE_QUANTITY,
  sanitizeInscription,
  validatePinCode,
} from './src/lib/pricing.ts';
import {
  computeHmacSha256,
  isValidAdminTransition,
  sanitizeCsvCell,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from './src/lib/razorpay.ts';
import type { FulfillmentStatus, FulfillmentType, ProductCategory } from './src/lib/types.ts';
import {
  claimInitialAdminPassword,
  getAdminAuthStatus,
  isValidAdminBearer,
  loginAdmin,
  requireAdminAuth,
  revokeAdminSession,
} from './src/server/adminAuth.ts';
import {
  bulkAdjustCategoryPricing,
  createDraftOrder,
  createProduct,
  deleteProduct,
  generateNextOrderNumber,
  getOrderById,
  getOrderByOrderNumber,
  getOrderByRazorpayOrderId,
  getVariantWithProduct,
  listAdminOrders,
  listPriceAuditLogs,
  listProducts,
  processRazorpayWebhookEvent,
  toggleProductAvailability,
  updateOrderFulfillmentStatus,
  updateVariantPricing,
  updateVariantStock,
} from './src/server/db.ts';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral per-process secrets used ONLY in local/preview sandbox mode when real Razorpay env vars are unset
const SANDBOX_KEY_ID = 'rzp_test_maisoncrumb';
const SANDBOX_KEY_SECRET = crypto.randomBytes(32).toString('hex');
const SANDBOX_WEBHOOK_SECRET = crypto.randomBytes(32).toString('hex');

// Real-time Server-Sent Events (SSE) hub for instant Admin -> Storefront menu & rate sync
const sseClients = new Set<Response>();
let menuVersion = 1;

function broadcastMenuUpdate(summary: string): void {
  menuVersion += 1;
  const payload = JSON.stringify({
    type: 'menu_updated',
    version: menuVersion,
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

function getRazorpayRuntimeConfig() {
  const liveKeyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
  const liveKeySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  const liveWebhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim();
  const isLiveConfigured = Boolean(liveKeyId && liveKeySecret);

  return {
    mode: isLiveConfigured ? ('razorpay' as const) : ('sandbox' as const),
    keyId: isLiveConfigured ? liveKeyId : SANDBOX_KEY_ID,
    keySecret: isLiveConfigured ? liveKeySecret : SANDBOX_KEY_SECRET,
    webhookSecret: liveWebhookSecret || SANDBOX_WEBHOOK_SECRET,
  };
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (/^[a-z0-9_]+$/i.test(trimmed)) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ---------------------------------------------------------------------------
  // 1. RAZORPAY WEBHOOK ENDPOINT (Raw body BEFORE express.json!)
  // ---------------------------------------------------------------------------
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req: Request, res: Response) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : '');
        const signature = req.header('x-razorpay-signature');
        const eventId = req.header('x-razorpay-event-id');
        const { webhookSecret } = getRazorpayRuntimeConfig();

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

        const result = processRazorpayWebhookEvent({
          eventId: effectiveEventId,
          eventType,
          rawPayloadJson: rawText,
          razorpayOrderId,
          razorpayPaymentId,
        });

        if (eventType === 'order.paid' && !result.deduplicated) {
          broadcastMenuUpdate('Stock updated after confirmed order');
        }

        res.status(200).json({
          received: true,
          deduplicated: result.deduplicated,
          orderNumber: result.updatedOrderNumber,
        });
      } catch (error) {
        console.error('Webhook processing error:', error);
        res.status(500).json({ error: 'Webhook processing failed.' });
      }
    }
  );

  app.use(express.json({ limit: '100kb' }));

  // ---------------------------------------------------------------------------
  // 2. LIVE MENU SSE STREAM & PUBLIC CATALOG
  // ---------------------------------------------------------------------------
  app.get('/api/events/menu', (req: Request, res: Response) => {
    if (sseClients.size >= 200) {
      res.status(503).json({ error: 'Too many live listeners' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({ version: menuVersion, connectedAt: new Date().toISOString() })}\n\n`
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
  });

  app.get('/api/products', (req: Request, res: Response) => {
    try {
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const dietary = typeof req.query.dietary === 'string' ? req.query.dietary : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const products = listProducts({ category, dietary, search, includeUnavailable: true });
      res.json({ products, version: menuVersion });
    } catch (error) {
      console.error('Failed to list products:', error);
      res.status(500).json({ error: 'Unable to load bakery menu.' });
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
      const body = req.body as Record<string, unknown>;
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0 || rawItems.length > 25) {
        res.status(400).json({ error: 'Your bag must contain between 1 and 25 items.' });
        return;
      }

      const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
      const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim() : '';
      const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
      const fulfillmentType: FulfillmentType =
        body.fulfillmentType === 'PICKUP' ? 'PICKUP' : 'DELIVERY';
      const deliverySlot = typeof body.deliverySlot === 'string' ? body.deliverySlot.trim() : '';
      const promoCode = typeof body.promoCode === 'string' ? body.promoCode.trim() : '';

      if (customerName.length < 2 || customerName.length > 100) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || customerEmail.length > 120) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!/^[+\d\s()-]{10,18}$/.test(customerPhone)) {
        res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
        return;
      }

      let deliveryAddress = null;
      if (fulfillmentType === 'DELIVERY') {
        const addr = (body.deliveryAddress ?? {}) as Record<string, unknown>;
        const line1 = typeof addr.line1 === 'string' ? addr.line1.trim() : '';
        const landmark =
          typeof addr.landmark === 'string' ? addr.landmark.trim().slice(0, 120) : '';
        const city =
          typeof addr.city === 'string' && addr.city.trim()
            ? addr.city.trim().slice(0, 60)
            : 'Chirala';
        const pinCode = typeof addr.pinCode === 'string' ? addr.pinCode.trim() : '';

        if (line1.length < 5 || line1.length > 220) {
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

      const requestedQtyByVariant = new Map<string, number>();
      let maxLeadTimeHours = 2;

      for (const rawItem of rawItems) {
        const entry = rawItem as Record<string, unknown>;
        const variantId = typeof entry.variantId === 'string' ? entry.variantId.trim() : '';
        const quantity = Number(entry.quantity);
        if (
          !variantId ||
          !Number.isInteger(quantity) ||
          quantity <= 0 ||
          quantity > MAX_LINE_QUANTITY
        ) {
          res.status(400).json({ error: 'Invalid item or quantity in bag.' });
          return;
        }

        const found = getVariantWithProduct(variantId);
        if (!found) {
          res.status(400).json({ error: 'One of the items in your bag is no longer on the menu.' });
          return;
        }
        if (!found.product.isAvailable) {
          res.status(400).json({ error: `${found.product.name} is currently Sold Out Today.` });
          return;
        }

        const totalForVariant = (requestedQtyByVariant.get(variantId) ?? 0) + quantity;
        if (
          found.variant.stockRemaining !== null &&
          totalForVariant > found.variant.stockRemaining
        ) {
          res.status(400).json({
            error: `Only ${found.variant.stockRemaining} left today for ${found.product.name} (${found.variant.label}).`,
          });
          return;
        }
        requestedQtyByVariant.set(variantId, totalForVariant);

        const isEggless = Boolean(entry.isEggless);
        if (isEggless && !found.product.isEgglessAvailable) {
          res.status(400).json({
            error: `${found.product.name} is not available in an eggless preparation.`,
          });
          return;
        }

        const inscription = sanitizeInscription(
          typeof entry.customMessage === 'string' ? entry.customMessage : ''
        );

        maxLeadTimeHours = Math.max(maxLeadTimeHours, found.product.leadTimeHours);

        resolvedItems.push({
          productId: found.product.id,
          variantId: found.variant.id,
          productNameSnapshot: found.product.name,
          variantLabelSnapshot: found.variant.label,
          unitPricePaise: found.variant.pricePaise,
          taxRateBps: found.variant.taxRateBps,
          quantity,
          isEggless,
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
        items: resolvedItems.map((item) => ({
          unitPricePaise: item.unitPricePaise,
          quantity: item.quantity,
          taxRateBps: item.taxRateBps,
        })),
        fulfillmentType,
        promoCode,
      });

      const orderNumber = generateNextOrderNumber();
      const trackingToken = crypto.randomBytes(16).toString('hex');
      const rzpConfig = getRazorpayRuntimeConfig();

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

      const draftOrder = createDraftOrder({
        orderNumber,
        trackingToken,
        customerName,
        customerEmail,
        customerPhone,
        fulfillmentType,
        deliveryAddress,
        deliverySlot,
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
        razorpayOrderId,
        amountPaise: draftOrder.totalPaise,
        currency: 'INR',
        keyId: rzpConfig.keyId,
        mode: rzpConfig.mode,
        pricing,
      });
    } catch (error) {
      console.error('Create order failed:', error);
      res.status(500).json({ error: 'Could not initialize order checkout. Please try again.' });
    }
  });

  app.post('/api/checkout/verify', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const razorpayOrderId =
      typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : '';
    const razorpayPaymentId =
      typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
    const razorpaySignature =
      typeof body.razorpay_signature === 'string' ? body.razorpay_signature : '';

    const { keySecret } = getRazorpayRuntimeConfig();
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

    const order = getOrderByRazorpayOrderId(razorpayOrderId);
    res.json({
      verified: true,
      orderNumber: order?.orderNumber ?? null,
      paymentStatus: order?.paymentStatus ?? 'PENDING_PAYMENT',
      fulfillmentStatus: order?.fulfillmentStatus ?? 'AWAITING_PAYMENT',
    });
  });

  app.post('/api/checkout/sandbox-complete', (req: Request, res: Response) => {
    const rzpConfig = getRazorpayRuntimeConfig();
    if (rzpConfig.mode !== 'sandbox') {
      res
        .status(403)
        .json({ error: 'Sandbox payment simulation is disabled in live Razorpay mode.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const razorpayOrderId =
      typeof body.razorpayOrderId === 'string' ? body.razorpayOrderId.trim() : '';
    const outcome = body.outcome === 'failed' ? 'failed' : 'paid';

    const order = getOrderByRazorpayOrderId(razorpayOrderId);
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

    processRazorpayWebhookEvent({
      eventId,
      eventType,
      rawPayloadJson: webhookBody,
      razorpayOrderId,
      razorpayPaymentId: paymentId,
    });

    if (outcome === 'paid') {
      broadcastMenuUpdate('Stock updated after confirmed order');
    }

    const checkoutSignature = computeHmacSha256(
      `${razorpayOrderId}|${paymentId}`,
      rzpConfig.keySecret
    );
    const updatedOrder = getOrderById(order.id);

    res.json({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: checkoutSignature,
      order: updatedOrder,
    });
  });

  // ---------------------------------------------------------------------------
  // 4. CUSTOMER LIVE ORDER TRACKING
  // ---------------------------------------------------------------------------
  app.get('/api/orders/:orderNumber', (req: Request, res: Response) => {
    const orderNumber = String(req.params.orderNumber ?? '').trim();
    const record = getOrderByOrderNumber(orderNumber);
    if (!record) {
      res.status(404).json({ error: `Order ${orderNumber} was not found.` });
      return;
    }

    const tokenParam = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const contactParam =
      typeof req.query.contact === 'string' ? req.query.contact.trim().toLowerCase() : '';
    const isAdmin = isValidAdminBearer(req.headers.authorization);

    const tokenMatches =
      tokenParam.length > 0 &&
      tokenParam.length === record.trackingToken.length &&
      crypto.timingSafeEqual(Buffer.from(tokenParam), Buffer.from(record.trackingToken));

    const normalizedOrderPhone = record.order.customerPhone.replace(/\D/g, '').slice(-10);
    const normalizedContactPhone = contactParam.replace(/\D/g, '').slice(-10);
    const contactMatches =
      contactParam.length > 0 &&
      (contactParam === record.order.customerEmail.toLowerCase() ||
        (normalizedContactPhone.length === 10 && normalizedContactPhone === normalizedOrderPhone));

    const isDemoOrder =
      record.order.orderNumber === 'BAK-2026-0041' ||
      record.order.orderNumber === 'BAK-2026-0042';

    if (!isAdmin && !tokenMatches && !contactMatches && !isDemoOrder) {
      res.status(403).json({
        error: 'Enter the email or phone number used at checkout to view this order.',
        requiresContactVerification: true,
      });
      return;
    }

    res.json({ order: record.order });
  });

  // ---------------------------------------------------------------------------
  // 5. KITCHEN ADMIN AUTH & PROTECTED OPERATIONS
  // ---------------------------------------------------------------------------
  app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
    res.json(getAdminAuthStatus());
  });

  app.post('/api/admin/auth/claim', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = claimInitialAdminPassword(password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ token: result.token, expiresAt: result.expiresAt });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const clientIp = req.ip ?? 'unknown';
    const result = loginAdmin(password, clientIp);
    if (!result.ok) {
      res.status(result.statusCode ?? 401).json({ error: result.error });
      return;
    }
    res.json({ token: result.token, expiresAt: result.expiresAt });
  });

  app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    revokeAdminSession(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/orders', requireAdminAuth, (req: Request, res: Response) => {
    const includeUnpaid = req.query.includeUnpaid === 'true';
    const orders = listAdminOrders(includeUnpaid);
    res.json({ orders });
  });

  app.patch('/api/admin/orders/:id', requireAdminAuth, (req: Request, res: Response) => {
    const orderId = String(req.params.id ?? '');
    const order = getOrderById(orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const action = typeof req.body?.action === 'string' ? req.body.action : 'status';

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
      processRazorpayWebhookEvent({
        eventId,
        eventType: 'refund.processed',
        rawPayloadJson: payload,
        razorpayOrderId: order.razorpayOrderId ?? undefined,
        razorpayPaymentId: order.razorpayPaymentId ?? undefined,
      });
      res.json({ order: getOrderById(order.id) });
      return;
    }

    const nextStatus = req.body?.fulfillmentStatus as FulfillmentStatus | undefined;
    if (!nextStatus || !isValidAdminTransition(order.fulfillmentStatus, nextStatus)) {
      res.status(400).json({
        error: `Cannot transition order from ${order.fulfillmentStatus} to ${String(nextStatus)}.`,
      });
      return;
    }

    const updated = updateOrderFulfillmentStatus(order.id, nextStatus);
    res.json({ order: updated });
  });

  app.get('/api/admin/orders/export.csv', requireAdminAuth, (_req: Request, res: Response) => {
    const orders = listAdminOrders(false);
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
  });

  // Live Admin Price & GST Rate Management
  app.patch('/api/admin/variants/:id', requireAdminAuth, (req: Request, res: Response) => {
    const variantId = String(req.params.id ?? '');
    const body = req.body as Record<string, unknown>;

    let pricePaise: number | undefined;
    if (body.priceRupees !== undefined) {
      const parsedRupees = Number(body.priceRupees);
      if (!Number.isFinite(parsedRupees) || parsedRupees < 1 || parsedRupees > 50000) {
        res.status(400).json({ error: 'Base price must be between ₹1 and ₹50,000.' });
        return;
      }
      pricePaise = Math.round(parsedRupees * 100);
    } else if (body.pricePaise !== undefined) {
      const parsedPaise = Number(body.pricePaise);
      if (!Number.isInteger(parsedPaise) || parsedPaise < 100 || parsedPaise > 5000000) {
        res.status(400).json({ error: 'Base price must be between ₹1 and ₹50,000.' });
        return;
      }
      pricePaise = parsedPaise;
    }

    let taxRateBps: number | undefined;
    if (body.taxRatePercent !== undefined) {
      const parsedPct = Number(body.taxRatePercent);
      if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 28) {
        res.status(400).json({ error: 'GST rate must be between 0% and 28%.' });
        return;
      }
      taxRateBps = Math.round(parsedPct * 100);
    }

    let stockRemaining: number | null | undefined;
    if (body.stockRemaining !== undefined) {
      const rawStock = body.stockRemaining;
      stockRemaining = rawStock === null || rawStock === '' ? null : Number(rawStock);
      if (
        stockRemaining !== null &&
        (!Number.isInteger(stockRemaining) || stockRemaining < 0 || stockRemaining > 999)
      ) {
        res.status(400).json({ error: 'Stock must be an integer between 0 and 999.' });
        return;
      }
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim() : undefined;
    const updated = updateVariantPricing({
      variantId,
      pricePaise,
      taxRateBps,
      stockRemaining,
      reason,
    });

    if (!updated) {
      res.status(404).json({ error: 'Menu variant not found.' });
      return;
    }

    if (updated.changed) {
      broadcastMenuUpdate(`Updated rate for ${updated.productName} (${updated.variant.label})`);
    }

    res.json({ variant: updated.variant, version: menuVersion });
  });

  app.post('/api/admin/pricing/bulk', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const categoryRaw = typeof body.category === 'string' ? body.category : 'all';
    if (categoryRaw !== 'all' && !CATEGORY_ORDER.includes(categoryRaw as ProductCategory)) {
      res.status(400).json({ error: 'Invalid category for bulk rate revision.' });
      return;
    }
    const mode = body.mode === 'flat_rupees' ? 'flat_rupees' : 'percent';
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount === 0) {
      res.status(400).json({ error: 'Enter a non-zero price adjustment amount.' });
      return;
    }
    if (mode === 'percent' && (amount < -50 || amount > 100)) {
      res.status(400).json({ error: 'Percentage change must be between -50% and +100%.' });
      return;
    }
    if (mode === 'flat_rupees' && (amount < -500 || amount > 2000)) {
      res.status(400).json({ error: 'Flat adjustment must be between -₹500 and +₹2,000.' });
      return;
    }

    const roundToNearestRupee = body.roundToNearestRupee === 5 ? 5 : 1;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : undefined;

    const result = bulkAdjustCategoryPricing({
      category: categoryRaw as 'all' | ProductCategory,
      mode,
      amount,
      roundToNearestRupee,
      reason,
    });

    if (result.updatedCount > 0) {
      broadcastMenuUpdate(`Bulk rate revision applied to ${result.updatedCount} variants`);
    }

    res.json({ ...result, version: menuVersion });
  });

  app.get('/api/admin/pricing/audit', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ logs: listPriceAuditLogs(50) });
  });

  app.patch(
    '/api/admin/products/:id/availability',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const productId = String(req.params.id ?? '');
      const isAvailable = Boolean(req.body?.isAvailable);
      const updated = toggleProductAvailability(productId, isAvailable);
      if (!updated) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      broadcastMenuUpdate(`${updated.name} marked ${isAvailable ? 'Available' : 'Sold Out Today'}`);
      res.json({ product: updated, version: menuVersion });
    }
  );

  app.patch('/api/admin/variants/:id/stock', requireAdminAuth, (req: Request, res: Response) => {
    const variantId = String(req.params.id ?? '');
    const rawStock = req.body?.stockRemaining;
    const stockRemaining = rawStock === null || rawStock === '' ? null : Number(rawStock);
    if (
      stockRemaining !== null &&
      (!Number.isInteger(stockRemaining) || stockRemaining < 0 || stockRemaining > 999)
    ) {
      res.status(400).json({
        error: 'Stock must be an integer between 0 and 999, or blank for unlimited.',
      });
      return;
    }
    const ok = updateVariantStock(variantId, stockRemaining);
    if (!ok) {
      res.status(404).json({ error: 'Variant not found.' });
      return;
    }
    broadcastMenuUpdate('Variant stock updated');
    res.json({ ok: true, version: menuVersion });
  });

  app.post('/api/admin/products', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const category = body.category as ProductCategory;
    const imageUrl =
      typeof body.imageUrl === 'string' ? body.imageUrl.trim() : 'red_velvet_cake';
    const leadTimeHours = Number(body.leadTimeHours ?? 2);
    const tastingNotes =
      typeof body.tastingNotes === 'string' ? body.tastingNotes.trim().slice(0, 140) : '';
    const variantLabel = typeof body.variantLabel === 'string' ? body.variantLabel.trim() : 'Standard';
    const priceRupees = Number(body.priceRupees);
    const taxRatePercent =
      body.taxRatePercent !== undefined ? Number(body.taxRatePercent) : GST_RATE_BPS / 100;
    const stockRemainingRaw = body.stockRemaining;
    const stockRemaining =
      stockRemainingRaw === null || stockRemainingRaw === '' || stockRemainingRaw === undefined
        ? null
        : Number(stockRemainingRaw);

    if (name.length < 3 || name.length > 90) {
      res.status(400).json({ error: 'Product name must be between 3 and 90 characters.' });
      return;
    }
    if (description.length < 10 || description.length > 400) {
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
    if (!Number.isFinite(priceRupees) || priceRupees < 5 || priceRupees > 50000) {
      res.status(400).json({ error: 'Price must be between ₹5 and ₹50,000.' });
      return;
    }
    if (!Number.isFinite(taxRatePercent) || taxRatePercent < 0 || taxRatePercent > 28) {
      res.status(400).json({ error: 'GST rate must be between 0% and 28%.' });
      return;
    }
    if (!Number.isInteger(leadTimeHours) || leadTimeHours < 1 || leadTimeHours > 72) {
      res.status(400).json({ error: 'Lead time must be between 1 and 72 hours.' });
      return;
    }
    if (stockRemaining !== null && (!Number.isInteger(stockRemaining) || stockRemaining < 0)) {
      res.status(400).json({ error: 'Stock must be a non-negative integer.' });
      return;
    }

    const created = createProduct({
      name,
      description,
      category,
      imageUrl,
      isEgglessAvailable: Boolean(body.isEgglessAvailable),
      isVegan: Boolean(body.isVegan),
      isGlutenFree: Boolean(body.isGlutenFree),
      leadTimeHours,
      tastingNotes,
      variants: [
        {
          label: variantLabel || 'Standard',
          pricePaise: Math.round(priceRupees * 100),
          taxRateBps: Math.round(taxRatePercent * 100),
          stockRemaining,
        },
      ],
    });
    broadcastMenuUpdate(`Added ${created.name} to daily menu`);
    res.status(201).json({ product: created, version: menuVersion });
  });

  app.delete('/api/admin/products/:id', requireAdminAuth, (req: Request, res: Response) => {
    const ok = deleteProduct(String(req.params.id ?? ''));
    if (!ok) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    broadcastMenuUpdate('Menu item removed');
    res.json({ ok: true, version: menuVersion });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gurukrupa Bakery server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
