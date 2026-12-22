import { CakeSlice, Clock, MessageCircle, Phone } from 'lucide-react';
import { buildWhatsAppUrl, formatINR, SERVICEABLE_PIN_ZONES, SHOP_INFO } from '../lib/pricing';
import type { StoreConfig } from '../lib/types';

interface BakeryDetailsProps {
  storeConfig: StoreConfig;
  isTe: boolean;
  onOpenBulkInquiry?: () => void;
}

export function BakeryDetails({ storeConfig, isTe, onOpenBulkInquiry }: BakeryDetailsProps) {
  const promos = storeConfig.promoCodes.filter((promo) => promo.active !== false);
  return (
    <div className="bakery-details">
      <div className="bakery-width">
        <h2>Fresh batches from dawn, opposite HDFC Bank in Chirala.</h2>
        <div className="bake-stories">
          <section>
            <img
              src="/counter/strawberry_cake.webp"
              alt="Strawberry cool cake with whipped cream, cut to show the sponge"
              loading="lazy"
              width="504"
              height="504"
            />
            <h3>Chilled cool cakes and 100% eggless celebration sponges</h3>
            <p>
              Red Velvet, Black Forest, Blueberry, Mango, Green Apple, Butterscotch, and Chocolate cool
              cakes whipped fresh in 500g and 1 Kg with dedicated eggless options.
            </p>
          </section>
          <section>
            <img
              src="/counter/paneer_puff.webp"
              alt="Paneer puffs split open on a silver plate"
              loading="lazy"
              width="504"
              height="504"
            />
            <h3>Hot oven puffs, Osmania biscuits and evening snacks</h3>
            <p>
              Flaky paneer, curry, egg, chicken, boost, and sweet puffs leave the deck hot every hour
              alongside Osmania, Karachi, ragi, butter biscuits, dilpasand, tea rusks, and crispy gottalu.
            </p>
          </section>
        </div>
      </div>
      <div className="counter-info" id="craft">
        <div className="bakery-width counter-grid">
          <section className="visit-card">
            <h3>Visit or call our Chirala counter</h3>
            <p className="visit-address">{SHOP_INFO.fullAddress}</p>
            <p className="visit-hours">
              <Clock size={18} aria-hidden="true" />
              Open daily {SHOP_INFO.hours}
            </p>
            <div className="visit-actions">
              <a href={`tel:+91${SHOP_INFO.phoneRaw}`} className="counter-button">
                <Phone size={18} aria-hidden="true" />
                {SHOP_INFO.phone}
              </a>
              <a
                className="quiet-button"
                href={buildWhatsAppUrl(
                  `Hi ${SHOP_INFO.name}! I have a question about today's fresh menu or cake availability.`
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={18} aria-hidden="true" />
                WhatsApp counter
              </a>
            </div>
          </section>
          <section id="delivery" className="delivery-card">
            <h3>Chirala delivery and pickup</h3>
            <p>
              Free Chirala delivery above {formatINR(storeConfig.freeDeliveryThresholdPaise)}. Pickup is
              always free.
            </p>
            <details>
              <summary>Delivery areas and PIN codes</summary>
              <dl className="pin-list">
                {Object.entries(SERVICEABLE_PIN_ZONES).map(([pin, zone]) => (
                  <div key={pin}>
                    <dt>{pin}</dt>
                    <dd>{zone.area}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </section>
          {promos.length > 0 && (
            <section className="promo-card">
              <h3>{isTe ? 'కోడ్స్' : 'Promo codes'}</h3>
              <dl className="promo-list">
                {promos.map((promo) => (
                  <div key={promo.code}>
                    <dt>{promo.code}</dt>
                    <dd>{promo.label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {onOpenBulkInquiry && (
            <section className="bulk-card">
              <h3>Custom and bulk orders</h3>
              <button type="button" className="counter-button" onClick={onOpenBulkInquiry}>
                <CakeSlice size={18} aria-hidden="true" />
                <span>{isTe ? 'బల్క్ / కస్టమ్ కేక్ ఆర్డర్' : 'Request a custom cake'}</span>
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
