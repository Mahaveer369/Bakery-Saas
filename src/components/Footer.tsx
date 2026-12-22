import { MapPin, MessageCircle, Phone } from 'lucide-react';
import { buildWhatsAppUrl, CATEGORY_META, CATEGORY_ORDER, SHOP_INFO } from '../lib/pricing';
import { getCategoryPath } from '../lib/seoSchema';
import type { AppView } from './Header';

interface FooterProps {
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenBulkInquiry?: () => void;
}

export function Footer({ onNavigate, onOpenBulkInquiry }: FooterProps) {
  return (
    <footer className="colophon">
      <div className="bakery-width">
        <p className="colophon-mark" aria-hidden="true">
          {SHOP_INFO.name}
        </p>
        <div className="colophon-grid">
          <div className="colophon-where">
            <p className="colophon-name">{SHOP_INFO.name}</p>
            <p className="colophon-address">
              <MapPin size={18} aria-hidden="true" />
              <span>{SHOP_INFO.fullAddress}</span>
            </p>
            <p className="colophon-note">{SHOP_INFO.imageDisclaimer}</p>
          </div>

          <nav aria-label="Footer" className="colophon-links">
            <p className="colophon-label">Order online</p>
            <ul>
              <li>
                <button type="button" onClick={() => onNavigate('storefront', 'menu')}>
                  Today’s fresh menu
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('storefront', 'craft')}>
                  Visit our bakery
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('track')}>
                  Track your order
                </button>
              </li>
              {onOpenBulkInquiry && (
                <li>
                  <button type="button" onClick={onOpenBulkInquiry}>
                    Bulk and custom cakes
                  </button>
                </li>
              )}
            </ul>
            <ul className="colophon-cats">
              {CATEGORY_ORDER.map((cat) => (
                <li key={cat}>
                  <a href={getCategoryPath(cat)}>{CATEGORY_META[cat].shortLabel}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="colophon-contact">
            <p className="colophon-label">Hours and contact</p>
            <ul>
              <li>Open daily {SHOP_INFO.hours}</li>
              <li>
                <a href={`tel:+91${SHOP_INFO.phoneRaw}`}>
                  <Phone size={16} aria-hidden="true" />
                  <span>{SHOP_INFO.phone}</span>
                </a>
              </li>
              <li>
                <a
                  href={buildWhatsAppUrl(`Hi ${SHOP_INFO.name}! I'd like to ask about an order.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={16} aria-hidden="true" />
                  <span>WhatsApp bakery counter</span>
                </a>
              </li>
              <li className="colophon-fssai">FSSAI Lic. No. {SHOP_INFO.fssai}</li>
              <li>Direct bakery counter rates in INR (₹)</li>
            </ul>
          </div>
        </div>

        <div className="colophon-base">
          <p>
            © {new Date().getFullYear()} {SHOP_INFO.name}, {SHOP_INFO.city}.
          </p>
          <p>Server-verified pricing</p>
          <p>Secured by Razorpay</p>
        </div>
      </div>
    </footer>
  );
}
