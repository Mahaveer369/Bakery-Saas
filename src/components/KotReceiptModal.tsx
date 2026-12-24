import { Printer, X } from 'lucide-react';
import { formatINR, SHOP_INFO } from '../lib/pricing';
import type { OrderRecord } from '../lib/types';

interface KotReceiptModalProps {
  order: OrderRecord | null;
  onClose: () => void;
}

export function KotReceiptModal({ order, onClose }: KotReceiptModalProps) {
  if (!order) return null;

  const isPayAtPickup = order.paymentMethod === 'PAY_AT_PICKUP';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Printable KOT receipt for ${order.orderNumber}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E1A]/65 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl overflow-hidden">
        <div className="no-print flex items-center justify-between border-b border-[#2C1E1A]/12 bg-[#FAF7F2] px-4 py-3">
          <span className="text-xs font-semibold text-[#2C1E1A]">
            KOT / Counter Receipt Preview
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt preview"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6A5850] hover:bg-[#F3EDE3] hover:text-[#2C1E1A] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="kot-print-area p-5 font-mono text-xs text-[#1A1A1A] leading-relaxed">
          <div className="text-center border-b border-dashed border-black/40 pb-2.5">
            <p className="text-sm font-bold uppercase tracking-wide">{SHOP_INFO.name}</p>
            <p className="text-[11px]">{SHOP_INFO.shortLocation}</p>
            <p className="text-[11px]">Ph: {SHOP_INFO.phone}</p>
            <p className="text-[10px]">FSSAI: {SHOP_INFO.fssai}</p>
          </div>

          <div className="border-b border-dashed border-black/40 py-2.5 space-y-0.5 text-[11px]">
            <div className="flex justify-between">
              <span className="font-bold">ORDER:</span>
              <span className="font-bold">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>TYPE:</span>
              <span>{order.fulfillmentType}</span>
            </div>
            <div className="flex justify-between">
              <span>PAYMENT:</span>
              <span className="font-bold">
                {order.paymentStatus === 'PAID'
                  ? 'PAID'
                  : isPayAtPickup
                    ? 'PAY AT PICKUP'
                    : order.paymentStatus}
              </span>
            </div>
            <div className="flex justify-between">
              <span>SLOT:</span>
              <span>
                {(() => {
                  const d = new Date(order.deliverySlot);
                  return Number.isNaN(d.getTime())
                    ? '—'
                    : d.toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                })()}
              </span>
            </div>
          </div>

          <div className="border-b border-dashed border-black/40 py-2.5 text-[11px]">
            <p className="font-bold">{order.customerName}</p>
            <p>{order.customerPhone}</p>
            {order.deliveryAddress ? (
              <p className="mt-0.5">
                {order.deliveryAddress.line1}
                {order.deliveryAddress.landmark ? `, ${order.deliveryAddress.landmark}` : ''},{' '}
                {order.deliveryAddress.pinCode}
              </p>
            ) : (
              <p className="mt-0.5">Counter Pickup</p>
            )}
          </div>

          <table className="w-full border-b border-dashed border-black/40 py-2 text-[11px]">
            <thead>
              <tr className="border-b border-black/20 text-left">
                <th className="py-1 font-bold">QTY</th>
                <th className="py-1 font-bold">ITEM</th>
                <th className="py-1 text-right font-bold">AMT</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="py-1 pr-1.5 font-bold tabular-nums">{item.quantity}</td>
                  <td className="py-1 pr-1.5">
                    <p className="font-semibold">{item.productNameSnapshot}</p>
                    <p className="text-[10px]">
                      {item.variantLabelSnapshot} · {item.isEggless ? 'EGGLESS' : 'CLASSIC'}
                    </p>
                    {item.customMessage && (
                      <p className="text-[10px] font-bold">Plaque: &ldquo;{item.customMessage}&rdquo;</p>
                    )}
                  </td>
                  <td className="py-1 text-right tabular-nums whitespace-nowrap">
                    {formatINR(item.unitPricePaise * item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-0.5 py-2.5 text-[11px]">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatINR(order.subtotalPaise, { showDecimals: true })}</span>
            </div>
            {order.discountPaise > 0 && (
              <div className="flex justify-between">
                <span>Promo ({order.promoCode})</span>
                <span className="tabular-nums">-{formatINR(order.discountPaise, { showDecimals: true })}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Delivery</span>
              <span className="tabular-nums">{formatINR(order.deliveryFeePaise, { showDecimals: true })}</span>
            </div>
            <div className="flex justify-between border-t border-black/30 pt-1 text-xs font-bold">
              <span>TOTAL (INR)</span>
              <span className="tabular-nums">{formatINR(order.totalPaise, { showDecimals: true })}</span>
            </div>
          </div>

          <p className="pt-1 text-center text-[10px]">
            Direct Counter Rates · Thank you!
          </p>
        </div>

        <div className="no-print flex gap-2 border-t border-[#2C1E1A]/12 bg-[#FAF7F2] px-4 py-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#2C1E1A] text-xs font-semibold text-[#FAF7F2] hover:bg-[#B85D3B] cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print KOT / Receipt</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[#2C1E1A]/20 bg-white px-4 text-xs font-semibold text-[#2C1E1A] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
