import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { CATEGORY_META, formatINR } from '../lib/pricing';
import { PRODUCT_IMAGE_CHOICES, resolveProductImage } from '../lib/productImages';
import type { Product, ProductVariant } from '../lib/types';
import { buildCartLineKey, useCartStore } from '../store/useCartStore';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product, variant: ProductVariant) => void;
}

export function ProductCard({ product, onSelect, onQuickAdd }: ProductCardProps) {
  const [failedUrl, setFailedUrl] = useState('');
  const original = resolveProductImage(product.imageUrl);
  const preview = PRODUCT_IMAGE_CHOICES.some(({ key }) => key === product.imageUrl)
    ? `/bakes/${product.imageUrl}.webp`
    : original;
  const imageSrc = failedUrl === preview ? original : preview;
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

  const activeVariant = product.variants.find((v) => v.id === activeVariantId) ?? product.variants[0];

  const allOutOfStock =
    !product.isAvailable ||
    (product.variants.length > 0 &&
      product.variants.every((v) => v.stockRemaining !== null && v.stockRemaining <= 0));

  const activeVariantOut =
    !product.isAvailable ||
    !activeVariant ||
    (activeVariant.stockRemaining !== null && activeVariant.stockRemaining <= 0);

  const defaultEggless = product.isVegan || product.isEgglessAvailable;
  const quickCartKey = activeVariant ? buildCartLineKey(activeVariant.id, defaultEggless, '') : '';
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
  const supportsCustomInscription = product.category === 'cool_cakes' || product.category === 'cakes';

  const renderActionControl = () => {
    if (allOutOfStock || activeVariantOut || !activeVariant) {
      return <span className="sold-label">Sold Out</span>;
    }

    if (qtyInCart > 0 && cartLine) {
      return (
        <div
          className="quantity-control"
          role="group"
          aria-label={`Quantity for ${product.name} ${activeVariant.label}`}
        >
          <button
            type="button"
            aria-label={`Decrease quantity for ${product.name}`}
            onClick={() => updateQuantity(cartLine.key, -1)}
            className="flex h-full w-9 items-center justify-center transition-colors hover:bg-ink active:bg-ink cursor-pointer sm:w-8"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="min-w-[1.5rem] text-center text-xs font-bold tabular-nums">{qtyInCart}</span>
          <button
            type="button"
            aria-label={`Increase quantity for ${product.name}`}
            onClick={() => updateQuantity(cartLine.key, 1)}
            className="flex h-full w-9 items-center justify-center transition-colors hover:bg-ink active:bg-ink cursor-pointer sm:w-8"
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
        className="add-button"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Add</span>
      </button>
    );
  };

  return (
    <article className="product-card-perf bake-card group">
      <button
        type="button"
        onClick={() => onSelect(product)}
        aria-label={`Customize ${product.name}`}
        className="bake-photo"
      >
        {failedUrl !== original ? (
          <img
            src={imageSrc}
            alt={product.name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailedUrl(imageSrc)}
            className={`h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] ${
              allOutOfStock ? 'opacity-65 grayscale-[30%]' : ''
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-petal p-6 text-center">
            <span className="font-bake text-lg text-ink">{product.name}</span>
            <span className="mt-1 text-xs text-muted">{categoryShort}</span>
          </div>
        )}

        {allOutOfStock && (
          <div className="absolute inset-0 flex items-end bg-gradient-to-t from-ink/75 via-ink/20 to-transparent p-4">
            <span className="text-xs font-semibold tracking-wide text-whip">
              Sold Out Today — Next Batch Tomorrow
            </span>
          </div>
        )}
      </button>

      <div className="bake-info">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
          <span
            aria-hidden="true"
            className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[2px] border ${
              isVeg ? 'border-sage-deep' : 'border-berry'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-sage-deep' : 'bg-berry'}`} />
          </span>
          <span>{categoryShort}</span>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-berry">{dietaryText}</span>
          <span aria-hidden="true">·</span>
          <span>{product.leadTimeHours >= 24 ? `${product.leadTimeHours}h Notice` : 'Same-Day'}</span>
        </div>

        <h3 className="mt-1.5 font-bake text-lg sm:text-xl font-semibold leading-tight text-ink">
          <button
            type="button"
            onClick={() => onSelect(product)}
            className="text-left transition-colors hover:text-berry cursor-pointer"
          >
            {product.name}
          </button>
        </h3>

        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{product.description}</p>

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
                  aria-pressed={selected}
                  disabled={variantOut}
                  onClick={() => setActiveVariantId(variant.id)}
                  className={`rounded-md border px-2.5 py-1 min-h-10 text-sm font-medium transition-colors whitespace-nowrap ${
                    variantOut
                      ? 'border-ink/10 text-muted/50 line-through cursor-not-allowed'
                      : selected
                        ? 'border-ink bg-ink text-whip cursor-pointer'
                        : 'border-ink/20 bg-paper text-ink hover:border-berry cursor-pointer'
                  }`}
                >
                  {variant.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="bake-price">
        <div className="flex flex-col">
          <span className="text-lg font-bold tabular-nums leading-none">{formatINR(netPricePaise)}</span>
          {product.variants.length === 1 && activeVariant?.label && activeVariant.label !== 'Standard' && (
            <span className="mt-1 text-[11px] text-muted">{activeVariant.label}</span>
          )}
        </div>

        <div className="bake-actions">
          {renderActionControl()}
          {!allOutOfStock && (
            <button
              type="button"
              onClick={() => onSelect(product)}
              aria-label={`Customize ${product.name}`}
              className="bake-details"
            >
              <span className="hidden sm:inline">
                {supportsCustomInscription ? 'Customize' : 'Details'}
              </span>
              <span className="sm:hidden">{supportsCustomInscription ? '+ Cake Note' : 'Details'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
