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

  const pricing = calculateOrderPricing({
    items: items.map((i) => ({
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
        <h1 className="font-bake text-3xl font-semibold text-ink">
          Your bag is currently empty
        </h1>
        <p className="mt-3 text-sm text-muted">
          Add cool cakes, hot puffs or biscuits from our menu first.
        </p>
        <button
          type="button"
          onClick={onBackToMenu}
          className="mt-6 rounded-full bg-ink px-6 py-3 text-sm font-semibold text-whip hover:bg-berry cursor-pointer"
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
        ? 'Authorizing payment and confirming via Razorpay webhook…'
        : 'Recording failed payment webhook…'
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
        className="inline-flex min-h-[44px] items-center gap-2 text-xs font-semibold text-muted transition-colors hover:text-ink cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Menu</span>
      </button>

      <div className="mt-3 grid grid-cols-1 gap-6 sm:mt-6 sm:gap-10 lg:grid-cols-12">
        {/* Left: Guest Checkout Form */}
        <form onSubmit={handleSubmitOrder} className="order-2 space-y-6 sm:space-y-8 lg:order-1 lg:col-span-7">
          <div>
            <h1 className="font-bake text-2xl font-semibold text-ink sm:text-4xl">
              Guest Checkout
            </h1>
            <p className="mt-1.5 text-sm text-muted">
              No account needed. Receipts and kitchen updates reach your phone and email.
            </p>
          </div>

          {/* 1. Customer Contact */}
          <div className="border-t border-ink/10 pt-5 sm:pt-6">
            <h2 className="font-bake text-lg font-semibold text-ink sm:text-xl">
              01. Contact Details
            </h2>
            <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:mt-4 sm:grid-cols-2 sm:gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="checkout-name" className="block text-xs font-semibold text-ink">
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
                  className="mt-1.5 h-12 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink focus:border-berry focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-email" className="block text-xs font-semibold text-ink">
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
                  className="mt-1.5 h-12 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink focus:border-berry focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-phone" className="block text-xs font-semibold text-ink">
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
                  className="mt-1.5 h-12 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink tabular-nums focus:border-berry focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                />
              </div>
            </div>
          </div>

          {/* 2. Delivery or Pickup */}
          <div className="border-t border-ink/10 pt-5 sm:pt-6">
            <h2 className="font-bake text-lg font-semibold text-ink sm:text-xl">
              02. Fulfillment & Address
            </h2>
            <div className="mt-3.5 grid grid-cols-2 rounded-xl border border-ink/15 bg-paper p-1 sm:mt-4 sm:inline-grid sm:rounded-lg">
              <button
                type="button"
                onClick={() => setFulfillmentType('DELIVERY')}
                className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                  fulfillmentType === 'DELIVERY'
                    ? 'bg-ink text-whip'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Chirala Delivery
              </button>
              <button
                type="button"
                onClick={() => setFulfillmentType('PICKUP')}
                className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                  fulfillmentType === 'PICKUP'
                    ? 'bg-ink text-whip'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Bakery Counter Pickup
              </button>
            </div>

            {fulfillmentType === 'DELIVERY' ? (
              <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="checkout-address" className="block text-xs font-semibold text-ink">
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
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink focus:border-berry focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-landmark" className="block text-xs font-semibold text-ink">
                    Landmark (Optional)
                  </label>
                  <input
                    id="checkout-landmark"
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    placeholder="Near HDFC Bank / Clock Tower"
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink focus:border-berry focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-pin" className="block text-xs font-semibold text-ink">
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
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink tabular-nums focus:border-berry focus:outline-none sm:h-11 sm:rounded-lg sm:text-sm"
                  />
                  {pinStatus && (
                    <p
                      role="status"
                      className={`mt-1.5 text-sm ${pinStatus.serviceable ? 'text-ink' : 'font-semibold text-berry'}`}
                    >
                      {pinStatus.message}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-ink/10 bg-blush/60 p-4 text-sm text-ink">
                <p className="font-semibold">{SHOP_INFO.name}, {SHOP_INFO.shortLocation}</p>
                <p className="mt-1 text-xs text-muted">{SHOP_INFO.fullAddress}</p>
                <p className="mt-0.5 text-xs text-muted">Open daily {SHOP_INFO.hours}</p>
              </div>
            )}
          </div>

          {/* 3. Delivery / Pickup Slot Picker (2-col compact grid on mobile & desktop) */}
          <div className="border-t border-ink/10 pt-5 sm:pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bake text-lg font-semibold text-ink sm:text-xl">
                03. Choose {fulfillmentType === 'PICKUP' ? 'Pickup' : 'Delivery'} Slot
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                <Clock className="h-3.5 w-3.5 text-berry" aria-hidden="true" />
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
                        ? 'border-ink bg-petal/45 ring-1 ring-ink'
                        : 'border-ink/15 bg-paper hover:border-ink/40'
                    }`}
                  >
                    <p className="text-xs font-semibold text-ink">{slot.dayLabel}</p>
                    <p className="mt-0.5 text-xs text-muted tabular-nums sm:text-xs">
                      {slot.windowLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Payment Option */}
          <div className="border-t border-ink/10 pt-5 sm:pt-6">
            <h2 className="font-bake text-lg font-semibold text-ink sm:text-xl">
              04. Payment Method
            </h2>
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setOrderPayMethod('ONLINE')}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  orderPayMethod === 'ONLINE'
                    ? 'border-ink bg-petal/45 ring-1 ring-ink'
                    : 'border-ink/15 bg-paper hover:border-ink/40'
                }`}
              >
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-berry" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-ink">Pay online now</p>
                  <p className="mt-0.5 text-xs text-muted">UPI, card or netbanking, with instant Razorpay confirmation for delivery or pickup.</p>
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
                    ? 'border-ink bg-petal/45 ring-1 ring-ink'
                    : 'border-ink/15 bg-paper hover:border-ink/40'
                }`}
              >
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-berry" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-ink">Pay at Pickup (Counter)</p>
                  <p className="mt-0.5 text-xs text-muted">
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
              className="rounded-xl border border-berry/30 bg-berry/8 px-4 py-3 text-sm font-medium text-berry"
            >
              {storeConfig.closedMessage}
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-berry/30 bg-berry/8 px-4 py-3 text-sm text-berry"
            >
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !storeConfig.isOpen}
            className="h-12 w-full rounded-full bg-ink text-sm font-semibold text-whip transition-colors hover:bg-berry active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? 'Verifying inventory & reserving order…'
              : !storeConfig.isOpen
                ? 'Kitchen Ordering Temporarily Paused'
                : orderPayMethod === 'PAY_AT_PICKUP' && fulfillmentType === 'PICKUP'
                  ? `Confirm order, pay ${formatINR(pricing.totalPaise, { showDecimals: true })} at counter`
                  : `Pay ${formatINR(pricing.totalPaise, { showDecimals: true })} via Razorpay`}
          </button>
        </form>

        {/* Right (Top on mobile): Order Summary */}
        <aside className="order-1 lg:order-2 lg:col-span-5">
          <div className="rounded-2xl border border-ink/10 bg-blush/65 p-4 sm:p-6 lg:sticky lg:top-24 lg:rounded-xl">
            <h2 className="font-bake text-lg font-semibold text-ink sm:text-xl">
              Order Summary
            </h2>

            <ul className="mt-3 divide-y divide-ink/10 sm:mt-4">
              {items.map((item) => (
                <li key={item.key} className="flex justify-between gap-3 py-2.5 text-sm sm:py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      {item.quantity} × {item.productName}
                    </p>
                    <p className="text-xs text-muted">
                      {item.variantLabel}, {item.isEggless ? 'eggless' : 'classic'}
                    </p>
                    {item.customMessage && (
                      <p className="mt-0.5 text-xs italic text-berry">
                        “{item.customMessage}”
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-semibold text-ink tabular-nums">
                    {formatINR(item.unitPricePaise * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-3 space-y-1.5 border-t border-ink/10 pt-3 text-sm text-muted sm:mt-4 sm:space-y-2 sm:pt-4">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="text-ink tabular-nums">
                  {formatINR(pricing.subtotalPaise, { showDecimals: true })}
                </dd>
              </div>
              {pricing.discountPaise > 0 && (
                <div className="flex justify-between text-berry">
                  <dt>Discount ({pricing.appliedPromo})</dt>
                  <dd className="tabular-nums">
                    -{formatINR(pricing.discountPaise, { showDecimals: true })}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>{fulfillmentType === 'PICKUP' ? 'Bakehouse Pickup' : 'Chilled Delivery'}</dt>
                <dd className="text-ink tabular-nums">
                  {pricing.deliveryFeePaise === 0
                    ? 'Complimentary'
                    : formatINR(pricing.deliveryFeePaise, { showDecimals: true })}
                </dd>
              </div>
              <div className="flex justify-between border-t border-ink/10 pt-2.5 text-base font-semibold text-ink sm:pt-3">
                <dt>Total Payable</dt>
                <dd className="tabular-nums">
                  {formatINR(pricing.totalPaise, { showDecimals: true })}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex items-start gap-2.5 border-t border-ink/10 pt-3.5 text-xs text-muted sm:mt-5 sm:pt-4">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-berry" aria-hidden="true" />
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/65 p-4"
        >
          <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl bg-paper shadow-2xl">
            <div className="flex items-center justify-between bg-ink px-6 py-5 text-whip">
              <div>
                <p className="text-xs text-whip/70">Razorpay checkout in test mode</p>
                <h2 id="razorpay-modal-title" className="mt-0.5 font-bake text-xl font-semibold">
                  {SHOP_INFO.name}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-whip/75">{paymentSession.orderNumber}</p>
                <p className="font-mono text-xs text-whip/60">{paymentSession.razorpayOrderId}</p>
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
                  className="mt-1 inline-flex items-center gap-1 text-xs text-whip/75 hover:text-whip cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            <div className="p-6">
              {paymentStageText ? (
                <div className="py-8 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-berry" aria-hidden="true" />
                  <p className="mt-3 font-bake text-xl text-ink">
                    Confirming your bake…
                  </p>
                  <p className="mt-1 text-xs text-muted">{paymentStageText}</p>
                </div>
              ) : (
                <>
                  <p className="text-xs font-semibold text-muted">Select Payment Method</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('upi')}
                      className={`flex flex-col items-center gap-1.5 border py-3 text-xs font-semibold cursor-pointer ${
                        paymentMethod === 'upi'
                          ? 'border-ink bg-petal/45 text-ink'
                          : 'border-ink/15 text-muted'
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
                          ? 'border-ink bg-petal/45 text-ink'
                          : 'border-ink/15 text-muted'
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
                          ? 'border-ink bg-petal/45 text-ink'
                          : 'border-ink/15 text-muted'
                      }`}
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>Netbanking</span>
                    </button>
                  </div>

                  {paymentMethod === 'upi' && (
                    <div className="mt-4">
                      <label htmlFor="rzp-upi-id" className="block text-xs font-semibold text-ink">
                        UPI ID / VPA
                      </label>
                      <input
                        id="rzp-upi-id"
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        className="mt-1.5 h-10 w-full border border-ink/20 px-3 text-sm text-ink focus:border-berry focus:outline-none"
                      />
                    </div>
                  )}

                  {paymentMethod === 'card' && (
                    <div className="mt-4 border border-ink/10 bg-whip p-3 text-xs text-muted">
                      <span className="block">Test Visa</span>
                      <span className="block tabular-nums">4111 •••• •••• 1111</span>
                      <span className="block tabular-nums">Exp 12/29</span>
                    </div>
                  )}

                  {paymentMethod === 'netbanking' && (
                    <div className="mt-4 border border-ink/10 bg-whip p-3 text-xs text-muted">
                      HDFC / ICICI / Axis Instant Netbanking Sandbox
                    </div>
                  )}

                  {paymentError && (
                    <p role="alert" className="mt-4 text-xs text-berry">
                      {paymentError}
                    </p>
                  )}

                  <div className="mt-6 space-y-2.5">
                    <button
                      type="button"
                      disabled={processingPayment}
                      onClick={() => handleSandboxPayment('paid')}
                      className="h-11 w-full rounded-full bg-ink text-sm font-semibold text-whip transition-colors hover:bg-berry cursor-pointer"
                    >
                      Complete payment of {formatINR(paymentSession.amountPaise, { showDecimals: true })}
                    </button>
                    <button
                      type="button"
                      disabled={processingPayment}
                      onClick={() => handleSandboxPayment('failed')}
                      className="h-9 w-full border border-ink/15 text-xs font-medium text-muted transition-colors hover:border-berry hover:text-berry cursor-pointer"
                    >
                      Simulate failed payment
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
