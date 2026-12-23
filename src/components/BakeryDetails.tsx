import { MapPin, MessageCircle, Phone } from 'lucide-react';
import type { Lang } from '../lib/display';
import { buildWhatsAppUrl, formatINR, SERVICEABLE_PIN_ZONES, SHOP_INFO } from '../lib/pricing';
import { GOOGLE_MAPS_SEARCH_URL, homepageFaq } from '../lib/seoSchema';
import { AREAS, shopInfo } from '../lib/telugu';
import type { StoreConfig } from '../lib/types';

interface BakeryDetailsProps {
  storeConfig: StoreConfig;
  lang: Lang;
  onOpenBulkInquiry: () => void;
}

export function BakeryDetails({ storeConfig, lang, onOpenBulkInquiry }: BakeryDetailsProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const shop = shopInfo(lang);
  return (
    <>
      <section className="crowd" aria-labelledby="crowd-title">
        <div>
          <h2 id="crowd-title">{t('Feeding a crowd?', 'చాలా మందికి కావాలా?')}</h2>
          <p className="lead">
            {t('Weddings, school parties, office puffs by the hundred. Tell us the date and we call you back with a price.', 'పెళ్లిళ్లు, స్కూల్ పార్టీలు, ఆఫీసుకి వందల పఫ్స్. తేదీ చెప్పండి, ధరతో మేమే కాల్ చేస్తాం.')}
          </p>
          <button type="button" className="buy" onClick={onOpenBulkInquiry}>
            {t('Plan a big order', 'పెద్ద ఆర్డర్ ప్లాన్ చేయండి')}
          </button>
        </div>
      </section>

      <section className="visit wrap" id="craft" aria-labelledby="visit-title">
        <div className="visit-shop">
          <h2 id="visit-title">{t('Come and choose one yourself', 'మా షాప్‌కి వచ్చి ఎంచుకోండి')}</h2>
          <address className="lead">{shop.fullAddress}</address>
          <p className="lead">
            {t('Open every day', 'ప్రతిరోజూ')} <span className="nums">{shop.hours.replace('–', 'to')}</span>
          </p>
          <div className="visit-actions">
            <a className="soft" href={GOOGLE_MAPS_SEARCH_URL} target="_blank" rel="noopener noreferrer">
              <MapPin size={18} aria-hidden="true" />
              {t('Get directions', 'దారి చూపించు')}
            </a>
            <a className="soft" href={`tel:+91${SHOP_INFO.phoneRaw}`}>
              <Phone size={18} aria-hidden="true" />
              <span className="nums">{SHOP_INFO.phone}</span>
            </a>
            <a
              className="soft"
              href={buildWhatsAppUrl(t(`Hi ${shop.name}! I have a question about today's menu.`, `హాయ్ ${shop.name}! ఈరోజు మెనూ గురించి ఒక మాట అడగాలి.`))}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={18} aria-hidden="true" />
              {t('WhatsApp', 'వాట్సాప్')}
            </a>
          </div>
        </div>
        <div className="visit-delivery" id="delivery">
          <h3>{t(`Free delivery over ${formatINR(storeConfig.freeDeliveryThresholdPaise)}`, `${formatINR(storeConfig.freeDeliveryThresholdPaise)} పైన డెలివరీ ఉచితం`)}</h3>
          <p>
            {t(`Under that it is ${formatINR(storeConfig.deliveryFeePaise)}. Pickup is always free. We deliver to:`, `అంతకు తక్కువైతే ${formatINR(storeConfig.deliveryFeePaise)}. పికప్ ఎప్పుడూ ఉచితం. మేము డెలివరీ చేసే ప్రాంతాలు:`)}
          </p>
          <ul>
            {Object.entries(SERVICEABLE_PIN_ZONES).map(([pin, zone]) => (
              <li key={pin}>
                {lang === 'te' ? AREAS[pin] : zone.area} <span className="nums">{pin}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="visit-faq">
          {homepageFaq(lang).map(({ question, answer }) => (
            <details key={question} name="faq">
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
