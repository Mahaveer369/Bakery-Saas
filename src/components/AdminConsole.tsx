import { ArrowLeft, Shield } from 'lucide-react';
import '../admin.css';
import type { CatalogMutationPatch } from '../lib/catalogSync';
import { SHOP_INFO } from '../lib/pricing';
import { KitchenAdminView } from './KitchenAdminView';

interface AdminConsoleProps {
  onMenuChanged: (patch?: CatalogMutationPatch) => void;
  onExit: () => void;
}

/** The kitchen console at /adminmama. Its styles and code load only on this route. */
export function AdminConsole({ onMenuChanged, onExit }: AdminConsoleProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#2C1E1A] antialiased">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Playfair+Display:ital,wght@0,400..700;1,400..600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      />
      <header className="sticky top-0 z-40 border-b border-[#FAF7F2]/15 bg-[#2C1E1A] text-[#FAF7F2]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className="h-4 w-4 shrink-0 text-[#E6A484]" aria-hidden="true" />
            <span className="font-serif-editorial text-lg font-semibold tracking-tight truncate">
              {SHOP_INFO.name}
            </span>
            <span className="hidden text-xs text-[#FAF7F2]/65 sm:inline">
              · Admin Console
            </span>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 border border-[#FAF7F2]/25 px-3 py-1.5 text-xs font-semibold text-[#FAF7F2] transition-colors hover:bg-[#FAF7F2] hover:text-[#2C1E1A] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Storefront</span>
          </button>
        </div>
      </header>

      <main className="flex-1">
        <KitchenAdminView onMenuChanged={onMenuChanged} />
      </main>
    </div>
  );
}
