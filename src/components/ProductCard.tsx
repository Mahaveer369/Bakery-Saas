import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatINR } from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
import type { Product, ProductVariant } from '../lib/types';
import { buildCartLineKey, useCartStore } from '../store/useCartStore';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product, variant: ProductVariant) => void;
}

function summarizeWeights(variants: ProductVariant[]): string {
  if (variants.length === 0) return '';
  if (variants.length === 1) {
    const label = variants[0].label;
    return label === 'Standard' ? '' : label.replace(/Grams/i, 'g').replace(/Kg/i, 'kg');
  }
  const labels = variants
    .slice(0, 2)
    .map((v) =>
      v.label
        .replace(/500\s*Grams/i, '500 g')
        .replace(/250\s*Grams/i, '250 g')
        .replace(/1\s*Kg/i, '1 kg')
        .replace(/Grams/i, 'g')
    );
  return labels.join(' or ');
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
  const netPricePaise = activeVariant?.pricePaise ?? 0;
  const weightSummary = summarizeWeights(product.variants);

  return (
    <article className="product-card-perf group flex flex-col">
      {/* Clean rounded photo with floating Add / Stepper */}
      <div className="relative aspect-[4/3.6] w-full overflow-hidden rounded-2xl bg-[#FDE9EE] ring-1 ring-[#3B1F27]/6">
        <button
          type="button"
          onClick={() => onSelect(product)}
          aria-label={`View ${product.name}`}
          className="block h-full w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D44A74] cursor-pointer"
        >
          {!imgFailed ? (
            <img
              src={resolveProductImage(product.imageUrl)}
              alt={product.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#FDE9EE] p-4 text-center">
              <span className="text-sm font-semibold text-[#3B1F27]">{product.name}</span>
            </div>
          )}
        </button>

        {/* Floating Add button or Berry stepper */}
        <div className="absolute right-2.5 bottom-2.5 z-10">
          {activeVariantOut || !activeVariant ? (
            <span className="inline-flex h-8 items-center rounded-full bg-white/95 px-3 text-[11px] font-semibold text-[#6E4A55] shadow-sm ring-1 ring-[#3B1F27]/10">
              Sold out
            </span>
          ) : qtyInCart > 0 && cartLine ? (
            <div
              className="inline-flex h-9 items-center overflow-hidden rounded-full bg-[#D44A74] text-white shadow-[0_6px_16px_rgba(212,74,116,0.35)]"
              role="group"
              aria-label={`Quantity for ${product.name}`}
            >
              <button
                type="button"
                aria-label={`Decrease quantity for ${product.name}`}
                onClick={() => updateQuantity(cartLine.key, -1)}
                className="flex h-full w-8 items-center justify-center hover:bg-[#B5355D] cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-[1.25rem] text-center text-xs font-bold tabular-nums">
                {qtyInCart}
              </span>
              <button
                type="button"
                aria-label={`Increase quantity for ${product.name}`}
                onClick={() => updateQuantity(cartLine.key, 1)}
                className="flex h-full w-8 items-center justify-center hover:bg-[#B5355D] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onQuickAdd(product, activeVariant)}
              aria-label={`Add ${product.name} (${activeVariant.label}) to bag`}
              className="inline-flex h-9 items-center justify-center rounded-full bg-white px-4 text-xs font-bold text-[#3B1F27] shadow-[0_4px_14px_rgba(59,31,39,0.16)] ring-1 ring-[#3B1F27]/8 transition-colors hover:bg-[#D44A74] hover:text-white active:scale-[0.97] cursor-pointer whitespace-nowrap"
            >
              Add
            </button>
          )}
        </div>
      </div>

      {/* Minimal, crisp text below photo matching attached mockup */}
      <div className="pt-2.5 flex flex-col gap-0.5">
        <h3 className="text-[14px] font-semibold leading-snug text-[#3B1F27] sm:text-[15px]">
          <button
            type="button"
            onClick={() => onSelect(product)}
            className="text-left transition-colors hover:text-[#B5355D] cursor-pointer line-clamp-2"
          >
            {product.name}
          </button>
        </h3>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-[14px] font-bold text-[#3B1F27] tabular-nums sm:text-[15px]">
              {formatINR(netPricePaise)}
            </span>
            {weightSummary && (
              <span className="truncate text-[11px] font-medium text-[#6E4A55] sm:text-xs">
                {weightSummary}
              </span>
            )}
          </div>

          {/* Standard Indian Veg / Non-Veg square indicator */}
          <span
            title={isVeg ? 'Eggless / Vegetarian' : 'Contains egg or non-veg'}
            aria-label={isVeg ? 'Vegetarian / Eggless' : 'Non-Veg / With Egg'}
            className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
              isVeg ? 'border-[#1F7A3E]' : 'border-[#9B2C2C]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isVeg ? 'bg-[#1F7A3E]' : 'bg-[#9B2C2C]'
              }`}
            />
          </span>
        </div>
      </div>
    </article>
  );
}
