import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { CATEGORY_META, formatINR } from '../lib/pricing';
import { counterStill } from '../lib/counterImages';
import type { Product, ProductVariant } from '../lib/types';
import { buildCartLineKey, useCartStore } from '../store/useCartStore';

interface ProductCardProps {
  product: Product;
  index?: number;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product, variant: ProductVariant) => void;
}

const PLATE_TONE: Record<string, string> = {
  cool_cakes: 'petal',
  cakes: 'blush',
  pastries: 'rose',
  puffs: 'strawberry',
  breads: 'petal',
  biscuits: 'blush',
  snacks: 'rose',
};

export function ProductCard({ product, index = 0, onSelect, onQuickAdd }: ProductCardProps) {
  const [failedUrl, setFailedUrl] = useState('');
  const imageSrc = counterStill(product);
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

  const isChicken = product.name.toLowerCase().includes('chicken');
  const isVeg = (product.isVegan || product.isEgglessAvailable) && !isChicken;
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
  const plateWord = product.name.replace(/\s*\[.*\]$/, '').split(' ')[0];

  const renderActionControl = () => {
    if (allOutOfStock || activeVariantOut || !activeVariant) {
      return <span className="sold-label">Next batch tomorrow</span>;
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
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <span key={qtyInCart}>{qtyInCart}</span>
          <button
            type="button"
            aria-label={`Increase quantity for ${product.name}`}
            onClick={() => updateQuantity(cartLine.key, 1)}
          >
            <Plus size={16} aria-hidden="true" />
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
        <Plus size={16} aria-hidden="true" />
        <span>Add</span>
      </button>
    );
  };

  return (
    <article
      className="bake-card"
      data-out={allOutOfStock || undefined}
      style={{ '--i': Math.min(index, 9) } as React.CSSProperties}
    >
      <button
        type="button"
        onClick={() => onSelect(product)}
        aria-label={`Customize ${product.name}`}
        className="bake-photo"
      >
        {imageSrc && failedUrl !== imageSrc ? (
          <img
            src={imageSrc}
            alt={product.name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailedUrl(imageSrc)}
          />
        ) : (
          <span className="bake-plate" data-tone={PLATE_TONE[product.category] ?? 'petal'} aria-hidden="true">
            <span>{plateWord}</span>
          </span>
        )}

        {allOutOfStock && <span className="bake-out">Sold out today</span>}
      </button>

      <div className="bake-info">
        <div className="bake-title">
          <h3>{product.name}</h3>
          <p className="bake-price">
            <span>{formatINR(netPricePaise)}</span>
            {product.variants.length === 1 && activeVariant?.label && activeVariant.label !== 'Standard' && (
              <span className="bake-unit">{activeVariant.label}</span>
            )}
          </p>
        </div>

        <p className="bake-meta">
          <span className="diet-mark" data-veg={isVeg} aria-hidden="true" />
          <span className="diet">{dietaryText}</span>
          <span>{categoryShort}</span>
          <span>{product.leadTimeHours >= 24 ? `${product.leadTimeHours}h notice` : 'Same-day'}</span>
        </p>

        <p className="bake-desc">{product.description}</p>

        {product.variants.length > 1 && (
          <div className="bake-sizes" role="group" aria-label={`Sizes for ${product.name}`}>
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
                >
                  {variant.label}
                  <span className="size-rate">{formatINR(variant.pricePaise)}</span>
                </button>
              );
            })}
          </div>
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
            {supportsCustomInscription ? 'Customize' : 'Details'}
          </button>
        )}
      </div>
    </article>
  );
}
