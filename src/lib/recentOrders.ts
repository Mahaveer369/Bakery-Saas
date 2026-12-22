import type { RecentOrderSummary } from './types';

const STORAGE_KEY = 'gurukrupa_recent_orders_v1';
const MAX_RECENT_ORDERS = 8;

export function readRecentOrders(): RecentOrderSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_RECENT_ORDERS).filter(
      (entry): entry is RecentOrderSummary =>
        entry &&
        typeof entry.orderNumber === 'string' &&
        typeof entry.trackingToken === 'string' &&
        Array.isArray(entry.items)
    );
  } catch {
    return [];
  }
}

export function saveRecentOrder(summary: RecentOrderSummary): RecentOrderSummary[] {
  const existing = readRecentOrders().filter((o) => o.orderNumber !== summary.orderNumber);
  const next = [summary, ...existing].slice(0, MAX_RECENT_ORDERS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }
  return next;
}
