import { PackageSearch, ShoppingBag } from 'lucide-react';
import { SHOP_INFO } from '../lib/pricing';

export type AppView = 'storefront' | 'checkout' | 'track';

interface HeaderProps {
  activeView: AppView;
  cartItemCount: number;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenCart: () => void;
}

export function Header({
  activeView,
  cartItemCount,
  onNavigate,
  onOpenCart,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#2C1E1A]/10 bg-[#FAF7F2]/95 backdrop-blur-md shadow-[0_1px_0_rgba(44,30,26,0.04)]">
      <div className="mx-auto flex h-[52px] max-w-6xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:gap-8 sm:px-6 lg:px-8">
        {/* Zone 1: Crisp Editorial Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('storefront')}
          className="flex min-h-[44px] items-center text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B85D3B] cursor-pointer min-w-0"
        >
          <span className="font-serif-editorial text-[19px] font-semibold leading-none tracking-tight text-[#2C1E1A] whitespace-nowrap truncate sm:text-2xl">
            {SHOP_INFO.name}
          </span>
        </button>

        {/* Zone 2: Desktop Customer Navigation (Admin intentionally separated at /adminmama) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-8 text-sm font-medium text-[#6A5850]"
        >
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'menu')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors duration-150 cursor-pointer hover:text-[#2C1E1A] ${
              activeView === 'storefront'
                ? 'text-[#2C1E1A] border-b-2 border-[#B85D3B]'
                : 'border-b-2 border-transparent'
            }`}
          >
            Menu
          </button>
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'craft')}
            className="whitespace-nowrap shrink-0 pb-0.5 border-b-2 border-transparent transition-colors duration-150 cursor-pointer hover:text-[#2C1E1A] hover:border-[#2C1E1A]/25"
          >
            Visit Bakery
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors duration-150 cursor-pointer hover:text-[#2C1E1A] ${
              activeView === 'track'
                ? 'text-[#2C1E1A] border-b-2 border-[#B85D3B]'
                : 'border-b-2 border-transparent'
            }`}
          >
            Track Order
          </button>
        </nav>

        {/* Zone 3: Mobile Track shortcut + Bag CTA */}
        <div className="flex items-center gap-1.5 shrink-0 sm:gap-2">
          <button
            type="button"
            onClick={() => onNavigate('track')}
            aria-label="Track your order"
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors md:hidden cursor-pointer whitespace-nowrap ${
              activeView === 'track'
                ? 'border-[#B85D3B] bg-[#B85D3B]/10 text-[#B85D3B]'
                : 'border-[#2C1E1A]/15 bg-white text-[#2C1E1A] hover:border-[#2C1E1A]/40'
            }`}
          >
            <PackageSearch className="h-4 w-4" aria-hidden="true" />
            <span>Track</span>
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping bag, ${cartItemCount} items`}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#2C1E1A] px-3 text-xs font-semibold tracking-wide text-[#FAF7F2] whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-[#B85D3B] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B85D3B] cursor-pointer sm:h-10 sm:gap-2 sm:rounded-lg sm:px-4 sm:text-sm"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">Bag ({cartItemCount})</span>
          </button>
        </div>
      </div>
    </header>
  );
}
