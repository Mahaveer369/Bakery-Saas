import type {
  DeliverySlotOption,
  FulfillmentType,
  PinCodeCheckResult,
  PricingBreakdown,
  ProductCategory,
  PromoRule,
  StoreConfig,
} from './types';

export const GST_RATE_BPS = 0; // Direct bakery counter pricing (no extra GST charged)
export const DELIVERY_FEE_PAISE = 4000; // ₹40.00 local bakery delivery
export const FREE_DELIVERY_THRESHOLD_PAISE = 49900; // Complimentary delivery at or above ₹499.00
export const MAX_INSCRIPTION_LENGTH = 40;
export const MAX_LINE_QUANTITY = 20;

export const CATEGORY_META: Record<
  ProductCategory,
  {
    slug: string;
    label: string;
    shortLabel: string;
    teLabel: string;
    teShortLabel: string;
    description: string;
  }
> = {
  cool_cakes: {
    slug: 'cool-cakes',
    label: 'Cool Cakes',
    shortLabel: 'Cool Cakes',
    teLabel: 'కూల్ కేక్స్',
    teShortLabel: 'కూల్ కేక్స్',
    description: 'Chilled celebration cakes in 500g and 1 Kg — classic and 100% eggless.',
  },
  cakes: {
    slug: 'cakes',
    label: 'Classic & Eggless Cakes',
    shortLabel: 'Cakes',
    teLabel: 'సాధారణ & ఎగ్‌లెస్ కేక్స్',
    teShortLabel: 'కేక్స్',
    description: 'Everyday cream cakes, eggless celebration sponges, and heritage tea loaves.',
  },
  pastries: {
    slug: 'pastries',
    label: 'Pastries, Slices & Rolls',
    shortLabel: 'Pastries',
    teLabel: 'పేస్ట్రీస్ & రోల్స్',
    teShortLabel: 'పేస్ట్రీస్',
    description: 'Chilled pastry slices, cake pieces, jam & vanilla rolls, cupcakes, and doughnuts.',
  },
  puffs: {
    slug: 'puffs',
    label: 'Hot Oven Puffs',
    shortLabel: 'Hot Puffs',
    teLabel: 'హాట్ ఓవెన్ పఫ్స్',
    teShortLabel: 'పఫ్స్',
    description: 'Golden flaky puffs baked hot in batches — paneer, curry, egg, chicken & sweet.',
  },
  breads: {
    slug: 'breads',
    label: 'Breads, Buns & Rusks',
    shortLabel: 'Breads & Rusks',
    teLabel: 'బ్రెడ్స్, బన్స్ & రస్క్స్',
    teShortLabel: 'బ్రెడ్స్',
    description: 'Fresh milk bread, butter buns, dilkush, dilpasand, and crisp vamu & fruit rusks.',
  },
  biscuits: {
    slug: 'biscuits',
    label: 'Cookies & Biscuits',
    shortLabel: 'Biscuits',
    teLabel: 'కుకీస్ & బిస్కెట్లు',
    teShortLabel: 'బిస్కెట్లు',
    description: 'Osmania, Karachi, ragi, vamu, groundnut, coconut, and pure butter biscuits.',
  },
  snacks: {
    slug: 'snacks',
    label: 'Crispy Bakery Snacks',
    shortLabel: 'Snacks',
    teLabel: 'క్రిస్పీ బేకరీ స్నాక్స్',
    teShortLabel: 'స్నాక్స్',
    description: 'Freshly packed savoury chips and crunchy finger papad (gottalu).',
  },
};

export const CATEGORY_ORDER: ProductCategory[] = [
  'cool_cakes',
  'cakes',
  'pastries',
  'puffs',
  'breads',
  'biscuits',
  'snacks',
];

export const PROMO_CODES: Record<string, PromoRule> = {
  QR10: {
    code: 'QR10',
    type: 'PERCENT',
    value: 10,
    maxDiscountPaise: 25000,
    minSubtotalPaise: 0,
    label: '10% off welcome QR offer',
    active: true,
  },
  FRESH10: {
    code: 'FRESH10',
    type: 'PERCENT',
    value: 10,
    maxDiscountPaise: 20000,
    minSubtotalPaise: 30000,
    label: '10% off up to ₹200 on orders ₹300+',
    active: true,
  },
  BAKE100: {
    code: 'BAKE100',
    type: 'FLAT',
    value: 10000,
    minSubtotalPaise: 60000,
    label: 'Flat ₹100 off on orders ₹600+',
    active: true,
  },
};

export const DEFAULT_STORE_CONFIG: StoreConfig = {
  isOpen: true,
  closedMessage: 'Kitchen is temporarily paused for baking. Please check back shortly or call us.',
  deliveryFeePaise: DELIVERY_FEE_PAISE,
  freeDeliveryThresholdPaise: FREE_DELIVERY_THRESHOLD_PAISE,
  promoCodes: Object.values(PROMO_CODES),
  defaultQrPromoCode: 'QR10',
};

export const SERVICEABLE_PIN_ZONES: Record<string, { area: string; distanceKm: number }> = {
  '523155': { area: 'Muntha Vari Centre & Chirala Town', distanceKm: 0.6 },
  '523157': { area: 'Perala & Chirala Bypass', distanceKm: 2.3 },
  '523156': { area: 'Epurupalem & Beach Road', distanceKm: 4.1 },
  '523165': { area: 'Vetapalem & Pandillapalli', distanceKm: 5.2 },
  '523166': { area: 'Vodarevu & Ramapuram', distanceKm: 6.4 },
  '523183': { area: 'Jandrapeta & Inkollu Road', distanceKm: 3.5 },
  '523187': { area: 'Karamchedu & Swarna', distanceKm: 7.8 },
};

export const SHOP_INFO = {
  name: 'Gurukrupa Bakery',
  shortLocation: 'Muntha Vari Centre, Chirala',
  fullAddress: 'Opp. HDFC Bank, Muntha Vari Centre, Chirala, Andhra Pradesh 523155, India',
  city: 'Chirala',
  state: 'Andhra Pradesh',
  pinCode: '523155',
  hours: '8:00 AM – 10:00 PM',
  phone: '+91 92900 88397',
  phoneRaw: '9290088397',
  fssai: '10124022000482',
  imageDisclaimer:
    'Product images are for illustration purposes only; actual bakes are freshly handcrafted daily.',
};

export function formatINR(paise: number, options?: { showDecimals?: boolean }): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;
  const formattedRupees = rupees.toLocaleString('en-IN');
  const showDecimals = options?.showDecimals ?? remPaise !== 0;
  const prefix = isNegative ? '-₹' : '₹';
  if (!showDecimals) {
    return `${prefix}${formattedRupees}`;
  }
  return `${prefix}${formattedRupees}.${String(remPaise).padStart(2, '0')}`;
}

export function computeVariantTaxPaise(pricePaise: number, taxRateBps = GST_RATE_BPS): number {
  return Math.round((pricePaise * taxRateBps) / 10000);
}

export function computeVariantFinalPricePaise(
  pricePaise: number,
  taxRateBps = GST_RATE_BPS
): number {
  return pricePaise + computeVariantTaxPaise(pricePaise, taxRateBps);
}

export function computeAdjustedPricePaise(params: {
  currentPricePaise: number;
  mode: 'percent' | 'flat_rupees';
  amount: number;
  roundToNearestRupee?: number; // e.g., 1 or 5
}): number {
  let rawPaise: number;
  if (params.mode === 'percent') {
    rawPaise = Math.round(params.currentPricePaise * (1 + params.amount / 100));
  } else {
    rawPaise = params.currentPricePaise + Math.round(params.amount * 100);
  }
  const stepPaise = Math.max(100, Math.round((params.roundToNearestRupee ?? 1) * 100));
  const rounded = Math.round(rawPaise / stepPaise) * stepPaise;
  return Math.max(500, Math.min(5000000, rounded)); // Clamp between ₹5 and ₹50,000
}

export function sanitizeInscription(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,!?&'’\-heart♥★]/gu, '')
    .trim()
    .slice(0, MAX_INSCRIPTION_LENGTH);
}

export function validatePinCode(pinCodeRaw: string): PinCodeCheckResult {
  const pin = pinCodeRaw.trim();
  if (!/^\d{6}$/.test(pin)) {
    return {
      serviceable: false,
      message: 'Enter a valid 6-digit Chirala PIN code (e.g., 523155).',
    };
  }
  const zone = SERVICEABLE_PIN_ZONES[pin];
  if (!zone) {
    return {
      serviceable: false,
      message: `PIN ${pin} is outside our Chirala local delivery radius. Choose Bakery Pickup (Muntha Vari Centre) or enter a nearby PIN (e.g., 523155, 523157, 523165).`,
    };
  }
  return {
    serviceable: true,
    area: zone.area,
    distanceKm: zone.distanceKm,
    message: `Fresh delivery available to ${zone.area} (${zone.distanceKm} km from Muntha Vari Centre).`,
  };
}

export interface PricedLineInput {
  unitPricePaise: number;
  quantity: number;
  taxRateBps?: number;
  productId?: string;
  category?: ProductCategory;
  variantLabel?: string;
}

export const WEIGHT_SCOPE_OPTIONS: Array<{ token: string; label: string }> = [
  { token: '500g', label: 'Half Kg / 500g' },
  { token: '1kg', label: '1 Kg' },
  { token: '250g', label: '250g' },
];

export function matchesWeightToken(variantLabel: string | undefined, token: string): boolean {
  if (!variantLabel) return false;
  const compact = variantLabel.toLowerCase().replace(/\s+/g, '');
  const t = token.toLowerCase().replace(/\s+/g, '');
  if (t === '500g' || t === 'halfkg') {
    return (
      compact.includes('500g') ||
      compact.includes('500gr') ||
      compact.includes('halfkg') ||
      compact.includes('1/2kg') ||
      compact.includes('0.5kg')
    );
  }
  if (t === '1kg' || t === 'onekg' || t === 'fullkg') {
    return (
      compact.includes('1kg') ||
      compact.includes('1.0kg') ||
      compact.includes('1000g') ||
      compact.includes('onekg') ||
      compact.includes('fullkg')
    );
  }
  if (t === '250g') {
    return compact.includes('250g') || compact.includes('250gr');
  }
  return compact.includes(t);
}

export function doesItemMatchPromoScope(item: PricedLineInput, rule: PromoRule): boolean {
  const hasCategories = Array.isArray(rule.applicableCategories) && rule.applicableCategories.length > 0;
  const hasWeights = Array.isArray(rule.applicableWeightTokens) && rule.applicableWeightTokens.length > 0;
  const hasProducts = Array.isArray(rule.applicableProductIds) && rule.applicableProductIds.length > 0;

  if (!hasCategories && !hasWeights && !hasProducts) {
    return true;
  }

  if (hasProducts) {
    if (!item.productId || !rule.applicableProductIds!.includes(item.productId)) {
      return false;
    }
  }
  if (hasCategories) {
    if (!item.category || !rule.applicableCategories!.includes(item.category)) {
      return false;
    }
  }
  if (hasWeights) {
    const matched = rule.applicableWeightTokens!.some((tok) => matchesWeightToken(item.variantLabel, tok));
    if (!matched) return false;
  }
  return true;
}

export function describePromoScope(rule: PromoRule): string {
  const parts: string[] = [];
  if (rule.applicableCategories && rule.applicableCategories.length > 0) {
    parts.push(
      rule.applicableCategories.map((c) => CATEGORY_META[c]?.shortLabel ?? c).join(', ')
    );
  }
  if (rule.applicableWeightTokens && rule.applicableWeightTokens.length > 0) {
    const labels = rule.applicableWeightTokens.map(
      (t) => WEIGHT_SCOPE_OPTIONS.find((w) => w.token === t)?.label ?? t
    );
    parts.push(labels.join(' & '));
  }
  if (rule.applicableProductIds && rule.applicableProductIds.length > 0) {
    parts.push(`${rule.applicableProductIds.length} selected item(s)`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'All menu items';
}

export function calculateOrderPricing(params: {
  items: PricedLineInput[];
  fulfillmentType: FulfillmentType;
  promoCode?: string | null;
  storeConfig?: Partial<
    Pick<StoreConfig, 'deliveryFeePaise' | 'freeDeliveryThresholdPaise' | 'promoCodes'>
  >;
}): PricingBreakdown {
  let subtotalPaise = 0;
  for (const item of params.items) {
    if (!Number.isInteger(item.unitPricePaise) || item.unitPricePaise < 0) {
      throw new Error('Invalid unit price');
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > MAX_LINE_QUANTITY) {
      throw new Error('Invalid item quantity');
    }
    subtotalPaise += item.unitPricePaise * item.quantity;
  }

  const activePromoMap: Record<string, PromoRule> = {};
  const promoList = params.storeConfig?.promoCodes ?? DEFAULT_STORE_CONFIG.promoCodes;
  for (const rule of promoList) {
    if (rule.active !== false) {
      activePromoMap[rule.code.trim().toUpperCase()] = rule;
    }
  }
  const deliveryFeeBase = params.storeConfig?.deliveryFeePaise ?? DELIVERY_FEE_PAISE;
  const freeThreshold =
    params.storeConfig?.freeDeliveryThresholdPaise ?? FREE_DELIVERY_THRESHOLD_PAISE;

  let discountPaise = 0;
  let eligibleSubtotalPaise = subtotalPaise;
  let appliedPromo: string | null = null;
  let promoError: string | null = null;

  const normalizedPromo = (params.promoCode ?? '').trim().toUpperCase();
  if (normalizedPromo) {
    const rule = activePromoMap[normalizedPromo];
    if (!rule) {
      const suggestions = Object.keys(activePromoMap).slice(0, 2);
      promoError =
        suggestions.length > 0
          ? `Promo code "${normalizedPromo}" is not valid. Try ${suggestions.join(' or ')}.`
          : `Promo code "${normalizedPromo}" is not valid.`;
    } else {
      eligibleSubtotalPaise = params.items.reduce(
        (sum, item) =>
          doesItemMatchPromoScope(item, rule)
            ? sum + item.unitPricePaise * item.quantity
            : sum,
        0
      );
      if (eligibleSubtotalPaise === 0) {
        promoError = `${rule.code} applies only to: ${describePromoScope(rule)}.`;
      } else if (subtotalPaise < rule.minSubtotalPaise) {
        promoError = `${rule.code} requires a minimum subtotal of ${formatINR(rule.minSubtotalPaise)}.`;
      } else {
        appliedPromo = rule.code;
        if (rule.type === 'PERCENT') {
          const rawDiscount = Math.round((eligibleSubtotalPaise * rule.value) / 100);
          discountPaise =
            rule.maxDiscountPaise !== undefined
              ? Math.min(rawDiscount, rule.maxDiscountPaise)
              : rawDiscount;
        } else {
          discountPaise = Math.min(rule.value, eligibleSubtotalPaise);
        }
      }
    }
  }

  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);

  // Proportional per-line tax calculation supporting per-variant GST rates
  let taxPaise = 0;
  if (subtotalPaise > 0 && taxablePaise > 0) {
    const taxableRatio = taxablePaise / subtotalPaise;
    for (const item of params.items) {
      const lineSub = item.unitPricePaise * item.quantity;
      const lineTaxable = lineSub * taxableRatio;
      const rateBps = item.taxRateBps ?? GST_RATE_BPS;
      taxPaise += Math.round((lineTaxable * rateBps) / 10000);
    }
  }

  const deliveryFeePaise =
    params.fulfillmentType === 'PICKUP' || subtotalPaise === 0 || taxablePaise >= freeThreshold
      ? 0
      : deliveryFeeBase;

  const totalPaise = taxablePaise + taxPaise + deliveryFeePaise;

  return {
    subtotalPaise,
    eligibleSubtotalPaise,
    discountPaise,
    taxablePaise,
    taxPaise,
    deliveryFeePaise,
    totalPaise,
    appliedPromo,
    promoError,
  };
}

export function buildWhatsAppUrl(message: string): string {
  const cleanPhone = `91${SHOP_INFO.phoneRaw}`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

export function buildCustomerWhatsAppUrl(customerPhone: string, message: string): string {
  const digits = customerPhone.replace(/\D/g, '').replace(/^0+/, '');
  const normalizedPhone =
    digits.length === 10
      ? `91${digits}`
      : digits.length >= 11
        ? digits
        : `91${SHOP_INFO.phoneRaw}`;
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}

const SLOT_WINDOWS = [
  { startHour: 9, startMinute: 0, endHour: 11, endMinute: 0, label: '9:00 AM – 11:00 AM' },
  { startHour: 11, startMinute: 0, endHour: 13, endMinute: 0, label: '11:00 AM – 1:00 PM' },
  { startHour: 13, startMinute: 0, endHour: 15, endMinute: 0, label: '1:00 PM – 3:00 PM' },
  { startHour: 15, startMinute: 0, endHour: 17, endMinute: 0, label: '3:00 PM – 5:00 PM' },
  { startHour: 17, startMinute: 0, endHour: 19, endMinute: 0, label: '5:00 PM – 7:00 PM' },
  { startHour: 19, startMinute: 0, endHour: 20, endMinute: 30, label: '7:00 PM – 8:30 PM' },
  { startHour: 20, startMinute: 30, endHour: 21, endMinute: 45, label: '8:30 PM – 9:45 PM' },
];

export const LAST_PICKUP_SLOT_END_LABEL = '9:45 PM';

export function getAvailableDeliverySlots(
  maxLeadTimeHours: number,
  now: Date = new Date(),
  daysAhead = 5,
  options?: { minNoticeMinutes?: number; allowActiveWindow?: boolean }
): DeliverySlotOption[] {
  const safeLeadHours = Math.max(2, Math.floor(maxLeadTimeHours || 2));
  const useQuickPickup =
    typeof options?.minNoticeMinutes === 'number' && maxLeadTimeHours < 24;
  const earliestAllowedMs = useQuickPickup
    ? now.getTime() + Math.max(0, options!.minNoticeMinutes!) * 60 * 1000
    : now.getTime() + safeLeadHours * 60 * 60 * 1000;
  const slots: DeliverySlotOption[] = [];

  const todayMidnight = new Date(now);
  todayMidnight.setHours(0, 0, 0, 0);

  for (let dayOffset = 0; dayOffset < daysAhead; dayOffset++) {
    const slotDay = new Date(todayMidnight);
    slotDay.setDate(todayMidnight.getDate() + dayOffset);

    let dayLabel: string;
    if (dayOffset === 0) {
      dayLabel = 'Today';
    } else if (dayOffset === 1) {
      dayLabel = 'Tomorrow';
    } else {
      dayLabel = slotDay.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
    }

    for (const win of SLOT_WINDOWS) {
      const slotStartDate = new Date(slotDay);
      slotStartDate.setHours(win.startHour, win.startMinute, 0, 0);
      const slotEndDate = new Date(slotDay);
      slotEndDate.setHours(win.endHour, win.endMinute, 0, 0);
      const compareMs =
        useQuickPickup && options?.allowActiveWindow
          ? slotEndDate.getTime()
          : slotStartDate.getTime();
      if (compareMs >= earliestAllowedMs) {
        slots.push({
          iso: slotStartDate.toISOString(),
          dayLabel,
          windowLabel: win.label,
          fullLabel: `${dayLabel} · ${win.label}`,
        });
      }
    }
  }

  return slots;
}

export function isDeliverySlotValid(
  slotIso: string,
  maxLeadTimeHours: number,
  now: Date = new Date(),
  options?: { minNoticeMinutes?: number; allowActiveWindow?: boolean }
): boolean {
  const parsed = new Date(slotIso);
  if (Number.isNaN(parsed.getTime())) return false;
  const useQuickPickup =
    typeof options?.minNoticeMinutes === 'number' && maxLeadTimeHours < 24;
  const latestMs = now.getTime() + 14 * 24 * 60 * 60 * 1000;
  if (parsed.getTime() > latestMs) return false;

  if (useQuickPickup && options?.allowActiveWindow) {
    // Allow currently open pickup windows (up to 9:45 PM) as long as end of window meets min notice
    const matchingWin = SLOT_WINDOWS.find(
      (w) => w.startHour === parsed.getHours() && w.startMinute === parsed.getMinutes()
    );
    const windowEndMs = matchingWin
      ? new Date(
          parsed.getFullYear(),
          parsed.getMonth(),
          parsed.getDate(),
          matchingWin.endHour,
          matchingWin.endMinute,
          0,
          0
        ).getTime()
      : parsed.getTime();
    const earliestEndMs = now.getTime() + Math.max(0, options.minNoticeMinutes!) * 60 * 1000 - 10 * 60 * 1000;
    return windowEndMs >= earliestEndMs;
  }

  const safeLeadHours = Math.max(2, Math.floor(maxLeadTimeHours || 2));
  const earliestMs = useQuickPickup
    ? now.getTime() + Math.max(0, options!.minNoticeMinutes!) * 60 * 1000 - 10 * 60 * 1000
    : now.getTime() + safeLeadHours * 60 * 60 * 1000 - 10 * 60 * 1000;
  return parsed.getTime() >= earliestMs;
}
