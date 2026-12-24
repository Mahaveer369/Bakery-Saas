import { useEffect, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { useSheet } from './openSheet';
import { Stepper } from './Stepper';
import { bakePhoto } from '../lib/counterImages';
import { displayName, type Lang, sizeLabel } from '../lib/display';
import { MAX } from '../lib/inputRules';
import { buildWhatsAppUrl, calculateOrderPricing, formatINR, MAX_LINE_QUANTITY } from '../lib/pricing';
import { PAUSED, promoLine, say, shopInfo } from '../lib/telugu';
import type { StoreConfig } from '../lib/types';
import { useCartStore } from '../store/useCartStore';

interface CartDrawerProps {
  storeConfig: StoreConfig;
  lang: Lang;
  onProceedToCheckout: () => void;
}

export function CartDrawer({ storeConfig, lang, onProceedToCheckout }: CartDrawerProps) {
  const {
    items,
    isDrawerOpen,
    fulfillmentType,
    promoCode,
    pinCode,
    lastRateSyncNotice,
    closeDrawer,
    updateQuantity,
    removeItem,
    setFulfillmentType,
    setPromoCode,
    dismissRateSyncNotice,
  } = useCartStore();
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const sheet = useSheet(isDrawerOpen, closeDrawer);
  const [typedCode, setTypedCode] = useState(promoCode);
  const [opened, setOpened] = useState(false);
  if (isDrawerOpen && !opened) setOpened(true);

  useEffect(() => setTypedCode(promoCode), [promoCode]);

  if (!opened) return null;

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
  const promos = storeConfig.promoCodes.filter((p) => p.active !== false).slice(0, 3);
  const toFree = Math.max(0, storeConfig.freeDeliveryThresholdPaise - pricing.taxablePaise);

  // The bakery matches these lines to its menu, so the item names stay in English.
  const shop = shopInfo(lang).name;
  const whatsapp = [
    t(`Hi ${shop}! I would like to place an order:`, `హాయ్ ${shop}! ఈ ఆర్డర్ పెట్టాలనుకుంటున్నాను:`),
    ...items.map(
      (i) =>
        `• ${i.quantity} × ${i.productName} (${i.variantLabel}${i.isEggless ? t(', Eggless', ', ఎగ్‌లెస్') : ''})${i.customMessage ? `: "${i.customMessage}"` : ''}`
    ),
    fulfillmentType === 'PICKUP'
      ? t('Fulfillment: Counter Pickup', 'షాప్‌కి వచ్చి తీసుకుంటాను')
      : t(`Fulfillment: Delivery (PIN ${pinCode || 'TBD'})`, `డెలివరీ కావాలి${pinCode ? `, పిన్ కోడ్ ${pinCode}` : ''}`),
    t(`Approx Total: ${formatINR(pricing.totalPaise)}`, `మొత్తం సుమారు ${formatINR(pricing.totalPaise)}`),
  ].join('\n');

  return (
    <dialog {...sheet} className="sheet side" aria-labelledby="bag-title">
      <button type="button" className="sheet-close" aria-label={t('Close bag', 'బ్యాగ్ మూసేయండి')} onClick={closeDrawer}>
        <X size={22} aria-hidden="true" />
      </button>
      <h2 id="bag-title" className="sheet-title">
        {t('Your bag', 'మీ బ్యాగ్')}
      </h2>

      {items.length === 0 ? (
        <div className="sheet-scroll bag-empty">
          <img src="/bake/pa_cupcakes-640.webp" alt="" width="320" height="320" loading="lazy" />
          <p className="lead">{t('Nothing in here yet. A puff would be a good start.', 'ఇంకా ఏమీ లేదు. ఒక పఫ్‌తో మొదలుపెట్టండి.')}</p>
          <button type="button" className="buy" onClick={closeDrawer}>
            {t('Find something good', 'మెనూ చూడండి')}
          </button>
        </div>
      ) : (
        <>
          <div className="sheet-scroll">
            {lastRateSyncNotice && (
              <p role="status" className="alert bag-notice">
                {say(lastRateSyncNotice, lang)}
                <button type="button" className="link" onClick={dismissRateSyncNotice}>
                  {t('OK', 'సరే')}
                </button>
              </p>
            )}
            <ul className="lines">
              {items.map((item) => {
                const name = displayName(item.productName, lang);
                const photo = bakePhoto({ name: item.productName, imageUrl: item.imageUrl });
                return (
                  <li key={item.key}>
                    {photo && <img src={photo.src} srcSet={photo.srcSet} sizes="80px" alt="" width="80" height="80" referrerPolicy="no-referrer" />}
                    <div>
                      <h3>{name}</h3>
                      <p className="quiet">
                        {sizeLabel(item.variantLabel, lang)}
                        {item.isEggless ? t(', eggless', ', ఎగ్‌లెస్') : ''}
                      </p>
                      {item.customMessage && <p className="line-words">{t('Written on top:', 'పైన రాసేది:')} “{item.customMessage}”</p>}
                    </div>
                    <strong className="nums">{formatINR(item.unitPricePaise * item.quantity)}</strong>
                    <Stepper
                      name={name}
                      quantity={item.quantity}
                      lang={lang}
                      removes={item.quantity === 1}
                      canAdd={item.quantity < Math.min(MAX_LINE_QUANTITY, item.stockRemaining ?? MAX_LINE_QUANTITY)}
                      onLess={() => (item.quantity === 1 ? removeItem(item.key) : updateQuantity(item.key, -1))}
                      onMore={() => updateQuantity(item.key, 1)}
                    />
                  </li>
                );
              })}
            </ul>

            <div className="choice" role="group" aria-label={t('Delivery or pickup', 'డెలివరీ లేదా పికప్')}>
              <button type="button" aria-pressed={fulfillmentType === 'DELIVERY'} onClick={() => setFulfillmentType('DELIVERY')}>
                {t('Delivery', 'డెలివరీ')}
              </button>
              <button type="button" aria-pressed={fulfillmentType === 'PICKUP'} onClick={() => setFulfillmentType('PICKUP')}>
                {t('Pickup, free', 'పికప్, ఉచితం')}
              </button>
            </div>
            {fulfillmentType === 'DELIVERY' && (
              <div className="bag-free">
                <p>
                  {toFree > 0
                    ? t(`${formatINR(toFree)} more for free delivery`, `ఇంకా ${formatINR(toFree)} వేస్తే డెలివరీ ఉచితం`)
                    : t('Delivery is free on this order', 'ఈ ఆర్డర్‌కి డెలివరీ ఉచితం')}
                </p>
                <span className="meter" aria-hidden="true">
                  <span style={{ transform: `scaleX(${Math.min(1, pricing.taxablePaise / Math.max(1, storeConfig.freeDeliveryThresholdPaise))})` }} />
                </span>
              </div>
            )}

            <div className="coupons">
              {promos.map((promo) => {
                const on = promoCode.toUpperCase() === promo.code.toUpperCase();
                return (
                  <button key={promo.code} type="button" aria-pressed={on} onClick={() => setPromoCode(on ? '' : promo.code)}>
                    <strong>{promo.code}</strong>
                    <span>{promoLine(promo, lang)}</span>
                  </button>
                );
              })}
              <details>
                <summary>{t('I have another code', 'నా దగ్గర వేరే కోడ్ ఉంది')}</summary>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    setPromoCode(typedCode.trim().toUpperCase());
                  }}
                >
                  <input className="bare" aria-label={t('Coupon code', 'కూపన్ కోడ్')} maxLength={MAX.promo} value={typedCode} onChange={(event) => setTypedCode(event.target.value)} autoCapitalize="characters" autoComplete="off" />
                  <button type="submit" className="soft">
                    {t('Apply', 'వాడండి')}
                  </button>
                </form>
              </details>
              {pricing.promoError && (
                <p role="status" className="note-bad">
                  {say(pricing.promoError, lang)}
                </p>
              )}
            </div>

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
                <dt>{fulfillmentType === 'PICKUP' ? t('Pickup', 'పికప్') : t('Delivery', 'డెలివరీ')}</dt>
                <dd className="nums">{pricing.deliveryFeePaise === 0 ? t('Free', 'ఉచితం') : formatINR(pricing.deliveryFeePaise)}</dd>
              </div>
            </dl>
            <p className="bag-whatsapp">
              <a className="link" href={buildWhatsAppUrl(whatsapp)} target="_blank" rel="noopener noreferrer">
                <MessageCircle size={18} aria-hidden="true" />
                {t('Order on WhatsApp instead', 'వాట్సాప్‌లో ఆర్డర్ చేయండి')}
              </a>
            </p>
          </div>
          <div className="sheet-foot">
            {!storeConfig.isOpen && (
              <p role="alert" className="note-bad">
                {say(storeConfig.closedMessage, lang, PAUSED)}
              </p>
            )}
            <button
              type="button"
              className="buy"
              disabled={!storeConfig.isOpen}
              onClick={() => {
                closeDrawer();
                onProceedToCheckout();
              }}
            >
              {storeConfig.isOpen ? (
                <>
                  {t('Checkout', 'చెక్అవుట్')} <span className="nums">{formatINR(pricing.totalPaise)}</span>
                </>
              ) : (
                t('Ordering is paused', 'ఆర్డర్లు ఆపాం')
              )}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
