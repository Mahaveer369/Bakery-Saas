import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { displayName, sizeLabel } from '../lib/display';
import { festiveSlot } from '../lib/occasions';
import {
  calculateOrderPricing,
  DEFAULT_STORE_CONFIG,
  formatINR,
  getAvailableDeliverySlots,
  isDeliverySlotValid,
  SHOP_INFO,
  validatePinCode,
} from '../lib/pricing';
import { loadRazorpay, type RazorpayResult } from '../lib/razorpayCheckout';
import { saveRecentOrder } from '../lib/recentOrders';
import type { PaymentMethod, RecentOrderSummary, StoreConfig } from '../lib/types';
import { useCartStore } from '../store/useCartStore';
import { useSheet } from './openSheet';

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

const NOT_PAID = 'The payment was not finished. Your bag is still here, so you can try again.';

const postJson = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function CheckoutView({
  onBackToMenu,
  onOrderConfirmed,
  storeConfig = DEFAULT_STORE_CONFIG,
  onRecentOrdersUpdated,
}: CheckoutViewProps) {
  const { items, fulfillmentType, promoCode, pinCode, setFulfillmentType, setPinCode, clearCart } = useCartStore();
  const pickup = fulfillmentType === 'PICKUP';

  const maxLeadTimeHours = useMemo(() => items.reduce((max, item) => Math.max(max, item.leadTimeHours), 2), [items]);
  // Every slot the server accepts, which is up to 14 days ahead.
  const slots = useMemo(() => {
    const now = new Date();
    return getAvailableDeliverySlots(maxLeadTimeHours, now, 15).filter((slot) => isDeliverySlotValid(slot.iso, maxLeadTimeHours, now));
  }, [maxLeadTimeHours]);
  const days = useMemo(() => [...new Set(slots.map((s) => s.dayLabel))], [slots]);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  // A cake that says "Merry Christmas" starts on Christmas, not on the first free day.
  const [selectedSlot, setSelectedSlot] = useState(() => festiveSlot(items.map((item) => item.customMessage), maxLeadTimeHours, new Date()) ?? slots[0]?.iso ?? '');

  const [payAtPickup, setPayAtPickup] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [testPayment, setTestPayment] = useState<CreatedOrderSession | null>(null);
  // Folded on phones, so the form comes first; open beside the form on wide screens.
  const [summaryOpen, setSummaryOpen] = useState(() => window.matchMedia('(min-width: 64rem)').matches);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    if (slots.length > 0 && !slots.some((s) => s.iso === selectedSlot)) setSelectedSlot(slots[0].iso);
  }, [slots, selectedSlot]);

  const selectedDay = slots.find((s) => s.iso === selectedSlot)?.dayLabel ?? days[0];
  // On phones the days scroll sideways; open the row on the chosen one.
  const dayRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const day = dayRow.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (dayRow.current && day) dayRow.current.scrollLeft = day.offsetLeft - (dayRow.current.clientWidth - day.offsetWidth) / 2;
  }, []);
  const pricing = calculateOrderPricing({ items, fulfillmentType, promoCode, storeConfig });
  const total = formatINR(pricing.totalPaise);
  const payMethod: PaymentMethod = pickup && payAtPickup ? 'PAY_AT_PICKUP' : 'ONLINE';
  const pinStatus = pinCode.length === 6 ? validatePinCode(pinCode) : null;

  const finish = (session: CreatedOrderSession, usedMethod: PaymentMethod) => {
    const updated = saveRecentOrder({
      orderNumber: session.orderNumber,
      trackingToken: session.trackingToken,
      customerName: customerName.trim() || 'Guest',
      paymentMethod: usedMethod,
      createdAt: new Date().toISOString(),
      totalPaise: session.amountPaise,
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
    clearCart();
    onOrderConfirmed(session.orderNumber, session.trackingToken);
  };

  if (items.length === 0 && !testPayment) {
    return (
      <div className="page wrap state">
        <h1 className="page-title">Your bag is empty</h1>
        <p className="lead">Pick a cake, a puff or a packet of biscuits first.</p>
        <button type="button" className="buy" onClick={onBackToMenu}>
          See the menu
        </button>
      </div>
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!storeConfig.isOpen) {
      setFormError(storeConfig.closedMessage);
      return;
    }
    if (!pickup) {
      const check = validatePinCode(pinCode);
      if (!check.serviceable) {
        setFormError(check.message);
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = await postJson('/api/checkout/create-order', {
        customerName,
        customerEmail,
        customerPhone,
        fulfillmentType,
        paymentMethod: payMethod,
        deliveryAddress: pickup ? null : { line1: addressLine1, landmark, city: SHOP_INFO.city, pinCode },
        deliverySlot: selectedSlot,
        promoCode,
        // Only the size, quantity and wishes are sent; the server works out every price itself.
        items: items.map((item) => ({
          variantId: item.variantId,
          quantity: item.quantity,
          isEggless: item.isEggless,
          customMessage: item.customMessage,
        })),
      });

      const session = (await response.json()) as CreatedOrderSession & { error?: string };
      if (!response.ok) {
        setFormError(session.error ?? 'We could not place the order. Please check your details.');
        return;
      }
      if (session.mode === 'pay_at_pickup' || session.paymentMethod === 'PAY_AT_PICKUP') {
        finish(session, 'PAY_AT_PICKUP');
        return;
      }
      if (session.mode === 'sandbox') {
        setTestPayment(session);
        return;
      }

      const Razorpay = await loadRazorpay().catch(() => null);
      if (!Razorpay || !session.keyId || !session.razorpayOrderId) {
        setFormError('The payment page did not open. You have not been charged. Please check your connection and try again.');
        return;
      }
      new Razorpay({
        key: session.keyId,
        amount: session.amountPaise,
        currency: session.currency,
        name: SHOP_INFO.name,
        description: `Order ${session.orderNumber}`,
        order_id: session.razorpayOrderId,
        prefill: { name: customerName, email: customerEmail, contact: customerPhone },
        theme: { color: '#D44A74' },
        // One attempt per order. The server does not confirm a payment that follows a failed one on the
        // same order, so trying again must start a new order from this page.
        retry: { enabled: false },
        modal: { ondismiss: () => setFormError(NOT_PAID) },
        handler: (result: RazorpayResult) => {
          // The money has moved: show the order whatever happens to this quick check. Razorpay also tells the server itself.
          void postJson('/api/checkout/verify', result)
            .catch(() => undefined)
            .then(() => finish(session, 'ONLINE'));
        },
      }).open();
    } catch {
      setFormError('We could not reach the bakery. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const buttonText = !storeConfig.isOpen
    ? 'Ordering is paused'
    : submitting
      ? 'Placing your order'
      : payMethod === 'PAY_AT_PICKUP'
        ? `Place order, pay ${total} at pickup`
        : `Pay ${total}`;

  const summary = (
    <>
      <ul className="lines compact">
        {items.map((item) => (
          <li key={item.key}>
            <div>
              <h3>
                {item.quantity} × {displayName(item.productName)}
              </h3>
              <p className="quiet">
                {sizeLabel(item.variantLabel)}
                {item.isEggless ? ', eggless' : ''}
              </p>
              {item.customMessage && <p className="line-words">Written on top: “{item.customMessage}”</p>}
            </div>
            <strong className="nums">{formatINR(item.unitPricePaise * item.quantity)}</strong>
          </li>
        ))}
      </ul>
      <dl className="sums">
        <div>
          <dt>Bakes</dt>
          <dd className="nums">{formatINR(pricing.subtotalPaise)}</dd>
        </div>
        {pricing.discountPaise > 0 && (
          <div>
            <dt>{pricing.appliedPromo}</dt>
            <dd className="nums">−{formatINR(pricing.discountPaise)}</dd>
          </div>
        )}
        <div>
          <dt>{pickup ? 'Pickup' : 'Delivery'}</dt>
          <dd className="nums">{pricing.deliveryFeePaise === 0 ? 'Free' : formatINR(pricing.deliveryFeePaise)}</dd>
        </div>
        <div className="sums-total">
          <dt>To pay</dt>
          <dd className="nums">{total}</dd>
        </div>
      </dl>
    </>
  );

  return (
    <div className="page wrap checkout">
      <button type="button" className="link" onClick={onBackToMenu}>
        <ArrowLeft size={18} aria-hidden="true" />
        Back to the menu
      </button>
      <h1 className="page-title">Nearly yours</h1>

      <form onSubmit={handleSubmit}>
        <section aria-labelledby="co-how">
          <h2 id="co-how">Delivery or pickup?</h2>
          <div className="choice" role="group" aria-labelledby="co-how">
            <button type="button" aria-pressed={!pickup} onClick={() => setFulfillmentType('DELIVERY')}>
              Bring it to me
            </button>
            <button type="button" aria-pressed={pickup} onClick={() => setFulfillmentType('PICKUP')}>
              I’ll pick it up
            </button>
          </div>
          {pickup ? (
            <p>
              Collect it from {SHOP_INFO.name}, {SHOP_INFO.fullAddress}. Pickup is free.
            </p>
          ) : (
            <div className="fields">
              <div className="field wide">
                <label htmlFor="checkout-address">Door number, street and colony</label>
                <input
                  id="checkout-address"
                  autoComplete="street-address"
                  required
                  value={addressLine1}
                  onChange={(event) => setAddressLine1(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="checkout-pin">PIN code</label>
                <input
                  id="checkout-pin"
                  className="nums"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  required
                  maxLength={6}
                  placeholder={SHOP_INFO.pinCode}
                  aria-describedby="checkout-pin-note"
                  value={pinCode}
                  onChange={(event) => setPinCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </div>
              <div className="field">
                <label htmlFor="checkout-landmark">Landmark, if it helps</label>
                <input id="checkout-landmark" value={landmark} onChange={(event) => setLandmark(event.target.value)} />
              </div>
              <p id="checkout-pin-note" role="status" className={pinStatus && !pinStatus.serviceable ? 'note-bad wide' : 'wide quiet'}>
                {pinStatus ? (pinStatus.serviceable ? `Yes, we deliver to ${pinStatus.area}.` : pinStatus.message) : ''}
              </p>
            </div>
          )}
        </section>

        <section aria-labelledby="co-when">
          <h2 id="co-when">When do you want it?</h2>
          <div className="chips days" role="group" aria-label="Day" ref={dayRow}>
            {days.map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={day === selectedDay}
                onClick={() => setSelectedSlot(slots.find((s) => s.dayLabel === day)?.iso ?? selectedSlot)}
              >
                {day}
              </button>
            ))}
          </div>
          <div className="chips times" role="group" aria-label="Time">
            {slots
              .filter((s) => s.dayLabel === selectedDay)
              .map((slot) => (
                <button key={slot.iso} type="button" className="nums" aria-pressed={slot.iso === selectedSlot} onClick={() => setSelectedSlot(slot.iso)}>
                  {slot.windowLabel.replace(/:00/g, '').replace(' – ', ' to ')}
                </button>
              ))}
          </div>
        </section>

        <section aria-labelledby="co-who">
          <h2 id="co-who">Who is it from?</h2>
          <div className="fields">
            <div className="field wide">
              <label htmlFor="checkout-name">Your name</label>
              <input id="checkout-name" autoComplete="name" required value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="checkout-phone">Mobile number</label>
              <input
                id="checkout-phone"
                className="nums"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                value={customerPhone}
                onChange={(event) => setCustomerPhone(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="checkout-email">Email</label>
              <input
                id="checkout-email"
                type="email"
                autoComplete="email"
                required
                value={customerEmail}
                onChange={(event) => setCustomerEmail(event.target.value)}
              />
            </div>
            <p className="quiet wide">No account needed. You can look up the order later with either of these.</p>
          </div>
        </section>

        <section aria-labelledby="co-pay">
          <h2 id="co-pay">How will you pay?</h2>
          <div className="pays" role="group" aria-labelledby="co-pay">
            <button type="button" aria-pressed={payMethod === 'ONLINE'} onClick={() => setPayAtPickup(false)}>
              <strong>Pay online now</strong>
              <span>UPI, card or netbanking through Razorpay</span>
            </button>
            <button
              type="button"
              aria-pressed={payMethod === 'PAY_AT_PICKUP'}
              onClick={() => {
                setFulfillmentType('PICKUP');
                setPayAtPickup(true);
              }}
            >
              <strong>Pay at pickup</strong>
              <span>{pickup ? 'Cash or UPI at the counter' : 'Changes this order to pickup'}</span>
            </button>
          </div>
        </section>

        <div className="checkout-go">
          {(formError || !storeConfig.isOpen) && (
            <p role="alert" className="alert">
              {formError ?? storeConfig.closedMessage}
            </p>
          )}
          <button type="submit" className="buy" disabled={submitting || !storeConfig.isOpen}>
            {buttonText}
          </button>
        </div>
      </form>

      <aside aria-label="Your order">
        <details open={summaryOpen} onToggle={(event) => setSummaryOpen(event.currentTarget.open)}>
          <summary>
            <h2>Your order</h2>
            <span className="nums">
              {itemCount} {itemCount === 1 ? 'item' : 'items'}, {total}
            </span>
          </summary>
          {summary}
        </details>
      </aside>

      <TestPayment
        session={testPayment}
        onClose={() => {
          setTestPayment(null);
          setFormError(NOT_PAID);
        }}
        onPaid={(session) => finish(session, 'ONLINE')}
      />
    </div>
  );
}

/** Stands in for Razorpay while no live keys are set. A live order never reaches this. */
function TestPayment({
  session,
  onClose,
  onPaid,
}: {
  session: CreatedOrderSession | null;
  onClose: () => void;
  onPaid: (session: CreatedOrderSession) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sheet = useSheet(session !== null, () => !busy && onClose());

  const settle = async (outcome: 'paid' | 'failed') => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const resp = await postJson('/api/checkout/sandbox-complete', { razorpayOrderId: session.razorpayOrderId, outcome });
      const data = (await resp.json()) as Partial<RazorpayResult> & { error?: string };
      if (!resp.ok) {
        setError(data.error ?? 'The payment did not go through. Please try again.');
        return;
      }
      if (outcome === 'failed') {
        onClose();
        return;
      }
      await postJson('/api/checkout/verify', {
        razorpay_order_id: data.razorpay_order_id,
        razorpay_payment_id: data.razorpay_payment_id,
        razorpay_signature: data.razorpay_signature,
      });
      onPaid(session);
    } catch {
      setError('We could not reach the payment service. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog {...sheet} className="sheet small" aria-labelledby="test-pay-title">
      <button type="button" className="sheet-close" aria-label="Close" disabled={busy} onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <h2 id="test-pay-title" className="sheet-title">
        Test payment
      </h2>
      <div className="sheet-scroll">
        <p>
          Order <span className="nums">{session?.orderNumber}</span>. No live payment keys are set, so no money moves.
        </p>
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
      </div>
      <div className="sheet-foot stack">
        <button type="button" className="buy" disabled={busy} onClick={() => void settle('paid')}>
          {busy ? 'Confirming' : `Pay ${formatINR(session?.amountPaise ?? 0)}`}
        </button>
        <button type="button" className="soft" disabled={busy} onClick={() => void settle('failed')}>
          Try a declined payment
        </button>
      </div>
    </dialog>
  );
}
