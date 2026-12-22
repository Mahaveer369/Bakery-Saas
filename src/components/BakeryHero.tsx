import { ArrowDown, ArrowUpRight, Clock, MapPin, Truck } from 'lucide-react';
import cakeStand from '../assets/images/velvet-stand.webp';
import { formatINR, SHOP_INFO } from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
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
  const variant = product?.variants[0];
  const cutout = !product || product.imageUrl === 'red_velvet_cake';

  return (
    <section className="bakery-hero" aria-labelledby="hero-title">
      <div className="bakery-width hero-layout">
        <div className="hero-copy">
          <div className="hero-location">
            <a href="#craft">
              <MapPin size={17} />
              Opp. HDFC Bank, {SHOP_INFO.shortLocation}
            </a>
            <span>
              <Clock size={16} />
              Daily {SHOP_INFO.hours}
            </span>
          </div>
          <h1 id="hero-title" className="ts-title">
            Chirala’s
            <br />
            favourite{' '}
            <span>
              bakes.
              <svg viewBox="0 0 220 22" fill="none" aria-hidden="true">
                <path d="M3 18Q84 -5 214 10Q218 11 211 12Q94 6 5 21Z" fill="currentColor" />
              </svg>
            </span>
          </h1>
          <p>
            Fresh 500g &amp; 1 Kg cool cakes, 100% eggless celebration sponges, hot oven puffs, Osmania
            biscuits &amp; snacks straight from {SHOP_INFO.name}.
          </p>
          <div className="hero-actions">
            <button type="button" onClick={() => onBrowse('cards')} className="ts-button">
              <span>{isTe ? 'మెనూ చూడండి' : 'Explore menu'}</span>
              <ArrowDown size={19} />
            </button>
            <button type="button" onClick={() => onBrowse('ledger')} className="rate-link">
              {isTe ? 'ధరల పట్టిక' : 'View rate card'}
            </button>
          </div>
        </div>
        <figure className="cake-stage">
          <svg className="cake-flourish" viewBox="0 0 540 420" fill="none" aria-hidden="true">
            <g stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M65 103Q47 96 34 97M83 80Q67 62 57 57M110 64Q105 46 105 33" />
              <path d="M441 72C389 22 446 10 447 49C479 3 507 59 441 72Z" strokeWidth="4" />
              <path d="M481 287Q500 295 514 294M469 301L491 326" />
            </g>
          </svg>
          <img
            fetchPriority="high"
            className={cutout ? 'cake-cutout' : 'cake-photo'}
            src={cutout ? cakeStand : resolveProductImage(product.imageUrl)}
            alt={product?.name ?? 'Red Velvet Cool Cake'}
          />
          {product && variant && (
            <figcaption>
              <button type="button" onClick={() => onSelectProduct(product)} className="cake-order">
                <span>
                  <strong>{product.name}</strong>
                  {variant.label} · {formatINR(variant.pricePaise)}
                </span>
                <span className="cake-open">
                  <span className="sr-only">Order Now</span>
                  <ArrowUpRight size={20} />
                </span>
              </button>
            </figcaption>
          )}
        </figure>
        <div className="hero-delivery">
          <span>
            <Truck size={18} />
            {isTe ? 'చీరాల ఉచిత డెలివరీ' : 'Free Chirala Delivery'} above{' '}
            {formatINR(storeConfig.freeDeliveryThresholdPaise)}
          </span>
          {promos.length > 0 && (
            <a href="#delivery">
              {isTe ? 'కోడ్స్' : 'Codes'}:{' '}
              <b>
                {promos
                  .slice(0, 2)
                  .map(({ code }) => code)
                  .join(' & ')}
              </b>
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
