import { useCallback, useEffect, useState } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import { clockHour, displayName, type Lang, sizeLabel } from '../lib/display';
import { MAX } from '../lib/inputRules';
import { buildWhatsAppUrl, formatINR, SHOP_INFO } from '../lib/pricing';
import { formWords, say, shopInfo } from '../lib/telugu';
import type { FulfillmentStatus, OrderRecord } from '../lib/types';

interface OrderTrackingViewProps {
  initialOrderNumber?: string;
  initialTrackingToken?: string;
  onBackToMenu: () => void;
  lang: Lang;
  /** Set by the tests, to draw what the server would answer. */
  initialOrder?: OrderRecord;
  initialError?: string;
}

const STEPS: FulfillmentStatus[] = ['AWAITING_PAYMENT', 'CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

function stepText(status: FulfillmentStatus, order: OrderRecord, lang: Lang): { title: string; line: string } {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const pickup = order.fulfillmentType === 'PICKUP';
  const payLater = order.paymentMethod === 'PAY_AT_PICKUP';
  switch (status) {
    case 'AWAITING_PAYMENT':
      return { title: t('Waiting for payment', 'పేమెంట్ కోసం చూస్తున్నాం'), line: t('We start as soon as the payment arrives.', 'పేమెంట్ రాగానే పని మొదలుపెడతాం.') };
    case 'CONFIRMED':
      return {
        title: t('Order confirmed', 'ఆర్డర్ కన్ఫర్మ్ అయింది'),
        line: payLater
          ? t('Your order is with the kitchen. Pay when you collect.', 'ఆర్డర్ కిచెన్‌కి వెళ్లింది. తీసుకునేటప్పుడు డబ్బులు ఇవ్వండి.')
          : t('Paid, and with the kitchen.', 'పేమెంట్ అందింది, ఆర్డర్ కిచెన్‌కి వెళ్లింది.'),
      };
    case 'BAKING':
      return { title: t('In the oven', 'ఓవెన్‌లో ఉంది'), line: t('Your order is being baked and finished.', 'మీ ఆర్డర్ ఇప్పుడు తయారవుతోంది.') };
    case 'OUT_FOR_DELIVERY':
      return pickup
        ? { title: t('Ready at the counter', 'కౌంటర్‌లో రెడీగా ఉంది'), line: t('Come and collect it any time in your slot.', 'మీ టైమ్‌లో ఎప్పుడైనా వచ్చి తీసుకోండి.') }
        : { title: t('On its way to you', 'దారిలో ఉంది'), line: t('Keep a plate ready.', 'ప్లేట్ రెడీగా పెట్టుకోండి.') };
    case 'DELIVERED':
      return { title: pickup ? t('Collected', 'తీసుకున్నారు') : t('Delivered', 'డెలివరీ అయింది'), line: t('Enjoy every bite.', 'హాయిగా తినండి.') };
    default:
      return { title: t('Order cancelled', 'ఆర్డర్ క్యాన్సిల్ అయింది'), line: t('Call us if this looks wrong.', 'ఇది తప్పు అనిపిస్తే మాకు కాల్ చేయండి.') };
  }
}

export function OrderTrackingView({
  initialOrderNumber = '',
  initialTrackingToken = '',
  onBackToMenu,
  lang,
  initialOrder,
  initialError,
}: OrderTrackingViewProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const shop = shopInfo(lang);
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [contact, setContact] = useState('');
  const [needsContact, setNeedsContact] = useState(false);
  const [order, setOrder] = useState<OrderRecord | null>(initialOrder ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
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
      {...formWords(lang)}
    >
      <div className="field">
        <label htmlFor="track-number">{t('Order number', 'ఆర్డర్ నంబర్')}</label>
        <input
          id="track-number"
          className="nums"
          autoCapitalize="characters"
          autoComplete="off"
          required
          maxLength={MAX.orderNumber}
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
          <label htmlFor="track-contact">{t('Phone or email on the order', 'ఆర్డర్‌లో ఇచ్చిన ఫోన్ లేదా ఈమెయిల్')}</label>
          <input id="track-contact" required maxLength={MAX.email} value={contact} onChange={(event) => setContact(event.target.value)} />
        </div>
      )}
      <button type="submit" className="buy" disabled={loading}>
        {loading ? t('Looking', 'వెతుకుతున్నాం') : t('Find my order', 'నా ఆర్డర్ చూపించండి')}
      </button>
    </form>
  );

  if (!order) {
    return (
      <div className="page wrap track">
        <h1 className="page-title">{t('Where’s my cake?', 'నా కేక్ ఎక్కడ?')}</h1>
        <p className="lead">{t('Type your order number to see how it is coming along.', 'ఆర్డర్ నంబర్ ఇస్తే ఎంతవరకు వచ్చిందో చెప్తాం.')}</p>
        {error && (
          <p role="alert" className="alert">
            {say(error, lang)}
          </p>
        )}
        {lookup}
      </div>
    );
  }

  const cancelled = order.fulfillmentStatus === 'CANCELLED';
  const now = STEPS.indexOf(order.fulfillmentStatus);
  const current = stepText(order.fulfillmentStatus, order, lang);
  const paid = order.paymentStatus === 'PAID';
  const pickup = order.fulfillmentType === 'PICKUP';
  const when = new Date(order.deliverySlot);
  const whenValid = !Number.isNaN(when.getTime());
  const whenIstHour = whenValid
    ? Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(when)) % 24
    : 10;
  const whenText = whenValid
    ? t(
        when.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }),
        `${when.toLocaleDateString('te-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })}, ${clockHour(whenIstHour, lang)}`
      )
    : t('scheduled time', 'నిర్ణయించిన సమయం');

  return (
    <div className="page wrap track">
      <h1 className="page-title">{current.title}</h1>
      <p className="lead">{current.line}</p>
      <p className="nums">
        {t(
          `Order ${order.orderNumber}, ${pickup ? 'pickup' : 'delivery'} on ${whenText}`,
          `ఆర్డర్ ${order.orderNumber}, ${pickup ? 'పికప్' : 'డెలివరీ'}: ${whenText}`
        )}
      </p>

      {!cancelled && (
        <ol className="stages">
          {STEPS.filter((step) => step !== 'AWAITING_PAYMENT' || order.fulfillmentStatus === 'AWAITING_PAYMENT').map((step) => {
            const index = STEPS.indexOf(step);
            return (
              <li key={step} data-state={index < now ? 'done' : index === now ? 'now' : 'next'} aria-current={index === now ? 'step' : undefined}>
                <span aria-hidden="true">{index < now && <Check size={18} />}</span>
                {stepText(step, order, lang).title}
              </li>
            );
          })}
        </ol>
      )}

      <div className="track-more">
        <button type="button" className="soft" disabled={loading} onClick={() => void fetchOrder(order.orderNumber, activeToken, contact)}>
          {loading ? t('Checking', 'చూస్తున్నాం') : t('Check again', 'మళ్లీ చూడండి')}
        </button>
        <a
          className="soft"
          href={buildWhatsAppUrl(
            [
              t(`Hi ${shop.name}! Checking on my order ${order.orderNumber}.`, `హాయ్ ${shop.name}! నా ఆర్డర్ ${order.orderNumber} ఎంతవరకు వచ్చింది?`),
              `${t('Name', 'పేరు')}: ${order.customerName}`,
              `${t('Items', 'ఐటమ్స్')}: ${order.items.map((i) => `${i.quantity}× ${i.productNameSnapshot} (${i.variantLabelSnapshot})`).join(', ')}`,
              t(
                `Total: ${formatINR(order.totalPaise)} (${order.paymentMethod === 'PAY_AT_PICKUP' ? 'Pay at Pickup' : order.paymentStatus})`,
                `మొత్తం: ${formatINR(order.totalPaise)} (${paid ? 'పే చేశాను' : order.paymentMethod === 'PAY_AT_PICKUP' ? 'పికప్ అప్పుడు ఇస్తా' : 'ఇంకా పే చేయలేదు'})`
              ),
            ].join('\n')
          )}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={18} aria-hidden="true" />
          {t('Ask on WhatsApp', 'వాట్సాప్‌లో అడగండి')}
        </a>
        <button type="button" className="link" onClick={onBackToMenu}>
          {t('Order something else', 'ఇంకేమైనా ఆర్డర్ చేయండి')}
        </button>
      </div>
      {error && (
        <p role="alert" className="alert">
          {say(error, lang)}
        </p>
      )}

      <div className="receipt">
        <section>
          <h2>{t('What’s in it', 'ఇందులో ఏమున్నాయి')}</h2>
          <ul className="lines compact">
            {order.items.map((item) => (
              <li key={item.id}>
                <div>
                  <h3>
                    {item.quantity} × {displayName(item.productNameSnapshot, lang)}
                  </h3>
                  <p className="quiet">
                    {sizeLabel(item.variantLabelSnapshot, lang)}
                    {item.isEggless ? t(', eggless', ', ఎగ్‌లెస్') : ''}
                  </p>
                  {item.customMessage && <p className="line-words">{t('Written on top:', 'పైన రాసేది:')} “{item.customMessage}”</p>}
                </div>
                <strong className="nums">{formatINR(item.unitPricePaise * item.quantity)}</strong>
              </li>
            ))}
          </ul>
          <dl className="sums">
            <div>
              <dt>{t('Bakes', 'ఐటమ్స్')}</dt>
              <dd className="nums">{formatINR(order.subtotalPaise)}</dd>
            </div>
            {order.discountPaise > 0 && (
              <div>
                <dt>{order.promoCode}</dt>
                <dd className="nums">−{formatINR(order.discountPaise)}</dd>
              </div>
            )}
            <div>
              <dt>{pickup ? t('Pickup', 'పికప్') : t('Delivery', 'డెలివరీ')}</dt>
              <dd className="nums">{order.deliveryFeePaise === 0 ? t('Free', 'ఉచితం') : formatINR(order.deliveryFeePaise)}</dd>
            </div>
            <div className="sums-total">
              <dt>{paid ? t('Paid', 'పే చేసింది') : order.paymentMethod === 'PAY_AT_PICKUP' ? t('Pay at the counter', 'కౌంటర్‌లో ఇవ్వాల్సింది') : t('To pay', 'కట్టాల్సింది')}</dt>
              <dd className="nums">{formatINR(order.totalPaise)}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2>{pickup ? t('Collect it from', 'ఇక్కడ తీసుకోండి') : t('Going to', 'డెలివరీ ఎక్కడికి')}</h2>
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
              ? [
                  order.deliveryAddress.line1,
                  order.deliveryAddress.landmark,
                  // The checkout fills the town in by itself, so it is ours to translate.
                  `${order.deliveryAddress.city === SHOP_INFO.city ? shop.city : order.deliveryAddress.city} ${order.deliveryAddress.pinCode}`,
                ].filter(Boolean).join(', ')
              : `${shop.name}, ${shop.fullAddress}`}
          </p>
          <p className="quiet">
            {t('Questions? Call', 'ఏమైనా అడగాలా? కాల్ చేయండి:')} <a href={`tel:+91${SHOP_INFO.phoneRaw}`} className="nums">{SHOP_INFO.phone}</a>.
            {order.razorpayPaymentId && <> {t('Payment reference', 'పేమెంట్ రిఫరెన్స్')} {order.razorpayPaymentId}.</>} {t('FSSAI licence', 'ఎఫ్‌ఎస్‌ఎస్‌ఏఐ లైసెన్స్')} <span className="nums">{SHOP_INFO.fssai}</span>.
          </p>
        </section>
      </div>
      <details className="another">
        <summary>{t('Look up another order', 'ఇంకో ఆర్డర్ చూడండి')}</summary>
        {lookup}
      </details>
    </div>
  );
}
