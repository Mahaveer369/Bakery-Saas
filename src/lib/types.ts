export type ProductCategory =
  | 'cool_cakes'
  | 'cakes'
  | 'pastries'
  | 'puffs'
  | 'breads'
  | 'biscuits'
  | 'snacks';

export type PaymentStatus = 'PENDING_PAYMENT' | 'PAY_AT_COUNTER' | 'PAID' | 'FAILED' | 'REFUNDED';

export type PaymentMethod = 'ONLINE' | 'PAY_AT_PICKUP';

export type InquiryStatus = 'NEW' | 'CONTACTED' | 'COMPLETED';

export type FulfillmentStatus =
  | 'AWAITING_PAYMENT'
  | 'CONFIRMED'
  | 'BAKING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type FulfillmentType = 'DELIVERY' | 'PICKUP';

export interface ProductVariant {
  id: string;
  productId: string;
  label: string;
  pricePaise: number; // Base price excluding tax (Column A)
  taxRateBps: number; // Tax rate in basis points, e.g. 0 = 0% (Column B)
  stockRemaining: number | null; // null means unlimited / made-to-order
  rowVersion?: number;
  updatedAt?: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: ProductCategory;
  imageUrl: string;
  isEgglessAvailable: boolean;
  isVegan: boolean;
  isGlutenFree: boolean;
  leadTimeHours: number;
  isAvailable: boolean;
  tastingNotes: string;
  isFeatured?: boolean;
  rowVersion?: number;
  updatedAt?: string;
  variants: ProductVariant[];
}

export interface CartItem {
  key: string;
  productId: string;
  productSlug: string;
  productName: string;
  category: ProductCategory;
  imageUrl: string;
  variantId: string;
  variantLabel: string;
  unitPricePaise: number;
  taxRateBps: number;
  quantity: number;
  isEggless: boolean;
  customMessage: string;
  leadTimeHours: number;
  stockRemaining: number | null;
  isAvailable?: boolean;
}

export interface DeliveryAddress {
  line1: string;
  landmark?: string;
  city: string;
  pinCode: string;
}

export interface OrderItemSnapshot {
  id: string;
  productId: string;
  variantId: string;
  productNameSnapshot: string;
  variantLabelSnapshot: string;
  unitPricePaise: number;
  taxRateBps: number;
  quantity: number;
  isEggless: boolean;
  customMessage: string | null;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  paymentMethod?: PaymentMethod;
  deliveryAddress: DeliveryAddress | null;
  deliverySlot: string;
  promoCode: string | null;
  discountPaise: number;
  subtotalPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  adminAcknowledgedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemSnapshot[];
}

export interface PricingBreakdown {
  subtotalPaise: number;
  eligibleSubtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  appliedPromo: string | null;
  promoError: string | null;
}

export interface PromoRule {
  code: string;
  type: 'PERCENT' | 'FLAT';
  value: number; // Percent integer (1-80) for PERCENT, paise for FLAT
  maxDiscountPaise?: number;
  minSubtotalPaise: number;
  label: string;
  active?: boolean;
  applicableCategories?: ProductCategory[];
  applicableWeightTokens?: string[]; // e.g., ['500g', '1kg', '250g']
  applicableProductIds?: string[];
}

export interface StoreConfig {
  isOpen: boolean;
  closedMessage: string;
  deliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
  promoCodes: PromoRule[];
  defaultQrPromoCode?: string;
  updatedAt?: string;
}

export interface DeliverySlotOption {
  iso: string;
  dayLabel: string;
  windowLabel: string;
  fullLabel: string;
}

export interface PinCodeCheckResult {
  serviceable: boolean;
  area?: string;
  distanceKm?: number;
  message: string;
}

export interface PriceAuditLogEntry {
  id: string;
  variantId: string;
  productName: string;
  variantLabel: string;
  oldPricePaise: number;
  newPricePaise: number;
  oldTaxRateBps: number;
  newTaxRateBps: number;
  reason: string;
  changedAt: string;
}

export interface AdminAuditLogEntry {
  id: string;
  action: string;
  target: string;
  actorIpHash: string;
  details: string;
  createdAt: string;
}

export interface BulkInquiryRecord {
  id: string;
  customerName: string;
  customerPhone: string;
  occasion: string;
  eventDate: string;
  weightKg: string;
  egglessRequired: boolean;
  notes: string;
  status: InquiryStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedOrdersResponse {
  orders: OrderRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: {
    activePaidCount: number;
    paidRevenuePaise: number;
  };
  unacknowledgedOrders?: OrderRecord[];
  unacknowledgedCount?: number;
}

export interface RecentOrderSummary {
  orderNumber: string;
  trackingToken: string;
  customerName: string;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  totalPaise: number;
  createdAt: string;
  items: Array<{
    productId: string;
    variantId: string;
    productName: string;
    variantLabel: string;
    quantity: number;
    isEggless: boolean;
    customMessage: string;
  }>;
}
