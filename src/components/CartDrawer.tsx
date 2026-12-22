import { openSheet } from './openSheet';
import { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, MessageCircle, Minus, Plus, Tag, Trash2, X } from 'lucide-react';
import {
  buildWhatsAppUrl,
  calculateOrderPricing,
  DEFAULT_STORE_CONFIG,
  formatINR,
  SHOP_INFO,
} from '../lib/pricing';
import { counterImage } from '../lib/counterImages';
import type { StoreConfig } from '../lib/types';
import { useCartStore } from '../store/useCartStore';

interface CartDrawerProps {
  onProceedToCheckout: () => void;
  storeConfig?: StoreConfig;
}

export function CartDrawer({ onProceedToCheckout, storeConfig = DEFAULT_STORE_CONFIG }: CartDrawerProps) {
  const {
    items,
    isDrawerOpen,
    fulfillmentType,
    promoCode,
    pinCode,
    pinCheck,
    lastRateSyncNotice,
    closeDrawer,
    updateQuantity,
    removeItem,
    setFulfillmentType,
    setPromoCode,
    setPinCode,
    checkPinCode,
    dismissRateSyncNotice,
  } = useCartStore();

  const [promoInput, setPromoInput] = useState(promoCode);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    setPromoInput(promoCode);
  }, [promoCode]);

  if (!isDrawerOpen) return null;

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

  const activePromoCodes = storeConfig.promoCodes
    .filter((p) => p.active !== false)
    .map((p) => p.code);

  const remainingForFreeDelivery = Math.max(
    0,
    storeConfig.freeDeliveryThresholdPaise - pricing.taxablePaise
  );

  const whatsappSummary = [
    `Hi ${SHOP_INFO.name}! I would like to place an order:`,
    ...items.map(
      (i) =>
        `• ${i.quantity} × ${i.productName} (${i.variantLabel}${i.isEggless ? ', Eggless' : ''})${i.customMessage ? `: "${i.customMessage}"` : ''}`
    ),
    `Fulfillment: ${fulfillmentType === 'PICKUP' ? 'Counter Pickup' : `Delivery (PIN ${pinCode || 'TBD'})`}`,
    `Approx Total: ${formatINR(pricing.totalPaise)}`,
  ].join('\n');

  const handleCheckoutClick = () => {
    if (items.length === 0 || !storeConfig.isOpen) return;
    if (fulfillmentType === 'DELIVERY') {
      const result = checkPinCode(pinCode);
      if (!result.serviceable) {
        setPinError(result.message);
        return;
      }
    }
    setPinError(null);
    closeDrawer();
    onProceedToCheckout();
  };

  return (
    <dialog
      ref={openSheet}
      onCancel={(event) => { event.preventDefault(); closeDrawer(); }}
      aria-label="Shopping bag"
      className="fixed inset-0 z-50 flex items-end justify-end bg-ink/55 sm:items-stretch"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDrawer();
      }}
    >
      <aside className="drawer-panel flex h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-whip shadow-2xl sm:h-full sm:rounded-none">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-ink/20" />
        </div>

        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-ink/10 px-4 py-3.5 sm:px-6 sm:py-5">
          <div>
            <h2 className="font-bake text-xl font-semibold text-ink sm:text-2xl">
              Your Bag
            </h2>
            <p className="mt-0.5 text-xs text-muted tabular-nums">
              {items.reduce((acc, item) => acc + item.quantity, 0)} item(s), server-verified INR pricing
            </p>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close shopping bag"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-blush sm:h-10 sm:w-10 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Fulfillment Switch */}
        <div className="border-b border-ink/10 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="grid grid-cols-2 rounded-xl border border-ink/15 bg-paper p-1 sm:rounded-lg">
            <button
              type="button"
              onClick={() => {
                setFulfillmentType('DELIVERY');
                setPinError(null);
              }}
              className={`min-h-[38px] rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                fulfillmentType === 'DELIVERY'
                  ? 'bg-ink text-whip'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Chilled Delivery
            </button>
            <button
              type="button"
              onClick={() => {
                setFulfillmentType('PICKUP');
                setPinError(null);
              }}
              className={`min-h-[38px] rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                fulfillmentType === 'PICKUP'
                  ? 'bg-ink text-whip'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Bakehouse Pickup
            </button>
          </div>

          {/* Delivery PIN Code Validation (16px on mobile prevents Safari zoom) */}
          {fulfillmentType === 'DELIVERY' ? (
            <div className="mt-2.5 sm:mt-3">
              <label htmlFor="cart-pincode" className="sr-only">
                Delivery PIN Code
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <MapPin
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    id="cart-pincode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => {
                      setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      setPinError(null);
                    }}
                    placeholder={`Chirala PIN (e.g. ${SHOP_INFO.pinCode})`}
                    className="h-11 w-full rounded-xl border border-ink/20 bg-paper pl-9 pr-3 text-base text-ink placeholder:text-muted/65 focus:border-berry focus:outline-none tabular-nums sm:h-10 sm:rounded-lg sm:text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = checkPinCode(pinCode);
                    setPinError(res.serviceable ? null : res.message);
                  }}
                  className="h-11 rounded-xl border border-ink/20 bg-paper px-4 text-xs font-semibold text-ink transition-colors hover:border-ink cursor-pointer whitespace-nowrap sm:h-10 sm:rounded-lg sm:px-3.5"
                >
                  Verify PIN
                </button>
              </div>
              {pinCheck?.serviceable && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-berry">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{pinCheck.message}</span>
                </p>
              )}
              {(pinError || (pinCheck && !pinCheck.serviceable)) && (
                <p className="mt-1.5 text-xs text-berry">
                  {pinError ?? pinCheck?.message}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-muted">
              Collect fresh from {SHOP_INFO.name}, {SHOP_INFO.fullAddress}. Zero delivery fee.
            </p>
          )}
        </div>

        {/* Cart Items List */}
        <div className="sheet-scroll flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
          {lastRateSyncNotice && (
            <div
              role="status"
              className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-berry/30 bg-berry/10 px-3.5 py-2.5 text-xs text-ink"
            >
              <span>{lastRateSyncNotice}</span>
              <button
                type="button"
                onClick={dismissRateSyncNotice}
                className="shrink-0 font-semibold text-berry underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-10 text-center">
              <p className="font-bake text-xl text-ink">Your bag is empty</p>
              <p className="mt-2 max-w-xs text-sm text-muted">
                Explore {SHOP_INFO.name}’s freshly baked cool cakes, hot puffs, Osmania biscuits, milk bread, and tea snacks.
              </p>
              <button
                type="button"
                onClick={closeDrawer}
                className="mt-6 h-11 rounded-full bg-ink px-6 text-xs font-semibold text-whip transition-colors hover:bg-berry cursor-pointer"
              >
                Browse Today’s Menu
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-ink/10">
              {items.map((item) => (
                <li key={item.key} className="flex gap-3.5 py-3.5 first:pt-0 sm:gap-4 sm:py-4">
                  <img
                    src={counterImage({ name: item.productName, imageUrl: item.imageUrl })}
                    alt={item.productName}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-20 w-16 shrink-0 rounded-xl bg-blush object-cover sm:rounded-lg"
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate font-bake text-base font-semibold text-ink">
                        {item.productName}
                      </h3>
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        aria-label={`Remove ${item.productName}`}
                        className="-mr-1.5 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-berry/10 hover:text-berry cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-muted">
                      {item.variantLabel}, {item.isEggless ? 'eggless' : 'classic'}
                    </p>
                    {item.customMessage && (
                      <p className="mt-1 text-xs italic text-berry">
                        Inscription: “{item.customMessage}”
                      </p>
                    )}

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex h-10 items-center overflow-hidden rounded-xl border border-ink/15 bg-paper sm:h-8 sm:rounded-lg">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.productName}`}
                          onClick={() => updateQuantity(item.key, -1)}
                          className="flex h-full w-10 items-center justify-center text-ink hover:bg-blush cursor-pointer sm:w-8"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-xs font-bold text-ink tabular-nums sm:w-7">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.productName}`}
                          onClick={() => updateQuantity(item.key, 1)}
                          className="flex h-full w-10 items-center justify-center text-ink hover:bg-blush cursor-pointer sm:w-8"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="text-sm font-bold text-ink tabular-nums">
                        {formatINR(item.unitPricePaise * item.quantity)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Promo & INR Breakdown Footer */}
        {items.length > 0 && (
          <div
            className="border-t border-ink/10 bg-blush/70 px-4 py-4 sm:px-6 sm:py-5"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
          >
            {fulfillmentType === 'DELIVERY' && remainingForFreeDelivery > 0 && (
              <p className="mb-2.5 text-xs text-muted">
                Add <span className="font-semibold text-ink tabular-nums">{formatINR(remainingForFreeDelivery)}</span> more for complimentary chilled delivery.
              </p>
            )}

            {/* Promo Code Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPromoCode(promoInput.trim().toUpperCase());
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Tag
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Promo code"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder={
                    activePromoCodes.length > 0
                      ? `Promo code (${activePromoCodes.slice(0, 2).join(' or ')})`
                      : 'Promo code'
                  }
                  className="h-10 w-full rounded-xl border border-ink/20 bg-paper pl-8 pr-3 text-base uppercase text-ink placeholder:normal-case placeholder:text-muted/65 focus:border-berry focus:outline-none sm:h-9 sm:rounded-lg sm:text-xs"
                />
              </div>
              <button
                type="submit"
                className="h-10 rounded-xl border border-ink/20 bg-paper px-4 text-xs font-semibold text-ink hover:border-ink cursor-pointer whitespace-nowrap sm:h-9 sm:rounded-lg sm:px-3.5"
              >
                Apply
              </button>
            </form>
            {pricing.appliedPromo && (
              <div className="mt-1.5 flex items-center justify-between text-xs text-berry">
                <span>Code {pricing.appliedPromo} applied</span>
                <button
                  type="button"
                  onClick={() => {
                    setPromoCode('');
                    setPromoInput('');
                  }}
                  className="underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
            {pricing.promoError && (
              <p className="mt-1.5 text-xs text-berry">{pricing.promoError}</p>
            )}

            {/* Breakdown */}
            <dl className="mt-3.5 space-y-1.5 text-xs text-muted">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {formatINR(pricing.subtotalPaise, { showDecimals: true })}
                </dd>
              </div>
              {pricing.discountPaise > 0 && (
                <div className="flex justify-between text-berry">
                  <dt>Promo Discount ({pricing.appliedPromo})</dt>
                  <dd className="font-medium tabular-nums">
                    -{formatINR(pricing.discountPaise, { showDecimals: true })}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>{fulfillmentType === 'PICKUP' ? 'Bakehouse Pickup' : 'Chilled Delivery'}</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {pricing.deliveryFeePaise === 0
                    ? 'Complimentary'
                    : formatINR(pricing.deliveryFeePaise, { showDecimals: true })}
                </dd>
              </div>
              <div className="flex justify-between border-t border-ink/10 pt-2 text-sm font-semibold text-ink">
                <dt>Total (INR)</dt>
                <dd className="tabular-nums">
                  {formatINR(pricing.totalPaise, { showDecimals: true })}
                </dd>
              </div>
            </dl>

            {!storeConfig.isOpen && (
              <p role="alert" className="mt-3 rounded-xl border border-berry/30 bg-berry/8 px-3 py-2 text-xs font-medium text-berry">
                {storeConfig.closedMessage}
              </p>
            )}

            <button
              type="button"
              disabled={!storeConfig.isOpen}
              onClick={handleCheckoutClick}
              className="sheet-cta mt-3.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-whip transition-colors duration-150 hover:bg-berry active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer sm:mt-4 sm:h-11"
            >
              {storeConfig.isOpen ? (
                <>
                  Proceed to checkout
                  <span className="cut-rate">{formatINR(pricing.totalPaise)}</span>
                </>
              ) : (
                'Ordering Temporarily Paused'
              )}
            </button>

            <a
              href={buildWhatsAppUrl(whatsappSummary)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-berry/35 bg-paper text-xs font-semibold text-berry transition-colors hover:bg-berry/5 sm:h-9 sm:rounded-lg"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Order or Ask on WhatsApp</span>
            </a>
          </div>
        )}
      </aside>
    </dialog>
  );
}
