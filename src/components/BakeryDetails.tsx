import { CakeSlice, Clock, MessageCircle, Phone } from 'lucide-react';
import { buildWhatsAppUrl, formatINR, SERVICEABLE_PIN_ZONES, SHOP_INFO } from '../lib/pricing';
import { HERO_FEATURE_IMAGES, PRODUCT_IMAGE_MAP } from '../lib/productImages';
import type { StoreConfig } from '../lib/types';

interface BakeryDetailsProps {
  storeConfig: StoreConfig;
  isTe: boolean;
  onOpenBulkInquiry?: () => void;
}

export function BakeryDetails({ storeConfig, isTe, onOpenBulkInquiry }: BakeryDetailsProps) {
  return (
    <div className="bakery-details">
      <div className="bakery-width">
        <h2>Fresh batches from dawn, honest rates at every counter.</h2>
        <div className="bake-stories">
          <section>
            <img
              src={PRODUCT_IMAGE_MAP.strawberry_cake}
              alt="Strawberry cool cake with whipped cream"
              loading="lazy"
            />
            <h3>01. Chilled Cool Cakes &amp; 100% Eggless Celebration Sponges</h3>
            <p>
              Red Velvet, Black Forest, Blueberry, Mango, Green Apple, Butterscotch, and Chocolate cool
              cakes whipped fresh in 500g and 1 Kg with dedicated eggless options.
            </p>
          </section>
          <section>
            <img
              src={HERO_FEATURE_IMAGES.secondary}
              alt="Fresh golden puffs baked hot at Gurukrupa Bakery Chirala"
              loading="lazy"
            />
            <h3>02. Hot Oven Puffs, Osmania Biscuits &amp; Evening Snacks</h3>
            <p>
              Flaky paneer, curry, egg, chicken, boost, and sweet puffs leave the deck hot every hour
              alongside Osmania, Karachi, ragi, butter biscuits, dilpasand, tea rusks, and crispy gottalu.
            </p>
          </section>
        </div>
        <div className="counter-info" id="craft">
          <section>
            <h3>03. Visit or Call Our Chirala Counter</h3>
            <p>{SHOP_INFO.fullAddress}</p>
            <p className="flex items-center gap-2">
              <Clock size={17} />
              Open daily {SHOP_INFO.hours}
            </p>
            <div className="mt-4 flex flex-wrap gap-4">
              <a href={`tel:+91${SHOP_INFO.phoneRaw}`}>
                <Phone size={17} />
                {SHOP_INFO.phone}
              </a>
              <a
                href={buildWhatsAppUrl(
                  `Hi ${SHOP_INFO.name}! I have a question about today's fresh menu or cake availability.`
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={18} />
                WhatsApp Counter
              </a>
            </div>
          </section>
          {onOpenBulkInquiry && (
            <section>
              <h3>Custom &amp; bulk orders</h3>
              <button type="button" className="ts-button mt-4" onClick={onOpenBulkInquiry}>
                <CakeSlice size={18} />
                <span>{isTe ? 'బల్క్ / కస్టమ్ కేక్ ఆర్డర్' : 'Request Custom / Bulk Cake'}</span>
              </button>
            </section>
          )}
          <section id="delivery">
            <h3>Chirala Delivery &amp; Pickup</h3>
            <p>
              Free Chirala Delivery above {formatINR(storeConfig.freeDeliveryThresholdPaise)}. Pickup is
              always free.
            </p>
            <details>
              <summary>Delivery areas &amp; PIN codes</summary>
              {Object.entries(SERVICEABLE_PIN_ZONES).map(([pin, zone]) => (
                <p key={pin}>
                  {pin} · {zone.area}
                </p>
              ))}
            </details>
          </section>
          {storeConfig.promoCodes.some((promo) => promo.active !== false) && (
            <section>
              <h3>{isTe ? 'కోడ్స్' : 'Promo codes'}</h3>
              {storeConfig.promoCodes
                .filter((promo) => promo.active !== false)
                .map((promo) => (
                  <p key={promo.code}>
                    <strong>{promo.code}</strong> · {promo.label}
                  </p>
                ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
