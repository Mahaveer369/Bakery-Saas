import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, CreditCard, Lock, ShieldCheck, Smartphone, Store, X } from 'lucide-react';
import {
  calculateOrderPricing,
  DEFAULT_STORE_CONFIG,
  formatINR,
  getAvailableDeliverySlots,
  SHOP_INFO,
  validatePinCode,
} from '../lib/pricing';
import { saveRecentOrder } from '../lib/recentOrders';
import type { PaymentMethod, RecentOrderSummary, StoreConfig } from '../lib/types';
import { useCartStore } from '../store/useCartStore';

interface CreatedOrderSession {
  orderId: string;
  orderNumber: string;
  trackingToken: string;
  razorpayOrderId: string | null;
  amountPaise: number;
  currency: string;
  keyId?: string;
  paymentMethod?: PaymentMethod;
  mode: 'razorpay' | 'sandbox' | 'pay_at_pickup';
}

interface CheckoutViewProps {
  onBackToMenu: () => void;
  onOrderConfirmed: (orderNumber: string, trackingToken: string) => void;
  storeConfig?: StoreConfig;
  onRecentOrdersUpdated?: (orders: RecentOrderSummary[]) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export function CheckoutView({
  onBackToMenu,
  onOrderConfirmed,
  storeConfig = DEFAULT_STORE_CONFIG,
  onRecentOrdersUpdated,
}: CheckoutViewProps) {
  const {
    items,
    fulfillmentType,
    promoCode,
    pinCode,
    setFulfillmentType,
    setPromoCode,
    setPinCode,
    clearCart,
  } = useCartStore();

  const maxLeadTimeHours = useMemo(
    () => items.reduce((max, item) => Math.max(max, item.leadTimeHours), 2),
    [items]
  );

  const availableSlots = useMemo(
    () => getAvailableDeliverySlots(maxLeadTimeHours),
    [maxLeadTimeHours]
  );

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(availableSlots[0]?.iso ?? '');

  const [orderPayMethod, setOrderPayMethod] = useState<PaymentMethod>('ONLINE');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [paymentSession, setPaymentSession] = useState<CreatedOrderSession | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [upiId, setUpiId] = useState('customer@okhdfcbank');
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentStageText, setPaymentStageText] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    if (availableSlots.length > 0 && !availableSlots.some((s) => s.iso === selectedSlot)) {
      setSelectedSlot(availableSlots[0].iso);
    }
  }, [availableSlots, selectedSlot]);

  useEffect(() => {
    if (fulfillmentType === 'DELIVERY' && orderPayMethod === 'PAY_AT_PICKUP') {
      setOrderPayMethod('ONLINE');
    }
  }, [fulfillmentType, orderPayMethod]);

  const [promoDraft, setPromoDraft] = useState(promoCode);
  useEffect(() => {
    setPromoDraft(promoCode);
  }, [promoCode]);

  const pricing = calculateOrderPricing({
    items: items.map((i) => ({
      productId: i.productId,
      category: i.category,
      variantLabel: i.variantLabel,
      unitPricePaise: i.unitPricePaise,
      quantity: i.quantity,
      taxRateBps: i.taxRateBps,
    })),
    fulfillmentType,
    promoCode,
    storeConfig,
  });

  const persistRecent = (
    orderNumber: string,
    trackingToken: string,
    totalPaise: number,
    usedMethod: PaymentMethod
  ) => {
    const updated = saveRecentOrder({
      orderNumber,
      trackingToken,
      customerName: customerName.trim() || 'Guest',
      paymentMethod: usedMethod,
      createdAt: new Date().toISOString(),
      totalPaise,
      fulfillmentType,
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

  const pinStatus = pinCode.length === 6 ? validatePinCode(pinCode) : null;

  if (items.length === 0 && !paymentSession) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <h1 className="font-serif-editorial text-3xl font-semibold text-[#3B1F27]">
          Your bag is currently empty
        </h1>
        <p className="mt-3 text-sm text-[#6E4A55]">
          Add freshly baked cakes, viennoiserie, or sourdough from our menu before proceeding to checkout.
        </p>
        <button
          type="button"
          onClick={onBackToMenu}
          className="mt-6 bg-[#D44A74] px-6 py-3 text-sm font-semibold text-[#FFF9FB] hover:bg-[#B5355D] cursor-pointer"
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

    if (fulfillmentType === 'DELIVERY') {
      const check = validatePinCode(pinCode);
      if (!check.serviceable) {
        setFormError(check.message);
        return;
      }
    }

    const effectivePayMethod: PaymentMethod =
      fulfillmentType === 'PICKUP' ? orderPayMethod : 'ONLINE';

    setSubmitting(true);
    try {
      const response = await fetch('/api/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          fulfillmentType,
          paymentMethod: effectivePayMethod,
          deliveryAddress:
            fulfillmentType === 'DELIVERY'
              ? {
                  line1: addressLine1,
                  landmark,
                  city: SHOP_INFO.city,
                  pinCode,
                }
              : null,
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

      const data = (await response.json()) as CreatedOrderSession & { error?: string };
      if (!response.ok) {
        setFormError(data.error ?? 'Unable to start checkout. Please review your details.');
        return;
      }

      if (data.mode === 'pay_at_pickup' || data.paymentMethod === 'PAY_AT_PICKUP') {
        persistRecent(data.orderNumber, data.trackingToken, data.amountPaise, 'PAY_AT_PICKUP');
        clearCart();
        onOrderConfirmed(data.orderNumber, data.trackingToken);
        return;
      }

      if (data.mode === 'razorpay' && window.Razorpay && data.keyId && data.razorpayOrderId) {
        const rzp = new window.Razorpay({
          key: data.keyId,
          amount: data.amountPaise,
          currency: data.currency,
          name: SHOP_INFO.name,
          description: `Order ${data.orderNumber}`,
          order_id: data.razorpayOrderId,
          prefill: {
            name: customerName,
            email: customerEmail,
            contact: customerPhone,
          },
          theme: { color: '#D44A74' },
          handler: async (rzpResp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            await fetch('/api/checkout/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(rzpResp),
            });
            persistRecent(data.orderNumber, data.trackingToken, data.amountPaise, 'ONLINE');
            clearCart();
            onOrderConfirmed(data.orderNumber, data.trackingToken);
          },
        });
        rzp.open();
      } else {
        setPaymentError(null);
        setPaymentSession(data);
      }
    } catch {
      setFormError('Network error while connecting to bakehouse checkout. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSandboxPayment = async (outcome: 'paid' | 'failed') => {
    if (!paymentSession) return;
    setProcessingPayment(true);
    setPaymentError(null);
    setPaymentStageText(
      outcome === 'paid'
        ? 'Authorizing payment and confirming via Razorpay webhook...'
        : 'Recording failed payment webhook...'
    );

    try {
      const resp = await fetch('/api/checkout/sandbox-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpayOrderId: paymentSession.razorpayOrderId,
          outcome,
        }),
      });
      const data = (await resp.json()) as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
        error?: string;
      };
      if (!resp.ok) {
        setPaymentError(data.error ?? 'Payment processing error.');
        setPaymentStageText(null);
        return;
      }

      if (outcome === 'failed') {
        setPaymentError(
          'Payment declined by bank (payment.failed webhook recorded). You may retry with another method.'
        );
        setPaymentStageText(null);
        return;
      }

      // Fast-path signature verification alongside the authoritative webhook
      await fetch('/api/checkout/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: data.razorpay_order_id,
          razorpay_payment_id: data.razorpay_payment_id,
          razorpay_signature: data.razorpay_signature,
        }),
      });

      persistRecent(paymentSession.orderNumber, paymentSession.trackingToken, paymentSession.amountPaise, 'ONLINE');
      clearCart();
      onOrderConfirmed(paymentSession.orderNumber, paymentSession.trackingToken);
    } catch {
      setPaymentError('Unable to reach payment gateway. Please try again.');
      setPaymentStageText(null);
    } finally {
      setProcessingPayment(false);
    }
  };

  return (
    <section className="mx-auto max-w-6xl px-3.5 py-6 sm:px-6 sm:py-10 lg:px-8">
      <button
        type="button"
        onClick={onBackToMenu}
        className="inline-flex min-h-[44px] items-center gap-2 text-xs font-semibold text-[#6E4A55] transition-colors hover:text-[#3B1F27] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Menu</span>
      </button>

      <div className="mt-3 grid grid-cols-1 gap-6 sm:mt-6 sm:gap-10 lg:grid-cols-12">
        {/* Left: Guest Checkout Form */}
        <form onSubmit={handleSubmitOrder} className="order-2 space-y-6 sm:space-y-8 lg:order-1 lg:col-span-7">
          <div>
            <h1 className="font-serif-editorial text-2xl font-semibold text-[#3B1F27] sm:text-4xl">
              Guest Checkout
            </h1>
            <p className="mt-1.5 text-sm text-[#6E4A55]">
              No account required. Your order receipt and live kitchen updates will be linked to your phone and email.
            </p>
          </div>

          {/* 1. Customer Contact */}
          <div className="border-t border-[#3B1F27]/10 pt-5 sm:pt-6">
            <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1F27] sm:text-xl">
              01. Contact Details
            </h2>
            <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:mt-4 sm:grid-cols-2 sm:gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="checkout-name" className="block text-xs font-semibold text-[#3B1F27]">
                  Full Name
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Meera Krishnan"
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1F27]/20 bg-white px-3.5 text-base text-[#3B1F27] focus:border-[#D44A74] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-email" className="block text-xs font-semibold text-[#3B1F27]">
                  Email Address
                </label>
                <input
                  id="checkout-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="meera@example.in"
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1F27]/20 bg-white px-3.5 text-base text-[#3B1F27] focus:border-[#D44A74] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-phone" className="block text-xs font-semibold text-[#3B1F27]">
                  Mobile Number (WhatsApp / Delivery)
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 98450 12345"
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1F27]/20 bg-white px-3.5 text-base text-[#3B1F27] tabular-nums focus:border-[#D44A74] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                />
              </div>
            </div>
          </div>

          {/* 2. Delivery or Pickup */}
          <div className="border-t border-[#3B1F27]/10 pt-5 sm:pt-6">
            <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1F27] sm:text-xl">
              02. Fulfillment & Address
            </h2>
            <div className="mt-3.5 grid grid-cols-2 rounded-xl border border-[#3B1F27]/15 bg-white p-1 sm:mt-4 sm:inline-grid sm:rounded-lg">
              <button
                type="button"
                onClick={() => setFulfillmentType('DELIVERY')}
                className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                  fulfillmentType === 'DELIVERY'
                    ? 'bg-[#3B1F27] text-[#FFF9FB]'
                    : 'text-[#6E4A55] hover:text-[#3B1F27]'
                }`}
              >
                Chirala Delivery
              </button>
              <button
                type="button"
                onClick={() => setFulfillmentType('PICKUP')}
                className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                  fulfillmentType === 'PICKUP'
                    ? 'bg-[#3B1F27] text-[#FFF9FB]'
                    : 'text-[#6E4A55] hover:text-[#3B1F27]'
                }`}
              >
                Bakery Counter Pickup
              </button>
            </div>

            {fulfillmentType === 'DELIVERY' ? (
              <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="checkout-address" className="block text-xs font-semibold text-[#3B1F27]">
                    Door No., Street & Colony
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    autoComplete="street-address"
                    required
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    placeholder="14-2-18, Main Road, Muntha Vari Centre, Chirala"
                    className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1F27]/20 bg-white px-3.5 text-base text-[#3B1F27] focus:border-[#D44A74] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-landmark" className="block text-xs font-semibold text-[#3B1F27]">
                    Landmark (Optional)
                  </label>
                  <input
                    id="checkout-landmark"
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    placeholder="Near HDFC Bank / Clock Tower"
                    className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1F27]/20 bg-white px-3.5 text-base text-[#3B1F27] focus:border-[#D44A74] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-pin" className="block text-xs font-semibold text-[#3B1F27]">
                    Delivery PIN Code
                  </label>
                  <input
                    id="checkout-pin"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    required
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={SHOP_INFO.pinCode}
                    className="mt-1.5 h-12 w-full rounded-xl border border-[#3B1F27]/20 bg-white px-3.5 text-base text-[#3B1F27] tabular-nums focus:border-[#D44A74] focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                  />
                  {pinStatus && (
                    <p
                      className={`mt-1.5 text-xs ${
                        pinStatus.serviceable ? 'text-[#4F614C]' : 'text-[#A63A24]'
                      }`}
                    >
                      {pinStatus.message}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-[#3B1F27]/10 bg-[#FDE9EE]/60 p-4 text-sm text-[#3B1F27]">
                <p className="font-semibold">{SHOP_INFO.name} — {SHOP_INFO.shortLocation}</p>
                <p className="mt-1 text-xs text-[#6E4A55]">
                  {SHOP_INFO.fullAddress} · Open {SHOP_INFO.hours}
                </p>
              </div>
            )}
          </div>

          {/* 3. Delivery / Pickup Slot Picker (2-col compact grid on mobile & desktop) */}
          <div className="border-t border-[#3B1F27]/10 pt-5 sm:pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1F27] sm:text-xl">
                03. Choose {fulfillmentType === 'PICKUP' ? 'Pickup' : 'Delivery'} Slot
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-[#6E4A55]">
                <Clock className="h-3.5 w-3.5 text-[#D44A74]" aria-hidden="true" />
                {maxLeadTimeHours >= 24
                  ? '24h notice enforced for custom cakes'
                  : 'Same-day bakehouse slots available'}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2 sm:mt-4 sm:gap-2.5">
              {availableSlots.slice(0, 8).map((slot) => {
                const isSelected = selectedSlot === slot.iso;
                return (
                  <button
                    key={slot.iso}
                    type="button"
                    onClick={() => setSelectedSlot(slot.iso)}
                    className={`min-h-[56px] rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer sm:rounded-lg sm:px-4 sm:py-3 ${
                      isSelected
                        ? 'border-[#D44A74] bg-[#D44A74]/[0.08] ring-1 ring-[#D44A74]/30'
                        : 'border-[#3B1F27]/15 bg-white hover:border-[#3B1F27]/40'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#3B1F27]">{slot.dayLabel}</p>
                    <p className="mt-0.5 text-[11px] text-[#6E4A55] tabular-nums sm:text-xs">
                      {slot.windowLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Payment Option */}
          <div className="border-t border-[#3B1F27]/10 pt-5 sm:pt-6">
            <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1F27] sm:text-xl">
              04. Payment Method
            </h2>
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setOrderPayMethod('ONLINE')}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  orderPayMethod === 'ONLINE'
                    ? 'border-[#D44A74] bg-[#D44A74]/[0.08] ring-1 ring-[#D44A74]/30'
                    : 'border-[#3B1F27]/15 bg-white hover:border-[#3B1F27]/40'
                }`}
              >
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#D44A74]" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[#3B1F27]">Online Pay (UPI / Card / Netbanking)</p>
                  <p className="mt-0.5 text-[11px] text-[#6E4A55]">Instant Razorpay confirmation for delivery or pickup.</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFulfillmentType('PICKUP');
                  setOrderPayMethod('PAY_AT_PICKUP');
                }}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  orderPayMethod === 'PAY_AT_PICKUP' && fulfillmentType === 'PICKUP'
                    ? 'border-[#4F614C] bg-[#4F614C]/[0.08] ring-1 ring-[#4F614C]/30'
                    : 'border-[#3B1F27]/15 bg-white hover:border-[#3B1F27]/40'
                }`}
              >
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#4F614C]" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[#3B1F27]">Pay at Pickup (Counter)</p>
                  <p className="mt-0.5 text-[11px] text-[#6E4A55]">
                    {fulfillmentType === 'PICKUP'
                      ? 'Reserve now and pay cash/UPI at our Chirala counter.'
                      : 'Selects Bakery Counter Pickup automatically (₹0 fee).'}
                  </p>
                </div>
              </button>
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
              className="rounded-xl border border-[#A63A24]/30 bg-[#A63A24]/8 px-4 py-3 text-sm text-[#A63A24]"
            >
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !storeConfig.isOpen}
            className="h-12 w-full rounded-full bg-[#D44A74] text-sm font-bold tracking-wide text-white shadow-[0_10px_24px_rgba(212,74,116,0.32)] transition-colors hover:bg-[#B5355D] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? 'Placing order...'
              : !storeConfig.isOpen
                ? 'Orders temporarily paused'
                : orderPayMethod === 'PAY_AT_PICKUP' && fulfillmentType === 'PICKUP'
                  ? `Confirm Pickup Order · Pay ${formatINR(pricing.totalPaise, { showDecimals: true })} at Counter`
                  : `Pay ${formatINR(pricing.totalPaise, { showDecimals: true })} online`}
          </button>
        </form>

        {/* Right (Top on mobile): Order Summary */}
        <aside className="order-1 lg:order-2 lg:col-span-5">
          <div className="rounded-2xl border border-[#3B1F27]/10 bg-[#FDE9EE]/65 p-4 sm:p-6 lg:sticky lg:top-24 lg:rounded-xl">
            <h2 className="font-serif-editorial text-lg font-semibold text-[#3B1F27] sm:text-xl">
              Order Summary
            </h2>

            <ul className="mt-3 divide-y divide-[#3B1F27]/10 sm:mt-4">
              {items.map((item) => (
                <li key={item.key} className="flex justify-between gap-3 py-2.5 text-sm sm:py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-[#3B1F27]">
                      {item.quantity} × {item.productName}
                    </p>
                    <p className="text-xs text-[#6E4A55]">
                      {item.variantLabel} · {item.isEggless ? 'Eggless' : 'Classic'}
                    </p>
                    {item.customMessage && (
                      <p className="mt-0.5 text-xs italic text-[#D44A74]">
                        “{item.customMessage}”
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-semibold text-[#3B1F27] tabular-nums">
                    {formatINR(item.unitPricePaise * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 flex gap-2 border-t border-[#3B1F27]/10 pt-3">
              <input
                type="text"
                aria-label="Offer or promo code"
                value={promoDraft}
                onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                placeholder="Offer code (e.g. QR10)"
                className="h-9 flex-1 rounded-full bg-white px-3.5 text-xs font-semibold uppercase text-[#3B1F27] ring-1 ring-[#3B1F27]/12 placeholder:normal-case placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#D44A74]"
              />
              <button
                type="button"
                onClick={() => setPromoCode(promoDraft.trim().toUpperCase())}
                className="h-9 rounded-full bg-[#3B1F27] px-4 text-xs font-bold text-white hover:bg-[#D44A74] cursor-pointer"
              >
                Apply
              </button>
            </div>
            {pricing.promoError && (
              <p className="mt-1.5 text-xs font-medium text-[#9B2C2C]">{pricing.promoError}</p>
            )}

            <dl className="mt-3 space-y-1.5 border-t border-[#3B1F27]/10 pt-3 text-sm text-[#6E4A55] sm:mt-4 sm:space-y-2 sm:pt-4">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="text-[#3B1F27] tabular-nums">
                  {formatINR(pricing.subtotalPaise, { showDecimals: true })}
                </dd>
              </div>
              {pricing.discountPaise > 0 && (
                <div className="flex justify-between text-[#1F7A3E]">
                  <dt className="flex items-center gap-1.5">
                    <span>
                      Discount ({pricing.appliedPromo})
                      {pricing.eligibleSubtotalPaise < pricing.subtotalPaise && (
                        <span className="ml-1 text-[11px] text-[#6E4A55]">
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
                      className="text-[11px] text-[#6E4A55] underline cursor-pointer"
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
                <dt>{fulfillmentType === 'PICKUP' ? 'Bakehouse Pickup' : 'Chilled Delivery'}</dt>
                <dd className="text-[#3B1F27] tabular-nums">
                  {pricing.deliveryFeePaise === 0
                    ? 'Complimentary'
                    : formatINR(pricing.deliveryFeePaise, { showDecimals: true })}
                </dd>
              </div>
              <div className="flex justify-between border-t border-[#3B1F27]/10 pt-2.5 text-base font-semibold text-[#3B1F27] sm:pt-3">
                <dt>Total Payable</dt>
                <dd className="tabular-nums">
                  {formatINR(pricing.totalPaise, { showDecimals: true })}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex items-start gap-2.5 border-t border-[#3B1F27]/10 pt-3.5 text-xs text-[#6E4A55] sm:mt-5 sm:pt-4">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#4F614C]" aria-hidden="true" />
              <span>
                Totals are calculated strictly on the bakehouse server in integer paise. Order confirmation and stock reservation finalize upon signed Razorpay webhook delivery.
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* Razorpay Standard Checkout Modal (Test / Sandbox Mode) */}
      {paymentSession && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="razorpay-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#3B1F27]/65 p-4"
        >
          <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#3B1F27] px-6 py-5 text-[#FFF9FB]">
              <div>
                <p className="text-xs text-[#FFF9FB]/70">Razorpay Checkout · Test Mode</p>
                <h2 id="razorpay-modal-title" className="mt-0.5 font-serif-editorial text-xl font-semibold">
                  {SHOP_INFO.name}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-[#FFF9FB]/75">
                  {paymentSession.orderNumber} · {paymentSession.razorpayOrderId}
                </p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold tabular-nums">
                  {formatINR(paymentSession.amountPaise, { showDecimals: true })}
                </p>
                <button
                  type="button"
                  disabled={processingPayment}
                  onClick={() => setPaymentSession(null)}
                  aria-label="Cancel payment"
                  className="mt-1 inline-flex items-center gap-1 text-xs text-[#FFF9FB]/75 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            <div className="p-6">
              {paymentStageText ? (
                <div className="py-8 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-[#4F614C]" aria-hidden="true" />
                  <p className="mt-3 font-serif-editorial text-xl text-[#3B1F27]">
                    Confirming your bake...
                  </p>
                  <p className="mt-1 text-xs text-[#6E4A55]">{paymentStageText}</p>
                </div>
              ) : (
                <>
                  <p className="text-xs font-semibold text-[#6E4A55]">Select Payment Method</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('upi')}
                      className={`flex flex-col items-center gap-1.5 border py-3 text-xs font-semibold cursor-pointer ${
                        paymentMethod === 'upi'
                          ? 'border-[#D44A74] bg-[#D44A74]/8 text-[#3B1F27]'
                          : 'border-[#3B1F27]/15 text-[#6E4A55]'
                      }`}
                    >
                      <Smartphone className="h-4 w-4" aria-hidden="true" />
                      <span>UPI</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('card')}
                      className={`flex flex-col items-center gap-1.5 border py-3 text-xs font-semibold cursor-pointer ${
                        paymentMethod === 'card'
                          ? 'border-[#D44A74] bg-[#D44A74]/8 text-[#3B1F27]'
                          : 'border-[#3B1F27]/15 text-[#6E4A55]'
                      }`}
                    >
                      <CreditCard className="h-4 w-4" aria-hidden="true" />
                      <span>Card</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('netbanking')}
                      className={`flex flex-col items-center gap-1.5 border py-3 text-xs font-semibold cursor-pointer ${
                        paymentMethod === 'netbanking'
                          ? 'border-[#D44A74] bg-[#D44A74]/8 text-[#3B1F27]'
                          : 'border-[#3B1F27]/15 text-[#6E4A55]'
                      }`}
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>Netbanking</span>
                    </button>
                  </div>

                  {paymentMethod === 'upi' && (
                    <div className="mt-4">
                      <label htmlFor="rzp-upi-id" className="block text-xs font-semibold text-[#3B1F27]">
                        UPI ID / VPA
                      </label>
                      <input
                        id="rzp-upi-id"
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        className="mt-1.5 h-10 w-full border border-[#3B1F27]/20 px-3 text-sm text-[#3B1F27] focus:border-[#D44A74] focus:outline-none"
                      />
                    </div>
                  )}

                  {paymentMethod === 'card' && (
                    <div className="mt-4 border border-[#3B1F27]/10 bg-[#FFF9FB] p-3 text-xs text-[#6E4A55]">
                      Test Visa · 4111 •••• •••• 1111 · Exp 12/29
                    </div>
                  )}

                  {paymentMethod === 'netbanking' && (
                    <div className="mt-4 border border-[#3B1F27]/10 bg-[#FFF9FB] p-3 text-xs text-[#6E4A55]">
                      HDFC / ICICI / Axis Instant Netbanking Sandbox
                    </div>
                  )}

                  {paymentError && (
                    <p role="alert" className="mt-4 text-xs text-[#A63A24]">
                      {paymentError}
                    </p>
                  )}

                  <div className="mt-6 space-y-2.5">
                    <button
                      type="button"
                      disabled={processingPayment}
                      onClick={() => handleSandboxPayment('paid')}
                      className="h-11 w-full bg-[#D44A74] text-sm font-semibold text-[#FFF9FB] transition-colors hover:bg-[#B5355D] cursor-pointer"
                    >
                      Complete Payment · {formatINR(paymentSession.amountPaise, { showDecimals: true })}
                    </button>
                    <button
                      type="button"
                      disabled={processingPayment}
                      onClick={() => handleSandboxPayment('failed')}
                      className="h-9 w-full border border-[#3B1F27]/15 text-xs font-medium text-[#6E4A55] transition-colors hover:border-[#A63A24] hover:text-[#A63A24] cursor-pointer"
                    >
                      Simulate Failed Payment Webhook
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
