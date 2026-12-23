import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatINR, MAX_INSCRIPTION_LENGTH, sanitizeInscription } from '../lib/pricing';
import { resolveProductImage } from '../lib/productImages';
import type { Product, ProductVariant } from '../lib/types';

interface HeroCakeBuilderProps {
  availableProducts: Product[];
  lang: 'en' | 'te';
  storeOpen: boolean;
  onAddToBag: (payload: {
    product: Product;
    variant: ProductVariant;
    quantity: number;
    isEggless: boolean;
    customMessage: string;
  }) => void;
  onScrollToMenu: () => void;
}

interface FlavourGroup {
  key: string;
  label: string;
  withEgg?: Product;
  eggless?: Product;
}

function getBaseFlavourLabel(name: string): string {
  return name
    .replace(/\bEggless\b/gi, '')
    .replace(/\bCool\s+Cake\b/gi, '')
    .replace(/\bCream\s+Cake\b/gi, '')
    .replace(/\bCake\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function compactVariantLabel(label: string): string {
  const lower = label.toLowerCase().replace(/\s+/g, '');
  if (lower.includes('500g') || lower.includes('halfkg') || lower.includes('1/2kg')) {
    return '500 g';
  }
  if (lower.includes('1kg') || lower.includes('1000g')) {
    return '1 kg';
  }
  if (lower.includes('250g')) {
    return '250 g';
  }
  return label;
}

export function HeroCakeBuilder({
  availableProducts,
  lang,
  storeOpen,
  onAddToBag,
  onScrollToMenu,
}: HeroCakeBuilderProps) {
  // Group matching classic & eggless cake SKUs into clean single flavour chips (e.g. "Strawberry", "Red Velvet")
  const flavourGroups = useMemo<FlavourGroup[]>(() => {
    const cakes = availableProducts.filter(
      (p) =>
        (p.category === 'cool_cakes' || p.category === 'cakes') &&
        p.variants.some((v) => v.stockRemaining === null || v.stockRemaining > 0)
    );

    const map = new Map<string, FlavourGroup>();
    for (const p of cakes) {
      const label = getBaseFlavourLabel(p.name) || p.name;
      const key = label.toLowerCase();
      const existing = map.get(key) ?? { key, label };
      if (p.isVegan || p.isEgglessAvailable) {
        if (!existing.eggless || p.category === 'cool_cakes') {
          existing.eggless = p;
        }
      } else {
        if (!existing.withEgg || p.category === 'cool_cakes') {
          existing.withEgg = p;
        }
      }
      map.set(key, existing);
    }

    const rank = (g: FlavourGroup): number => {
      if (g.key === 'strawberry') return 0;
      if (g.key.includes('red velvet')) return 1;
      if (g.key.includes('black forest')) return 2;
      if (g.key.includes('chocolate')) return 3;
      if (g.key.includes('butterscotch')) return 4;
      if (g.key.includes('pineapple')) return 5;
      return 6;
    };
    return Array.from(map.values()).sort((a, b) => rank(a) - rank(b));
  }, [availableProducts]);

  const [selectedFlavourKey, setSelectedFlavourKey] = useState<string>('');
  const [selectedVariantLabel, setSelectedVariantLabel] = useState<string>('500 g');
  const [isEggless, setIsEggless] = useState<boolean>(false);
  const [cakeName, setCakeName] = useState('');
  const [showMoreFlavours, setShowMoreFlavours] = useState(false);

  const activeGroup = useMemo(() => {
    if (flavourGroups.length === 0) return null;
    return flavourGroups.find((g) => g.key === selectedFlavourKey) ?? flavourGroups[0];
  }, [flavourGroups, selectedFlavourKey]);

  // Keep egg toggle valid when switching between flavours
  useEffect(() => {
    if (!activeGroup) return;
    if (isEggless && !activeGroup.eggless && activeGroup.withEgg) {
      setIsEggless(false);
    } else if (!isEggless && !activeGroup.withEgg && activeGroup.eggless) {
      setIsEggless(true);
    }
  }, [activeGroup, isEggless]);

  const activeCake = useMemo(() => {
    if (!activeGroup) return null;
    if (isEggless && activeGroup.eggless) return activeGroup.eggless;
    if (!isEggless && activeGroup.withEgg) return activeGroup.withEgg;
    return activeGroup.withEgg ?? activeGroup.eggless ?? null;
  }, [activeGroup, isEggless]);

  const displayedVariants = useMemo(() => {
    if (!activeCake) return [];
    return activeCake.variants.slice(0, 3);
  }, [activeCake]);

  const activeVariant = useMemo(() => {
    if (!activeCake) return null;
    const match = activeCake.variants.find(
      (v) =>
        compactVariantLabel(v.label) === selectedVariantLabel &&
        (v.stockRemaining === null || v.stockRemaining > 0)
    );
    return (
      match ??
      activeCake.variants.find((v) => v.stockRemaining === null || v.stockRemaining > 0) ??
      activeCake.variants[0] ??
      null
    );
  }, [activeCake, selectedVariantLabel]);

  if (!activeGroup || !activeCake || !activeVariant) {
    return null;
  }

  const primaryGroups = flavourGroups.slice(0, 2);
  const extraGroups = flavourGroups.slice(2);
  const canChooseWithEgg = Boolean(activeGroup.withEgg);
  const canChooseEggless = Boolean(activeGroup.eggless);

  const handleAdd = () => {
    if (!storeOpen) return;
    const cleaned = sanitizeInscription(cakeName);
    const message = cleaned ? `Happy Birthday ${cleaned}`.slice(0, MAX_INSCRIPTION_LENGTH) : '';
    onAddToBag({
      product: activeCake,
      variant: activeVariant,
      quantity: 1,
      isEggless: activeCake.isVegan || activeCake.isEgglessAvailable ? isEggless : false,
      customMessage: message,
    });
  };

  return (
    <section
      id="cake-builder"
      aria-label="Birthday cake name builder"
      className="mx-auto max-w-[1200px] px-4 pb-10 sm:px-6 lg:px-8"
    >
      <div className="overflow-hidden rounded-[28px] bg-gradient-to-br from-[#FFF1F5] via-[#FDE4EC] to-[#F7BDD0] p-5 shadow-[0_14px_40px_rgba(74,28,42,0.08)] ring-1 ring-[#F7B7C9]/80 sm:p-8 lg:p-10">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12 md:gap-8">
          {/* Desktop Left Heading */}
          <div className="order-2 text-center md:order-1 md:col-span-4 md:text-left">
            <h2 className="text-[28px] font-extrabold leading-[1.06] tracking-tight text-[#3B1522] sm:text-[36px]">
              {lang === 'te' ? (
                <>
                  పుట్టినరోజు కేక్‌పై{' '}
                  <span className="text-[#B43662]">పేరు రాయండి</span>
                </>
              ) : (
                <>
                  Whose birthday{' '}
                  <span className="text-[#B43662]">is it?</span>
                </>
              )}
            </h2>
            <p className="mt-2 text-[14px] font-medium leading-snug text-[#572B3A] sm:text-[15px]">
              {lang === 'te'
                ? 'పేరు టైప్ చేయండి. తాజాగా రాసి ఇస్తాము.'
                : 'Type a name and pick your flavour. We write it fresh on top.'}
            </p>
            <button
              type="button"
              onClick={onScrollToMenu}
              className="mt-3 hidden text-xs font-bold text-[#B43662] underline underline-offset-4 hover:text-[#3B1522] md:inline-block cursor-pointer"
            >
              {lang === 'te' ? 'అన్ని కేక్స్ చూడండి' : 'Browse all cakes ↑'}
            </button>
          </div>

          {/* Center Realistic Cake Plate */}
          <div className="order-1 flex justify-center md:order-2 md:col-span-5">
            <div className="relative aspect-square w-[228px] max-w-[74vw] rounded-full bg-white p-2.5 shadow-[0_24px_56px_rgba(180,54,98,0.22),0_4px_12px_rgba(59,21,34,0.08)] sm:w-[290px] sm:p-3 lg:w-[324px]">
              <div className="relative h-full w-full overflow-hidden rounded-full bg-[#FDE9EE]">
                <img
                  src={resolveProductImage(activeCake.imageUrl)}
                  alt={`${activeCake.name} from Gurukrupa Bakery Chirala`}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 50%, rgba(255,245,248,0.82) 0%, rgba(253,233,238,0.52) 34%, rgba(253,233,238,0) 64%)',
                  }}
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  <span className="font-icing icing-lettering text-[20px] font-bold leading-none sm:text-[26px] lg:text-[30px]">
                    Happy Birthday
                  </span>
                  <label htmlFor="hero-cake-name" className="sr-only">
                    Name to write on the cake
                  </label>
                  <input
                    id="hero-cake-name"
                    type="text"
                    maxLength={24}
                    value={cakeName}
                    onChange={(e) => setCakeName(e.target.value)}
                    placeholder={lang === 'te' ? 'పేరు రాయండి' : 'Type a name'}
                    className="mt-2.5 w-[78%] max-w-[190px] rounded-full bg-white/95 px-4 py-2 text-center text-sm font-semibold text-[#3B1F27] placeholder:text-[#6E4A55]/75 shadow-[0_4px_14px_rgba(59,31,39,0.12)] ring-1 ring-[#F7B7C9] focus:outline-none focus:ring-2 focus:ring-[#D44A74] sm:py-2.5 sm:text-[15px]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Controls Column */}
          <div className="order-3 flex flex-col gap-2.5 md:col-span-3">
            {/* Clean distinct primary flavours (Strawberry & Red Velvet) */}
            <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
              {primaryGroups.map((group) => {
                const selected = group.key === activeGroup.key;
                const thumbCake = group.withEgg ?? group.eggless!;
                return (
                  <button
                    key={group.key}
                    type="button"
                    onClick={() => {
                      setSelectedFlavourKey(group.key);
                      setShowMoreFlavours(false);
                    }}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-full bg-white px-2.5 py-1.5 text-left text-[13px] font-semibold text-[#3B1F27] shadow-[0_4px_14px_rgba(59,31,39,0.06)] transition-all cursor-pointer ${
                      selected
                        ? 'ring-2 ring-[#D44A74]'
                        : 'ring-1 ring-[#3B1F27]/10 hover:ring-[#EB6B8F]'
                    }`}
                  >
                    <img
                      src={resolveProductImage(thumbCake.imageUrl)}
                      alt=""
                      className="h-7 w-7 shrink-0 rounded-full object-cover"
                    />
                    <span className="truncate">{group.label}</span>
                  </button>
                );
              })}
            </div>

            {extraGroups.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowMoreFlavours((v) => !v)}
                  className={`flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full bg-white/95 px-4 text-[13px] font-semibold text-[#3B1F27] shadow-[0_4px_14px_rgba(59,31,39,0.06)] ring-1 transition-all cursor-pointer ${
                    showMoreFlavours || extraGroups.some((g) => g.key === activeGroup.key)
                      ? 'ring-2 ring-[#D44A74] text-[#B5355D]'
                      : 'ring-[#3B1F27]/10 hover:ring-[#EB6B8F]'
                  }`}
                >
                  <span>
                    {extraGroups.some((g) => g.key === activeGroup.key)
                      ? activeGroup.label
                      : lang === 'te'
                        ? 'మరిన్ని ఫ్లేవర్లు'
                        : 'More flavours'}
                  </span>
                  {showMoreFlavours ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                {showMoreFlavours && (
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[0_14px_34px_rgba(59,31,39,0.16)] ring-1 ring-[#3B1F27]/10 md:absolute md:right-0 md:z-30 md:w-64 animate-fade-up">
                    {extraGroups.map((group) => {
                      const selected = group.key === activeGroup.key;
                      const previewCake =
                        (isEggless && group.eggless) || group.withEgg || group.eggless!;
                      const minPrice = Math.min(...previewCake.variants.map((v) => v.pricePaise));
                      return (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => {
                            setSelectedFlavourKey(group.key);
                            setShowMoreFlavours(false);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#FDE9EE] text-[#B5355D]'
                              : 'text-[#3B1F27] hover:bg-[#FFF5F8]'
                          }`}
                        >
                          <img
                            src={resolveProductImage(previewCake.imageUrl)}
                            alt=""
                            className="h-7 w-7 shrink-0 rounded-full object-cover"
                          />
                          <span className="min-w-0 flex-1 truncate">{group.label}</span>
                          <span className="tabular-nums text-[#6E4A55]">{formatINR(minPrice)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Weight + Egg row */}
            <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
              <div
                className="flex rounded-full bg-white p-1 shadow-[0_4px_14px_rgba(59,31,39,0.06)] ring-1 ring-[#3B1F27]/10"
                role="group"
                aria-label="Select cake weight"
              >
                {displayedVariants.map((variant) => {
                  const selected = variant.id === activeVariant.id;
                  const out = variant.stockRemaining !== null && variant.stockRemaining <= 0;
                  const label = compactVariantLabel(variant.label);
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={out}
                      onClick={() => setSelectedVariantLabel(label)}
                      className={`min-h-[34px] flex-1 rounded-full px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        out
                          ? 'text-[#6E4A55]/45 line-through cursor-not-allowed'
                          : selected
                            ? 'bg-[#FDE9EE] text-[#B5355D] cursor-pointer'
                            : 'text-[#3B1F27] hover:bg-[#FFF5F8] cursor-pointer'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div
                className="flex rounded-full bg-white p-1 shadow-[0_4px_14px_rgba(59,31,39,0.06)] ring-1 ring-[#3B1F27]/10"
                role="group"
                aria-label="Select egg preference"
              >
                <button
                  type="button"
                  disabled={!canChooseWithEgg}
                  onClick={() => setIsEggless(false)}
                  className={`min-h-[34px] flex-1 rounded-full px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    !canChooseWithEgg
                      ? 'text-[#6E4A55]/40 cursor-not-allowed'
                      : !isEggless
                        ? 'bg-[#FDE9EE] text-[#B5355D] cursor-pointer'
                        : 'text-[#3B1F27] hover:bg-[#FFF5F8] cursor-pointer'
                  }`}
                >
                  {lang === 'te' ? 'ఎగ్' : 'With egg'}
                </button>
                <button
                  type="button"
                  disabled={!canChooseEggless}
                  onClick={() => setIsEggless(true)}
                  className={`min-h-[34px] flex-1 rounded-full px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    !canChooseEggless
                      ? 'text-[#6E4A55]/40 cursor-not-allowed'
                      : isEggless
                        ? 'bg-[#FDE9EE] text-[#B5355D] cursor-pointer'
                        : 'text-[#3B1F27] hover:bg-[#FFF5F8] cursor-pointer'
                  }`}
                >
                  {lang === 'te' ? 'ఎగ్‌లెస్' : 'Eggless'}
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={!storeOpen}
              onClick={handleAdd}
              className="mt-0.5 flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#4A1C2A] px-6 text-[15px] font-bold text-white shadow-[0_10px_24px_rgba(74,28,42,0.26)] transition-all hover:bg-[#3B1522] active:scale-[0.98] disabled:bg-[#6E4A55]/50 disabled:shadow-none cursor-pointer"
            >
              <span className="tabular-nums">
                {!storeOpen
                  ? lang === 'te'
                    ? 'బేకరీ విరామంలో ఉంది'
                    : 'Orders paused right now'
                  : lang === 'te'
                    ? `బ్యాగ్‌లో వేయండి ${formatINR(activeVariant.pricePaise)}`
                    : `Add to bag ${formatINR(activeVariant.pricePaise)}`}
              </span>
            </button>

            <p className="text-center text-xs font-semibold text-[#4B2330]">
              {lang === 'te'
                ? 'మధ్యాహ్నం 3 లోపు ఆర్డర్ చేయండి, రాత్రికి కట్ చేయండి.'
                : 'Order by 3 PM, cut it tonight.'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
