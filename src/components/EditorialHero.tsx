import { ArrowDown, ArrowUpRight, Clock, MapPin, Truck } from 'lucide-react';
import { formatINR, SHOP_INFO } from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
import type { Product, StoreConfig } from '../lib/types';

interface EditorialHeroProps {
  availableProducts: Product[];
  storeConfig: StoreConfig;
  lang: 'en' | 'te';
  onExploreMenu: () => void;
  onViewRateCard: () => void;
  onSelectFeaturedCake: (product: Product) => void;
}

export function EditorialHero({
  availableProducts,
  storeConfig,
  lang,
  onExploreMenu,
  onViewRateCard,
  onSelectFeaturedCake,
}: EditorialHeroProps) {
  // Always pick live, visible featured cake (Red Velvet preferred, matching the patisserie palette)
  const featuredCake =
    availableProducts.find(
      (p) =>
        p.isAvailable &&
        p.category === 'cool_cakes' &&
        p.name.toLowerCase().includes('red velvet')
    ) ??
    availableProducts.find((p) => p.isAvailable && p.category === 'cool_cakes') ??
    availableProducts.find((p) => p.isAvailable && p.category === 'cakes') ??
    availableProducts[0] ??
    null;

  const featuredVariant =
    featuredCake?.variants.find((v) => v.stockRemaining === null || v.stockRemaining > 0) ??
    featuredCake?.variants[0] ??
    null;

  const activePromoCodes = storeConfig.promoCodes
    .filter((p) => p.active !== false)
    .map((p) => p.code)
    .slice(0, 3);

  const promoLine =
    activePromoCodes.length > 1
      ? `${activePromoCodes.slice(0, -1).join(', ')} & ${activePromoCodes[activePromoCodes.length - 1]}`
      : activePromoCodes[0] ?? '';

  return (
    <section
      aria-label="Gurukrupa Bakery Chirala"
      className="strawberry-hero-bg -mt-[58px] overflow-x-clip pt-[72px] sm:-mt-[72px] sm:pt-[96px]"
    >
      <div className="relative z-10 mx-auto max-w-[1280px] px-4 pb-8 sm:px-6 sm:pb-12 lg:px-10 lg:pb-14">
        <div className="grid grid-cols-1 items-center gap-7 lg:grid-cols-12 lg:gap-8">
          {/* Left Typography Column */}
          <div className="order-1 text-center lg:col-span-6 lg:text-left">
            {/* Desktop location/hours line */}
            <div className="hidden flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[13px] font-medium text-[#4B2330] sm:flex lg:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#B43662]" aria-hidden="true" />
                <span>{SHOP_INFO.shortLocation}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#B43662]" aria-hidden="true" />
                <span>Daily {SHOP_INFO.hours}</span>
              </span>
            </div>

            {/* Minimal mobile kicker (less matter) */}
            <p className="text-[12px] font-semibold tracking-wide text-[#7E344D] sm:hidden">
              Chirala · Open 8 AM – 10 PM
            </p>

            {/* Hero Display Headline */}
            <h1 className="mt-2.5 text-[46px] font-extrabold leading-[0.98] tracking-[-0.04em] text-[#3B1522] sm:mt-5 sm:text-[66px] lg:text-[78px]">
              {lang === 'te' ? (
                <>
                  చిరాల
                  <br />
                  ఇష్టపడే{' '}
                  <span className="relative inline-block text-[#B43662]">
                    బేక్స్.
                    <svg
                      viewBox="0 0 210 20"
                      fill="none"
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-2 left-0 w-full h-[14px] text-[#E35786]"
                    >
                      <path
                        d="M4 15C58 4 148 3 206 10"
                        stroke="currentColor"
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </>
              ) : (
                <>
                  Chirala’s
                  <br />
                  favourite{' '}
                  <span className="relative inline-block text-[#B43662]">
                    bakes.
                    <svg
                      viewBox="0 0 220 22"
                      fill="none"
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-2.5 left-0 w-full h-[14px] sm:-bottom-3.5 sm:h-[18px] text-[#E35786]"
                    >
                      <path
                        d="M4 16C62 4 154 3 216 11"
                        stroke="currentColor"
                        strokeWidth="5.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </>
              )}
            </h1>

            {/* Short tagline: ultra-lean on mobile, descriptive on desktop */}
            <p className="mx-auto mt-4 max-w-md text-[14px] font-medium leading-relaxed text-[#572B3A] sm:hidden">
              {lang === 'te'
                ? 'తాజా కూల్ కేక్స్, హాట్ పఫ్స్ & బిస్కెట్లు.'
                : 'Fresh cool cakes, hot puffs & biscuits daily.'}
            </p>
            <p className="mx-auto mt-7 hidden max-w-[490px] text-[16px] leading-[1.6] text-[#572B3A] sm:block lg:mx-0">
              {lang === 'te'
                ? 'గురుకృప బేకరీ నుండి తాజా 500g & 1 Kg కూల్ కేక్స్, 100% ఎగ్‌లెస్ కేక్స్, హాట్ పఫ్స్, ఉస్మానియా బిస్కెట్లు మరియు స్నాక్స్.'
                : 'Fresh 500g & 1 Kg cool cakes, 100% eggless celebration sponges, hot oven puffs, Osmania biscuits & snacks straight from Gurukrupa Bakery.'}
            </p>

            {/* Primary CTAs */}
            <div className="mt-5 flex items-center justify-center gap-5 sm:mt-8 lg:justify-start lg:gap-7">
              <button
                type="button"
                onClick={onExploreMenu}
                className="inline-flex h-[48px] items-center justify-center gap-2 rounded-full bg-[#4A1C2A] px-6 text-[14px] font-bold text-white shadow-[0_12px_28px_rgba(74,28,42,0.26)] transition-all hover:bg-[#3B1522] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43662] cursor-pointer sm:h-[54px] sm:px-8 sm:text-[15px]"
              >
                <span>{lang === 'te' ? 'మెనూ చూడండి' : 'Explore menu'}</span>
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onViewRateCard}
                className="whitespace-nowrap border-b-[1.5px] border-[#3B1522] pb-0.5 text-[14px] font-bold text-[#3B1522] transition-colors hover:border-[#B43662] hover:text-[#B43662] cursor-pointer sm:text-[15px]"
              >
                {lang === 'te' ? 'ధరల పట్టిక' : 'View rate card'}
              </button>
            </div>

            {/* Quiet inline delivery & codes strip (desktop/tablet) */}
            <div className="mt-7 hidden flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] font-medium text-[#4B2330] sm:flex lg:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <Truck className="h-4 w-4 text-[#B43662]" aria-hidden="true" />
                <span>
                  Free Chirala Delivery above{' '}
                  <span className="tabular-nums">
                    {formatINR(storeConfig.freeDeliveryThresholdPaise)}
                  </span>
                </span>
              </span>
              {promoLine && (
                <span>
                  Codes: <strong className="font-bold text-[#3B1522]">{promoLine}</strong>
                </span>
              )}
            </div>
          </div>

          {/* Right Focal Cake Showcase */}
          <div className="order-2 flex justify-center lg:col-span-6 lg:justify-end">
            <div className="relative flex w-full max-w-[300px] items-center justify-center py-2 sm:max-w-[400px] lg:max-w-[470px]">
              {/* Playful hand-drawn chalk rays top-left (soft rose on pale mobile left, crisp white on desktop) */}
              <svg
                viewBox="0 0 64 56"
                fill="none"
                aria-hidden="true"
                className="pointer-events-none absolute -left-2 top-3 z-20 h-11 w-12 text-[#EB7098]/85 sm:-left-6 sm:top-6 sm:h-14 sm:w-16 sm:text-[#F493B3] lg:text-white/95"
              >
                <path
                  d="M44 10 35 2"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <path
                  d="M28 24 8 15"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <path
                  d="M26 42 5 45"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </svg>

              {/* Playful hand-drawn outline heart top-right */}
              <svg
                viewBox="0 0 64 56"
                fill="none"
                aria-hidden="true"
                className="pointer-events-none absolute -right-1 top-1 z-20 h-10 w-11 text-white/95 sm:right-2 sm:top-2 sm:h-14 sm:w-16"
              >
                <path
                  d="M32 49C25 42 7 30 9 17c1.6-9.5 13-12 20-3.5L32 17l3-3.5C42 5 53.4 7.5 55 17c2 13-16 25-23 32Z"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>

              {/* Playful rays bottom-right positioned clearly above the floating price pill */}
              <svg
                viewBox="0 0 48 48"
                fill="none"
                aria-hidden="true"
                className="pointer-events-none absolute -right-5 bottom-24 z-20 hidden h-11 w-11 text-white/92 sm:block"
              >
                <path
                  d="M8 14h24"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <path
                  d="M12 24l24 12"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <path
                  d="M10 34l10 9"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              </svg>

              {/* Circular Hero Cake Photograph */}
              {featuredCake && (
                <button
                  type="button"
                  onClick={() => onSelectFeaturedCake(featuredCake)}
                  aria-label={`Customize ${featuredCake.name}`}
                  className="hero-cake-frame animate-hero-float group relative block aspect-square w-[258px] overflow-hidden rounded-full bg-[#FFF5F8] sm:w-[356px] lg:w-[416px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                >
                  <img
                    src={resolveProductImage(featuredCake.imageUrl)}
                    alt={`${featuredCake.name} baked fresh at Gurukrupa Bakery Chirala`}
                    fetchPriority="high"
                    decoding="async"
                    className="h-full w-full object-cover object-[50%_58%] transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                  />
                </button>
              )}

              {/* Floating Live-Price Feature Pill matching reference */}
              {featuredCake && featuredVariant && (
                <button
                  type="button"
                  onClick={() => onSelectFeaturedCake(featuredCake)}
                  className="absolute bottom-0 right-1/2 z-30 flex translate-x-1/2 items-center gap-3 rounded-full bg-white/92 py-2 pl-4 pr-2 text-left shadow-[0_14px_34px_rgba(74,28,42,0.18)] backdrop-blur-md ring-1 ring-white transition-transform duration-200 hover:-translate-y-0.5 sm:right-2 sm:bottom-2 sm:translate-x-0 sm:gap-4 sm:py-2.5 sm:pl-5 sm:pr-2.5 cursor-pointer"
                >
                  <div className="min-w-0 leading-tight">
                    <p className="whitespace-nowrap text-[13px] font-extrabold text-[#3B1522] sm:text-[15px]">
                      {featuredCake.name}
                    </p>
                    <p className="mt-0.5 whitespace-nowrap text-[11px] font-medium text-[#663E4B] tabular-nums sm:text-[13px]">
                      {featuredVariant.label} · {formatINR(featuredVariant.pricePaise)}
                    </p>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F7B7C9]/80 text-[#3B1522] transition-colors hover:bg-[#F7B7C9] sm:h-10 sm:w-10">
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Crisp scalloped cream-white divider transitioning into menu */}
      <div className="hero-scallop-edge relative z-20 -mb-0.5" aria-hidden="true" />
    </section>
  );
}
