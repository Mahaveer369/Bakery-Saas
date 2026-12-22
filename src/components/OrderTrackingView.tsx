import { useCallback, useEffect, useState } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import { displayName, sizeLabel } from '../lib/display';
import { buildWhatsAppUrl, formatINR, SHOP_INFO } from '../lib/pricing';
import type { FulfillmentStatus, OrderRecord } from '../lib/types';

interface OrderTrackingViewProps {
  initialOrderNumber?: string;
  initialTrackingToken?: string;
  onBackToMenu: () => void;
}

const STEPS: FulfillmentStatus[] = ['AWAITING_PAYMENT', 'CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

function stepText(status: FulfillmentStatus, order: OrderRecord): { title: string; line: string } {
  const pickup = order.fulfillmentType === 'PICKUP';
  const payLater = order.paymentMethod === 'PAY_AT_PICKUP';
  switch (status) {
    case 'AWAITING_PAYMENT':
      return { title: 'Waiting for payment', line: 'We start as soon as the payment arrives.' };
    case 'CONFIRMED':
      return { title: 'Order confirmed', line: payLater ? 'Your order is with the kitchen. Pay when you collect.' : 'Paid, and with the kitchen.' };
    case 'BAKING':
      return { title: 'In the oven', line: 'Your order is being baked and finished.' };
    case 'OUT_FOR_DELIVERY':
      return pickup
        ? { title: 'Ready at the counter', line: 'Come and collect it any time in your slot.' }
        : { title: 'On its way to you', line: 'Keep a plate ready.' };
    case 'DELIVERED':
      return { title: pickup ? 'Collected' : 'Delivered', line: 'Enjoy every bite.' };
    default:
      return { title: 'Order cancelled', line: 'Call us if this looks wrong.' };
  }
}

export function OrderTrackingView({ initialOrderNumber = '', initialTrackingToken = '', onBackToMenu }: OrderTrackingViewProps) {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [contact, setContact] = useState('');
  const [needsContact, setNeedsContact] = useState(false);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeToken, setActiveToken] = useState(initialTrackingToken);

  const fetchOrder = useCallback(async (orderNum: string, token?: string, contactValue?: string) => {
    const cleaned = orderNum.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (token) params.set('token', token);
      if (contactValue) params.set('contact', contactValue.trim());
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
        setError(data.error ?? 'We could not find that order.');
        return;
      }

      setNeedsContact(false);
      setOrder(data.order ?? null);
    } catch {
      setError('We could not reach the bakery. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialOrderNumber) {
      setOrderNumber(initialOrderNumber);
      setActiveToken(initialTrackingToken);
      void fetchOrder(initialOrderNumber, initialTrackingToken);
    }
  }, [initialOrderNumber, initialTrackingToken, fetchOrder]);

  const lookup = (
    <form
      className="lookup"
      onSubmit={(event) => {
        event.preventDefault();
        void fetchOrder(orderNumber, activeToken, contact);
      }}
    >
      <div className="field">
        <label htmlFor="track-number">Order number</label>
        <input
          id="track-number"
          className="nums"
          autoCapitalize="characters"
          autoComplete="off"
          required
          placeholder="BAK-"
          value={orderNumber}
          onChange={(event) => {
            setOrderNumber(event.target.value);
            setActiveToken('');
          }}
        />
      </div>
      {needsContact && (
        <div className="field">
          <label htmlFor="track-contact">Phone or email on the order</label>
          <input id="track-contact" required value={contact} onChange={(event) => setContact(event.target.value)} />
        </div>
      )}
      <button type="submit" className="buy" disabled={loading}>
        {loading ? 'Looking' : 'Find my order'}
      </button>
    </form>
  );

  if (!order) {
    return (
      <div className="page wrap track">
        <h1 className="page-title">Where’s my cake?</h1>
        <p className="lead">Type your order number to see how it is coming along.</p>
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        {lookup}
      </div>
    );
  }

  const cancelled = order.fulfillmentStatus === 'CANCELLED';
  const now = STEPS.indexOf(order.fulfillmentStatus);
  const current = stepText(order.fulfillmentStatus, order);
  const paid = order.paymentStatus === 'PAID';

  return (
    <div className="page wrap track">
      <h1 className="page-title">{current.title}</h1>
      <p className="lead">{current.line}</p>
      <p className="nums">
        Order {order.orderNumber}, {order.fulfillmentType === 'PICKUP' ? 'pickup' : 'delivery'} on{' '}
        {new Date(order.deliverySlot).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}
      </p>

      {!cancelled && (
        <ol className="stages">
          {STEPS.filter((step) => step !== 'AWAITING_PAYMENT' || order.fulfillmentStatus === 'AWAITING_PAYMENT').map((step) => {
            const index = STEPS.indexOf(step);
            return (
              <li key={step} data-state={index < now ? 'done' : index === now ? 'now' : 'next'} aria-current={index === now ? 'step' : undefined}>
                <span aria-hidden="true">{index < now && <Check size={18} />}</span>
                {stepText(step, order).title}
              </li>
            );
          })}
        </ol>
      )}

      <div className="track-more">
        <button type="button" className="soft" disabled={loading} onClick={() => void fetchOrder(order.orderNumber, activeToken, contact)}>
          {loading ? 'Checking' : 'Check again'}
        </button>
        <a
          className="soft"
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
        >
          <MessageCircle size={18} aria-hidden="true" />
          Ask on WhatsApp
        </a>
        <button type="button" className="link" onClick={onBackToMenu}>
          Order something else
        </button>
      </div>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      <div className="receipt">
        <section>
          <h2>What’s in it</h2>
          <ul className="lines compact">
            {order.items.map((item) => (
              <li key={item.id}>
                <div>
                  <h3>
                    {item.quantity} × {displayName(item.productNameSnapshot)}
                  </h3>
                  <p className="quiet">
                    {sizeLabel(item.variantLabelSnapshot)}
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
              <dd className="nums">{formatINR(order.subtotalPaise)}</dd>
            </div>
            {order.discountPaise > 0 && (
              <div>
                <dt>{order.promoCode}</dt>
                <dd className="nums">−{formatINR(order.discountPaise)}</dd>
              </div>
            )}
            <div>
              <dt>{order.fulfillmentType === 'PICKUP' ? 'Pickup' : 'Delivery'}</dt>
              <dd className="nums">{order.deliveryFeePaise === 0 ? 'Free' : formatINR(order.deliveryFeePaise)}</dd>
            </div>
            <div className="sums-total">
              <dt>{paid ? 'Paid' : order.paymentMethod === 'PAY_AT_PICKUP' ? 'Pay at the counter' : 'To pay'}</dt>
              <dd className="nums">{formatINR(order.totalPaise)}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2>{order.fulfillmentType === 'PICKUP' ? 'Collect it from' : 'Going to'}</h2>
          <p>
            {order.customerName}
            <br />
            <span className="nums">{order.customerPhone}</span>
            {order.customerEmail && (
              <>
                <br />
                {order.customerEmail}
              </>
            )}
          </p>
          <p>
            {order.deliveryAddress
              ? [order.deliveryAddress.line1, order.deliveryAddress.landmark, `${order.deliveryAddress.city} ${order.deliveryAddress.pinCode}`].filter(Boolean).join(', ')
              : `${SHOP_INFO.name}, ${SHOP_INFO.fullAddress}`}
          </p>
          <p className="quiet">
            Questions? Call <a href={`tel:+91${SHOP_INFO.phoneRaw}`} className="nums">{SHOP_INFO.phone}</a>.
            {order.razorpayPaymentId && <> Payment reference {order.razorpayPaymentId}.</>} FSSAI licence <span className="nums">{SHOP_INFO.fssai}</span>.
          </p>
        </section>
      </div>
      <details className="another">
        <summary>Look up another order</summary>
        {lookup}
      </details>
    </div>
  );
}
