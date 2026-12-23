import { useEffect, useState } from 'react';
import { Menu, Phone, ShoppingBag, X } from 'lucide-react';
import { SHOP_INFO } from '../lib/pricing';

export type AppView = 'storefront' | 'checkout' | 'track' | 'qr';
export type StoreLang = 'en' | 'te';

interface HeaderProps {
  activeView: AppView;
  cartItemCount: number;
  lang?: StoreLang;
  onToggleLang?: () => void;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenCart: () => void;
}

/** Minimal single-color patisserie cake-slice brand mark matching the hero palette */
function CakeMark() {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      className="h-6 w-6 shrink-0 text-[#B43662] sm:h-7 sm:w-7"
      aria-hidden="true"
    >
      <circle cx="14" cy="5.5" r="2.2" fill="currentColor" />
      <path
        d="M14 5.5c1.5-2.2 3.4-2.8 4.6-2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M4.5 14.5 18 8.5l5.5 6v8.2a1.3 1.3 0 0 1-1.3 1.3H5.8a1.3 1.3 0 0 1-1.3-1.3v-8.2Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 14.5h19"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M4.5 18.8c2 .9 3.6-.9 5.6 0s3.6-.9 5.6 0 3.6-.9 5.6 0 1.4.4 2.2 0"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Header({
  activeView,
  cartItemCount,
  lang = 'en',
  onToggleLang,
  onNavigate,
  onOpenCart,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const solidHeader = scrolled || activeView !== 'storefront' || mobileMenuOpen;

  return (
    <header
      className={`sticky top-0 z-40 transition-colors duration-200 ${
        solidHeader
          ? 'bg-[#FFF3F6]/95 backdrop-blur-md border-b border-[#3B1522]/8'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className="mx-auto flex h-[58px] max-w-[1280px] items-center justify-between gap-4 px-4 sm:h-[72px] sm:gap-8 sm:px-6 lg:px-10">
        {/* Zone 1: Brand mark + single-line wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            onNavigate('storefront');
          }}
          className="inline-flex min-h-[40px] min-w-0 shrink-0 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43662] cursor-pointer sm:gap-2.5"
        >
          <CakeMark />
          <span className="truncate whitespace-nowrap text-[17px] font-extrabold tracking-[-0.03em] text-[#3B1522] sm:text-[21px]">
            {SHOP_INFO.name}
          </span>
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-[14px] font-semibold text-[#3B1522]"
        >
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'menu')}
            className="whitespace-nowrap shrink-0 underline-offset-4 hover:text-[#B43662] hover:underline transition-colors cursor-pointer"
          >
            {lang === 'te' ? 'మెనూ' : 'Menu'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'visit-us')}
            className="whitespace-nowrap shrink-0 underline-offset-4 hover:text-[#B43662] hover:underline transition-colors cursor-pointer"
          >
            {lang === 'te' ? 'మా బేకరీ' : 'Visit Bakery'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className={`whitespace-nowrap shrink-0 underline-offset-4 hover:text-[#B43662] hover:underline transition-colors cursor-pointer ${
              activeView === 'track' ? 'text-[#B43662] underline' : ''
            }`}
          >
            {lang === 'te' ? 'ట్రాక్ ఆర్డర్' : 'Track Order'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('qr')}
            className={`whitespace-nowrap shrink-0 underline-offset-4 hover:text-[#B43662] hover:underline transition-colors cursor-pointer ${
              activeView === 'qr' ? 'text-[#B43662] underline' : ''
            }`}
          >
            {lang === 'te' ? 'వెబ్‌సైట్ QR' : 'Website QR'}
          </button>
        </nav>

        {/* Zone 3: Direct phone + primary deep cherry-plum Bag action */}
        <div className="flex items-center gap-2 shrink-0 sm:gap-5">
          <a
            href={`tel:+91${SHOP_INFO.phoneRaw}`}
            className="hidden lg:inline-flex items-center gap-1.5 whitespace-nowrap text-[14px] font-semibold text-[#3B1522] hover:text-[#B43662] transition-colors tabular-nums"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{SHOP_INFO.phone}</span>
          </a>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#3B1522] hover:bg-[#3B1522]/8 md:hidden cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping bag, ${cartItemCount} items`}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#4A1C2A] px-3.5 text-[13px] font-bold text-white whitespace-nowrap shrink-0 shadow-[0_6px_18px_rgba(74,28,42,0.22)] transition-all hover:bg-[#3B1522] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43662] cursor-pointer sm:h-[44px] sm:px-5 sm:text-[14px]"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">
              {lang === 'te' ? `బ్యాగ్ (${cartItemCount})` : `Bag (${cartItemCount})`}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile clean slide-down menu */}
      {mobileMenuOpen && (
        <div className="border-t border-[#3B1522]/8 bg-[#FFF6F9] px-4 py-3 shadow-lg md:hidden animate-fade-up">
          <nav className="flex flex-col text-[15px] font-semibold text-[#3B1522]">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('storefront', 'menu');
              }}
              className="flex h-11 items-center rounded-xl px-3 text-left hover:bg-[#FDE9EE] cursor-pointer"
            >
              {lang === 'te' ? 'మెనూ చూడండి' : 'Menu'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('storefront', 'visit-us');
              }}
              className="flex h-11 items-center rounded-xl px-3 text-left hover:bg-[#FDE9EE] cursor-pointer"
            >
              {lang === 'te' ? 'మా బేకరీ చిరునామా' : 'Visit Bakery'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('track');
              }}
              className="flex h-11 items-center rounded-xl px-3 text-left hover:bg-[#FDE9EE] cursor-pointer"
            >
              {lang === 'te' ? 'ఆర్డర్ ట్రాక్ చేయండి' : 'Track Order'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('qr');
              }}
              className="flex h-11 items-center rounded-xl px-3 text-left text-[#B43662] hover:bg-[#FDE9EE] cursor-pointer"
            >
              {lang === 'te' ? 'వెబ్‌సైట్ QR కోడ్' : 'Website QR Code'}
            </button>
            <a
              href={`tel:+91${SHOP_INFO.phoneRaw}`}
              className="flex h-11 items-center gap-2 rounded-xl px-3 text-[#3B1522] hover:bg-[#FDE9EE] tabular-nums"
            >
              <Phone className="h-4 w-4 text-[#B43662]" aria-hidden="true" />
              <span>{SHOP_INFO.phone}</span>
            </a>
            {onToggleLang && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onToggleLang();
                }}
                className="flex h-11 items-center rounded-xl px-3 text-left text-[#663E4B] hover:bg-[#FDE9EE] cursor-pointer"
              >
                {lang === 'te' ? 'Switch to English' : 'తెలుగులో చూడండి'}
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
