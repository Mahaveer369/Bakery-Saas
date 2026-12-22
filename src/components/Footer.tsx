import { PhotoCredit } from './PhotoCredit';
import { AP_PHOTOS } from '../lib/counterImages';
import type { Lang } from '../lib/display';
import { buildWhatsAppUrl, CATEGORY_META, CATEGORY_ORDER, SHOP_INFO } from '../lib/pricing';
import { getCategoryPath } from '../lib/seoSchema';
import type { AppView } from './Header';

interface FooterProps {
  lang: Lang;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenBulkInquiry: () => void;
}

export function Footer({ lang, onNavigate, onOpenBulkInquiry }: FooterProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  return (
    <footer className="foot">
      <div className="wrap">
        <nav aria-label="Footer">
          <ul>
            {CATEGORY_ORDER.map((c) => (
              <li key={c}>
                <a href={getCategoryPath(c)}>{lang === 'te' ? CATEGORY_META[c].teShortLabel : CATEGORY_META[c].shortLabel}</a>
              </li>
            ))}
          </ul>
          <ul>
            <li>
              <button type="button" onClick={() => onNavigate('track')}>
                {t('Track an order', 'ఆర్డర్ ట్రాక్')}
              </button>
            </li>
            <li>
              <button type="button" onClick={onOpenBulkInquiry}>
                {t('Big orders', 'పెద్ద ఆర్డర్లు')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('storefront', 'craft')}>
                {t('Visit us', 'మా షాప్')}
              </button>
            </li>
            <li>
              <a href={buildWhatsAppUrl(`Hi ${SHOP_INFO.name}! I'd like to ask about an order.`)} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
            </li>
          </ul>
        </nav>
        <div className="foot-small">
          <p>
            <strong>{SHOP_INFO.name}</strong>, {SHOP_INFO.shortLocation}. FSSAI licence <span className="nums">{SHOP_INFO.fssai}</span>.
          </p>
          <p>{SHOP_INFO.imageDisclaimer}</p>
          {Object.values(AP_PHOTOS).map((photo) => (
            <PhotoCredit key={photo.id} photo={photo} lang={lang} />
          ))}
        </div>
      </div>
    </footer>
  );
}
