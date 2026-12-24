import { useEffect, useState } from 'react';
import { MessageCircle, Plus, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { MAX, RANGE } from '../lib/inputRules';
import { buildCustomerWhatsAppUrl, formatINR } from '../lib/pricing';
import type {
  AdminAuditLogEntry,
  BulkInquiryRecord,
  InquiryStatus,
  PromoRule,
  StoreConfig,
} from '../lib/types';
import { QrPosterPanel } from './QrPosterPanel';

interface AdminStoreSettingsTabProps {
  storeConfig: StoreConfig;
  saving: boolean;
  onSave: (next: StoreConfig) => Promise<void>;
}

export function AdminStoreSettingsTab({
  storeConfig,
  saving,
  onSave,
}: AdminStoreSettingsTabProps) {
  const [isOpen, setIsOpen] = useState(storeConfig.isOpen);
  const [closedMessage, setClosedMessage] = useState(storeConfig.closedMessage);
  const [deliveryFeeRupees, setDeliveryFeeRupees] = useState(
    String(Math.round(storeConfig.deliveryFeePaise / 100))
  );
  const [freeThresholdRupees, setFreeThresholdRupees] = useState(
    String(Math.round(storeConfig.freeDeliveryThresholdPaise / 100))
  );
  const [promoCodes, setPromoCodes] = useState<PromoRule[]>(storeConfig.promoCodes);
  const [defaultQrPromoCode, setDefaultQrPromoCode] = useState<string>(
    storeConfig.defaultQrPromoCode ?? 'QR10'
  );

  const [newCode, setNewCode] = useState('');
  const [newType, setNewType] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [newValue, setNewValue] = useState('10');
  const [newMinRupees, setNewMinRupees] = useState('300');
  const [newMaxDiscountRupees, setNewMaxDiscountRupees] = useState('150');
  const [newLabel, setNewLabel] = useState('');

  useEffect(() => {
    setIsOpen(storeConfig.isOpen);
    setClosedMessage(storeConfig.closedMessage);
    setDeliveryFeeRupees(String(Math.round(storeConfig.deliveryFeePaise / 100)));
    setFreeThresholdRupees(String(Math.round(storeConfig.freeDeliveryThresholdPaise / 100)));
    setPromoCodes(storeConfig.promoCodes);
    setDefaultQrPromoCode(storeConfig.defaultQrPromoCode ?? 'QR10');
  }, [storeConfig]);

  const handleAddPromo = () => {
    const code = newCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const numericValue = Number(newValue);
    const minSubPaise = Math.max(0, Math.round((Number(newMinRupees) || 0) * 100));
    if (!code || !Number.isFinite(numericValue) || numericValue <= 0) return;

    const valueStored = newType === 'PERCENT' ? Math.min(RANGE.promoPercent.max, Math.round(numericValue)) : Math.round(numericValue * 100);
    const maxDiscPaise =
      newType === 'PERCENT' && Number(newMaxDiscountRupees) > 0
        ? Math.round(Number(newMaxDiscountRupees) * 100)
        : undefined;

    const rule: PromoRule = {
      code,
      type: newType,
      value: valueStored,
      minSubtotalPaise: minSubPaise,
      maxDiscountPaise: maxDiscPaise,
      label:
        newLabel.trim() ||
        (newType === 'PERCENT'
          ? `${valueStored}% off${maxDiscPaise ? ` up to ${formatINR(maxDiscPaise)}` : ''} on orders ${formatINR(minSubPaise)}+`
          : `Flat ${formatINR(valueStored)} off on orders ${formatINR(minSubPaise)}+`),
      active: true,
    };

    setPromoCodes((prev) => [...prev.filter((p) => p.code !== code), rule]);
    setNewCode('');
    setNewLabel('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      isOpen,
      closedMessage: closedMessage.trim() || 'Kitchen is temporarily paused for baking. Please check back shortly.',
      deliveryFeePaise: Math.max(0, Math.round((Number(deliveryFeeRupees) || 0) * 100)),
      freeDeliveryThresholdPaise: Math.max(0, Math.round((Number(freeThresholdRupees) || 0) * 100)),
      promoCodes,
      defaultQrPromoCode: defaultQrPromoCode || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-6">
      {/* Open / Closed Pause Switch */}
      <div className="rounded-xl border border-[#2C1E1A]/12 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-serif-editorial text-xl font-semibold text-[#2C1E1A]">
              Kitchen Order Acceptance
            </h2>
            <p className="mt-1 text-xs text-[#6A5850]">
              Pause online ordering instantly during busy festival rushes or after closing hours. Enforced server-side.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            className={`h-10 rounded-lg px-5 text-xs font-semibold transition-colors cursor-pointer ${
              isOpen
                ? 'bg-[#4F614C] text-[#FAF7F2] hover:bg-[#3D4C3A]'
                : 'bg-[#A63A24] text-white hover:bg-[#8A2E1C]'
            }`}
          >
            {isOpen ? 'Store is OPEN — Pause Orders' : 'Store is PAUSED — Reopen Now'}
          </button>
        </div>

        <div className="mt-4">
          <label htmlFor="store-closed-msg" className="block text-xs font-semibold text-[#2C1E1A]">
            Notice Shown When Paused
          </label>
          <input
            id="store-closed-msg"
            type="text"
            maxLength={MAX.closedMessage}
            value={closedMessage}
            onChange={(e) => setClosedMessage(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3 text-sm text-[#2C1E1A]"
          />
        </div>
      </div>

      {/* Delivery Fee & Free Threshold */}
      <div className="rounded-xl border border-[#2C1E1A]/12 bg-white p-5 sm:p-6">
        <h2 className="font-serif-editorial text-xl font-semibold text-[#2C1E1A]">
          Local Delivery Settings
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cfg-delivery-fee" className="block text-xs font-semibold text-[#2C1E1A]">
              Local Delivery Fee (₹)
            </label>
            <input
              id="cfg-delivery-fee"
              type="number"
              {...RANGE.deliveryFeeRupees}
              value={deliveryFeeRupees}
              onChange={(e) => setDeliveryFeeRupees(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3 text-sm tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="cfg-free-threshold" className="block text-xs font-semibold text-[#2C1E1A]">
              Free Delivery Minimum Order (₹)
            </label>
            <input
              id="cfg-free-threshold"
              type="number"
              {...RANGE.freeDeliveryRupees}
              value={freeThresholdRupees}
              onChange={(e) => setFreeThresholdRupees(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-[#2C1E1A]/20 bg-[#FAF7F2] px-3 text-sm tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* Promo Codes Manager */}
      <div className="rounded-xl border border-[#2C1E1A]/12 bg-white p-5 sm:p-6">
        <h2 className="font-serif-editorial text-xl font-semibold text-[#2C1E1A]">
          Promo Codes
        </h2>
        <p className="mt-1 text-xs text-[#6A5850]">
          Active codes are validated strictly on the server during checkout pricing.
        </p>

        <div className="mt-4 space-y-2.5">
          {promoCodes.map((promo) => (
            <div
              key={promo.code}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2C1E1A]/12 bg-[#FAF7F2] px-4 py-3 text-xs"
            >
              <div>
                <span className="font-mono font-bold text-[#2C1E1A]">{promo.code}</span>
                <span className="ml-2 text-[#6A5850]">{promo.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPromoCodes((prev) =>
                      prev.map((p) => (p.code === promo.code ? { ...p, active: !p.active } : p))
                    )
                  }
                  className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    promo.active !== false
                      ? 'bg-[#4F614C] text-white'
                      : 'border border-[#2C1E1A]/20 bg-white text-[#6A5850]'
                  }`}
                >
                  {promo.active !== false ? 'Active' : 'Paused'}
                </button>
                <button
                  type="button"
                  aria-label={`Delete promo ${promo.code}`}
                  onClick={() => setPromoCodes((prev) => prev.filter((p) => p.code !== promo.code))}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2C1E1A]/15 bg-white text-[#6A5850] hover:text-[#A63A24] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#2C1E1A]/10 pt-4 sm:grid-cols-6">
          <input
            type="text"
            maxLength={MAX.promo}
            autoComplete="off"
            placeholder="Code (e.g. FEST15)"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value.toUpperCase())}
            className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-white px-2.5 text-xs uppercase"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value === 'FLAT' ? 'FLAT' : 'PERCENT')}
            className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-white px-2 text-xs"
          >
            <option value="PERCENT">Percent (%)</option>
            <option value="FLAT">Flat (₹)</option>
          </select>
          <input
            type="number"
            {...(newType === 'PERCENT' ? RANGE.promoPercent : RANGE.promoRupees)}
            placeholder={newType === 'PERCENT' ? '10%' : '₹100'}
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-white px-2.5 text-xs tabular-nums"
          />
          <input
            type="number"
            {...RANGE.promoMinRupees}
            placeholder="Min ₹"
            value={newMinRupees}
            onChange={(e) => setNewMinRupees(e.target.value)}
            className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-white px-2.5 text-xs tabular-nums"
          />
          <input
            type="number"
            min={0}
            disabled={newType !== 'PERCENT'}
            placeholder="Max cap ₹"
            value={newMaxDiscountRupees}
            onChange={(e) => setNewMaxDiscountRupees(e.target.value)}
            className="h-9 rounded-lg border border-[#2C1E1A]/20 bg-white px-2.5 text-xs tabular-nums disabled:opacity-40"
          />
          <button
            type="button"
            onClick={handleAddPromo}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-[#2C1E1A] px-3 text-xs font-semibold text-[#FAF7F2] hover:bg-[#B85D3B] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#B85D3B] px-6 text-sm font-semibold text-[#FAF7F2] hover:bg-[#9B4B2E] disabled:opacity-60 cursor-pointer"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{saving ? 'Saving Settings...' : 'Save Store & Promo Settings'}</span>
        </button>
      </div>

      <QrPosterPanel
        promoCodes={promoCodes}
        defaultQrPromoCode={defaultQrPromoCode}
        onDefaultQrPromoCodeChange={setDefaultQrPromoCode}
      />
    </form>
  );
}

interface AdminInquiriesTabProps {
  inquiries: BulkInquiryRecord[];
  onUpdateStatus: (id: string, status: InquiryStatus) => Promise<void>;
}

export function AdminInquiriesTab({ inquiries, onUpdateStatus }: AdminInquiriesTabProps) {
  return (
    <div className="mt-6 space-y-4">
      {inquiries.length === 0 ? (
        <div className="rounded-xl border border-[#2C1E1A]/10 bg-white p-10 text-center">
          <p className="font-serif-editorial text-xl text-[#2C1E1A]">
            No bulk cake inquiries yet
          </p>
          <p className="mt-1 text-xs text-[#6A5850]">
            Custom wedding, birthday, festival, and office cake requests appear here instantly.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#2C1E1A]/10 rounded-xl border border-[#2C1E1A]/12 bg-white">
          {inquiries.map((inq) => (
            <div
              key={inq.id}
              className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
            >
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      inq.status === 'COMPLETED'
                        ? 'bg-[#4F614C]/15 text-[#4F614C]'
                        : inq.status === 'CONTACTED'
                          ? 'bg-[#B85D3B]/15 text-[#B85D3B]'
                          : 'bg-[#2C1E1A] text-[#FAF7F2]'
                    }`}
                  >
                    {inq.status}
                  </span>
                  <span className="font-semibold text-[#2C1E1A]">{inq.occasion}</span>
                  <span>·</span>
                  <span>{inq.weightKg} ({inq.egglessRequired ? 'Eggless' : 'Classic'})</span>
                  {inq.eventDate && (
                    <>
                      <span>·</span>
                      <span className="font-mono">{inq.eventDate}</span>
                    </>
                  )}
                </div>
                <p className="text-sm font-semibold text-[#2C1E1A]">
                  {inq.customerName}{' '}
                  <span className="font-normal text-[#6A5850] tabular-nums">({inq.customerPhone})</span>
                </p>
                {inq.notes && <p className="text-[#6A5850]">{inq.notes}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={buildCustomerWhatsAppUrl(
                    inq.customerPhone,
                    `Hi ${inq.customerName}! Regarding your ${inq.occasion} cake inquiry (${inq.weightKg}) at Gurukrupa Bakery.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#256D46]/40 bg-white px-3 text-xs font-semibold text-[#256D46] hover:bg-[#256D46]/5"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reply</span>
                </a>
                {inq.status !== 'CONTACTED' && inq.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    onClick={() => void onUpdateStatus(inq.id, 'CONTACTED')}
                    className="h-10 rounded-lg border border-[#B85D3B]/40 px-3 text-xs font-semibold text-[#B85D3B] hover:bg-[#B85D3B] hover:text-white cursor-pointer"
                  >
                    Mark Contacted
                  </button>
                )}
                {inq.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    onClick={() => void onUpdateStatus(inq.id, 'COMPLETED')}
                    className="h-10 rounded-lg bg-[#4F614C] px-3 text-xs font-semibold text-white hover:bg-[#3D4C3A] cursor-pointer"
                  >
                    Complete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface AdminSecurityLogsTabProps {
  logs: AdminAuditLogEntry[];
}

export function AdminSecurityLogsTab({ logs }: AdminSecurityLogsTabProps) {
  return (
    <div className="mt-6 rounded-xl border border-[#2C1E1A]/12 bg-white p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-[#B85D3B]" aria-hidden="true" />
        <h2 className="font-serif-editorial text-xl font-semibold text-[#2C1E1A]">
          Security & Admin Audit Log
        </h2>
      </div>
      <p className="mt-1 text-xs text-[#6A5850]">
        Tracks sign-in attempts, lockouts, store open/pause changes, promo updates, photo uploads, and order actions. Client IPs are SHA-256 hashed for privacy.
      </p>

      {logs.length === 0 ? (
        <p className="mt-4 text-xs text-[#6A5850]">No admin audit entries recorded yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#2C1E1A]/12 text-[#6A5850]">
                <th className="py-2 pr-4 font-semibold">Event</th>
                <th className="py-2 pr-4 font-semibold">Details</th>
                <th className="py-2 pr-4 font-semibold">IP Hash</th>
                <th className="py-2 text-right font-semibold">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2C1E1A]/10">
              {logs.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 pr-4 font-mono font-semibold text-[#2C1E1A] whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td className="py-2.5 pr-4 text-[#6A5850]">
                    {entry.target ? `${entry.target}: ` : ''}
                    {entry.details}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-[#6A5850]">
                    {entry.actorIpHash ? entry.actorIpHash.slice(0, 10) : '—'}
                  </td>
                  <td className="py-2.5 text-right text-[#6A5850] tabular-nums whitespace-nowrap">
                    {new Date(entry.createdAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
