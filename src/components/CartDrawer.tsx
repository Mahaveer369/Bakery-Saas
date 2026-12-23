import { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, MessageCircle, Minus, Plus, Tag, Trash2, X } from 'lucide-react';
import {
  buildWhatsAppUrl,
  calculateOrderPricing,
  DEFAULT_STORE_CONFIG,
  formatINR,
  SHOP_INFO,
} from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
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

  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDrawerOpen, closeDrawer]);

  if (!isDrawerOpen) return null;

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
        `• ${i.quantity} × ${i.productName} (${i.variantLabel}${i.isEggless ? ', Eggless' : ''})${i.customMessage ? ` — "${i.customMessage}"` : ''}`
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
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag"
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#3B1F27]/55 backdrop-blur-[2px] sm:items-stretch"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDrawer();
      }}
    >
      <aside className="animate-fade-up flex h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-[#FFF9FB] shadow-2xl sm:h-full sm:rounded-none">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[#3B1F27]/20" />
        </div>

        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#3B1F27]/10 px-4 py-3.5 sm:px-6 sm:py-5">
          <div>
            <h2 className="font-serif-editorial text-xl font-semibold text-[#3B1F27] sm:text-2xl">
              Your Bag
            </h2>
            <p className="mt-0.5 text-xs text-[#6E4A55] tabular-nums">
              {items.reduce((acc, item) => acc + item.quantity, 0)} item(s) · Server-verified INR pricing
            </p>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close shopping bag"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#3B1F27] transition-colors hover:bg-[#FDE9EE] sm:h-10 sm:w-10 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Fulfillment Switch */}
        <div className="border-b border-[#3B1F27]/10 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="grid grid-cols-2 rounded-xl border border-[#3B1F27]/15 bg-white p-1 sm:rounded-lg">
            <button
              type="button"
              onClick={() => {
                setFulfillmentType('DELIVERY');
                setPinError(null);
              }}
              className={`min-h-[38px] rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                fulfillmentType === 'DELIVERY'
                  ? 'bg-[#3B1F27] text-[#FFF9FB]'
                  : 'text-[#6E4A55] hover:text-[#3B1F27]'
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
                  ? 'bg-[#3B1F27] text-[#FFF9FB]'
                  : 'text-[#6E4A55] hover:text-[#3B1F27]'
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
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E4A55]"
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
                    className="h-11 w-full rounded-xl border border-[#3B1F27]/20 bg-white pl-9 pr-3 text-base text-[#3B1F27] placeholder:text-[#6E4A55]/65 focus:border-[#D44A74] focus:outline-none tabular-nums sm:h-10 sm:rounded-lg sm:text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = checkPinCode(pinCode);
                    setPinError(res.serviceable ? null : res.message);
                  }}
                  className="h-11 rounded-xl border border-[#3B1F27]/20 bg-white px-4 text-xs font-semibold text-[#3B1F27] transition-colors hover:border-[#3B1F27] cursor-pointer whitespace-nowrap sm:h-10 sm:rounded-lg sm:px-3.5"
                >
                  Verify PIN
                </button>
              </div>
              {pinCheck?.serviceable && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#4F614C]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{pinCheck.message}</span>
                </p>
              )}
              {(pinError || (pinCheck && !pinCheck.serviceable)) && (
                <p className="mt-1.5 text-xs text-[#A63A24]">
                  {pinError ?? pinCheck?.message}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-[#6E4A55]">
              Collect fresh from {SHOP_INFO.name}, {SHOP_INFO.fullAddress} · Zero delivery fee.
            </p>
          )}
        </div>

        {/* Cart Items List */}
        <div className="sheet-scroll flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
          {lastRateSyncNotice && (
            <div
              role="status"
              className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-[#4F614C]/30 bg-[#4F614C]/10 px-3.5 py-2.5 text-xs text-[#3B1F27]"
            >
              <span>{lastRateSyncNotice}</span>
              <button
                type="button"
                onClick={dismissRateSyncNotice}
                className="shrink-0 font-semibold text-[#4F614C] underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-10 text-center">
              <p className="font-serif-editorial text-xl text-[#3B1F27]">Your bag is empty</p>
              <p className="mt-2 max-w-xs text-sm text-[#6E4A55]">
                Explore {SHOP_INFO.name}’s freshly baked cool cakes, hot puffs, Osmania biscuits, milk bread, and tea snacks.
              </p>
              <button
                type="button"
                onClick={closeDrawer}
                className="mt-6 h-11 rounded-xl bg-[#D44A74] px-6 text-xs font-semibold text-[#FFF9FB] transition-colors hover:bg-[#B5355D] cursor-pointer sm:rounded-lg"
              >
                Browse Today’s Menu
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#3B1F27]/10">
              {items.map((item) => (
                <li key={item.key} className="flex gap-3.5 py-3.5 first:pt-0 sm:gap-4 sm:py-4">
                  <img
                    src={resolveProductImage(item.imageUrl)}
                    alt={item.productName}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-20 w-16 shrink-0 rounded-xl bg-[#FDE9EE] object-cover sm:rounded-lg"
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate font-serif-editorial text-base font-semibold text-[#3B1F27]">
                        {item.productName}
                      </h3>
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        aria-label={`Remove ${item.productName}`}
                        className="-mr-1.5 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6E4A55] transition-colors hover:bg-[#A63A24]/10 hover:text-[#A63A24] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-[#6E4A55]">
                      {item.variantLabel} · {item.isEggless ? 'Eggless' : 'Classic'}
                    </p>
                    {item.customMessage && (
                      <p className="mt-1 text-xs italic text-[#D44A74]">
                        Inscription: “{item.customMessage}”
                      </p>
                    )}

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex h-10 items-center overflow-hidden rounded-xl border border-[#3B1F27]/15 bg-white sm:h-8 sm:rounded-lg">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.productName}`}
                          onClick={() => updateQuantity(item.key, -1)}
                          className="flex h-full w-10 items-center justify-center text-[#3B1F27] hover:bg-[#FDE9EE] cursor-pointer sm:w-8"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-xs font-bold text-[#3B1F27] tabular-nums sm:w-7">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.productName}`}
                          onClick={() => updateQuantity(item.key, 1)}
                          className="flex h-full w-10 items-center justify-center text-[#3B1F27] hover:bg-[#FDE9EE] cursor-pointer sm:w-8"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="text-sm font-bold text-[#3B1F27] tabular-nums">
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
            className="border-t border-[#3B1F27]/10 bg-[#FDE9EE]/70 px-4 py-4 sm:px-6 sm:py-5"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
          >
            {fulfillmentType === 'DELIVERY' && remainingForFreeDelivery > 0 && (
              <p className="mb-2.5 text-xs text-[#6E4A55]">
                Add <span className="font-semibold text-[#3B1F27] tabular-nums">{formatINR(remainingForFreeDelivery)}</span> more for complimentary chilled delivery.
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
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E4A55]"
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
                  className="h-10 w-full rounded-xl border border-[#3B1F27]/20 bg-white pl-8 pr-3 text-base uppercase text-[#3B1F27] placeholder:normal-case placeholder:text-[#6E4A55]/65 focus:border-[#D44A74] focus:outline-none sm:h-9 sm:rounded-lg sm:text-xs"
                />
              </div>
              <button
                type="submit"
                className="h-10 rounded-xl border border-[#3B1F27]/20 bg-white px-4 text-xs font-semibold text-[#3B1F27] hover:border-[#3B1F27] cursor-pointer whitespace-nowrap sm:h-9 sm:rounded-lg sm:px-3.5"
              >
                Apply
              </button>
            </form>
            {pricing.appliedPromo && (
              <div className="mt-1.5 flex items-center justify-between text-xs text-[#4F614C]">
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
              <p className="mt-1.5 text-xs text-[#A63A24]">{pricing.promoError}</p>
            )}

            {/* Breakdown */}
            <dl className="mt-3.5 space-y-1.5 text-xs text-[#6E4A55]">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="font-medium text-[#3B1F27] tabular-nums">
                  {formatINR(pricing.subtotalPaise, { showDecimals: true })}
                </dd>
              </div>
              {pricing.discountPaise > 0 && (
                <div className="flex justify-between text-[#1F7A3E]">
                  <dt>
                    Discount ({pricing.appliedPromo})
                    {pricing.eligibleSubtotalPaise < pricing.subtotalPaise && (
                      <span className="ml-1 text-[10px] text-[#6E4A55]">
                        (on {formatINR(pricing.eligibleSubtotalPaise)} eligible)
                      </span>
                    )}
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    -{formatINR(pricing.discountPaise, { showDecimals: true })}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>{fulfillmentType === 'PICKUP' ? 'Bakehouse Pickup' : 'Chilled Delivery'}</dt>
                <dd className="font-medium text-[#3B1F27] tabular-nums">
                  {pricing.deliveryFeePaise === 0
                    ? 'Complimentary'
                    : formatINR(pricing.deliveryFeePaise, { showDecimals: true })}
                </dd>
              </div>
              <div className="flex justify-between border-t border-[#3B1F27]/10 pt-2 text-sm font-semibold text-[#3B1F27]">
                <dt>Total (INR)</dt>
                <dd className="tabular-nums">
                  {formatINR(pricing.totalPaise, { showDecimals: true })}
                </dd>
              </div>
            </dl>

            {!storeConfig.isOpen && (
              <p role="alert" className="mt-3 rounded-xl border border-[#A63A24]/30 bg-[#A63A24]/8 px-3 py-2 text-xs font-medium text-[#A63A24]">
                {storeConfig.closedMessage}
              </p>
            )}

            <button
              type="button"
              disabled={!storeConfig.isOpen}
              onClick={handleCheckoutClick}
              className="mt-3.5 h-12 w-full rounded-full bg-[#D44A74] text-sm font-bold tracking-wide text-white shadow-[0_8px_20px_rgba(212,74,116,0.3)] transition-colors duration-150 hover:bg-[#B5355D] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer sm:mt-4"
            >
              {storeConfig.isOpen
                ? `Checkout · ${formatINR(pricing.totalPaise)}`
                : 'Ordering temporarily paused'}
            </button>

            <a
              href={buildWhatsAppUrl(whatsappSummary)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#256D46]/35 bg-white text-xs font-semibold text-[#256D46] transition-colors hover:bg-[#256D46]/5 sm:h-9 sm:rounded-lg"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Order or Ask on WhatsApp</span>
            </a>
          </div>
        )}
      </aside>
    </div>
  );
}
