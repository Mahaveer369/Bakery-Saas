import { useRef } from 'react';
import { Menu, Phone, ShoppingBag } from 'lucide-react';
import { SHOP_INFO } from '../lib/pricing';

export type AppView = 'storefront' | 'checkout' | 'track';

interface HeaderProps {
  activeView: AppView;
  cartItemCount: number;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenCart: () => void;
}

export function Header({ activeView, cartItemCount, onNavigate, onOpenCart }: HeaderProps) {
  const menu = useRef<HTMLElement>(null);
  const navigate: HeaderProps['onNavigate'] = (view, sectionId) => {
    menu.current?.hidePopover?.();
    onNavigate(view, sectionId);
  };
  const links = (
    <>
      <button type="button" onClick={() => navigate('storefront', 'menu')}>
        Menu
      </button>
      <button type="button" onClick={() => navigate('storefront', 'craft')}>
        Visit Bakery
      </button>
      <button
        type="button"
        aria-current={activeView === 'track' ? 'page' : undefined}
        onClick={() => navigate('track')}
      >
        Track Order
      </button>
    </>
  );
  return (
    <header className="shop-header">
      <div className="bakery-width shop-nav">
        <button type="button" className="shop-name" onClick={() => navigate('storefront')}>
          <svg
            viewBox="0 0 48 48"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 23 29 13Q41 16 43 25L42 40H6ZM6 24l37 1M6 33l36 1M6 26q5 8 10 0 5 8 10 0 5 8 10 0 4 7 7 0" />
            <circle cx="24" cy="14" r="5" fill="var(--color-petal)" />
            <path d="M24 10q0-6 7-7" />
          </svg>
          {SHOP_INFO.name}
        </button>
        <nav aria-label="Primary navigation" className="wide-nav">
          {links}
        </nav>
        <div className="nav-actions">
          <a
            href={`tel:+91${SHOP_INFO.phoneRaw}`}
            aria-label={`Call ${SHOP_INFO.name} at ${SHOP_INFO.phone}`}
          >
            <Phone size={17} />
            <span>{SHOP_INFO.phone}</span>
          </a>
          <button
            type="button"
            className="bag-button"
            onClick={onOpenCart}
            aria-label={`Open shopping bag, ${cartItemCount} items`}
          >
            <ShoppingBag size={18} />
            <span>Bag ({cartItemCount})</span>
          </button>
          <button
            type="button"
            className="nav-toggle"
            popoverTarget="shop-links"
            aria-label="Open navigation"
          >
            <Menu size={23} />
          </button>
          <nav ref={menu} id="shop-links" popover="auto" aria-label="Mobile navigation">
            {links}
          </nav>
        </div>
      </div>
    </header>
  );
}
