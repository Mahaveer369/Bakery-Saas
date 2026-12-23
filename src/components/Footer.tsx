import { MapPin, MessageCircle, Phone } from 'lucide-react';
import { buildWhatsAppUrl, CATEGORY_META, CATEGORY_ORDER, LAST_PICKUP_SLOT_END_LABEL, SHOP_INFO } from '../lib/pricing';
import { getCategoryPath } from '../lib/seoSchema';
import type { AppView } from './Header';

interface FooterProps {
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenBulkInquiry?: () => void;
}

export function Footer({ onNavigate, onOpenBulkInquiry }: FooterProps) {
  return (
    <footer className="border-t border-[#3B1F27]/10 bg-[#FFF5F8] pb-24 sm:pb-0">
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="text-xl font-bold tracking-tight text-[#3B1F27]">
              {SHOP_INFO.name}
            </p>
            <p className="mt-2.5 flex max-w-sm items-start gap-2 text-sm leading-relaxed text-[#6E4A55]">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#D44A74]" aria-hidden="true" />
              <span>{SHOP_INFO.fullAddress}</span>
            </p>
            <p className="mt-3 text-xs leading-relaxed text-[#6E4A55]">
              {SHOP_INFO.imageDisclaimer}
            </p>
          </div>

          <div className="md:col-span-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#3B1F27]">
              Order online
            </p>
            <ul className="mt-3 space-y-2 text-sm text-[#6E4A55]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('storefront', 'menu')}
                  className="transition-colors hover:text-[#B5355D] cursor-pointer"
                >
                  Today’s fresh menu
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('storefront', 'visit-us')}
                  className="transition-colors hover:text-[#B5355D] cursor-pointer"
                >
                  Visit our bakery
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('track')}
                  className="transition-colors hover:text-[#B5355D] cursor-pointer"
                >
                  Track your order
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('qr')}
                  className="transition-colors hover:text-[#B43662] cursor-pointer"
                >
                  Website QR code
                </button>
              </li>
              {onOpenBulkInquiry && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenBulkInquiry}
                    className="transition-colors hover:text-[#B43662] cursor-pointer"
                  >
                    Bulk &amp; wedding cakes
                  </button>
                </li>
              )}
            </ul>
            <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#6E4A55]">
              {CATEGORY_ORDER.map((cat) => (
                <a
                  key={cat}
                  href={getCategoryPath(cat)}
                  className="hover:text-[#B5355D] hover:underline"
                >
                  {CATEGORY_META[cat].shortLabel}
                </a>
              ))}
            </div>
          </div>

          <div className="md:col-span-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#3B1F27]">
              Hours &amp; contact
            </p>
            <ul className="mt-3 space-y-2 text-sm text-[#6E4A55]">
              <li>Open daily: {SHOP_INFO.hours}</li>
              <li>
                <a
                  href={`tel:+91${SHOP_INFO.phoneRaw}`}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#3B1F27] transition-colors hover:text-[#B5355D]"
                >
                  <Phone className="h-3.5 w-3.5 text-[#D44A74]" aria-hidden="true" />
                  <span className="tabular-nums">{SHOP_INFO.phone}</span>
                </a>
              </li>
              <li>
                <a
                  href={buildWhatsAppUrl(`Hi ${SHOP_INFO.name}! I'd like to ask about an order.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#1F7A3E] hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>WhatsApp bakery counter</span>
                </a>
              </li>
              <li className="font-mono text-xs text-[#3B1F27]">
                FSSAI Lic. No. {SHOP_INFO.fssai}
              </li>
              <li className="text-xs text-[#6E4A55]">
                Direct counter rates in INR (₹) · Zero extra GST
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[#3B1F27]/10 pt-6 text-xs text-[#6E4A55] sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} {SHOP_INFO.name}, {SHOP_INFO.city}. All rights reserved.
          </p>
          <p>
            Pickup at shop counter (till {LAST_PICKUP_SLOT_END_LABEL}) · For delivery call or WhatsApp {SHOP_INFO.phone}
          </p>
        </div>
      </div>
    </footer>
  );
}
