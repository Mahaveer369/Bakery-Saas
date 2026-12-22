import { ArrowDown, List, MapPin, Truck } from 'lucide-react';
import { formatINR, SHOP_INFO } from '../lib/pricing';
import { counterImage } from '../lib/counterImages';
import type { Product, StoreConfig } from '../lib/types';

interface BakeryHeroProps {
  product?: Product;
  storeConfig: StoreConfig;
  isTe: boolean;
  onSelectProduct: (product: Product) => void;
  onBrowse: (mode: 'cards' | 'ledger') => void;
}

export function BakeryHero({ product, storeConfig, isTe, onSelectProduct, onBrowse }: BakeryHeroProps) {
  const promos = storeConfig.promoCodes.filter((promo) => promo.active !== false);
  const variant = product?.variants.find((v) => v.stockRemaining === null || v.stockRemaining > 0);
  const name = product?.name ?? 'Red Velvet Cool Cake';
  const firstCut =
    !product || product.slug === 'red-velvet-cool-cake' || product.imageUrl === 'red_velvet_cake';
  const lines = name === 'Red Velvet Cool Cake' ? ['Red Velvet', 'Cool Cake'] : [name];

  return (
    <div className="cut-opening">
      <section
        className={firstCut ? 'first-cut' : 'first-cut alternate-bake'}
        aria-labelledby="hero-title"
      >
        <figure className="cut-stage">
          {firstCut ? (
            <>
              <img
                className="cut-plate"
                fetchPriority="high"
                width="1280"
                height="720"
                src="/counter/first-cut.webp"
                alt="Red velvet cool cake with a slice lifted out on a silver server"
              />
              <img
                className="cut-slice"
                fetchPriority="high"
                width="1280"
                height="720"
                src="/counter/slice.webp"
                alt=""
              />
            </>
          ) : (
            <img className="cut-plate" fetchPriority="high" src={counterImage(product)} alt={name} />
          )}
        </figure>
        <div className="bakery-width cut-copy">
          <h1 id="hero-title">
            {lines.map((line, index) => (
              <span className="cut-line" key={line} style={{ '--line': index } as React.CSSProperties}>
                <span>{line}</span>
              </span>
            ))}
          </h1>
          <p className="cut-lede">
            {firstCut
              ? 'Chilled cocoa sponge under whipped cream cheese, handcrafted daily in Chirala.'
              : product?.description}
          </p>
          <div className="cut-actions">
            {product && (
              <button
                type="button"
                className="counter-button cut-order"
                onClick={() => onSelectProduct(product)}
                disabled={!variant || !product.isAvailable}
                aria-haspopup="dialog"
              >
                {variant && product.isAvailable ? (
                  <>
                    <span>
                      {isTe ? 'ఆర్డర్' : 'Order'} {variant.label.replace(/ Grams$/i, 'g')}
                    </span>
                    <span className="cut-rate">{formatINR(variant.pricePaise)}</span>
                  </>
                ) : (
                  'Sold out'
                )}
              </button>
            )}
            <button type="button" onClick={() => onBrowse('cards')} className="text-link">
              {isTe ? 'మెనూ చూడండి' : 'Explore menu'}
              <ArrowDown size={19} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
      <div className="counter-band">
        <div className="bakery-width counter-band-inner">
          <a href="#craft">
            <MapPin size={20} aria-hidden="true" />
            <span>
              <strong>Opp. HDFC Bank, {SHOP_INFO.shortLocation}</strong>
              <span>Daily {SHOP_INFO.hours}</span>
            </span>
          </a>
          <a href="#delivery">
            <Truck size={21} aria-hidden="true" />
            <span>
              <strong>
                {isTe ? 'చీరాల ఉచిత డెలివరీ' : 'Free Chirala delivery'} above{' '}
                {formatINR(storeConfig.freeDeliveryThresholdPaise)}
              </strong>
              {promos.length > 0 && (
                <span>
                  {isTe ? 'కోడ్స్' : 'Codes'}: {promos.slice(0, 2).map(({ code }) => code).join(' & ')}
                </span>
              )}
            </span>
          </a>
          <button type="button" onClick={() => onBrowse('ledger')} className="text-link rate-link">
            <List size={19} aria-hidden="true" />
            {isTe ? 'ధరల పట్టిక' : 'View rate card'}
          </button>
        </div>
      </div>
    </div>
  );
}
