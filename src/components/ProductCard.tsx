import { useRef, useState } from 'react';
import { AddMark } from './AddMark';
import { bakePhoto } from '../lib/counterImages';
import { dietOf, displayName, firstInStock, type Lang, sizesLine } from '../lib/display';
import { formatINR, MAX_LINE_QUANTITY } from '../lib/pricing';
import type { Product, ProductVariant } from '../lib/types';
import { buildCartLineKey, useCartStore } from '../store/useCartStore';
import { Stepper } from './Stepper';

export interface BakeHandlers {
  onSelect: (product: Product, picture: HTMLImageElement | null) => void;
  onQuickAdd: (product: Product, variant: ProductVariant, picture: HTMLImageElement | null) => void;
}

interface ProductCardProps extends BakeHandlers {
  product: Product;
  lang: Lang;
  /** Tiles on the first screen load their picture straight away. */
  eager?: boolean;
  sizes?: string;
  /** One step below the heading above the tiles. */
  heading?: 'h2' | 'h3';
}

export function ProductCard({ product, lang, eager, sizes = '(min-width: 64rem) 250px, 40vw', heading: Heading = 'h3', onSelect, onQuickAdd }: ProductCardProps) {
  const [failedSrc, setFailedSrc] = useState('');
  const picture = useRef<HTMLImageElement>(null);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const t = (en: string, te: string) => (lang === 'te' ? te : en);

  const photo = bakePhoto(product);
  const name = displayName(product.name, lang);
  const diet = dietOf(product);
  const variant = firstInStock(product);
  const severalSizes = product.variants.length > 1;
  const priced = variant ?? product.variants[0];
  const key = variant ? buildCartLineKey(variant.id, product.isVegan || product.isEgglessAvailable, '') : '';
  const quantity = useCartStore((s) => (severalSizes ? 0 : (s.items.find((i) => i.key === key)?.quantity ?? 0)));

  return (
    <article className="tile" data-out={!variant || undefined}>
      <div className="tile-pic">
        {photo && failedSrc !== photo.src ? (
          <img
            ref={picture}
            {...photo}
            sizes={photo.srcSet ? sizes : undefined}
            alt=""
            width="320"
            height="320"
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(photo.src)}
          />
        ) : (
          <span className="tile-blank" aria-hidden="true">
            {name.split(' ')[0]}
          </span>
        )}
        {!variant ? (
          <span className="tile-gone">{t('Sold out today', 'ఈరోజు అయిపోయింది')}</span>
        ) : quantity > 0 ? (
          <Stepper
            className="tile-add"
            name={name}
            quantity={quantity}
            lang={lang}
            removes={quantity === 1}
            canAdd={quantity < Math.min(MAX_LINE_QUANTITY, variant.stockRemaining ?? MAX_LINE_QUANTITY)}
            onLess={() => updateQuantity(key, -1)}
            onMore={() => updateQuantity(key, 1)}
          />
        ) : (
          <button
            type="button"
            className="tile-add add"
            aria-label={severalSizes ? t(`Add ${name}, choose a size`, `${name}, సైజు ఎంచుకోండి`) : t(`Add ${name} to bag`, `${name} బ్యాగ్‌లో వేయండి`)}
            aria-haspopup={severalSizes ? 'dialog' : undefined}
            onClick={() => (severalSizes ? onSelect(product, picture.current) : onQuickAdd(product, variant, picture.current))}
          >
            <AddMark />
          </button>
        )}
      </div>
      <Heading className="tile-name">
        <button type="button" aria-haspopup="dialog" onClick={() => onSelect(product, picture.current)}>
          {name}
        </button>
      </Heading>
      <p className="tile-line">
        <strong className="nums">{priced ? formatINR(priced.pricePaise) : ''}</strong>
        <span className="tile-size">{sizesLine(product, lang)}</span>
        <span className="mark" data-veg={diet.veg} role="img" aria-label={t(diet.label, diet.te)} />
      </p>
    </article>
  );
}
