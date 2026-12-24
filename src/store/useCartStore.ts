import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, FulfillmentType, PinCodeCheckResult, Product } from '../lib/types';
import {
  GST_RATE_BPS,
  MAX_LINE_QUANTITY,
  sanitizeInscription,
  validatePinCode,
} from '../lib/pricing';

interface CartState {
  items: CartItem[];
  isDrawerOpen: boolean;
  fulfillmentType: FulfillmentType;
  promoCode: string;
  pinCode: string;
  pinCheck: PinCodeCheckResult | null;
  lastRateSyncNotice: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (item: Omit<CartItem, 'key'>, options?: { openDrawer?: boolean }) => void;
  updateQuantity: (key: string, delta: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  setFulfillmentType: (type: FulfillmentType) => void;
  setPromoCode: (code: string) => void;
  setPinCode: (pin: string) => void;
  checkPinCode: (pin?: string) => PinCodeCheckResult;
  syncCatalogPrices: (products: Product[]) => number;
  dismissRateSyncNotice: () => void;
}

export function buildCartLineKey(
  variantId: string,
  isEggless: boolean,
  customMessage: string
): string {
  return `${variantId}::${isEggless ? 'eggless' : 'classic'}::${sanitizeInscription(customMessage).toLowerCase()}`;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      isDrawerOpen: false,
      fulfillmentType: 'PICKUP',
      promoCode: '',
      pinCode: '',
      pinCheck: null,
      lastRateSyncNotice: null,

      openDrawer: () => set({ isDrawerOpen: true }),
      closeDrawer: () => set({ isDrawerOpen: false }),

      addItem: (incoming, options) => {
        const shouldOpenDrawer = options?.openDrawer ?? true;
        const cleanMessage = sanitizeInscription(incoming.customMessage);
        const key = buildCartLineKey(incoming.variantId, incoming.isEggless, cleanMessage);
        const taxRateBps = incoming.taxRateBps ?? GST_RATE_BPS;

        set((state) => {
          const existingIndex = state.items.findIndex((i) => i.key === key);
          if (existingIndex >= 0) {
            const updated = [...state.items];
            const current = updated[existingIndex];
            const stockCap =
              incoming.stockRemaining !== null ? incoming.stockRemaining : MAX_LINE_QUANTITY;
            const nextQty = Math.min(current.quantity + incoming.quantity, stockCap, MAX_LINE_QUANTITY);
            updated[existingIndex] = {
              ...current,
              unitPricePaise: incoming.unitPricePaise,
              taxRateBps,
              stockRemaining: incoming.stockRemaining,
              quantity: nextQty,
            };
            return { items: updated, isDrawerOpen: shouldOpenDrawer ? true : state.isDrawerOpen };
          }
          return {
            items: [
              ...state.items,
              {
                ...incoming,
                taxRateBps,
                customMessage: cleanMessage,
                key,
              },
            ],
            isDrawerOpen: shouldOpenDrawer ? true : state.isDrawerOpen,
          };
        });
      },

      updateQuantity: (key, delta) => {
        set((state) => {
          const updated: CartItem[] = [];
          for (const item of state.items) {
            if (item.key !== key) {
              updated.push(item);
              continue;
            }
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) continue;
            const cap =
              item.stockRemaining !== null ? item.stockRemaining : MAX_LINE_QUANTITY;
            updated.push({ ...item, quantity: Math.min(nextQty, cap, MAX_LINE_QUANTITY) });
          }
          return { items: updated };
        });
      },

      removeItem: (key) =>
        set((state) => ({
          items: state.items.filter((i) => i.key !== key),
        })),

      clearCart: () => set({ items: [], promoCode: '', lastRateSyncNotice: null }),

      setFulfillmentType: (fulfillmentType) => set({ fulfillmentType }),

      setPromoCode: (promoCode) => set({ promoCode }),

      setPinCode: (pinCode) => set({ pinCode, pinCheck: null }),

      checkPinCode: (pinOverride) => {
        const pin = (pinOverride ?? get().pinCode).trim();
        const result = validatePinCode(pin);
        set({ pinCode: pin, pinCheck: result });
        return result;
      },

      syncCatalogPrices: (products) => {
        const variantMap = new Map<
          string,
          { product: Product; pricePaise: number; taxRateBps: number; stockRemaining: number | null }
        >();
        for (const product of products) {
          for (const variant of product.variants) {
            variantMap.set(variant.id, {
              product,
              pricePaise: variant.pricePaise,
              taxRateBps: variant.taxRateBps ?? GST_RATE_BPS,
              stockRemaining: variant.stockRemaining,
            });
          }
        }

        let changedPriceCount = 0;
        const removedSoldOutNames: string[] = [];
        let mutated = false;
        const nextItems: CartItem[] = [];

        for (const item of get().items) {
          const live = variantMap.get(item.variantId);
          if (!live) {
            // Variant removed from menu; drop stale line cleanly
            mutated = true;
            continue;
          }
          if (!live.product.isAvailable || live.stockRemaining === 0) {
            // Product marked Sold Out Today or stock reached 0; remove cleanly and notify customer
            mutated = true;
            removedSoldOutNames.push(live.product.name);
            continue;
          }
          const priceChanged =
            item.unitPricePaise !== live.pricePaise ||
            (item.taxRateBps ?? GST_RATE_BPS) !== live.taxRateBps;
          const stockChanged = item.stockRemaining !== live.stockRemaining;
          const cappedQty =
            live.stockRemaining !== null
              ? Math.min(item.quantity, live.stockRemaining, MAX_LINE_QUANTITY)
              : item.quantity;
          const qtyChanged = cappedQty !== item.quantity;

          if (priceChanged) changedPriceCount += 1;
          if (
            priceChanged ||
            stockChanged ||
            qtyChanged ||
            item.productName !== live.product.name ||
            item.imageUrl !== live.product.imageUrl ||
            item.isAvailable !== live.product.isAvailable
          ) {
            mutated = true;
            nextItems.push({
              ...item,
              productName: live.product.name,
              imageUrl: live.product.imageUrl,
              unitPricePaise: live.pricePaise,
              taxRateBps: live.taxRateBps,
              stockRemaining: live.stockRemaining,
              quantity: cappedQty,
              isAvailable: live.product.isAvailable,
            });
          } else {
            nextItems.push(item);
          }
        }

        if (mutated) {
          const noticeParts: string[] = [];
          if (removedSoldOutNames.length > 0) {
            const uniqueNames = Array.from(new Set(removedSoldOutNames));
            noticeParts.push(
              `Removed sold-out item${uniqueNames.length > 1 ? 's' : ''}: ${uniqueNames.slice(0, 2).join(', ')}${uniqueNames.length > 2 ? ` +${uniqueNames.length - 2} more` : ''}.`
            );
          }
          if (changedPriceCount > 0) {
            noticeParts.push(
              `Updated live kitchen rates for ${changedPriceCount} item${changedPriceCount > 1 ? 's' : ''} in your bag.`
            );
          }
          set({
            items: nextItems,
            lastRateSyncNotice:
              noticeParts.length > 0 ? noticeParts.join(' ') : get().lastRateSyncNotice,
          });
        }

        return changedPriceCount + removedSoldOutNames.length;
      },

      dismissRateSyncNotice: () => set({ lastRateSyncNotice: null }),
    }),
    {
      name: 'gurukrupa-bakery-cart-v1',
      partialize: (state) => ({
        items: state.items,
        fulfillmentType: 'PICKUP' as FulfillmentType,
        promoCode: state.promoCode,
        pinCode: state.pinCode,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<CartState>;
        return {
          ...currentState,
          ...persisted,
          fulfillmentType: 'PICKUP',
        };
      },
    }
  )
);
