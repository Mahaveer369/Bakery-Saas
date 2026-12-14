import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { CATEGORY_META, formatINR } from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
import type { Product, ProductVariant } from '../lib/types';
import { buildCartLineKey, useCartStore } from '../store/useCartStore';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product, variant: ProductVariant) => void;
}

export function ProductCard({ product, onSelect, onQuickAdd }: ProductCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [activeVariantId, setActiveVariantId] = useState<string>(
    () =>
      product.variants.find((v) => v.stockRemaining === null || v.stockRemaining > 0)?.id ??
      product.variants[0]?.id ??
      ''
  );

  const items = useCartStore((s) => s.items);
  const updateQuantity = useCartStore((s) => s.updateQuantity);

  useEffect(() => {
    if (!product.variants.some((v) => v.id === activeVariantId)) {
      setActiveVariantId(product.variants[0]?.id ?? '');
    }
  }, [product.variants, activeVariantId]);

  const activeVariant =
    product.variants.find((v) => v.id === activeVariantId) ?? product.variants[0];

  const allOutOfStock =
    !product.isAvailable ||
    (product.variants.length > 0 &&
      product.variants.every((v) => v.stockRemaining !== null && v.stockRemaining <= 0));

  const activeVariantOut =
    !product.isAvailable ||
    !activeVariant ||
    (activeVariant.stockRemaining !== null && activeVariant.stockRemaining <= 0);

  const defaultEggless = product.isVegan || product.isEgglessAvailable;
  const quickCartKey = activeVariant
    ? buildCartLineKey(activeVariant.id, defaultEggless, '')
    : '';
  const cartLine = quickCartKey ? items.find((i) => i.key === quickCartKey) : undefined;
  const qtyInCart = cartLine?.quantity ?? 0;

  const isVeg = product.isVegan || product.isEgglessAvailable;
  const isChicken = product.name.toLowerCase().includes('chicken');
  const dietaryText = product.isVegan
    ? 'Vegan'
    : product.isEgglessAvailable
      ? 'Eggless'
      : isChicken
        ? 'Non-Veg'
        : 'With Egg';

  const categoryShort = CATEGORY_META[product.category]?.shortLabel ?? product.category;
  const netPricePaise = activeVariant?.pricePaise ?? 0;
  const supportsCustomInscription =
    product.category === 'cool_cakes' || product.category === 'cakes';

  const renderActionControl = (mobileCompact = false) => {
    if (allOutOfStock || activeVariantOut || !activeVariant) {
      return (
        <span
          className={`inline-flex items-center justify-center rounded-xl border border-[#2C1E1A]/15 bg-[#FAF7F2] px-3 text-[11px] font-semibold text-[#6A5850] ${
            mobileCompact ? 'h-9 w-full' : 'py-1.5'
          }`}
        >
          Sold Out
        </span>
      );
    }

    if (qtyInCart > 0 && cartLine) {
      return (
        <div
          className={`inline-flex items-center justify-between overflow-hidden rounded-xl border border-[#B85D3B] bg-[#B85D3B] text-[#FAF7F2] shadow-xs sm:rounded-lg ${
            mobileCompact ? 'h-9 w-full' : 'h-9'
          }`}
          role="group"
          aria-label={`Quantity for ${product.name} ${activeVariant.label}`}
        >
          <button
            type="button"
            aria-label={`Decrease quantity for ${product.name}`}
            onClick={() => updateQuantity(cartLine.key, -1)}
            className="flex h-full w-9 items-center justify-center transition-colors hover:bg-[#9B4B2E] active:bg-[#9B4B2E] cursor-pointer sm:w-8"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="min-w-[1.5rem] text-center text-xs font-bold tabular-nums">
            {qtyInCart}
          </span>
          <button
            type="button"
            aria-label={`Increase quantity for ${product.name}`}
            onClick={() => updateQuantity(cartLine.key, 1)}
            className="flex h-full w-9 items-center justify-center transition-colors hover:bg-[#9B4B2E] active:bg-[#9B4B2E] cursor-pointer sm:w-8"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => onQuickAdd(product, activeVariant)}
        aria-label={`Add ${product.name} (${activeVariant.label}) to bag`}
        className={`inline-flex items-center justify-center gap-1 rounded-xl bg-[#B85D3B] text-xs font-semibold tracking-wide text-[#FAF7F2] shadow-xs transition-colors duration-150 hover:bg-[#9B4B2E] active:scale-[0.98] cursor-pointer whitespace-nowrap sm:rounded-lg ${
          mobileCompact ? 'h-9 w-full px-3' : 'h-9 px-4'
        }`}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Add</span>
      </button>
    );
  };

  return (
    <article className="product-card-perf group rounded-2xl border border-[#2C1E1A]/8 bg-white p-3 shadow-[0_1px_2px_rgba(44,30,26,0.03)] sm:rounded-none sm:border-0 sm:bg-[#FAF7F2] sm:p-0 sm:shadow-none sm:flex sm:flex-col">
      {/* MOBILE THUMB-FIRST ORDERING CARD (< sm): info left + appetizing square thumbnail & anchored Add/stepper on right thumb edge */}
      <div className="flex items-start gap-3 sm:hidden">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6A5850]">
            {/* Classic Indian Veg / Non-Veg dietary square marker */}
            <span
              aria-hidden="true"
              className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
                isVeg ? 'border-[#4F614C]' : 'border-[#A63A24]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isVeg ? 'bg-[#4F614C]' : 'bg-[#A63A24]'
                }`}
              />
            </span>
            <span className={isVeg ? 'font-medium text-[#4F614C]' : 'font-medium text-[#A63A24]'}>
              {dietaryText}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{categoryShort}</span>
          </div>

          <h3 className="mt-1 font-serif-editorial text-[16px] font-semibold leading-snug text-[#2C1E1A]">
            <button
              type="button"
              onClick={() => onSelect(product)}
              className="text-left hover:text-[#B85D3B] cursor-pointer"
            >
              {product.name}
            </button>
          </h3>

          <div className="mt-1 flex items-baseline gap-2">
            <p className="text-[15px] font-bold text-[#2C1E1A] tabular-nums leading-none">
              {formatINR(netPricePaise)}
            </p>
            {product.variants.length === 1 && activeVariant?.label && activeVariant.label !== 'Standard' && (
              <span className="text-[11px] text-[#6A5850]">{activeVariant.label}</span>
            )}
          </div>

          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#6A5850]">
            {product.description}
          </p>

          {(product.variants.length > 1 || (supportsCustomInscription && !allOutOfStock)) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {product.variants.length > 1 && (
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={`Sizes for ${product.name}`}
                >
                  {product.variants.map((variant) => {
                    const selected = activeVariant?.id === variant.id;
                    const variantOut = variant.stockRemaining !== null && variant.stockRemaining <= 0;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={variantOut}
                        onClick={() => setActiveVariantId(variant.id)}
                        className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          variantOut
                            ? 'border-[#2C1E1A]/10 text-[#6A5850]/50 line-through cursor-not-allowed'
                            : selected
                              ? 'border-[#2C1E1A] bg-[#2C1E1A] text-[#FAF7F2] cursor-pointer'
                              : 'border-[#2C1E1A]/18 bg-[#FAF7F2] text-[#2C1E1A] cursor-pointer'
                        }`}
                      >
                        {variant.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {supportsCustomInscription && !allOutOfStock && (
                <button
                  type="button"
                  onClick={() => onSelect(product)}
                  className="min-h-[32px] rounded-lg border border-dashed border-[#B85D3B]/45 bg-[#B85D3B]/[0.05] px-2.5 py-1 text-[11px] font-semibold text-[#B85D3B] cursor-pointer whitespace-nowrap"
                >
                  + Cake Note
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Thumb Column: square photo + anchored Add / Stepper */}
        <div className="flex w-[108px] shrink-0 flex-col items-center">
          <button
            type="button"
            onClick={() => onSelect(product)}
            aria-label={`Customize ${product.name}`}
            className="relative h-[104px] w-[108px] overflow-hidden rounded-xl bg-[#F3EDE3] text-left cursor-pointer"
          >
            {!imgFailed ? (
              <img
                src={resolveProductImage(product.imageUrl)}
                alt={product.name}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className={`h-full w-full object-cover ${
                  allOutOfStock ? 'opacity-65 grayscale-[35%]' : ''
                }`}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#EFE8DC] p-2 text-center">
                <span className="font-serif-editorial text-xs text-[#2C1E1A]">{product.name}</span>
              </div>
            )}
            {allOutOfStock && (
              <div className="absolute inset-x-0 bottom-0 bg-[#2C1E1A]/80 px-1.5 py-1 text-center text-[10px] font-semibold text-[#FAF7F2]">
                Sold Out
              </div>
            )}
          </button>

          <div className="-mt-3.5 z-10 w-[96px]">
            {renderActionControl(true)}
          </div>
        </div>
      </div>

      {/* DESKTOP & TABLET EDITORIAL 4:5 CARD (sm+) */}
      <div className="hidden sm:flex sm:flex-1 sm:flex-col">
        <button
          type="button"
          onClick={() => onSelect(product)}
          aria-label={`Customize ${product.name}`}
          className="relative aspect-[4/5] w-full overflow-hidden rounded-xl bg-[#F3EDE3] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B85D3B] cursor-pointer"
        >
          {!imgFailed ? (
            <img
              src={resolveProductImage(product.imageUrl)}
              alt={product.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className={`h-full w-full object-cover transition-transform duration-300 ease-out will-change-transform group-hover:scale-[1.03] ${
                allOutOfStock ? 'opacity-65 grayscale-[30%]' : ''
              }`}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#EFE8DC] p-6 text-center">
              <span className="font-serif-editorial text-lg text-[#2C1E1A]">{product.name}</span>
              <span className="mt-1 text-xs text-[#6A5850]">{categoryShort}</span>
            </div>
          )}

          {allOutOfStock && (
            <div className="absolute inset-0 flex items-end bg-gradient-to-t from-[#2C1E1A]/75 via-[#2C1E1A]/20 to-transparent p-4">
              <span className="text-xs font-semibold tracking-wide text-[#FAF7F2]">
                Sold Out Today — Next Batch Tomorrow
              </span>
            </div>
          )}
        </button>

        <div className="flex flex-1 flex-col pt-3.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6A5850]">
            <span
              aria-hidden="true"
              className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[2px] border ${
                isVeg ? 'border-[#4F614C]' : 'border-[#A63A24]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isVeg ? 'bg-[#4F614C]' : 'bg-[#A63A24]'
                }`}
              />
            </span>
            <span>{categoryShort}</span>
            <span aria-hidden="true">·</span>
            <span className={isVeg ? 'font-medium text-[#4F614C]' : 'font-medium text-[#A63A24]'}>
              {dietaryText}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {product.leadTimeHours >= 24 ? `${product.leadTimeHours}h Notice` : 'Same-Day'}
            </span>
          </div>

          <h3 className="mt-1.5 font-serif-editorial text-xl font-medium leading-snug text-[#2C1E1A]">
            <button
              type="button"
              onClick={() => onSelect(product)}
              className="text-left transition-colors hover:text-[#B85D3B] cursor-pointer"
            >
              {product.name}
            </button>
          </h3>

          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#6A5850]">
            {product.description}
          </p>

          {product.variants.length > 1 && (
            <div
              className="mt-3 flex flex-wrap gap-1.5"
              role="group"
              aria-label={`Sizes for ${product.name}`}
            >
              {product.variants.map((variant) => {
                const selected = activeVariant?.id === variant.id;
                const variantOut = variant.stockRemaining !== null && variant.stockRemaining <= 0;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={variantOut}
                    onClick={() => setActiveVariantId(variant.id)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      variantOut
                        ? 'border-[#2C1E1A]/10 text-[#6A5850]/50 line-through cursor-not-allowed'
                        : selected
                          ? 'border-[#2C1E1A] bg-[#2C1E1A] text-[#FAF7F2] cursor-pointer'
                          : 'border-[#2C1E1A]/20 bg-white text-[#2C1E1A] hover:border-[#B85D3B] cursor-pointer'
                    }`}
                  >
                    {variant.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#2C1E1A]/10 pt-3.5 mt-4">
            <div className="flex flex-col">
              <span className="text-lg font-bold text-[#2C1E1A] tabular-nums leading-none">
                {formatINR(netPricePaise)}
              </span>
              {product.variants.length === 1 && activeVariant?.label && activeVariant.label !== 'Standard' && (
                <span className="mt-1 text-[11px] text-[#6A5850]">{activeVariant.label}</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {renderActionControl()}
              {!allOutOfStock && (
                <button
                  type="button"
                  onClick={() => onSelect(product)}
                  aria-label={`Customize ${product.name}`}
                  className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-white px-3 text-xs font-semibold tracking-wide text-[#2C1E1A] transition-colors duration-150 hover:border-[#2C1E1A] cursor-pointer whitespace-nowrap"
                >
                  {supportsCustomInscription ? 'Customize' : 'Details'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
