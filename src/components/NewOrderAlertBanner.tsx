import { useState } from 'react';
import {
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  MessageCircle,
  Phone,
  Printer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildCustomerWhatsAppUrl, formatINR, SHOP_INFO } from '../lib/pricing';
import type { OrderRecord } from '../lib/types';

interface NewOrderAlertBannerProps {
  orders: OrderRecord[];
  soundMuted: boolean;
  soundBlocked: boolean;
  onUnlockSound: () => void;
  onToggleMute: () => void;
  onAcknowledgeOne: (orderId: string) => void;
  onAcknowledgeAll: () => void;
  onPrintKot: (order: OrderRecord) => void;
  onViewOrderInQueue: (orderNumber: string) => void;
  acknowledgingId: string | null;
  acknowledgingAll: boolean;
}

export function NewOrderAlertBanner({
  orders,
  soundMuted,
  soundBlocked,
  onUnlockSound,
  onToggleMute,
  onAcknowledgeOne,
  onAcknowledgeAll,
  onPrintKot,
  onViewOrderInQueue,
  acknowledgingId,
  acknowledgingAll,
}: NewOrderAlertBannerProps) {
  const [expanded, setExpanded] = useState(true);

  if (orders.length === 0) return null;

  const isMultiple = orders.length > 1;
  const shownOrders = orders.slice(0, 3);
  const remainingCount = Math.max(0, orders.length - shownOrders.length);

  return (
    <div
      role="alert"
      aria-live="assertive"
      data-testid="new-order-alert-banner"
      className="sticky top-2 z-40 mt-4 overflow-hidden rounded-3xl border-2 border-[#B43662] bg-[#FFF5F8] shadow-[0_18px_42px_rgba(180,54,98,0.28)]"
    >
      {/* Pulsing High-Contrast Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#B43662] px-4 py-3 text-white sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 animate-pulse">
            <BellRing className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-extrabold tracking-tight sm:text-base">
              {orders.length} New {orders.length === 1 ? 'Order' : 'Orders'} Waiting!
            </p>
            <p className="text-[11px] font-medium text-white/90">
              {soundMuted
                ? 'Bell muted for now — tap Got It once you see the order'
                : soundBlocked
                  ? 'Tap Enable Sound so your phone rings until you tap Got It'
                  : 'Ringing every 5 seconds until you tap Got It'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {soundBlocked && !soundMuted && (
            <button
              type="button"
              onClick={onUnlockSound}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-extrabold text-[#B43662] shadow-sm hover:bg-[#FFF1F5] cursor-pointer"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>Enable Sound</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/18 px-3.5 text-xs font-bold text-white hover:bg-white/28 cursor-pointer"
          >
            {soundMuted ? (
              <>
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Unmute Bell</span>
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mute 5m</span>
              </>
            )}
          </button>
          {isMultiple && (
            <button
              type="button"
              disabled={acknowledgingAll}
              onClick={onAcknowledgeAll}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1F7A3E] px-4 text-xs font-extrabold text-white hover:bg-[#176130] disabled:opacity-60 cursor-pointer"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{acknowledgingAll ? 'Saving...' : `Got It All (${orders.length})`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Hide waiting order list' : 'Show waiting order list'}
            className="inline-flex h-9 items-center gap-1 rounded-full bg-white/18 px-3 text-xs font-bold text-white hover:bg-white/28 cursor-pointer"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Hide</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                <span>Show</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Waiting Order Cards — height-capped so sticky alert never blocks the whole mobile screen */}
      {expanded && (
      <div className="max-h-[42vh] overflow-y-auto overscroll-contain divide-y divide-[#B43662]/15 bg-white sm:max-h-[48vh]">
        {shownOrders.map((order) => {
          const slotDate = new Date(order.deliverySlot);
          const slotTime = Number.isNaN(slotDate.getTime())
            ? 'Scheduled'
            : slotDate.toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
              });
          const isUnpaidPickup =
            order.paymentMethod === 'PAY_AT_PICKUP' && order.paymentStatus !== 'PAID';
          const isBusy = acknowledgingId === order.id;

          return (
            <div
              key={order.id}
              className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-5"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#FFF1F5] px-2 py-0.5 font-mono text-xs font-extrabold text-[#B43662]">
                    {order.orderNumber}
                  </span>
                  <span className="text-base font-extrabold text-[#3B1522] tabular-nums">
                    {formatINR(order.totalPaise)}
                  </span>
                  <span className="text-xs font-bold text-[#1F7A3E]">
                    {isUnpaidPickup ? 'Pay at Shop' : 'Paid'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#663E4B]">
                    <Clock className="h-3.5 w-3.5 text-[#B43662]" aria-hidden="true" />
                    {order.fulfillmentType === 'PICKUP' ? 'Pickup:' : 'Slot:'} {slotTime}
                  </span>
                </div>

                <p className="text-sm font-bold text-[#3B1522]">
                  {order.customerName}{' '}
                  <span className="font-normal text-[#663E4B] tabular-nums">
                    · {order.customerPhone}
                  </span>
                </p>

                <ul className="space-y-0.5 text-xs text-[#3B1522]">
                  {order.items.map((item) => (
                    <li key={item.id}>
                      <strong className="font-extrabold tabular-nums">{item.quantity}×</strong>{' '}
                      {item.productNameSnapshot} ({item.variantLabelSnapshot}
                      {item.isEggless ? ', Eggless' : ''})
                      {item.customMessage && (
                        <span className="ml-1.5 font-semibold italic text-[#B43662]">
                          “{item.customMessage}”
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={`tel:${order.customerPhone}`}
                  aria-label={`Call ${order.customerName}`}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#3B1522]/20 bg-white px-3.5 text-xs font-bold text-[#3B1522] hover:border-[#4A1C2A]"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Call</span>
                </a>
                <a
                  href={buildCustomerWhatsAppUrl(
                    order.customerPhone,
                    `Hi ${order.customerName}! We received your ${SHOP_INFO.name} order ${order.orderNumber} (${formatINR(order.totalPaise)}). We'll keep it ready for ${slotTime}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`WhatsApp ${order.customerName}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#1F7A3E]/35 bg-white text-[#1F7A3E] hover:bg-[#1F7A3E]/5 sm:h-11 sm:w-11"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    onPrintKot(order);
                    onAcknowledgeOne(order.id);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#3B1522]/20 bg-white px-3.5 text-xs font-bold text-[#3B1522] hover:border-[#4A1C2A] cursor-pointer sm:h-11 sm:px-4"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    onAcknowledgeOne(order.id);
                    onViewOrderInQueue(order.orderNumber);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1F7A3E] px-4 text-xs font-extrabold text-white shadow-sm hover:bg-[#176130] active:scale-[0.98] disabled:opacity-60 cursor-pointer sm:h-11 sm:px-5 sm:text-sm"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{isBusy ? 'Saving...' : 'Got It'}</span>
                </button>
              </div>
            </div>
          );
        })}
        {remainingCount > 0 && (
          <div className="bg-[#FFF5F8] px-5 py-2.5 text-center text-xs font-bold text-[#B43662]">
            +{remainingCount} more waiting order{remainingCount === 1 ? '' : 's'} below
          </div>
        )}
      </div>
      )}
    </div>
  );
}
