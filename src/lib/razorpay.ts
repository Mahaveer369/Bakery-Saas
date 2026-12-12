import crypto from 'node:crypto';
import type { FulfillmentStatus } from './types';

export function computeHmacSha256(payload: string | Buffer, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function timingSafeHexEqual(expectedHex: string, providedHex: string): boolean {
  if (!expectedHex || !providedHex) return false;
  if (!/^[a-f0-9]+$/i.test(providedHex)) return false;
  const a = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  const b = Buffer.from(providedHex.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const expected = computeHmacSha256(rawBody, webhookSecret);
  return timingSafeHexEqual(expected, signatureHeader.trim());
}

export function verifyRazorpayCheckoutSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string | undefined,
  keySecret: string
): boolean {
  if (!razorpayOrderId || !razorpayPaymentId || !signature || !keySecret) {
    return false;
  }
  const expected = computeHmacSha256(`${razorpayOrderId}|${razorpayPaymentId}`, keySecret);
  return timingSafeHexEqual(expected, signature.trim());
}

const KITCHEN_FLOW: FulfillmentStatus[] = [
  'CONFIRMED',
  'BAKING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export function getNextFulfillmentStatus(current: FulfillmentStatus): FulfillmentStatus | null {
  const idx = KITCHEN_FLOW.indexOf(current);
  if (idx === -1 || idx >= KITCHEN_FLOW.length - 1) return null;
  return KITCHEN_FLOW[idx + 1];
}

export function isValidAdminTransition(from: FulfillmentStatus, to: FulfillmentStatus): boolean {
  if (from === to) return false;
  if (from === 'DELIVERED' || from === 'CANCELLED') return false;
  if (to === 'CANCELLED') return true;
  if (from === 'AWAITING_PAYMENT') return false;
  const fromIdx = KITCHEN_FLOW.indexOf(from);
  const toIdx = KITCHEN_FLOW.indexOf(to);
  return fromIdx !== -1 && toIdx === fromIdx + 1;
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const cleaned = raw.replace(/\r\n|\r|\n/g, ' ');
  const neutralized = /^[=+\-@\t]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
