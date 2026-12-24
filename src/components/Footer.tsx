import { PhotoCredits } from './PhotoCredits';
import type { Lang } from '../lib/display';
import { buildWhatsAppUrl, CATEGORY_META, CATEGORY_ORDER } from '../lib/pricing';
import { getCategoryPath } from '../lib/seoSchema';
import { shopInfo } from '../lib/telugu';
import type { AppView } from './Header';

interface FooterProps {
  lang: Lang;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenBulkInquiry: () => void;
}

export function Footer({ lang, onNavigate, onOpenBulkInquiry }: FooterProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const shop = shopInfo(lang);
  return (
    <footer className="foot">
      <div className="wrap">
        <nav aria-label={t('Footer', 'కింది లింకులు')}>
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
              <a href={buildWhatsAppUrl(t(`Hi ${shop.name}! I'd like to ask about an order.`, `హాయ్ ${shop.name}! ఒక ఆర్డర్ గురించి అడగాలి.`))} target="_blank" rel="noopener noreferrer">
                {t('WhatsApp', 'వాట్సాప్')}
              </a>
            </li>
          </ul>
        </nav>
        <div className="foot-small">
          <p>
            <strong>{shop.name}</strong>, {shop.shortLocation}. {t('FSSAI licence', 'ఎఫ్‌ఎస్‌ఎస్‌ఏఐ లైసెన్స్')} <span className="nums">{shop.fssai}</span>.
          </p>
          <p>{shop.imageDisclaimer}</p>
          <PhotoCredits lang={lang} />
        </div>
      </div>
    </footer>
  );
}
