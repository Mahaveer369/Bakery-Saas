import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, Phone, ArrowLeft, X } from 'lucide-react';
import { clockHour, displayName, type Lang, sizeLabel } from '../lib/display';
import { MAX } from '../lib/inputRules';
import { festiveSlot } from '../lib/occasions';
import {
  buildWhatsAppUrl,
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
import { AREAS, formWords, PAUSED, say, shopInfo } from '../lib/telugu';
import type { DeliverySlotOption, PaymentMethod, RecentOrderSummary, StoreConfig } from '../lib/types';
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
  lang: Lang;
  /** Set by the tests, to draw the form with an error on it. */
  initialError?: string;
}

// Errors are kept in English, as the server sends them, and put into the customer's language while drawing.
const NOT_PAID = 'The payment was not finished. Your bag is still here, so you can try again.';

const postJson = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function CheckoutView({
  onBackToMenu,
  onOrderConfirmed,
  storeConfig = DEFAULT_STORE_CONFIG,
  onRecentOrdersUpdated,
  lang,
  initialError,
}: CheckoutViewProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const shop = shopInfo(lang);
  const { items, fulfillmentType, promoCode, pinCode, setFulfillmentType, setPinCode, clearCart } = useCartStore();
  const pickup = fulfillmentType === 'PICKUP';

  const maxLeadTimeHours = useMemo(() => items.reduce((max, item) => Math.max(max, item.leadTimeHours), 2), [items]);
  // Every slot the server accepts, which is up to 14 days ahead. Pickup adds the late 8:30–9:45 PM window.
  const slots = useMemo(() => {
    const now = new Date();
    return getAvailableDeliverySlots(maxLeadTimeHours, now, 15, { includeLatePickup: pickup }).filter((slot) =>
      isDeliverySlotValid(slot.iso, maxLeadTimeHours, now)
    );
  }, [maxLeadTimeHours, pickup]);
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
  const submittingRef = useRef(false);
  const [formError, setFormError] = useState<string | null>(initialError ?? null);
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
  const pricing = calculateOrderPricing({
    items: items.map((i) => ({
      unitPricePaise: i.unitPricePaise,
      quantity: i.quantity,
      taxRateBps: i.taxRateBps,
      productId: i.productId,
      category: i.category,
      variantLabel: i.variantLabel,
    })),
    fulfillmentType,
    promoCode,
    storeConfig,
  });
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
        <h1 className="page-title">{t('Your bag is empty', 'మీ బ్యాగ్ ఖాళీగా ఉంది')}</h1>
        <p className="lead">{t('Pick a cake, a puff or a packet of biscuits first.', 'ముందు ఒక కేక్, పఫ్ లేదా బిస్కెట్ ప్యాకెట్ ఎంచుకోండి.')}</p>
        <button type="button" className="buy" onClick={onBackToMenu}>
          {t('See the menu', 'మెనూ చూడండి')}
        </button>
      </div>
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;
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
    const cleanPhone = customerPhone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (payMethod !== 'PAY_AT_PICKUP' && !customerEmail.trim()) {
      setFormError('Please enter a valid email address.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const response = await postJson('/api/checkout/create-order', {
        customerName,
        customerEmail: payMethod === 'PAY_AT_PICKUP' ? customerEmail.trim() : customerEmail,
        customerPhone,
        fulfillmentType,
        paymentMethod: payMethod,
        deliveryAddress: pickup ? null : { line1: addressLine1, landmark, city: SHOP_INFO.city, pinCode },
        deliverySlot: selectedSlot,
        promoCode,
        // Only the IDs, quantity and wishes are sent; the server works out every price itself.
        items: items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
          isEggless: item.isEggless,
          customMessage: item.customMessage,
        })),
      });

      const session = (await response.json().catch(() => null)) as
        | (CreatedOrderSession & { error?: string; code?: string })
        | null;
      if (!response.ok || !session) {
        if (response.status === 503 || session?.code === 'STORE_PAUSED') {
          setFormError(session?.error ?? storeConfig.closedMessage);
        } else if (response.status === 429) {
          setFormError(session?.error ?? 'Too many order attempts. Please wait a few minutes and try again.');
        } else if (response.status === 409) {
          setFormError(session?.error ?? 'Stock or prices just changed. Please review your bag and try again.');
        } else {
          setFormError(session?.error ?? 'We could not place the order. Please check your details.');
        }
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
        name: shop.name,
        description: t(`Order ${session.orderNumber}`, session.orderNumber),
        ...(lang === 'te' && { config: { display: { language: 'tel' } } }),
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
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const buttonText = !storeConfig.isOpen
    ? t('Ordering is paused', 'ఆర్డర్లు ఆపాం')
    : submitting
      ? t('Placing your order', 'ఆర్డర్ పెడుతున్నాం')
      : payMethod === 'PAY_AT_PICKUP'
        ? t(`Place order, pay ${total} at pickup`, `ఆర్డర్ పెట్టండి, పికప్ అప్పుడు ${total}`)
        : t(`Pay ${total}`, `${total} పే చేయండి`);

  /** A day on its button. The English label stays the key, so both languages group the slots the same way. */
  const dayText = (day: string) => {
    const slot = slots.find((s) => s.dayLabel === day);
    if (lang === 'en' || !slot) return day;
    if (day === 'Today') return 'ఈరోజు';
    if (day === 'Tomorrow') return 'రేపు';
    return new Date(slot.iso).toLocaleDateString('te-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
  };
  /** "10 AM to 12 PM", or "ఉదయం 10 నుంచి 12". */
  const hoursText = ({ iso, windowLabel }: DeliverySlotOption) => {
    const startPart = windowLabel.split(' – ')[0];
    const endPart = windowLabel.split(' – ')[1] ?? '';
    const istHour = Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date(iso))) % 24;
    return t(
      windowLabel.replace(/:00/g, '').replace(' – ', ' to '),
      `${clockHour(istHour, lang)}${startPart.includes(':30') ? ':30' : ''} నుంచి ${endPart.replace(' PM', '').replace(' AM', '')}`
    );
  };

  const summary = (
    <>
      <ul className="lines compact">
        {items.map((item) => (
          <li key={item.key}>
            <div>
              <h3>
                {item.quantity} × {displayName(item.productName, lang)}
              </h3>
              <p className="quiet">
                {sizeLabel(item.variantLabel, lang)}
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
          <dd className="nums">{formatINR(pricing.subtotalPaise)}</dd>
        </div>
        {pricing.discountPaise > 0 && (
          <div>
            <dt>{pricing.appliedPromo}</dt>
            <dd className="nums">−{formatINR(pricing.discountPaise)}</dd>
          </div>
        )}
        <div>
          <dt>{pickup ? t('Pickup', 'పికప్') : t('Delivery', 'డెలివరీ')}</dt>
          <dd className="nums">{pricing.deliveryFeePaise === 0 ? t('Free', 'ఉచితం') : formatINR(pricing.deliveryFeePaise)}</dd>
        </div>
        <div className="sums-total">
          <dt>{t('To pay', 'మొత్తం')}</dt>
          <dd className="nums">{total}</dd>
        </div>
      </dl>
    </>
  );

  return (
    <div className="page wrap checkout">
      <button type="button" className="link" onClick={onBackToMenu}>
        <ArrowLeft size={18} aria-hidden="true" />
        {t('Back to the menu', 'మెనూకి వెళ్లండి')}
      </button>
      <h1 className="page-title">{t('Nearly yours', 'ఇంకొక్క అడుగే')}</h1>

      <form onSubmit={handleSubmit} {...formWords(lang)}>
        <section aria-labelledby="co-how">
          <h2 id="co-how">{t('Delivery or pickup?', 'డెలివరీనా, పికప్పా?')}</h2>
          <div className="choice" role="group" aria-labelledby="co-how">
            <button type="button" aria-pressed={!pickup} onClick={() => setFulfillmentType('DELIVERY')}>
              {t('Bring it to me', 'ఇంటికి పంపండి')}
            </button>
            <button type="button" aria-pressed={pickup} onClick={() => setFulfillmentType('PICKUP')}>
              {t('I’ll pick it up', 'నేనే వచ్చి తీసుకుంటా')}
            </button>
          </div>
          {pickup ? (
            <div className="space-y-2">
              <p>
                {t(
                  `Collect it from ${shop.name}, ${shop.fullAddress}. Pickup is free.`,
                  `${shop.name}, ${shop.fullAddress}. ఇక్కడికి వచ్చి తీసుకోండి, పికప్ ఉచితం.`
                )}
              </p>
              <p className="quiet flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>{t('Need delivery instead?', 'డెలివరీ కావాలా?')}</span>
                <a
                  className="link inline-flex items-center gap-1"
                  href={buildWhatsAppUrl(
                    `Hi ${SHOP_INFO.name}! I would like local delivery for: ${items
                      .map((i) => `${i.quantity}x ${i.productName} (${i.variantLabel})`)
                      .join(', ')}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  <span>{t('WhatsApp for delivery', 'వాట్సాప్ చేయండి')}</span>
                </a>
                <a className="link inline-flex items-center gap-1 nums" href={`tel:+91${SHOP_INFO.phoneRaw}`}>
                  <Phone size={15} aria-hidden="true" />
                  <span>{SHOP_INFO.phone}</span>
                </a>
              </p>
            </div>
          ) : (
            <div className="fields">
              <div className="field wide">
                <label htmlFor="checkout-address">{t('Door number, street and colony', 'డోర్ నంబర్, వీధి, కాలనీ')}</label>
                <input
                  id="checkout-address"
                  autoComplete="street-address"
                  required
                  maxLength={MAX.address}
                  value={addressLine1}
                  onChange={(event) => setAddressLine1(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="checkout-pin">{t('PIN code', 'పిన్ కోడ్')}</label>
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
                <label htmlFor="checkout-landmark">{t('Landmark, if it helps', 'ల్యాండ్‌మార్క్, ఉంటే')}</label>
                <input id="checkout-landmark" maxLength={MAX.landmark} value={landmark} onChange={(event) => setLandmark(event.target.value)} />
              </div>
              <p id="checkout-pin-note" role="status" className={pinStatus && !pinStatus.serviceable ? 'note-bad wide' : 'wide quiet'}>
                {pinStatus ? (pinStatus.serviceable ? t(`Yes, we deliver to ${pinStatus.area}.`, `ఈ ఏరియాకి డెలివరీ ఉంది: ${AREAS[pinCode]}.`) : say(pinStatus.message, lang)) : ''}
              </p>
            </div>
          )}
        </section>

        <section aria-labelledby="co-when">
          <h2 id="co-when">{t('When do you want it?', 'ఎప్పుడు కావాలి?')}</h2>
          <div className="chips days" role="group" aria-label={t('Day', 'రోజు')} ref={dayRow}>
            {days.map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={day === selectedDay}
                onClick={() => setSelectedSlot(slots.find((s) => s.dayLabel === day)?.iso ?? selectedSlot)}
              >
                {dayText(day)}
              </button>
            ))}
          </div>
          <div className="chips times" role="group" aria-label={t('Time', 'టైమ్')}>
            {slots
              .filter((s) => s.dayLabel === selectedDay)
              .map((slot) => (
                <button key={slot.iso} type="button" className="nums" aria-pressed={slot.iso === selectedSlot} onClick={() => setSelectedSlot(slot.iso)}>
                  {hoursText(slot)}
                </button>
              ))}
          </div>
        </section>

        <section aria-labelledby="co-who">
          <h2 id="co-who">{t('Who is it from?', 'ఆర్డర్ ఎవరి పేరు మీద?')}</h2>
          <div className="fields">
            <div className="field wide">
              <label htmlFor="checkout-name">{t('Your name', 'మీ పేరు')}</label>
              <input id="checkout-name" autoComplete="name" required maxLength={MAX.name} value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="checkout-phone">{t('Mobile number', 'మొబైల్ నంబర్')}</label>
              <input
                id="checkout-phone"
                className="nums"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                maxLength={MAX.phone}
                value={customerPhone}
                onChange={(event) => setCustomerPhone(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="checkout-email">
                {payMethod === 'PAY_AT_PICKUP'
                  ? t('Email (optional)', 'ఈమెయిల్ (ఐచ్ఛికం)')
                  : t('Email', 'ఈమెయిల్')}
              </label>
              <input
                id="checkout-email"
                type="email"
                autoComplete="email"
                required={payMethod !== 'PAY_AT_PICKUP'}
                maxLength={MAX.email}
                value={customerEmail}
                onChange={(event) => setCustomerEmail(event.target.value)}
              />
            </div>
            <p className="quiet wide">
              {payMethod === 'PAY_AT_PICKUP'
                ? t(
                    'No account needed. Pay cash or UPI when you pick up your order at the shop counter.',
                    'అకౌంట్ అక్కర్లేదు. షాప్ కౌంటర్‌లో తీసుకునేటప్పుడు క్యాష్ లేదా యూపీఐ ఇవ్వండి.'
                  )
                : t(
                    'No account needed. You can look up the order later with either of these.',
                    'అకౌంట్ అక్కర్లేదు. తర్వాత ఈ నంబర్‌తో గానీ ఈమెయిల్‌తో గానీ ఆర్డర్ చూసుకోవచ్చు.'
                  )}
            </p>
          </div>
        </section>

        <section aria-labelledby="co-pay">
          <h2 id="co-pay">{t('How will you pay?', 'ఎలా పే చేస్తారు?')}</h2>
          <div className="pays" role="group" aria-labelledby="co-pay">
            <button type="button" aria-pressed={payMethod === 'ONLINE'} onClick={() => setPayAtPickup(false)}>
              <strong>{t('Pay online now', 'ఇప్పుడే ఆన్‌లైన్‌లో')}</strong>
              <span>{t('UPI, card or netbanking through Razorpay', 'యూపీఐ, కార్డ్, నెట్ బ్యాంకింగ్, రేజర్‌పే ద్వారా')}</span>
            </button>
            <button
              type="button"
              aria-pressed={payMethod === 'PAY_AT_PICKUP'}
              onClick={() => {
                setFulfillmentType('PICKUP');
                setPayAtPickup(true);
              }}
            >
              <strong>{t('Pay at pickup', 'పికప్ అప్పుడు ఇస్తా')}</strong>
              <span>{pickup ? t('Cash or UPI at the counter', 'కౌంటర్‌లో క్యాష్ లేదా యూపీఐ') : t('Changes this order to pickup', 'ఈ ఆర్డర్ పికప్‌కి మారుతుంది')}</span>
            </button>
          </div>
        </section>

        <div className="checkout-go">
          {pricing.promoError && (
            <p role="status" className="note-bad">
              {say(pricing.promoError, lang)}
            </p>
          )}
          {(formError || !storeConfig.isOpen) && (
            <p role="alert" className="alert">
              {say(formError ?? storeConfig.closedMessage, lang, storeConfig.isOpen ? undefined : PAUSED)}
            </p>
          )}
          <button type="submit" className="buy" disabled={submitting || !storeConfig.isOpen}>
            {buttonText}
          </button>
        </div>
      </form>

      <aside aria-label={t('Your order', 'మీ ఆర్డర్')}>
        <details open={summaryOpen} onToggle={(event) => setSummaryOpen(event.currentTarget.open)}>
          <summary>
            <h2>{t('Your order', 'మీ ఆర్డర్')}</h2>
            <span className="nums">
              {itemCount} {itemCount === 1 ? t('item', 'ఐటమ్') : t('items', 'ఐటమ్స్')}, {total}
            </span>
          </summary>
          {summary}
        </details>
      </aside>

      <TestPayment
        session={testPayment}
        lang={lang}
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
  lang,
  onClose,
  onPaid,
}: {
  session: CreatedOrderSession | null;
  lang: Lang;
  onClose: () => void;
  onPaid: (session: CreatedOrderSession) => void;
}) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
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
      <button type="button" className="sheet-close" aria-label={t('Close', 'మూసేయండి')} disabled={busy} onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <h2 id="test-pay-title" className="sheet-title">
        {t('Test payment', 'టెస్ట్ పేమెంట్')}
      </h2>
      <div className="sheet-scroll">
        <p>
          {t('Order', 'ఆర్డర్')} <span className="nums">{session?.orderNumber}</span>. {t('No live payment keys are set, so no money moves.', 'ఇది టెస్ట్ మాత్రమే, డబ్బులు కట్ అవ్వవు.')}
        </p>
        {error && (
          <p role="alert" className="alert">
            {say(error, lang)}
          </p>
        )}
      </div>
      <div className="sheet-foot stack">
        <button type="button" className="buy" disabled={busy} onClick={() => void settle('paid')}>
          {busy ? t('Confirming', 'కన్ఫర్మ్ చేస్తున్నాం') : t(`Pay ${formatINR(session?.amountPaise ?? 0)}`, `${formatINR(session?.amountPaise ?? 0)} పే చేయండి`)}
        </button>
        <button type="button" className="soft" disabled={busy} onClick={() => void settle('failed')}>
          {t('Try a declined payment', 'ఫెయిల్ అయిన పేమెంట్ చూడండి')}
        </button>
      </div>
    </dialog>
  );
}
