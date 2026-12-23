import { useEffect, useState } from 'react';
import { MessageCircle, Pencil, Plus, Save, ShieldAlert, Trash2 } from 'lucide-react';
import {
  buildWhatsAppUrl,
  CATEGORY_META,
  CATEGORY_ORDER,
  describePromoScope,
  formatINR,
  WEIGHT_SCOPE_OPTIONS,
} from '../lib/pricing';
import type {
  AdminAuditLogEntry,
  BulkInquiryRecord,
  InquiryStatus,
  ProductCategory,
  PromoRule,
  StoreConfig,
} from '../lib/types';
import { QrPosterPanel } from './QrPosterPanel';

interface AdminStoreSettingsTabProps {
  storeConfig: StoreConfig;
  saving: boolean;
  onSave: (next: StoreConfig) => Promise<void>;
}

const SCOPE_PRESETS: Array<{
  label: string;
  categories: ProductCategory[];
  weights: string[];
}> = [
  { label: 'All menu', categories: [], weights: [] },
  { label: 'All Cakes (½ kg & 1 kg)', categories: ['cool_cakes', 'cakes'], weights: ['500g', '1kg'] },
  { label: 'Cool Cakes (500g & 1 kg)', categories: ['cool_cakes'], weights: ['500g', '1kg'] },
  { label: '500g / Half Kg only', categories: ['cool_cakes', 'cakes'], weights: ['500g'] },
  { label: '1 Kg only', categories: ['cool_cakes', 'cakes'], weights: ['1kg'] },
  { label: 'Puffs & Snacks', categories: ['puffs', 'snacks'], weights: [] },
  { label: 'Biscuits', categories: ['biscuits'], weights: [] },
];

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

  // Add / Edit Offer Form State
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [newCode, setNewCode] = useState('');
  const [newType, setNewType] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [newValue, setNewValue] = useState('10');
  const [newMinRupees, setNewMinRupees] = useState('0');
  const [newMaxDiscountRupees, setNewMaxDiscountRupees] = useState('250');
  const [newLabel, setNewLabel] = useState('');
  const [newCategories, setNewCategories] = useState<ProductCategory[]>([]);
  const [newWeights, setNewWeights] = useState<string[]>([]);

  useEffect(() => {
    setIsOpen(storeConfig.isOpen);
    setClosedMessage(storeConfig.closedMessage);
    setDeliveryFeeRupees(String(Math.round(storeConfig.deliveryFeePaise / 100)));
    setFreeThresholdRupees(String(Math.round(storeConfig.freeDeliveryThresholdPaise / 100)));
    setPromoCodes(storeConfig.promoCodes);
    setDefaultQrPromoCode(storeConfig.defaultQrPromoCode ?? 'QR10');
  }, [storeConfig]);

  const toggleCategory = (cat: ProductCategory) => {
    setNewCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleWeight = (token: string) => {
    setNewWeights((prev) =>
      prev.includes(token) ? prev.filter((w) => w !== token) : [...prev, token]
    );
  };

  const resetOfferForm = () => {
    setEditingCode(null);
    setNewCode('');
    setNewType('PERCENT');
    setNewValue('10');
    setNewMinRupees('0');
    setNewMaxDiscountRupees('250');
    setNewLabel('');
    setNewCategories([]);
    setNewWeights([]);
  };

  const startEditOffer = (promo: PromoRule) => {
    setEditingCode(promo.code);
    setNewCode(promo.code);
    setNewType(promo.type);
    setNewValue(
      promo.type === 'PERCENT' ? String(promo.value) : String(Math.round(promo.value / 100))
    );
    setNewMinRupees(String(Math.round(promo.minSubtotalPaise / 100)));
    setNewMaxDiscountRupees(
      promo.maxDiscountPaise ? String(Math.round(promo.maxDiscountPaise / 100)) : ''
    );
    setNewLabel(promo.label);
    setNewCategories(promo.applicableCategories ?? []);
    setNewWeights(promo.applicableWeightTokens ?? []);
  };

  const handleAddOrUpdatePromo = () => {
    const code = newCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const numericValue = Number(newValue);
    const minSubPaise = Math.max(0, Math.round((Number(newMinRupees) || 0) * 100));
    if (!code || code.length < 3 || !Number.isFinite(numericValue) || numericValue <= 0) return;

    const valueStored =
      newType === 'PERCENT'
        ? Math.max(1, Math.min(80, Math.round(numericValue)))
        : Math.max(100, Math.round(numericValue * 100));
    const maxDiscPaise =
      newType === 'PERCENT' && Number(newMaxDiscountRupees) > 0
        ? Math.round(Number(newMaxDiscountRupees) * 100)
        : undefined;

    const draftRule: PromoRule = {
      code,
      type: newType,
      value: valueStored,
      minSubtotalPaise: minSubPaise,
      maxDiscountPaise: maxDiscPaise,
      label:
        newLabel.trim() ||
        (newType === 'PERCENT'
          ? `${valueStored}% off${maxDiscPaise ? ` up to ${formatINR(maxDiscPaise)}` : ''}${minSubPaise > 0 ? ` on orders ${formatINR(minSubPaise)}+` : ''}`
          : `Flat ${formatINR(valueStored)} off${minSubPaise > 0 ? ` on orders ${formatINR(minSubPaise)}+` : ''}`),
      active: true,
      ...(newCategories.length > 0 ? { applicableCategories: newCategories } : {}),
      ...(newWeights.length > 0 ? { applicableWeightTokens: newWeights } : {}),
    };

    setPromoCodes((prev) => {
      const withoutTarget = prev.filter(
        (p) => p.code !== code && (!editingCode || p.code !== editingCode)
      );
      return [...withoutTarget, draftRule];
    });
    if (editingCode && defaultQrPromoCode === editingCode) {
      setDefaultQrPromoCode(code);
    }
    resetOfferForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      isOpen,
      closedMessage:
        closedMessage.trim() || 'Kitchen is temporarily paused for baking. Please check back shortly.',
      deliveryFeePaise: Math.max(0, Math.round((Number(deliveryFeeRupees) || 0) * 100)),
      freeDeliveryThresholdPaise: Math.max(
        0,
        Math.round((Number(freeThresholdRupees) || 0) * 100)
      ),
      promoCodes,
      defaultQrPromoCode,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-6">
      {/* Shop QR Poster */}
      <QrPosterPanel
        promoCodes={promoCodes}
        defaultQrPromoCode={defaultQrPromoCode}
        onDefaultQrPromoCodeChange={setDefaultQrPromoCode}
      />

      {/* Discount Offers Manager */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#3B1F27]/10 sm:p-6">
        <h2 className="text-lg font-extrabold text-[#3B1F27]">Discount Offers</h2>
        <p className="mt-1 text-xs text-[#6E4A55]">
          Choose which categories and weights get discounted (for example, all cakes in ½ kg &amp; 1 kg). Discounts apply strictly on matching items at checkout.
        </p>

        <div className="mt-4 space-y-2.5">
          {promoCodes.map((promo) => (
            <div
              key={promo.code}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FFF5F8] px-4 py-3 text-xs ring-1 ring-[#F7B7C9]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#3B1F27]">{promo.code}</span>
                  <span className="font-semibold text-[#B5355D]">
                    {promo.type === 'PERCENT'
                      ? `${promo.value}% off`
                      : `Flat ${formatINR(promo.value)} off`}
                  </span>
                  {promo.code === defaultQrPromoCode && promo.active !== false && (
                    <span className="rounded-full bg-[#D44A74] px-2 py-0.5 text-[10px] font-bold text-white">
                      QR Offer
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[#3B1F27]">{promo.label}</p>
                <p className="mt-0.5 text-[11px] text-[#6E4A55]">
                  Applies to: <strong>{describePromoScope(promo)}</strong>
                  {promo.minSubtotalPaise > 0
                    ? ` · Min order ${formatINR(promo.minSubtotalPaise)}`
                    : ' · No minimum'}
                  {promo.maxDiscountPaise ? ` · Max ${formatINR(promo.maxDiscountPaise)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => startEditOffer(promo)}
                  aria-label={`Edit offer ${promo.code}`}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3 font-semibold text-[#3B1F27] ring-1 ring-[#3B1F27]/15 hover:bg-[#FDE9EE] cursor-pointer"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPromoCodes((prev) =>
                      prev.map((p) => (p.code === promo.code ? { ...p, active: !p.active } : p))
                    )
                  }
                  className={`h-8 rounded-full px-3 font-semibold cursor-pointer ${
                    promo.active !== false
                      ? 'bg-[#1F7A3E] text-white'
                      : 'bg-white text-[#6E4A55] ring-1 ring-[#3B1F27]/15'
                  }`}
                >
                  {promo.active !== false ? 'On' : 'Paused'}
                </button>
                <button
                  type="button"
                  aria-label={`Delete offer ${promo.code}`}
                  onClick={() =>
                    setPromoCodes((prev) => prev.filter((p) => p.code !== promo.code))
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#6E4A55] ring-1 ring-[#3B1F27]/15 hover:text-[#9B2C2C] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Create / Edit Offer Form */}
        <div className="mt-5 rounded-2xl bg-[#FFF9FB] p-4 ring-1 ring-[#3B1F27]/10 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#3B1F27]">
              {editingCode ? `Edit offer: ${editingCode}` : 'Add a new discount offer'}
            </h3>
            {editingCode && (
              <button
                type="button"
                onClick={resetOfferForm}
                className="text-xs font-semibold text-[#6E4A55] underline cursor-pointer"
              >
                Cancel edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[11px] font-semibold text-[#6E4A55]">Code</label>
              <input
                type="text"
                placeholder="CAKE10"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                className="mt-1 h-9 w-full rounded-xl bg-white px-3 text-xs font-bold uppercase text-[#3B1F27] ring-1 ring-[#3B1F27]/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6E4A55]">Type</label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value === 'FLAT' ? 'FLAT' : 'PERCENT')}
                className="mt-1 h-9 w-full rounded-xl bg-white px-2 text-xs text-[#3B1F27] ring-1 ring-[#3B1F27]/15"
              >
                <option value="PERCENT">Percent (%)</option>
                <option value="FLAT">Flat (₹)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6E4A55]">
                {newType === 'PERCENT' ? 'Off (%)' : 'Off (₹)'}
              </label>
              <input
                type="number"
                min={1}
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl bg-white px-3 text-xs tabular-nums text-[#3B1F27] ring-1 ring-[#3B1F27]/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6E4A55]">Min order (₹)</label>
              <input
                type="number"
                min={0}
                value={newMinRupees}
                onChange={(e) => setNewMinRupees(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl bg-white px-3 text-xs tabular-nums text-[#3B1F27] ring-1 ring-[#3B1F27]/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6E4A55]">Max cap (₹)</label>
              <input
                type="number"
                min={0}
                disabled={newType !== 'PERCENT'}
                value={newMaxDiscountRupees}
                onChange={(e) => setNewMaxDiscountRupees(e.target.value)}
                placeholder="Optional"
                className="mt-1 h-9 w-full rounded-xl bg-white px-3 text-xs tabular-nums text-[#3B1F27] ring-1 ring-[#3B1F27]/15 disabled:opacity-40"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#6E4A55]">
              Offer description shown to customers
            </label>
            <input
              type="text"
              placeholder="e.g. 10% off Cool Cakes & 1 Kg Cakes"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl bg-white px-3 text-xs text-[#3B1F27] ring-1 ring-[#3B1F27]/15"
            />
          </div>

          {/* Quick scope presets */}
          <div>
            <p className="text-[11px] font-bold text-[#3B1F27]">Quick scope presets</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {SCOPE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setNewCategories(preset.categories);
                    setNewWeights(preset.weights);
                  }}
                  className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#3B1F27] ring-1 ring-[#3B1F27]/15 hover:bg-[#FDE9EE] hover:text-[#B5355D] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Manual categories + weights checkboxes */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-bold text-[#3B1F27]">
                Apply to categories{' '}
                <span className="font-normal text-[#6E4A55]">(leave empty for all)</span>
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {CATEGORY_ORDER.map((cat) => {
                  const checked = newCategories.includes(cat);
                  return (
                    <label
                      key={cat}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ring-1 transition-colors ${
                        checked
                          ? 'bg-[#D44A74] text-white ring-[#D44A74]'
                          : 'bg-white text-[#3B1F27] ring-[#3B1F27]/15'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCategory(cat)}
                        className="sr-only"
                      />
                      {CATEGORY_META[cat].shortLabel}
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-bold text-[#3B1F27]">
                Apply to cake weights{' '}
                <span className="font-normal text-[#6E4A55]">(leave empty for all sizes)</span>
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {WEIGHT_SCOPE_OPTIONS.map((w) => {
                  const checked = newWeights.includes(w.token);
                  return (
                    <label
                      key={w.token}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ring-1 transition-colors ${
                        checked
                          ? 'bg-[#3B1F27] text-white ring-[#3B1F27]'
                          : 'bg-white text-[#3B1F27] ring-[#3B1F27]/15'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWeight(w.token)}
                        className="sr-only"
                      />
                      {w.label}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleAddOrUpdatePromo}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#3B1F27] px-5 text-xs font-bold text-white hover:bg-[#D44A74] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{editingCode ? 'Update offer in list' : 'Add offer to list'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Store Open / Pause & Delivery */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#3B1F27]/10 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-[#3B1F27]">Shop status</h2>
              <p className="mt-0.5 text-xs text-[#6E4A55]">Pause orders during rush or after closing.</p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen((v) => !v)}
              className={`h-9 rounded-full px-4 text-xs font-bold transition-colors cursor-pointer ${
                isOpen
                  ? 'bg-[#1F7A3E] text-white hover:bg-[#176130]'
                  : 'bg-[#9B2C2C] text-white hover:bg-[#7F2222]'
              }`}
            >
              {isOpen ? 'Open — Pause orders' : 'Paused — Open now'}
            </button>
          </div>

          <div className="mt-4">
            <label htmlFor="store-closed-msg" className="block text-xs font-semibold text-[#3B1F27]">
              Message when paused
            </label>
            <input
              id="store-closed-msg"
              type="text"
              maxLength={220}
              value={closedMessage}
              onChange={(e) => setClosedMessage(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl bg-[#FFF5F8] px-3 text-sm text-[#3B1F27] ring-1 ring-[#3B1F27]/12"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#3B1F27]/10 sm:p-6">
          <h2 className="text-base font-extrabold text-[#3B1F27]">Local delivery</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cfg-delivery-fee" className="block text-xs font-semibold text-[#3B1F27]">
                Delivery fee (₹)
              </label>
              <input
                id="cfg-delivery-fee"
                type="number"
                min={0}
                max={500}
                value={deliveryFeeRupees}
                onChange={(e) => setDeliveryFeeRupees(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl bg-[#FFF5F8] px-3 text-sm tabular-nums text-[#3B1F27] ring-1 ring-[#3B1F27]/12"
              />
            </div>
            <div>
              <label htmlFor="cfg-free-threshold" className="block text-xs font-semibold text-[#3B1F27]">
                Free delivery from (₹)
              </label>
              <input
                id="cfg-free-threshold"
                type="number"
                min={0}
                max={50000}
                value={freeThresholdRupees}
                onChange={(e) => setFreeThresholdRupees(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl bg-[#FFF5F8] px-3 text-sm tabular-nums text-[#3B1F27] ring-1 ring-[#3B1F27]/12"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-12 items-center gap-2 rounded-full bg-[#D44A74] px-7 text-sm font-bold text-white shadow-[0_8px_20px_rgba(212,74,116,0.3)] hover:bg-[#B5355D] disabled:opacity-60 cursor-pointer"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{saving ? 'Saving...' : 'Save Offers, QR & Shop Settings'}</span>
        </button>
      </div>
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
        <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-[#3B1F27]/10">
          <p className="text-lg font-bold text-[#3B1F27]">No bulk cake requests yet</p>
          <p className="mt-1 text-xs text-[#6E4A55]">
            Custom wedding, birthday, festival, and office cake requests show up here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#3B1F27]/10 rounded-2xl bg-white shadow-sm ring-1 ring-[#3B1F27]/10">
          {inquiries.map((inq) => (
            <div
              key={inq.id}
              className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
            >
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-bold ${
                      inq.status === 'COMPLETED'
                        ? 'bg-[#1F7A3E]/15 text-[#1F7A3E]'
                        : inq.status === 'CONTACTED'
                          ? 'bg-[#FDE9EE] text-[#B5355D]'
                          : 'bg-[#3B1F27] text-white'
                    }`}
                  >
                    {inq.status}
                  </span>
                  <span className="font-semibold text-[#3B1F27]">{inq.occasion}</span>
                  <span>·</span>
                  <span>{inq.weightKg} ({inq.egglessRequired ? 'Eggless' : 'With egg'})</span>
                  {inq.eventDate && (
                    <>
                      <span>·</span>
                      <span className="font-mono">{inq.eventDate}</span>
                    </>
                  )}
                </div>
                <p className="text-sm font-bold text-[#3B1F27]">
                  {inq.customerName}{' '}
                  <span className="font-normal text-[#6E4A55] tabular-nums">({inq.customerPhone})</span>
                </p>
                {inq.notes && <p className="text-[#6E4A55]">{inq.notes}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={buildWhatsAppUrl(
                    `Hi ${inq.customerName}! Regarding your ${inq.occasion} cake inquiry (${inq.weightKg}) at Gurukrupa Bakery.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[#1F7A3E] ring-1 ring-[#1F7A3E]/40 hover:bg-[#1F7A3E]/5"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
                {inq.status !== 'CONTACTED' && inq.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    onClick={() => void onUpdateStatus(inq.id, 'CONTACTED')}
                    className="h-8 rounded-full bg-[#FDE9EE] px-3.5 text-xs font-semibold text-[#B5355D] hover:bg-[#D44A74] hover:text-white cursor-pointer"
                  >
                    Mark Contacted
                  </button>
                )}
                {inq.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    onClick={() => void onUpdateStatus(inq.id, 'COMPLETED')}
                    className="h-8 rounded-full bg-[#1F7A3E] px-3.5 text-xs font-semibold text-white hover:bg-[#176130] cursor-pointer"
                  >
                    Done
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
    <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#3B1F27]/10 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-[#D44A74]" aria-hidden="true" />
        <h2 className="text-lg font-extrabold text-[#3B1F27]">Security Log</h2>
      </div>
      <p className="mt-1 text-xs text-[#6E4A55]">
        Tracks sign-in attempts, shop open/pause changes, offers, photo uploads, and order actions.
      </p>

      {logs.length === 0 ? (
        <p className="mt-4 text-xs text-[#6E4A55]">No log entries yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#3B1F27]/10 text-[#6E4A55]">
                <th className="py-2 pr-4 font-semibold">Event</th>
                <th className="py-2 pr-4 font-semibold">Details</th>
                <th className="py-2 text-right font-semibold">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B1F27]/8">
              {logs.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 pr-4 font-mono font-semibold text-[#3B1F27] whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td className="py-2.5 pr-4 text-[#6E4A55]">
                    {entry.target ? `${entry.target}: ` : ''}
                    {entry.details}
                  </td>
                  <td className="py-2.5 text-right text-[#6E4A55] tabular-nums whitespace-nowrap">
                    {new Date(entry.createdAt).toLocaleString('en-IN', {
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
