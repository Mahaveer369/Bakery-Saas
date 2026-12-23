import { useCallback, useEffect, useState } from 'react';
import { Check, MessageCircle, Phone, RefreshCw, Search, Store } from 'lucide-react';
import { buildWhatsAppUrl, formatINR, LAST_PICKUP_SLOT_END_LABEL, SHOP_INFO } from '../lib/pricing';
import type { FulfillmentStatus, OrderRecord } from '../lib/types';

interface OrderTrackingViewProps {
  initialOrderNumber?: string;
  initialTrackingToken?: string;
  onBackToMenu: () => void;
}

const DELIVERY_TIMELINE_STEPS: Array<{ key: FulfillmentStatus; label: string; detail: string }> = [
  {
    key: 'AWAITING_PAYMENT',
    label: 'Pending Payment',
    detail: 'Waiting for payment confirmation',
  },
  {
    key: 'CONFIRMED',
    label: 'Confirmed',
    detail: 'Queued for our bakers',
  },
  {
    key: 'BAKING',
    label: 'Baking',
    detail: 'Freshly baking and finishing in our kitchen',
  },
  {
    key: 'OUT_FOR_DELIVERY',
    label: 'Out for Delivery',
    detail: 'Rider en route in Chirala',
  },
  {
    key: 'DELIVERED',
    label: 'Delivered',
    detail: `Handed over fresh from ${SHOP_INFO.name}`,
  },
];

const PICKUP_TIMELINE_STEPS: Array<{ key: FulfillmentStatus; label: string; detail: string }> = [
  {
    key: 'AWAITING_PAYMENT',
    label: 'Order Received',
    detail: 'Pay cash or UPI at shop counter',
  },
  {
    key: 'CONFIRMED',
    label: 'Confirmed',
    detail: 'Seen by our shop counter team',
  },
  {
    key: 'BAKING',
    label: 'Preparing',
    detail: 'Packing & finishing fresh in our kitchen',
  },
  {
    key: 'OUT_FOR_DELIVERY',
    label: 'Ready for Pickup',
    detail: `Ready at ${SHOP_INFO.shortLocation}`,
  },
  {
    key: 'DELIVERED',
    label: 'Picked Up',
    detail: `Collected fresh from ${SHOP_INFO.name}`,
  },
];

function getStepIndex(
  steps: Array<{ key: FulfillmentStatus; label: string; detail: string }>,
  status: FulfillmentStatus
): number {
  const idx = steps.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

export function OrderTrackingView({
  initialOrderNumber = '',
  initialTrackingToken = '',
  onBackToMenu,
}: OrderTrackingViewProps) {
  const [queryOrderNumber, setQueryOrderNumber] = useState(initialOrderNumber);
  const [contactInput, setContactInput] = useState('');
  const [needsContact, setNeedsContact] = useState(false);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeToken, setActiveToken] = useState(initialTrackingToken);

  const fetchOrder = useCallback(
    async (orderNum: string, token?: string, contact?: string) => {
      const cleaned = orderNum.trim().toUpperCase();
      if (!cleaned) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (token) params.set('token', token);
        if (contact) params.set('contact', contact.trim());
        const qs = params.toString() ? `?${params.toString()}` : '';
        const resp = await fetch(`/api/orders/${encodeURIComponent(cleaned)}${qs}`);
        const data = (await resp.json()) as {
          order?: OrderRecord;
          error?: string;
          requiresContactVerification?: boolean;
        };

        if (!resp.ok) {
          setOrder(null);
          setNeedsContact(Boolean(data.requiresContactVerification));
          setError(data.error ?? 'Order not found.');
          return;
        }

        setNeedsContact(false);
        setOrder(data.order ?? null);
      } catch {
        setError('Unable to reach order tracking service.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (initialOrderNumber) {
      setQueryOrderNumber(initialOrderNumber);
      setActiveToken(initialTrackingToken);
      void fetchOrder(initialOrderNumber, initialTrackingToken);
    }
  }, [initialOrderNumber, initialTrackingToken, fetchOrder]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchOrder(queryOrderNumber, activeToken, contactInput);
  };

  const isPickup = order?.fulfillmentType === 'PICKUP';
  const timelineSteps = isPickup ? PICKUP_TIMELINE_STEPS : DELIVERY_TIMELINE_STEPS;
  const currentIdx = order ? getStepIndex(timelineSteps, order.fulfillmentStatus) : 0;

  return (
    <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="border-b border-[#3B1522]/10 pb-8">
        <p className="text-xs font-semibold text-[#B43662]">Live Shop Counter Status</p>
        <h1 className="mt-1.5 font-serif-editorial text-3xl font-semibold text-[#3B1522] sm:text-4xl">
          Track Your Order
        </h1>
        <p className="mt-2 text-sm text-[#663E4B]">
          Show your order number at our counter when picking up, or search with your order number below.
        </p>

        <form onSubmit={handleLookup} className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:gap-3">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#663E4B]"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Order Number"
              value={queryOrderNumber}
              onChange={(e) => {
                setQueryOrderNumber(e.target.value);
                setActiveToken('');
              }}
              placeholder="e.g., BAK-2026-0041"
              className="h-12 w-full rounded-xl border border-[#3B1522]/20 bg-white pl-10 pr-4 font-mono text-base uppercase text-[#3B1522] placeholder:font-sans placeholder:normal-case placeholder:text-[#663E4B]/65 focus:border-[#B43662] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
            />
          </div>

          {needsContact && (
            <input
              type="text"
              aria-label="Mobile Number or Email"
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              placeholder="10-digit mobile number"
              className="h-12 rounded-xl border border-[#3B1522]/20 bg-white px-3.5 text-base text-[#3B1522] focus:border-[#B43662] focus:outline-none sm:h-11 sm:w-64 sm:rounded-lg sm:text-sm"
            />
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-12 rounded-full bg-[#4A1C2A] px-6 text-sm font-bold text-[#FFF9FB] transition-colors hover:bg-[#3B1522] active:scale-[0.98] cursor-pointer whitespace-nowrap sm:h-11"
          >
            {loading ? 'Checking...' : 'Track Order'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#663E4B]">
          <span>Sample active orders:</span>
          <button
            type="button"
            onClick={() => {
              setQueryOrderNumber('BAK-2026-0041');
              setActiveToken('');
              void fetchOrder('BAK-2026-0041');
            }}
            className="font-mono text-[#3B1522] underline decoration-[#B43662]/60 underline-offset-4 hover:text-[#B43662] cursor-pointer"
          >
            BAK-2026-0041
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              setQueryOrderNumber('BAK-2026-0042');
              setActiveToken('');
              void fetchOrder('BAK-2026-0042');
            }}
            className="font-mono text-[#3B1522] underline decoration-[#B43662]/60 underline-offset-4 hover:text-[#B43662] cursor-pointer"
          >
            BAK-2026-0042
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm font-medium text-[#A63A24]">
            {error}
          </p>
        )}
      </div>

      {/* Live Order Card */}
      {order && (
        <div className="mt-8 space-y-6 animate-fade-up sm:space-y-8">
          {/* Big Pickup Slip Header */}
          {isPickup && order.paymentMethod === 'PAY_AT_PICKUP' && order.fulfillmentStatus !== 'CANCELLED' && (
            <div className="rounded-2xl border border-[#1F7A3E]/30 bg-[#F4FBF6] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1F7A3E] text-white">
                    <Store className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#1F7A3E]">
                      Pickup Slip · Show at Counter
                    </p>
                    <p className="mt-0.5 font-mono text-2xl font-extrabold tracking-tight text-[#1D3E28]">
                      {order.orderNumber}
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs font-semibold text-[#33543E]">Pay at Shop Counter</p>
                  <p className="text-2xl font-extrabold text-[#1D3E28] tabular-nums">
                    {formatINR(order.totalPaise)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Header & Refresh */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#663E4B]">
                <span className="font-mono font-semibold text-[#3B1522]">{order.orderNumber}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    order.paymentStatus === 'PAID'
                      ? 'font-semibold text-[#1F7A3E]'
                      : order.paymentMethod === 'PAY_AT_PICKUP'
                        ? 'font-semibold text-[#8A5A1A]'
                        : 'font-semibold text-[#A63A24]'
                  }
                >
                  {order.paymentStatus === 'PAID'
                    ? 'Payment: PAID'
                    : order.paymentMethod === 'PAY_AT_PICKUP'
                      ? 'Payment: Pay at Pickup (Counter)'
                      : `Payment: ${order.paymentStatus.replace(/_/g, ' ')}`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{isPickup ? 'Shop Counter Pickup' : 'Delivery'}</span>
              </div>
              <h2 className="mt-1.5 font-serif-editorial text-2xl font-semibold text-[#3B1522]">
                {order.fulfillmentStatus === 'CANCELLED'
                  ? 'Order Cancelled'
                  : `Status: ${timelineSteps[currentIdx]?.label ?? order.fulfillmentStatus}`}
              </h2>
              <p className="mt-1 text-sm text-[#663E4B]">
                Pickup / slot:{' '}
                <span className="font-semibold text-[#3B1522]">
                  {new Date(order.deliverySlot).toLocaleString('en-IN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
                {isPickup && (
                  <span className="ml-1.5 text-xs text-[#663E4B]">
                    (Open till {LAST_PICKUP_SLOT_END_LABEL})
                  </span>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void fetchOrder(order.orderNumber, activeToken, contactInput)}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[#3B1522]/20 bg-white px-4 text-xs font-bold text-[#3B1522] hover:border-[#4A1C2A] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh Status</span>
            </button>
          </div>

          {/* 5-Stage Kitchen Timeline */}
          {order.fulfillmentStatus !== 'CANCELLED' && (
            <ol className="grid grid-cols-1 gap-4 border-y border-[#3B1522]/10 py-6 sm:grid-cols-5">
              {timelineSteps.map((step, idx) => {
                const isDone = idx < currentIdx;
                const isCurrent = idx === currentIdx;
                return (
                  <li key={step.key} className="flex items-start gap-3 sm:flex-col sm:gap-2">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                        isDone
                          ? 'bg-[#1F7A3E] text-[#FFF9FB]'
                          : isCurrent
                            ? 'bg-[#4A1C2A] text-[#FFF9FB]'
                            : 'border border-[#3B1522]/20 text-[#663E4B]'
                      }`}
                    >
                      {isDone ? <Check className="h-4 w-4" aria-hidden="true" /> : idx + 1}
                    </div>
                    <div>
                      <p
                        className={`text-xs font-bold ${
                          isCurrent || isDone ? 'text-[#3B1522]' : 'text-[#663E4B]'
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#663E4B]">{step.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Order Receipt & Items */}
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-7">
              <h3 className="font-serif-editorial text-lg font-semibold text-[#3B1522]">
                Order Items
              </h3>
              <ul className="mt-3 divide-y divide-[#3B1522]/10 border-t border-[#3B1522]/10">
                {order.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-4 py-3.5 text-sm">
                    <div>
                      <p className="font-medium text-[#3B1522]">
                        {item.quantity} × {item.productNameSnapshot}
                      </p>
                      <p className="text-xs text-[#663E4B]">
                        {item.variantLabelSnapshot} · {item.isEggless ? 'Eggless' : 'Classic'}
                      </p>
                      {item.customMessage && (
                        <p className="mt-1 text-xs italic text-[#B43662]">
                          Inscription: “{item.customMessage}”
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-semibold text-[#3B1522] tabular-nums">
                      {formatINR(item.unitPricePaise * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 border-t border-[#3B1522]/10 pt-4 text-xs text-[#663E4B]">
                <p className="font-bold text-[#3B1522]">Customer &amp; Shop</p>
                <p className="mt-1">
                  {order.customerName} · {order.customerPhone}
                  {order.customerEmail ? ` · ${order.customerEmail}` : ''}
                </p>
                {order.deliveryAddress ? (
                  <p className="mt-1">
                    {order.deliveryAddress.line1}
                    {order.deliveryAddress.landmark ? `, ${order.deliveryAddress.landmark}` : ''},{' '}
                    {order.deliveryAddress.city} — {order.deliveryAddress.pinCode}
                  </p>
                ) : (
                  <p className="mt-1">
                    Pickup from {SHOP_INFO.name}, {SHOP_INFO.fullAddress}
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#3B1522]/10 bg-[#FFF1F5]/70 p-5 md:col-span-5">
              <h3 className="font-serif-editorial text-lg font-semibold text-[#3B1522]">
                Bill Summary
              </h3>
              <dl className="mt-4 space-y-2 text-xs text-[#663E4B]">
                <div className="flex justify-between">
                  <dt>Subtotal</dt>
                  <dd className="text-[#3B1522] tabular-nums">
                    {formatINR(order.subtotalPaise, { showDecimals: true })}
                  </dd>
                </div>
                {order.discountPaise > 0 && (
                  <div className="flex justify-between text-[#1F7A3E]">
                    <dt>Offer ({order.promoCode})</dt>
                    <dd className="font-semibold tabular-nums">
                      -{formatINR(order.discountPaise, { showDecimals: true })}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt>{isPickup ? 'Shop Counter Pickup' : 'Delivery Fee'}</dt>
                  <dd className="text-[#3B1522] tabular-nums">
                    {order.deliveryFeePaise === 0
                      ? 'Free'
                      : formatINR(order.deliveryFeePaise, { showDecimals: true })}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[#3B1522]/10 pt-2.5 text-sm font-bold text-[#3B1522]">
                  <dt>
                    {order.paymentMethod === 'PAY_AT_PICKUP' ? 'Pay at Shop' : 'Grand Total (INR)'}
                  </dt>
                  <dd className="tabular-nums">
                    {formatINR(order.totalPaise, { showDecimals: true })}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 space-y-1 border-t border-[#3B1522]/10 pt-3 font-mono text-[11px] text-[#663E4B]">
                {order.razorpayPaymentId && <p>Payment Ref: {order.razorpayPaymentId}</p>}
                <p>FSSAI Lic. No.: {SHOP_INFO.fssai}</p>
                <p>
                  Bakery Counter:{' '}
                  <a
                    href={`tel:+91${SHOP_INFO.phoneRaw}`}
                    className="font-semibold text-[#3B1522] hover:text-[#B43662]"
                  >
                    {SHOP_INFO.phone}
                  </a>
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href={buildWhatsAppUrl(
                [
                  `Hi ${SHOP_INFO.name}! Checking on my pickup order ${order.orderNumber}.`,
                  `Name: ${order.customerName}`,
                  `Items: ${order.items.map((i) => `${i.quantity}× ${i.productNameSnapshot} (${i.variantLabelSnapshot})`).join(', ')}`,
                  `Total: ${formatINR(order.totalPaise)} (${order.paymentMethod === 'PAY_AT_PICKUP' ? 'Pay at Pickup' : order.paymentStatus})`,
                ].join('\n')
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1F7A3E] px-5 text-xs font-bold text-white hover:bg-[#176130]"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Confirm / Share on WhatsApp</span>
            </a>
            <a
              href={`tel:+91${SHOP_INFO.phoneRaw}`}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-[#3B1522]/20 bg-white px-5 text-xs font-bold text-[#3B1522] hover:border-[#4A1C2A]"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Call Counter</span>
            </a>
            <button
              type="button"
              onClick={onBackToMenu}
              className="h-11 rounded-full bg-[#4A1C2A] px-5 text-xs font-bold text-white hover:bg-[#3B1522] cursor-pointer"
            >
              Order More Bakes
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
