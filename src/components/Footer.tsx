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
    <footer className="border-t border-[#2C1E1A]/10 bg-[#FAF7F2] pb-24 sm:pb-0">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="font-serif-editorial text-2xl font-semibold text-[#2C1E1A]">
              {SHOP_INFO.name}
            </p>
            <p className="mt-2.5 flex items-start gap-2 max-w-sm text-sm leading-relaxed text-[#6A5850]">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-[#B85D3B]" aria-hidden="true" />
              <span>{SHOP_INFO.fullAddress}</span>
            </p>
            <p className="mt-3 text-xs leading-relaxed text-[#6A5850]/90">
              {SHOP_INFO.imageDisclaimer}
            </p>
          </div>

          <div className="md:col-span-3">
            <p className="text-xs font-semibold text-[#2C1E1A]">Order Online</p>
            <ul className="mt-3 space-y-2 text-sm text-[#6A5850]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('storefront', 'menu')}
                  className="transition-colors hover:text-[#2C1E1A] cursor-pointer"
                >
                  Today’s Fresh Menu
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('storefront', 'craft')}
                  className="transition-colors hover:text-[#2C1E1A] cursor-pointer"
                >
                  Visit Our Bakery
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('track')}
                  className="transition-colors hover:text-[#2C1E1A] cursor-pointer"
                >
                  Track Your Order
                </button>
              </li>
              {onOpenBulkInquiry && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenBulkInquiry}
                    className="transition-colors hover:text-[#2C1E1A] cursor-pointer"
                  >
                    Bulk & Custom Cakes
                  </button>
                </li>
              )}
            </ul>
            <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#6A5850]">
              {CATEGORY_ORDER.map((cat) => (
                <a
                  key={cat}
                  href={getCategoryPath(cat)}
                  className="hover:text-[#B85D3B] hover:underline"
                >
                  {CATEGORY_META[cat].shortLabel}
                </a>
              ))}
            </div>
          </div>

          <div className="md:col-span-4">
            <p className="text-xs font-semibold text-[#2C1E1A]">Hours & Contact</p>
            <ul className="mt-3 space-y-2 text-sm text-[#6A5850]">
              <li>Open Daily: {SHOP_INFO.hours}</li>
              <li>
                <a
                  href={`tel:+91${SHOP_INFO.phoneRaw}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[#2C1E1A] transition-colors hover:text-[#B85D3B]"
                >
                  <Phone className="h-3.5 w-3.5 text-[#B85D3B]" aria-hidden="true" />
                  <span className="tabular-nums">{SHOP_INFO.phone}</span>
                </a>
              </li>
              <li>
                <a
                  href={buildWhatsAppUrl(`Hi ${SHOP_INFO.name}! I'd like to ask about an order.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-[#256D46] hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>WhatsApp Bakery Counter</span>
                </a>
              </li>
              <li className="font-mono text-xs text-[#2C1E1A]">
                FSSAI Lic. No. {SHOP_INFO.fssai}
              </li>
              <li className="text-xs text-[#6A5850]">
                Direct bakery counter rates in INR (₹)
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[#2C1E1A]/10 pt-6 text-xs text-[#6A5850] sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} {SHOP_INFO.name}, {SHOP_INFO.city}. All rights reserved.
          </p>
          <p>Server-verified pricing · Secured by Razorpay</p>
        </div>
      </div>
    </footer>
  );
}
