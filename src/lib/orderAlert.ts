import type { FulfillmentStatus, FulfillmentType, OrderRecord } from './types';

export function getOrderStatusLabel(
  status: FulfillmentStatus,
  fulfillmentType: FulfillmentType
): string {
  if (fulfillmentType === 'PICKUP') {
    switch (status) {
      case 'AWAITING_PAYMENT':
        return 'Waiting';
      case 'CONFIRMED':
        return 'New Pickup';
      case 'BAKING':
        return 'Preparing';
      case 'OUT_FOR_DELIVERY':
        return 'Ready for Pickup';
      case 'DELIVERED':
        return 'Picked Up';
      case 'CANCELLED':
        return 'Cancelled';
    }
  }

  switch (status) {
    case 'AWAITING_PAYMENT':
      return 'Pending Payment';
    case 'CONFIRMED':
      return 'Confirmed';
    case 'BAKING':
      return 'Baking';
    case 'OUT_FOR_DELIVERY':
      return 'Out for Delivery';
    case 'DELIVERED':
      return 'Delivered';
    case 'CANCELLED':
      return 'Cancelled';
  }
}

export function getNextOrderAction(
  status: FulfillmentStatus,
  fulfillmentType: FulfillmentType
): { next: FulfillmentStatus; label: string } | null {
  if (fulfillmentType === 'PICKUP') {
    switch (status) {
      case 'CONFIRMED':
        return { next: 'BAKING', label: 'Start Preparing' };
      case 'BAKING':
        return { next: 'OUT_FOR_DELIVERY', label: 'Ready for Pickup' };
      case 'OUT_FOR_DELIVERY':
        return { next: 'DELIVERED', label: 'Mark Picked Up' };
      default:
        return null;
    }
  }

  switch (status) {
    case 'CONFIRMED':
      return { next: 'BAKING', label: 'Start Baking' };
    case 'BAKING':
      return { next: 'OUT_FOR_DELIVERY', label: 'Dispatch Order' };
    case 'OUT_FOR_DELIVERY':
      return { next: 'DELIVERED', label: 'Mark Delivered' };
    default:
      return null;
  }
}

export function isOrderUnseenByAdmin(order: Pick<OrderRecord, 'fulfillmentStatus' | 'paymentStatus' | 'paymentMethod' | 'adminAcknowledgedAt'>): boolean {
  return (
    order.fulfillmentStatus === 'CONFIRMED' &&
    !order.adminAcknowledgedAt &&
    (order.paymentStatus === 'PAID' || order.paymentMethod === 'PAY_AT_PICKUP')
  );
}

export function formatAlertTitle(count: number, toggle: boolean, baseTitle: string): string {
  if (count <= 0) return baseTitle;
  return toggle
    ? `(${count}) NEW ORDER · Tap to check!`
    : `(${count}) Waiting at Shop Counter`;
}

/**
 * Plays a clear, warm 3-note shop counter bell chime via Web Audio API.
 * Returns false if AudioContext is still blocked by browser autoplay policy.
 */
export function playShopOrderBell(ctx: AudioContext | null): boolean {
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    if (ctx.state !== 'running') {
      return false;
    }
    const now = ctx.currentTime;
    const playNote = (freq: number, startOffset: number, duration: number, peak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.03);
    };
    // Warm ascending counter bell (G5 -> B5 -> D6)
    playNote(783.99, 0.0, 0.24, 0.22);
    playNote(987.77, 0.16, 0.24, 0.2);
    playNote(1174.66, 0.34, 0.45, 0.24);
    return true;
  } catch {
    return false;
  }
}

export function triggerOrderVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([220, 120, 220]);
    }
  } catch {
    // Ignore unsupported vibration API
  }
}

export function sendBrowserOrderNotification(order: OrderRecord): void {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    const itemsSummary = order.items
      .slice(0, 2)
      .map((i) => `${i.quantity}x ${i.productNameSnapshot}`)
      .join(', ');
    const more = order.items.length > 2 ? ` +${order.items.length - 2} more` : '';
    const note = new Notification(`New Order ${order.orderNumber}`, {
      body: `${order.customerName} · ₹${Math.round(order.totalPaise / 100)} · ${itemsSummary}${more}`,
      tag: `gurukrupa-order-${order.id}`,
      requireInteraction: true,
    });
    note.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus restriction
      }
      note.close();
    };
  } catch {
    // Ignore notification errors in restricted iframes
  }
}
