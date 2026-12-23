import { useEffect, useState } from 'react';
import {
  MessageCircle,
  Minus,
  Phone,
  Plus,
  Store,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  calculateOrderPricing,
  DEFAULT_STORE_CONFIG,
  formatINR,
  LAST_PICKUP_SLOT_END_LABEL,
  SHOP_INFO,
} from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
import type { StoreConfig } from '../lib/types';
import { useCartStore } from '../store/useCartStore';

interface CartDrawerProps {
  onProceedToCheckout: () => void;
  storeConfig?: StoreConfig;
}

export function CartDrawer({
  onProceedToCheckout,
  storeConfig = DEFAULT_STORE_CONFIG,
}: CartDrawerProps) {
  const {
    items,
    isDrawerOpen,
    promoCode,
    lastRateSyncNotice,
    closeDrawer,
    updateQuantity,
    removeItem,
    setFulfillmentType,
    setPromoCode,
    dismissRateSyncNotice,
  } = useCartStore();

  const [promoInput, setPromoInput] = useState(promoCode);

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
    fulfillmentType: 'PICKUP',
    promoCode,
    storeConfig,
  });

  const activePromoCodes = storeConfig.promoCodes
    .filter((p) => p.active !== false)
    .map((p) => p.code);

  const whatsappDeliveryMessage = [
    `Hi ${SHOP_INFO.name}! I'd like to ask about home delivery for my order:`,
    ...items.map(
      (i) =>
        `• ${i.quantity} × ${i.productName} (${i.variantLabel}${i.isEggless ? ', Eggless' : ''})${i.customMessage ? ` — "${i.customMessage}"` : ''}`
    ),
    ...(pricing.appliedPromo ? [`Offer Code: ${pricing.appliedPromo}`] : []),
    `Item Total: ${formatINR(pricing.totalPaise)}`,
  ].join('\n');

  const handleCheckoutClick = () => {
    if (items.length === 0 || !storeConfig.isOpen) return;
    setFulfillmentType('PICKUP');
    closeDrawer();
    onProceedToCheckout();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag"
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#3B1522]/55 backdrop-blur-[2px] sm:items-stretch"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDrawer();
      }}
    >
      <aside className="animate-fade-up flex h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-[#FFF9FB] shadow-2xl sm:h-full sm:rounded-none">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[#3B1522]/20" />
        </div>

        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#3B1522]/10 px-4 py-3.5 sm:px-6 sm:py-5">
          <div>
            <h2 className="font-serif-editorial text-xl font-semibold text-[#3B1522] sm:text-2xl">
              Your Bag
            </h2>
            <p className="mt-0.5 text-xs text-[#663E4B] tabular-nums">
              {items.reduce((acc, item) => acc + item.quantity, 0)} item(s) · Pay at Shop Counter
            </p>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close shopping bag"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#3B1522] transition-colors hover:bg-[#FFF1F5] sm:h-10 sm:w-10 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Pickup-only strip + WhatsApp/Call for Delivery */}
        <div className="border-b border-[#3B1522]/10 bg-[#FFF1F5]/75 px-4 py-3 sm:px-6">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#4A1C2A] text-white">
              <Store className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#3B1522]">
                Pickup at Shop Counter · ₹0 fee
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#663E4B]">
                {SHOP_INFO.shortLocation} · Pickup till {LAST_PICKUP_SLOT_END_LABEL} daily
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#3B1522]/10 pt-2 text-[11px] text-[#663E4B]">
            <span>Need home delivery?</span>
            <div className="flex items-center gap-3 font-bold">
              <a
                href={buildWhatsAppUrl(whatsappDeliveryMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#1F7A3E] hover:underline"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                WhatsApp
              </a>
              <a
                href={`tel:+91${SHOP_INFO.phoneRaw}`}
                className="inline-flex items-center gap-1 text-[#4A1C2A] hover:underline tabular-nums"
              >
                <Phone className="h-3 w-3" aria-hidden="true" />
                {SHOP_INFO.phone}
              </a>
            </div>
          </div>
        </div>

        {/* Cart Items List */}
        <div className="sheet-scroll flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
          {lastRateSyncNotice && (
            <div
              role="status"
              className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-[#4F614C]/30 bg-[#4F614C]/10 px-3.5 py-2.5 text-xs text-[#3B1522]"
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
              <p className="font-serif-editorial text-xl text-[#3B1522]">Your bag is empty</p>
              <p className="mt-2 max-w-xs text-sm text-[#663E4B]">
                Pick your favourite cool cakes, hot puffs, Osmania biscuits &amp; snacks for fresh shop pickup.
              </p>
              <button
                type="button"
                onClick={closeDrawer}
                className="mt-6 h-11 rounded-full bg-[#4A1C2A] px-6 text-xs font-bold text-[#FFF9FB] transition-colors hover:bg-[#3B1522] cursor-pointer"
              >
                Browse Today’s Menu
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#3B1522]/10">
              {items.map((item) => (
                <li key={item.key} className="flex gap-3.5 py-3.5 first:pt-0 sm:gap-4 sm:py-4">
                  <img
                    src={resolveProductImage(item.imageUrl)}
                    alt={item.productName}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-20 w-16 shrink-0 rounded-xl bg-[#FFF1F5] object-cover sm:rounded-lg"
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate font-serif-editorial text-base font-semibold text-[#3B1522]">
                        {item.productName}
                      </h3>
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        aria-label={`Remove ${item.productName}`}
                        className="-mr-1.5 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#663E4B] transition-colors hover:bg-[#A63A24]/10 hover:text-[#A63A24] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-[#663E4B]">
                      {item.variantLabel} · {item.isEggless ? 'Eggless' : 'Classic'}
                    </p>
                    {item.customMessage && (
                      <p className="mt-1 text-xs italic text-[#B43662]">
                        Inscription: “{item.customMessage}”
                      </p>
                    )}

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex h-10 items-center overflow-hidden rounded-xl border border-[#3B1522]/15 bg-white sm:h-8 sm:rounded-lg">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.productName}`}
                          onClick={() => updateQuantity(item.key, -1)}
                          className="flex h-full w-10 items-center justify-center text-[#3B1522] hover:bg-[#FFF1F5] cursor-pointer sm:w-8"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-xs font-bold text-[#3B1522] tabular-nums sm:w-7">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.productName}`}
                          onClick={() => updateQuantity(item.key, 1)}
                          className="flex h-full w-10 items-center justify-center text-[#3B1522] hover:bg-[#FFF1F5] cursor-pointer sm:w-8"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="text-sm font-bold text-[#3B1522] tabular-nums">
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
            className="border-t border-[#3B1522]/10 bg-[#FFF1F5]/80 px-4 py-4 sm:px-6 sm:py-5"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
          >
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
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#663E4B]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Promo code"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder={
                    activePromoCodes.length > 0
                      ? `Offer code (${activePromoCodes.slice(0, 2).join(' or ')})`
                      : 'Offer code'
                  }
                  className="h-10 w-full rounded-full border border-[#3B1522]/18 bg-white pl-8 pr-3 text-base uppercase text-[#3B1522] placeholder:normal-case placeholder:text-[#663E4B]/65 focus:border-[#B43662] focus:outline-none sm:h-9 sm:text-xs"
                />
              </div>
              <button
                type="submit"
                className="h-10 rounded-full border border-[#3B1522]/18 bg-white px-4 text-xs font-bold text-[#3B1522] hover:border-[#4A1C2A] cursor-pointer whitespace-nowrap sm:h-9 sm:px-3.5"
              >
                Apply
              </button>
            </form>
            {pricing.appliedPromo && (
              <div className="mt-1.5 flex items-center justify-between text-xs font-medium text-[#1F7A3E]">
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
            <dl className="mt-3.5 space-y-1.5 text-xs text-[#663E4B]">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="font-medium text-[#3B1522] tabular-nums">
                  {formatINR(pricing.subtotalPaise, { showDecimals: true })}
                </dd>
              </div>
              {pricing.discountPaise > 0 && (
                <div className="flex justify-between text-[#1F7A3E]">
                  <dt>
                    Discount ({pricing.appliedPromo})
                    {pricing.eligibleSubtotalPaise < pricing.subtotalPaise && (
                      <span className="ml-1 text-[10px] text-[#663E4B]">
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
                <dt>Shop Counter Pickup</dt>
                <dd className="font-semibold text-[#1F7A3E]">Free</dd>
              </div>
              <div className="flex justify-between border-t border-[#3B1522]/10 pt-2 text-sm font-bold text-[#3B1522]">
                <dt>Pay at Shop</dt>
                <dd className="tabular-nums">
                  {formatINR(pricing.totalPaise, { showDecimals: true })}
                </dd>
              </div>
            </dl>

            {!storeConfig.isOpen && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-[#A63A24]/30 bg-[#A63A24]/8 px-3 py-2 text-xs font-medium text-[#A63A24]"
              >
                {storeConfig.closedMessage}
              </p>
            )}

            <button
              type="button"
              disabled={!storeConfig.isOpen}
              onClick={handleCheckoutClick}
              className="mt-3.5 h-12 w-full rounded-full bg-[#4A1C2A] text-sm font-bold tracking-wide text-white shadow-[0_10px_24px_rgba(74,28,42,0.28)] transition-colors duration-150 hover:bg-[#3B1522] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer sm:mt-4"
            >
              {storeConfig.isOpen
                ? `Continue to Pickup Checkout · ${formatINR(pricing.totalPaise)}`
                : 'Ordering temporarily paused'}
            </button>

            <a
              href={buildWhatsAppUrl(whatsappDeliveryMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#1F7A3E]/35 bg-white text-xs font-semibold text-[#1F7A3E] transition-colors hover:bg-[#1F7A3E]/5 sm:h-9"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ask for Delivery on WhatsApp</span>
            </a>
          </div>
        )}
      </aside>
    </div>
  );
}
