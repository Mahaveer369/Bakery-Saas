export type ProductCategory =
  | 'cool_cakes'
  | 'cakes'
  | 'pastries'
  | 'puffs'
  | 'breads'
  | 'biscuits'
  | 'snacks';

export type PaymentStatus = 'PENDING_PAYMENT' | 'PAID' | 'FAILED' | 'REFUNDED';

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
  createdAt: string;
  updatedAt: string;
  items: OrderItemSnapshot[];
}

export interface PricingBreakdown {
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  appliedPromo: string | null;
  promoError: string | null;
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
