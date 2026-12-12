import { useEffect, useState } from 'react';
import { Clock, Minus, Plus, X } from 'lucide-react';
import {
  CATEGORY_META,
  formatINR,
  MAX_INSCRIPTION_LENGTH,
  MAX_LINE_QUANTITY,
  SHOP_INFO,
} from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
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

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customizer-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#2C1E1A]/55 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="animate-fade-up relative grid max-h-[92vh] w-full max-w-4xl grid-cols-1 overflow-y-auto rounded-t-2xl bg-[#FAF7F2] shadow-2xl sm:rounded-2xl md:grid-cols-12"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product customizer"
          className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-[#FAF7F2]/95 text-[#2C1E1A] shadow-sm transition-colors hover:bg-[#2C1E1A] hover:text-[#FAF7F2] sm:right-4 sm:top-4 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Left: realistic food photography + illustration caption */}
        <div className="relative bg-[#F3EDE3] md:col-span-5">
          {!imgFailed ? (
            <img
              src={resolveProductImage(product.imageUrl)}
              alt={product.name}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-56 w-full object-cover sm:h-72 md:h-full"
            />
          ) : (
            <div className="flex h-48 items-center justify-center p-6 text-center md:h-full">
              <span className="font-serif-editorial text-xl text-[#2C1E1A]">{product.name}</span>
            </div>
          )}
          <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2C1E1A]/80 to-transparent px-4 pt-8 pb-2.5 text-[10px] leading-snug text-[#FAF7F2]/90">
            {SHOP_INFO.imageDisclaimer}
          </p>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="flex flex-col p-5 sm:p-8 md:col-span-7">
          <div className="pr-10">
            <p className="text-xs font-medium text-[#4F614C]">
              {[
                CATEGORY_META[product.category]?.label,
                product.isVegan
                  ? '100% Plant-Based'
                  : product.isEgglessAvailable
                    ? 'Eggless Available'
                    : product.name.toLowerCase().includes('chicken')
                      ? 'Non-Veg'
                      : 'With Egg',
                product.tastingNotes || null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <h2
              id="customizer-title"
              className="mt-2 font-serif-editorial text-2xl font-semibold text-[#2C1E1A] sm:text-3xl"
            >
              {product.name}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#6A5850]">{product.description}</p>
          </div>

          {/* Lead-time notice */}
          <div className="mt-5 flex items-start gap-2.5 border-y border-[#2C1E1A]/10 py-3 text-xs text-[#6A5850]">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#B85D3B]" aria-hidden="true" />
            <span>
              {product.leadTimeHours >= 24
                ? `Handcrafted to order — requires at least ${product.leadTimeHours} hours notice before your delivery or pickup slot.`
                : `Baked fresh daily in small batches — eligible for same-day slots (${product.leadTimeHours}h prep).`}
            </span>
          </div>

          {/* Variant Selector */}
          <fieldset className="mt-5">
            <legend className="text-xs font-semibold tracking-wide text-[#2C1E1A]">
              Choose Size / Pack
            </legend>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                    className={`flex flex-col rounded-xl border p-3.5 text-left transition-colors duration-150 ${
                      variantOut
                        ? 'border-[#2C1E1A]/10 bg-[#F3EDE3]/60 opacity-55 cursor-not-allowed'
                        : isSelected
                          ? 'border-[#B85D3B] bg-[#B85D3B]/[0.06] cursor-pointer'
                          : 'border-[#2C1E1A]/15 bg-white hover:border-[#2C1E1A]/40 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#2C1E1A]">{variant.label}</span>
                      <span className="text-sm font-bold text-[#2C1E1A] tabular-nums">
                        {formatINR(variant.pricePaise)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#6A5850]">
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
            <fieldset className="mt-5">
              <legend className="text-xs font-semibold tracking-wide text-[#2C1E1A]">
                Preparation Style
              </legend>
              <div className="mt-2 inline-flex rounded-lg border border-[#2C1E1A]/15 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setIsEggless(true)}
                  className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isEggless
                      ? 'bg-[#4F614C] text-[#FAF7F2]'
                      : 'text-[#6A5850] hover:text-[#2C1E1A]'
                  }`}
                >
                  Eggless
                </button>
                <button
                  type="button"
                  onClick={() => setIsEggless(false)}
                  className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    !isEggless
                      ? 'bg-[#2C1E1A] text-[#FAF7F2]'
                      : 'text-[#6A5850] hover:text-[#2C1E1A]'
                  }`}
                >
                  Classic (With Egg)
                </button>
              </div>
            </fieldset>
          )}

          {/* Optional Cake Plaque Inscription */}
          {supportsInscription && (
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="cake-inscription"
                  className="text-xs font-semibold tracking-wide text-[#2C1E1A]"
                >
                  Chocolate Plaque Inscription (Optional)
                </label>
                <span className="text-xs text-[#6A5850] tabular-nums">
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
                className="mt-2 w-full rounded-lg border border-[#2C1E1A]/20 bg-white px-3.5 py-2.5 text-sm text-[#2C1E1A] placeholder:text-[#6A5850]/60 focus:border-[#B85D3B] focus:outline-none"
              />
            </div>
          )}

          {/* Quantity Stepper + Primary Add CTA */}
          <div className="mt-auto flex flex-col gap-3 pt-6 sm:flex-row sm:items-center">
            <div className="inline-flex h-11 items-center overflow-hidden rounded-lg border border-[#2C1E1A]/20 bg-white">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="flex h-full w-10 items-center justify-center text-[#2C1E1A] hover:bg-[#F3EDE3] cursor-pointer"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="w-10 text-center text-sm font-semibold text-[#2C1E1A] tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => setQuantity((q) => Math.min(stockCap, MAX_LINE_QUANTITY, q + 1))}
                className="flex h-full w-10 items-center justify-center text-[#2C1E1A] hover:bg-[#F3EDE3] cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              disabled={isUnavailable}
              onClick={handleConfirm}
              className={`h-11 flex-1 rounded-lg px-6 text-sm font-semibold tracking-wide transition-colors duration-150 whitespace-nowrap ${
                isUnavailable
                  ? 'bg-[#2C1E1A]/20 text-[#6A5850] cursor-not-allowed'
                  : 'bg-[#B85D3B] text-[#FAF7F2] hover:bg-[#9B4B2E] active:scale-[0.99] cursor-pointer'
              }`}
            >
              {isUnavailable ? 'Sold Out Today' : `Add to Bag — ${formatINR(lineTotalPaise)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
