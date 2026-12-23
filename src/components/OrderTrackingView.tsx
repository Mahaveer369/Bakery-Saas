import { useCallback, useEffect, useState } from 'react';
import { Check, MessageCircle, RefreshCw, Search } from 'lucide-react';
import { buildWhatsAppUrl, formatINR, SHOP_INFO } from '../lib/pricing';
import type { FulfillmentStatus, OrderRecord } from '../lib/types';

interface OrderTrackingViewProps {
  initialOrderNumber?: string;
  initialTrackingToken?: string;
  onBackToMenu: () => void;
}

const TIMELINE_STEPS: Array<{ key: FulfillmentStatus; label: string; detail: string }> = [
  {
    key: 'AWAITING_PAYMENT',
    label: 'Pending Payment',
    detail: 'Waiting for Razorpay webhook confirmation',
  },
  {
    key: 'CONFIRMED',
    label: 'Confirmed',
    detail: 'Payment captured and queued for our bakers',
  },
  {
    key: 'BAKING',
    label: 'Baking',
    detail: 'Freshly baking and finishing in our kitchen',
  },
  {
    key: 'OUT_FOR_DELIVERY',
    label: 'Out for Delivery',
    detail: 'Chilled courier en route or ready at pickup counter',
  },
  {
    key: 'DELIVERED',
    label: 'Delivered',
    detail: `Handed over fresh from ${SHOP_INFO.name}`,
  },
];

function getStepIndex(status: FulfillmentStatus): number {
  const idx = TIMELINE_STEPS.findIndex((s) => s.key === status);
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

  const currentIdx = order ? getStepIndex(order.fulfillmentStatus) : 0;

  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[#3B1F27]/10 pb-8">
        <p className="text-xs font-medium text-[#6E4A55]">Live Bakehouse Status</p>
        <h1 className="mt-1.5 font-serif-editorial text-3xl font-semibold text-[#3B1F27] sm:text-4xl">
          Track Your Order
        </h1>
        <p className="mt-2 text-sm text-[#6E4A55]">
          Enter your order number to check live payment confirmation, kitchen baking stage, and order receipt.
        </p>

        <form onSubmit={handleLookup} className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:gap-3">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E4A55]"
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
              className="h-12 w-full rounded-xl border border-[#3B1F27]/20 bg-white pl-10 pr-4 font-mono text-base uppercase text-[#3B1F27] placeholder:font-sans placeholder:normal-case placeholder:text-[#6E4A55]/65 focus:border-[#D44A74] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
            />
          </div>

          {needsContact && (
            <input
              type="text"
              aria-label="Email or Phone Number"
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              placeholder="Checkout email or 10-digit phone"
              className="h-12 rounded-xl border border-[#3B1F27]/20 bg-white px-3.5 text-base text-[#3B1F27] focus:border-[#D44A74] focus:outline-none sm:h-11 sm:w-64 sm:rounded-lg sm:text-sm"
            />
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-12 rounded-xl bg-[#D44A74] px-6 text-sm font-semibold text-[#FFF9FB] transition-colors hover:bg-[#B5355D] active:scale-[0.98] cursor-pointer whitespace-nowrap sm:h-11 sm:rounded-lg"
          >
            {loading ? 'Checking...' : 'Track Order'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E4A55]">
          <span>Sample active orders:</span>
          <button
            type="button"
            onClick={() => {
              setQueryOrderNumber('BAK-2026-0041');
              setActiveToken('');
              void fetchOrder('BAK-2026-0041');
            }}
            className="font-mono text-[#3B1F27] underline decoration-[#D44A74]/60 underline-offset-4 hover:text-[#D44A74] cursor-pointer"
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
            className="font-mono text-[#3B1F27] underline decoration-[#D44A74]/60 underline-offset-4 hover:text-[#D44A74] cursor-pointer"
          >
            BAK-2026-0042
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm text-[#A63A24]">
            {error}
          </p>
        )}
      </div>

      {/* Live Order Card */}
      {order && (
        <div className="mt-8 space-y-8 animate-fade-up">
          {/* Header & Refresh */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6E4A55]">
                <span className="font-mono font-medium text-[#3B1F27]">{order.orderNumber}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    order.paymentStatus === 'PAID'
                      ? 'font-semibold text-[#4F614C]'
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
                <span>
                  {order.fulfillmentType === 'PICKUP' ? 'Bakehouse Pickup' : 'Chilled Delivery'}
                </span>
              </div>
              <h2 className="mt-1.5 font-serif-editorial text-2xl font-semibold text-[#3B1F27]">
                {order.fulfillmentStatus === 'CANCELLED'
                  ? 'Order Cancelled & Refunded'
                  : `Status: ${TIMELINE_STEPS[currentIdx]?.label ?? order.fulfillmentStatus}`}
              </h2>
              <p className="mt-1 text-sm text-[#6E4A55]">
                Scheduled slot:{' '}
                <span className="font-medium text-[#3B1F27]">
                  {new Date(order.deliverySlot).toLocaleString('en-IN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => void fetchOrder(order.orderNumber, activeToken, contactInput)}
              className="inline-flex items-center gap-2 border border-[#3B1F27]/20 bg-white px-4 py-2 text-xs font-semibold text-[#3B1F27] hover:border-[#3B1F27] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh Status</span>
            </button>
          </div>

          {/* 5-Stage Kitchen Timeline */}
          {order.fulfillmentStatus !== 'CANCELLED' && (
            <ol className="grid grid-cols-1 gap-4 border-y border-[#3B1F27]/10 py-6 sm:grid-cols-5">
              {TIMELINE_STEPS.map((step, idx) => {
                const isDone = idx < currentIdx;
                const isCurrent = idx === currentIdx;
                return (
                  <li key={step.key} className="flex items-start gap-3 sm:flex-col sm:gap-2">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center text-xs font-semibold tabular-nums ${
                        isDone
                          ? 'bg-[#4F614C] text-[#FFF9FB]'
                          : isCurrent
                            ? 'bg-[#D44A74] text-[#FFF9FB]'
                            : 'border border-[#3B1F27]/20 text-[#6E4A55]'
                      }`}
                    >
                      {isDone ? <Check className="h-4 w-4" aria-hidden="true" /> : idx + 1}
                    </div>
                    <div>
                      <p
                        className={`text-xs font-semibold ${
                          isCurrent || isDone ? 'text-[#3B1F27]' : 'text-[#6E4A55]'
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#6E4A55]">{step.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Order Receipt & Items */}
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-7">
              <h3 className="font-serif-editorial text-lg font-semibold text-[#3B1F27]">
                Baked Items
              </h3>
              <ul className="mt-3 divide-y divide-[#3B1F27]/10 border-t border-[#3B1F27]/10">
                {order.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-4 py-3.5 text-sm">
                    <div>
                      <p className="font-medium text-[#3B1F27]">
                        {item.quantity} × {item.productNameSnapshot}
                      </p>
                      <p className="text-xs text-[#6E4A55]">
                        {item.variantLabelSnapshot} · {item.isEggless ? 'Eggless' : 'Classic'}
                      </p>
                      {item.customMessage && (
                        <p className="mt-1 text-xs italic text-[#D44A74]">
                          Inscription: “{item.customMessage}”
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-semibold text-[#3B1F27] tabular-nums">
                      {formatINR(item.unitPricePaise * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 border-t border-[#3B1F27]/10 pt-4 text-xs text-[#6E4A55]">
                <p className="font-semibold text-[#3B1F27]">Recipient</p>
                <p className="mt-1">
                  {order.customerName} · {order.customerPhone} · {order.customerEmail}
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

            <div className="rounded-xl border border-[#3B1F27]/10 bg-[#FDE9EE]/60 p-5 md:col-span-5">
              <h3 className="font-serif-editorial text-lg font-semibold text-[#3B1F27]">
                Order Summary
              </h3>
              <dl className="mt-4 space-y-2 text-xs text-[#6E4A55]">
                <div className="flex justify-between">
                  <dt>Subtotal</dt>
                  <dd className="text-[#3B1F27] tabular-nums">
                    {formatINR(order.subtotalPaise, { showDecimals: true })}
                  </dd>
                </div>
                {order.discountPaise > 0 && (
                  <div className="flex justify-between text-[#4F614C]">
                    <dt>Promo ({order.promoCode})</dt>
                    <dd className="tabular-nums">
                      -{formatINR(order.discountPaise, { showDecimals: true })}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt>Delivery Fee</dt>
                  <dd className="text-[#3B1F27] tabular-nums">
                    {order.deliveryFeePaise === 0
                      ? '₹0.00'
                      : formatINR(order.deliveryFeePaise, { showDecimals: true })}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[#3B1F27]/10 pt-2.5 text-sm font-semibold text-[#3B1F27]">
                  <dt>Grand Total (INR)</dt>
                  <dd className="tabular-nums">
                    {formatINR(order.totalPaise, { showDecimals: true })}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 space-y-1 border-t border-[#3B1F27]/10 pt-3 font-mono text-[11px] text-[#6E4A55]">
                {order.razorpayPaymentId && <p>Razorpay Ref: {order.razorpayPaymentId}</p>}
                <p>FSSAI Lic. No.: {SHOP_INFO.fssai}</p>
                <p>
                  Bakery Counter:{' '}
                  <a
                    href={`tel:+91${SHOP_INFO.phoneRaw}`}
                    className="font-semibold text-[#3B1F27] hover:text-[#D44A74]"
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
                  `Hi ${SHOP_INFO.name}! Checking on my order ${order.orderNumber}.`,
                  `Name: ${order.customerName}`,
                  `Items: ${order.items.map((i) => `${i.quantity}× ${i.productNameSnapshot} (${i.variantLabelSnapshot})`).join(', ')}`,
                  `Total: ${formatINR(order.totalPaise)} (${order.paymentMethod === 'PAY_AT_PICKUP' ? 'Pay at Pickup' : order.paymentStatus})`,
                ].join('\n')
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#256D46] px-5 text-xs font-semibold text-white hover:bg-[#1E5939]"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Confirm / Share on WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={onBackToMenu}
              className="h-10 rounded-lg border border-[#3B1F27]/20 px-5 text-xs font-semibold text-[#3B1F27] hover:border-[#3B1F27] cursor-pointer"
            >
              Order More Bakes
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
