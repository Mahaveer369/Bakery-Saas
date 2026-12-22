import { openSheet } from './openSheet';
import { useEffect, useState } from 'react';
import { Clock, Minus, Plus, X } from 'lucide-react';
import {
  CATEGORY_META,
  formatINR,
  MAX_INSCRIPTION_LENGTH,
  MAX_LINE_QUANTITY,
  SHOP_INFO,
} from '../lib/pricing';
import { counterImage } from '../lib/counterImages';
import type { Product } from '../lib/types';

interface ProductCustomizerModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToBag: (payload: {
    productId: string;
    productSlug: string;
    productName: string;
    category: Product['category'];
    imageUrl: string;
    variantId: string;
    variantLabel: string;
    unitPricePaise: number;
    taxRateBps: number;
    quantity: number;
    isEggless: boolean;
    customMessage: string;
    leadTimeHours: number;
    stockRemaining: number | null;
  }) => void;
}

export function ProductCustomizerModal({
  product,
  onClose,
  onAddToBag,
}: ProductCustomizerModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [isEggless, setIsEggless] = useState<boolean>(true);
  const [customMessage, setCustomMessage] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  useEffect(() => {
    if (!product) return;
    const firstAvailable =
      product.variants.find((v) => v.stockRemaining === null || v.stockRemaining > 0) ??
      product.variants[0];
    setSelectedVariantId(firstAvailable?.id ?? '');
    setIsEggless(product.isVegan || product.isEgglessAvailable);
    setCustomMessage('');
    setQuantity(1);
    setImgFailed(false);
  }, [product?.id]);

  if (!product) return null;

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];

  const stockCap =
    selectedVariant && selectedVariant.stockRemaining !== null
      ? selectedVariant.stockRemaining
      : MAX_LINE_QUANTITY;

  const isUnavailable = !product.isAvailable || !selectedVariant || stockCap <= 0;
  const supportsInscription =
    product.category === 'cool_cakes' || product.category === 'cakes';

  const unitPricePaise = selectedVariant?.pricePaise ?? 0;
  const lineTotalPaise = unitPricePaise * quantity;

  const handleConfirm = () => {
    if (isUnavailable || !selectedVariant) return;
    onAddToBag({
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      category: product.category,
      imageUrl: product.imageUrl,
      variantId: selectedVariant.id,
      variantLabel: selectedVariant.label,
      unitPricePaise: selectedVariant.pricePaise,
      taxRateBps: 0,
      quantity,
      isEggless: product.isVegan ? true : isEggless,
      customMessage: supportsInscription ? customMessage : '',
      leadTimeHours: product.leadTimeHours,
      stockRemaining: selectedVariant.stockRemaining,
    });
    onClose();
  };

  return (
    <dialog
      ref={openSheet}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      aria-labelledby="customizer-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-panel relative flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl bg-whip shadow-2xl sm:rounded-lg md:grid md:max-h-[90dvh] md:grid-cols-12">
        {/* Mobile bottom-sheet grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-ink/20" />
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close product customizer"
          className="absolute right-3 top-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-whip/95 text-ink shadow-md transition-colors hover:bg-ink hover:text-whip sm:right-4 sm:top-4 sm:h-10 sm:w-10 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Scrollable body on mobile; split columns on md+ */}
        <div className="sheet-scroll flex-1 overflow-y-auto md:contents">
          {/* Left: realistic food photography + illustration caption */}
          <div className="relative bg-blush md:col-span-5">
            {!imgFailed ? (
              <img
                src={counterImage(product)}
                alt={product.name}
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-48 w-full object-cover sm:h-64 md:h-full"
              />
            ) : (
              <div className="flex h-44 items-center justify-center p-6 text-center md:h-full">
                <span className="font-bake text-xl text-ink">{product.name}</span>
              </div>
            )}
            <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 to-transparent px-4 pt-8 pb-2.5 text-xs leading-snug text-whip/90">
              {SHOP_INFO.imageDisclaimer}
            </p>
          </div>

          {/* Right: Contiguous Purchase Module */}
          <div className="flex flex-col p-4 pb-5 sm:p-8 md:col-span-7 md:overflow-y-auto">
            <div className="pr-8 md:pr-10">
              <p className="sheet-meta">
                {[
                  CATEGORY_META[product.category]?.label,
                  product.isVegan
                    ? '100% Plant-Based'
                    : product.isEgglessAvailable
                      ? 'Eggless Available'
                      : product.name.toLowerCase().includes('chicken')
                        ? 'Non-Veg'
                        : 'With Egg',
                ]
                  .filter(Boolean)
                  .map((part) => (
                    <span key={part}>{part}</span>
                  ))}
              </p>
              {product.tastingNotes && (
                <p className="sheet-notes">
                  {product.tastingNotes.split('·').map((note) => (
                    <span key={note}>{note.trim()}</span>
                  ))}
                </p>
              )}
              <h2
                id="customizer-title"
                className="mt-1.5 font-bake text-2xl font-semibold text-ink sm:mt-2 sm:text-3xl"
              >
                {product.name}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{product.description}</p>
            </div>

            {/* Lead-time notice */}
            <div className="mt-4 flex items-start gap-2.5 border-y border-ink/10 py-2.5 text-xs text-muted sm:mt-5 sm:py-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-berry" aria-hidden="true" />
              <span>
                {product.leadTimeHours >= 24
                  ? `Handcrafted to order: requires at least ${product.leadTimeHours} hours notice before your delivery or pickup slot.`
                  : `Baked fresh daily in small batches, eligible for same-day slots (${product.leadTimeHours}h prep).`}
              </span>
            </div>

            {/* Variant Selector (2-column side-by-side even on mobile) */}
            <fieldset className="mt-4 sm:mt-5">
              <legend className="text-sm font-semibold text-ink">
                Choose Size / Pack
              </legend>
              <div
                className={`mt-2 grid gap-2 sm:mt-2.5 sm:gap-2.5 ${
                  product.variants.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {product.variants.map((variant) => {
                  const variantOut = variant.stockRemaining !== null && variant.stockRemaining <= 0;
                  const isSelected = selectedVariant?.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={variantOut}
                      onClick={() => {
                        setSelectedVariantId(variant.id);
                        setQuantity(1);
                      }}
                      className={`flex min-h-[54px] flex-col justify-center rounded-xl border p-3 text-left transition-colors duration-150 sm:p-3.5 ${
                        variantOut
                          ? 'border-ink/10 bg-blush/60 opacity-55 cursor-not-allowed'
                          : isSelected
                            ? 'border-ink bg-petal/45 ring-1 ring-ink cursor-pointer'
                            : 'border-ink/15 bg-paper hover:border-ink/40 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink sm:text-sm">
                          {variant.label}
                        </span>
                        <span className="text-sm font-bold text-ink tabular-nums">
                          {formatINR(variant.pricePaise)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {variantOut
                          ? 'Sold out today'
                          : variant.stockRemaining !== null
                            ? `${variant.stockRemaining} left today`
                            : 'Freshly prepared'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Dietary Preparation Toggle (for cakes where both eggless & classic apply) */}
            {product.isEgglessAvailable && !product.isVegan && supportsInscription && !product.name.toLowerCase().includes('eggless') && (
              <fieldset className="mt-4 sm:mt-5">
                <legend className="text-sm font-semibold text-ink">
                  Preparation Style
                </legend>
                <div className="mt-2 grid grid-cols-2 rounded-xl border border-ink/15 bg-paper p-1 sm:inline-grid sm:rounded-lg">
                  <button
                    type="button"
                    onClick={() => setIsEggless(true)}
                    className={`min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                      isEggless
                        ? 'bg-ink text-whip'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Eggless
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEggless(false)}
                    className={`min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap sm:min-h-0 sm:rounded-md ${
                      !isEggless
                        ? 'bg-ink text-whip'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Classic (With Egg)
                  </button>
                </div>
              </fieldset>
            )}

            {/* Optional Cake Plaque Inscription (16px on mobile prevents iOS Safari zoom) */}
            {supportsInscription && (
              <div className="mt-4 sm:mt-5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="cake-inscription"
                    className="text-sm font-semibold text-ink"
                  >
                    Chocolate Plaque Inscription (Optional)
                  </label>
                  <span className="text-xs text-muted tabular-nums">
                    {customMessage.length}/{MAX_INSCRIPTION_LENGTH}
                  </span>
                </div>
                <input
                  id="cake-inscription"
                  type="text"
                  maxLength={MAX_INSCRIPTION_LENGTH}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder="e.g., Happy Birthday Meera"
                  className="mt-1.5 h-11 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink placeholder:text-muted/60 focus:border-berry focus:outline-none sm:rounded-lg sm:text-sm"
                />
              </div>
            )}

            {/* Desktop inline Quantity + Add CTA (md+) */}
            <div className="mt-auto hidden items-center gap-3 pt-6 md:flex">
              <div className="inline-flex h-11 items-center overflow-hidden rounded-lg border border-ink/20 bg-paper">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="flex h-full w-10 items-center justify-center text-ink hover:bg-blush cursor-pointer"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="w-10 text-center text-sm font-semibold text-ink tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(stockCap, MAX_LINE_QUANTITY, q + 1))}
                  className="flex h-full w-10 items-center justify-center text-ink hover:bg-blush cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                disabled={isUnavailable}
                onClick={handleConfirm}
                className={`sheet-cta h-12 flex-1 rounded-full px-6 text-base font-semibold transition-colors duration-150 whitespace-nowrap ${
                  isUnavailable
                    ? 'bg-ink/20 text-muted cursor-not-allowed'
                    : 'bg-ink text-whip hover:bg-berry active:scale-[0.99] cursor-pointer'
                }`}
              >
                {isUnavailable ? (
                  'Sold out today'
                ) : (
                  <>
                    <span>Add to bag</span>
                    <span className="cut-rate">{formatINR(lineTotalPaise)}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Thumb-Zone Action Bar on Mobile (< md): always reachable without scrolling */}
        <div
          className="flex items-center gap-2.5 border-t border-ink/10 bg-whip px-4 py-3 md:hidden"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="inline-flex h-12 shrink-0 items-center overflow-hidden rounded-xl border border-ink/20 bg-paper">
            <button
              type="button"
              aria-label="Decrease quantity"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="flex h-full w-11 items-center justify-center text-ink active:bg-blush cursor-pointer"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="w-8 text-center text-sm font-bold text-ink tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              aria-label="Increase quantity"
              onClick={() => setQuantity((q) => Math.min(stockCap, MAX_LINE_QUANTITY, q + 1))}
              className="flex h-full w-11 items-center justify-center text-ink active:bg-blush cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            disabled={isUnavailable}
            onClick={handleConfirm}
            className={`sheet-cta h-12 flex-1 rounded-full px-4 text-base font-semibold transition-colors duration-150 whitespace-nowrap ${
              isUnavailable
                ? 'bg-ink/20 text-muted cursor-not-allowed'
                : 'bg-ink text-whip hover:bg-berry active:scale-[0.98] cursor-pointer'
            }`}
          >
            {isUnavailable ? (
              'Sold out today'
            ) : (
              <>
                <span>Add to bag</span>
                <span className="cut-rate">{formatINR(lineTotalPaise)}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}
