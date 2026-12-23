import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Store,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  calculateOrderPricing,
  DEFAULT_STORE_CONFIG,
  formatINR,
  getAvailableDeliverySlots,
  LAST_PICKUP_SLOT_END_LABEL,
  SHOP_INFO,
} from '../lib/pricing';
import { saveRecentOrder } from '../lib/recentOrders';
import type { RecentOrderSummary, StoreConfig } from '../lib/types';
import { useCartStore } from '../store/useCartStore';

interface CreatedOrderSession {
  orderId: string;
  orderNumber: string;
  trackingToken: string;
  amountPaise: number;
  currency: string;
  paymentMethod?: 'PAY_AT_PICKUP' | 'ONLINE';
  mode?: 'pay_at_pickup' | 'razorpay' | 'sandbox';
  error?: string;
}

interface CheckoutViewProps {
  onBackToMenu: () => void;
  onOrderConfirmed: (orderNumber: string, trackingToken: string) => void;
  storeConfig?: StoreConfig;
  onRecentOrdersUpdated?: (orders: RecentOrderSummary[]) => void;
}

const QUICK_PICKUP_OPTIONS = { minNoticeMinutes: 30, allowActiveWindow: true };

export function CheckoutView({
  onBackToMenu,
  onOrderConfirmed,
  storeConfig = DEFAULT_STORE_CONFIG,
  onRecentOrdersUpdated,
}: CheckoutViewProps) {
  const { items, promoCode, setPromoCode, clearCart } = useCartStore();

  const maxLeadTimeHours = useMemo(
    () => items.reduce((max, item) => Math.max(max, item.leadTimeHours), 2),
    [items]
  );

  const availableSlots = useMemo(
    () =>
      getAvailableDeliverySlots(
        maxLeadTimeHours,
        new Date(),
        5,
        maxLeadTimeHours < 24 ? QUICK_PICKUP_OPTIONS : undefined
      ),
    [maxLeadTimeHours]
  );

  const dayTabs = useMemo(() => {
    const seen = new Set<string>();
    const tabs: string[] = [];
    for (const slot of availableSlots) {
      if (!seen.has(slot.dayLabel)) {
        seen.add(slot.dayLabel);
        tabs.push(slot.dayLabel);
      }
    }
    return tabs;
  }, [availableSlots]);

  const [selectedDay, setSelectedDay] = useState(dayTabs[0] ?? '');
  const [selectedSlot, setSelectedSlot] = useState(availableSlots[0]?.iso ?? '');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [promoDraft, setPromoDraft] = useState(promoCode);

  useEffect(() => {
    setPromoDraft(promoCode);
  }, [promoCode]);

  useEffect(() => {
    if (dayTabs.length > 0 && !dayTabs.includes(selectedDay)) {
      setSelectedDay(dayTabs[0]);
    }
  }, [dayTabs, selectedDay]);

  const visibleSlots = useMemo(
    () => availableSlots.filter((s) => s.dayLabel === selectedDay),
    [availableSlots, selectedDay]
  );

  useEffect(() => {
    if (availableSlots.length > 0 && !availableSlots.some((s) => s.iso === selectedSlot)) {
      const fallback = visibleSlots[0] ?? availableSlots[0];
      setSelectedSlot(fallback.iso);
      setSelectedDay(fallback.dayLabel);
    }
  }, [availableSlots, visibleSlots, selectedSlot]);

  const pricing = calculateOrderPricing({
    items: items.map((i) => ({
      productId: i.productId,
      category: i.category,
      variantLabel: i.variantLabel,
      unitPricePaise: i.unitPricePaise,
      quantity: i.quantity,
      taxRateBps: i.taxRateBps,
    })),
    fulfillmentType: 'PICKUP',
    promoCode,
    storeConfig,
  });

  const activePromoCodes = storeConfig.promoCodes
    .filter((p) => p.active !== false)
    .map((p) => p.code);

  const selectedSlotObj = availableSlots.find((s) => s.iso === selectedSlot);

  const whatsappDeliveryText = [
    `Hi ${SHOP_INFO.name}! I'd like to ask about home delivery:`,
    ...items.map(
      (i) =>
        `• ${i.quantity} × ${i.productName} (${i.variantLabel}${i.isEggless ? ', Eggless' : ''})${i.customMessage ? ` — "${i.customMessage}"` : ''}`
    ),
    ...(customerName.trim() ? [`Name: ${customerName.trim()}`] : []),
    `Item Total: ${formatINR(pricing.totalPaise)}`,
  ].join('\n');

  const persistRecent = (orderNumber: string, trackingToken: string, totalPaise: number) => {
    const updated = saveRecentOrder({
      orderNumber,
      trackingToken,
      customerName: customerName.trim() || 'Guest',
      paymentMethod: 'PAY_AT_PICKUP',
      createdAt: new Date().toISOString(),
      totalPaise,
      fulfillmentType: 'PICKUP',
      items: items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        productName: item.productName,
        variantLabel: item.variantLabel,
        quantity: item.quantity,
        isEggless: item.isEggless,
        customMessage: item.customMessage,
      })),
    });
    onRecentOrdersUpdated?.(updated);
  };

  if (items.length === 0) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <h1 className="font-serif-editorial text-3xl font-semibold text-[#3B1522]">
          Your bag is empty
        </h1>
        <p className="mt-3 text-sm text-[#663E4B]">
          Add fresh cool cakes, hot puffs, biscuits, or snacks before confirming your shop pickup order.
        </p>
        <button
          type="button"
          onClick={onBackToMenu}
          className="mt-6 h-11 rounded-full bg-[#4A1C2A] px-7 text-sm font-bold text-[#FFF9FB] hover:bg-[#3B1522] cursor-pointer"
        >
          Return to Menu
        </button>
      </section>
    );
  }

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!storeConfig.isOpen) {
      setFormError(storeConfig.closedMessage);
      return;
    }

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanEmail = customerEmail.trim();

    if (cleanName.length < 2) {
      setFormError('Please enter your name so our counter can call out your order.');
      return;
    }
    if (phoneDigits.length < 10) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (cleanEmail.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address or leave it blank.');
      return;
    }
    if (!selectedSlot) {
      setFormError('Please pick a pickup time slot.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: cleanName,
          customerEmail: cleanEmail,
          customerPhone: cleanPhone,
          fulfillmentType: 'PICKUP',
          paymentMethod: 'PAY_AT_PICKUP',
          deliveryAddress: null,
          deliverySlot: selectedSlot,
          promoCode,
          // Only send variantId, quantity, and customizations — server computes all prices!
          items: items.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
            isEggless: item.isEggless,
            customMessage: item.customMessage,
          })),
        }),
      });

      const data = (await response.json()) as CreatedOrderSession;
      if (!response.ok) {
        setFormError(data.error ?? 'Unable to place pickup order. Please check your details.');
        return;
      }

      persistRecent(data.orderNumber, data.trackingToken, data.amountPaise);
      clearCart();
      onOrderConfirmed(data.orderNumber, data.trackingToken);
    } catch {
      setFormError('Network error while confirming your order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-6xl px-3.5 py-5 pb-12 sm:px-6 sm:py-10 lg:px-8">
      <button
        type="button"
        onClick={onBackToMenu}
        className="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold text-[#663E4B] transition-colors hover:text-[#3B1522] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Menu</span>
      </button>

      <div className="mt-2 grid grid-cols-1 gap-6 sm:mt-5 sm:gap-10 lg:grid-cols-12">
        {/* Left: Hassle-Free Shop Pickup Checkout Form */}
        <form
          onSubmit={handleSubmitOrder}
          noValidate
          className="order-2 space-y-6 sm:space-y-8 lg:order-1 lg:col-span-7"
        >
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#B43662]">
              Shop Counter Pickup · No Account Needed
            </p>
            <h1 className="mt-1 font-serif-editorial text-2xl font-semibold text-[#3B1522] sm:text-4xl">
              Quick Pickup Checkout
            </h1>
            <p className="mt-1.5 text-sm text-[#663E4B]">
              Just share your name, mobile number, and pickup time. Pay cash or UPI when you collect at our shop counter.
            </p>
          </div>

          {/* 01. Name & Mobile (Email optional) */}
          <div className="border-t border-[#3B1522]/10 pt-5 sm:pt-6">
            <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1522] sm:text-xl">
              01. Your Details
            </h2>
            <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:mt-4 sm:grid-cols-2 sm:gap-4">
              <div>
                <label htmlFor="checkout-name" className="block text-xs font-bold text-[#3B1522]">
                  Full Name <span className="text-[#B43662]">*</span>
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter your name"
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1522]/20 bg-white px-3.5 text-base text-[#3B1522] placeholder:text-[#663E4B]/55 focus:border-[#B43662] focus:outline-none sm:h-11 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="checkout-phone" className="block text-xs font-bold text-[#3B1522]">
                  Mobile Number <span className="text-[#B43662]">*</span>
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="98450 12345"
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1522]/20 bg-white px-3.5 text-base text-[#3B1522] placeholder:text-[#663E4B]/55 tabular-nums focus:border-[#B43662] focus:outline-none sm:h-11 sm:text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="checkout-email" className="block text-xs font-semibold text-[#663E4B]">
                  Email Address <span className="font-normal">(optional)</span>
                </label>
                <input
                  id="checkout-email"
                  type="email"
                  autoComplete="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="Optional — leave blank if you prefer"
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#3B1522]/15 bg-white px-3.5 text-base text-[#3B1522] placeholder:text-[#663E4B]/50 focus:border-[#B43662] focus:outline-none sm:text-sm"
                />
              </div>
            </div>
          </div>

          {/* 02. Pickup Time Slot (Every day till 9:45 PM) */}
          <div className="border-t border-[#3B1522]/10 pt-5 sm:pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1522] sm:text-xl">
                02. Choose Pickup Time
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#663E4B]">
                <Clock className="h-3.5 w-3.5 text-[#B43662]" aria-hidden="true" />
                {maxLeadTimeHours >= 24
                  ? '24h notice for custom cakes'
                  : `Pickup till ${LAST_PICKUP_SLOT_END_LABEL} daily`}
              </span>
            </div>

            {/* Day Selector Tabs */}
            <div
              role="tablist"
              aria-label="Pickup day"
              className="mt-3.5 flex gap-2 overflow-x-auto pb-1 no-scrollbar"
            >
              {dayTabs.map((day) => {
                const active = selectedDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedDay(day);
                      const firstForDay = availableSlots.find((s) => s.dayLabel === day);
                      if (firstForDay) setSelectedSlot(firstForDay.iso);
                    }}
                    className={`h-10 shrink-0 rounded-full px-4 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#4A1C2A] text-white'
                        : 'bg-white text-[#663E4B] ring-1 ring-[#3B1522]/15 hover:text-[#3B1522]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Big thumb-friendly Time Slot Grid */}
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {visibleSlots.map((slot, idx) => {
                const isSelected = selectedSlot === slot.iso;
                const isOrphanLast =
                  visibleSlots.length % 2 === 1 && idx === visibleSlots.length - 1;
                return (
                  <button
                    key={slot.iso}
                    type="button"
                    onClick={() => setSelectedSlot(slot.iso)}
                    aria-pressed={isSelected}
                    className={`min-h-[54px] rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer sm:px-4 ${
                      isOrphanLast ? 'col-span-2' : ''
                    } ${
                      isSelected
                        ? 'border-[#B43662] bg-[#FFF1F5] ring-1 ring-[#B43662]/30'
                        : 'border-[#3B1522]/15 bg-white hover:border-[#3B1522]/35'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#3B1522] tabular-nums sm:text-[13px]">
                      {slot.windowLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#663E4B]">{slot.dayLabel}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 03. Pay at Shop Counter + Delivery Help */}
          <div className="border-t border-[#3B1522]/10 pt-5 sm:pt-6">
            <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1522] sm:text-xl">
              03. Pickup &amp; Payment
            </h2>
            <div className="mt-3.5 rounded-2xl border border-[#4F614C]/30 bg-[#F4FBF6] p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1F7A3E] text-white">
                  <Store className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold text-[#1D3E28]">
                    Pay at Shop Counter (Cash or UPI)
                  </p>
                  <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-[#33543E]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {SHOP_INFO.name}, {SHOP_INFO.fullAddress}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#33543E]">
                    No online payment needed right now — just show your order number at the counter.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2.5 rounded-2xl border border-[#3B1522]/12 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-snug text-[#663E4B]">
                <strong className="font-bold text-[#3B1522]">Need home delivery?</strong> Contact our shop directly to arrange delivery in Chirala.
              </p>
              <div className="flex shrink-0 gap-2">
                <a
                  href={buildWhatsAppUrl(whatsappDeliveryText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1F7A3E] px-3.5 text-xs font-bold text-white hover:bg-[#176130]"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  WhatsApp
                </a>
                <a
                  href={`tel:+91${SHOP_INFO.phoneRaw}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#3B1522]/20 bg-white px-3.5 text-xs font-bold text-[#3B1522] hover:border-[#4A1C2A]"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Call
                </a>
              </div>
            </div>
          </div>

          {!storeConfig.isOpen && (
            <div
              role="alert"
              className="rounded-xl border border-[#A63A24]/30 bg-[#A63A24]/8 px-4 py-3 text-sm font-medium text-[#A63A24]"
            >
              {storeConfig.closedMessage}
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[#A63A24]/30 bg-[#A63A24]/8 px-4 py-3 text-sm font-medium text-[#A63A24]"
            >
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !storeConfig.isOpen}
            className="h-14 w-full rounded-full bg-[#4A1C2A] text-sm font-bold tracking-wide text-white shadow-[0_12px_28px_rgba(74,28,42,0.28)] transition-colors hover:bg-[#3B1522] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer sm:text-base"
          >
            {submitting
              ? 'Confirming pickup order...'
              : !storeConfig.isOpen
                ? 'Orders temporarily paused'
                : `Confirm Pickup Order · Pay ${formatINR(pricing.totalPaise)} at Shop`}
          </button>
        </form>

        {/* Right (Top on mobile): Order Summary & Offer Code */}
        <aside className="order-1 lg:order-2 lg:col-span-5">
          <div className="rounded-2xl border border-[#3B1522]/10 bg-[#FFF1F5]/75 p-4 sm:p-6 lg:sticky lg:top-24">
            <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1522] sm:text-xl">
              Order Summary
            </h2>

            <ul className="mt-3 divide-y divide-[#3B1522]/10 sm:mt-4">
              {items.map((item) => (
                <li key={item.key} className="flex justify-between gap-3 py-2.5 text-sm sm:py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-[#3B1522]">
                      {item.quantity} × {item.productName}
                    </p>
                    <p className="text-xs text-[#663E4B]">
                      {item.variantLabel} · {item.isEggless ? 'Eggless' : 'Classic'}
                    </p>
                    {item.customMessage && (
                      <p className="mt-0.5 text-xs italic text-[#B43662]">
                        “{item.customMessage}”
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-semibold text-[#3B1522] tabular-nums">
                    {formatINR(item.unitPricePaise * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPromoCode(promoDraft.trim().toUpperCase());
              }}
              className="mt-3 flex gap-2 border-t border-[#3B1522]/10 pt-3"
            >
              <input
                type="text"
                aria-label="Offer or promo code"
                value={promoDraft}
                onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                placeholder={
                  activePromoCodes.length > 0
                    ? `Offer code (e.g. ${activePromoCodes[0]})`
                    : 'Offer code'
                }
                className="h-10 flex-1 rounded-full bg-white px-3.5 text-base font-semibold uppercase text-[#3B1522] ring-1 ring-[#3B1522]/12 placeholder:normal-case placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#B43662] sm:h-9 sm:text-xs"
              />
              <button
                type="submit"
                className="h-10 rounded-full bg-[#4A1C2A] px-4 text-xs font-bold text-white hover:bg-[#3B1522] cursor-pointer sm:h-9"
              >
                Apply
              </button>
            </form>
            {pricing.promoError && (
              <p className="mt-1.5 text-xs font-medium text-[#9B2C2C]">{pricing.promoError}</p>
            )}

            <dl className="mt-3 space-y-1.5 border-t border-[#3B1522]/10 pt-3 text-sm text-[#663E4B] sm:mt-4 sm:space-y-2 sm:pt-4">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="text-[#3B1522] tabular-nums">
                  {formatINR(pricing.subtotalPaise, { showDecimals: true })}
                </dd>
              </div>
              {pricing.discountPaise > 0 && (
                <div className="flex justify-between text-[#1F7A3E]">
                  <dt className="flex items-center gap-1.5">
                    <span>
                      Discount ({pricing.appliedPromo})
                      {pricing.eligibleSubtotalPaise < pricing.subtotalPaise && (
                        <span className="ml-1 text-[11px] text-[#663E4B]">
                          on {formatINR(pricing.eligibleSubtotalPaise)} eligible
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPromoCode('');
                        setPromoDraft('');
                      }}
                      className="text-[11px] text-[#663E4B] underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    -{formatINR(pricing.discountPaise, { showDecimals: true })}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>Shop Counter Pickup</dt>
                <dd className="font-semibold text-[#1F7A3E]">Free</dd>
              </div>
              {selectedSlotObj && (
                <div className="flex justify-between gap-2 text-xs">
                  <dt>Pickup Slot</dt>
                  <dd className="text-right font-semibold text-[#3B1522] tabular-nums">
                    {selectedSlotObj.fullLabel}
                  </dd>
                </div>
              )}
              <div className="flex justify-between border-t border-[#3B1522]/10 pt-2.5 text-base font-bold text-[#3B1522] sm:pt-3">
                <dt>Pay at Shop</dt>
                <dd className="tabular-nums">
                  {formatINR(pricing.totalPaise, { showDecimals: true })}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex items-start gap-2.5 border-t border-[#3B1522]/10 pt-3.5 text-xs text-[#663E4B] sm:mt-5 sm:pt-4">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1F7A3E]" aria-hidden="true" />
              <span>
                Pay cash or UPI at our counter when you pick up. Direct bakery rates verified on the shop server.
              </span>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
