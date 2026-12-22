import { openSheet } from './openSheet';
import { useState } from 'react';
import { CheckCircle2, MessageCircle, X } from 'lucide-react';
import { buildWhatsAppUrl, SHOP_INFO } from '../lib/pricing';

interface BulkInquiryModalProps {
  open: boolean;
  onClose: () => void;
}

const OCCASIONS = [
  'Birthday',
  'Wedding / Engagement',
  'Anniversary',
  'Festival / Pooja',
  'School / Office Event',
  'Other Bulk Order',
];

export function BulkInquiryModal({ open, onClose }: BulkInquiryModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [occasion, setOccasion] = useState(OCCASIONS[0]);
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [weightKg, setWeightKg] = useState('2');
  const [isEggless, setIsEggless] = useState(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    referenceId: string;
    waText: string;
  } | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setError(null);
    setSubmitted(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const resp = await fetch('/api/inquiries/bulk-cake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          occasion,
          eventDate,
          weightKg: `${Number(weightKg) || 1} Kg`,
          egglessRequired: isEggless,
          notes: notes.trim(),
        }),
      });
      const data = (await resp.json()) as {
        inquiry?: { id: string };
        error?: string;
      };
      if (!resp.ok) {
        setError(data.error ?? 'Could not submit request. Please try WhatsApp below.');
        return;
      }

      const refId = data.inquiry?.id?.slice(0, 8).toUpperCase() ?? 'BULK';
      const waText = [
        `Hi ${SHOP_INFO.name}! I submitted a custom/bulk cake inquiry (#${refId}).`,
        `Name: ${customerName.trim()}`,
        `Phone: ${customerPhone.trim()}`,
        `Occasion: ${occasion}`,
        eventDate ? `Event Date: ${eventDate}` : null,
        `Weight: ${weightKg} Kg (${isEggless ? '100% Eggless' : 'Classic'})`,
        notes.trim() ? `Details: ${notes.trim()}` : null,
      ]
        .filter(Boolean)
        .join('\n');

      setSubmitted({ referenceId: refId, waText });
    } catch {
      setError('Network error. You can send your request directly on WhatsApp below.');
    } finally {
      setSubmitting(false);
    }
  };

  const fallbackWaText = [
    `Hi ${SHOP_INFO.name}! I would like to inquire about a custom / bulk cake order.`,
    occasion ? `Occasion: ${occasion}` : null,
    eventDate ? `Date: ${eventDate}` : null,
    `Approx Weight: ${weightKg} Kg (${isEggless ? 'Eggless' : 'Classic'})`,
    notes.trim() ? `Notes: ${notes.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <dialog
      ref={openSheet}
      onCancel={(event) => { event.preventDefault(); resetAndClose(); }}
      aria-labelledby="bulk-inquiry-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 backdrop-blur-[2px] p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="animate-fade-up flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-whip shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-ink/10 px-5 py-4 sm:px-6">
          <div>
            <p className="text-[11px] font-medium text-muted">
              {SHOP_INFO.name} · Custom & Festival Orders
            </p>
            <h2
              id="bulk-inquiry-title"
              className="mt-0.5 font-bake text-xl font-semibold text-ink sm:text-2xl"
            >
              Bulk & Custom Cake Request
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close bulk cake inquiry"
            className="flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-blush cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="sheet-scroll flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {submitted ? (
            <div className="py-4 text-center">
              <CheckCircle2 className="mx-auto h-11 w-11 text-berry" aria-hidden="true" />
              <h3 className="mt-3 font-bake text-2xl font-semibold text-ink">
                Request Received!
              </h3>
              <p className="mt-1.5 text-sm text-muted">
                Reference <span className="font-mono font-semibold text-ink">#{submitted.referenceId}</span>.
                Our Chirala bakehouse team will call you back to confirm flavour, design, and exact counter quote.
              </p>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                <a
                  href={buildWhatsAppUrl(submitted.waText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-berry px-5 text-sm font-semibold text-whip transition-colors hover:bg-ink"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Send Details on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="h-11 rounded-xl border border-ink/20 bg-paper px-5 text-sm font-semibold text-ink hover:border-ink cursor-pointer"
                >
                  Back to Menu
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-xs leading-relaxed text-muted">
                Need a 2 Kg+ tiered cake, festival sweet boxes, or bulk puffs for a school or office function in Chirala? Share your details below for a quick callback.
              </p>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="bulk-name" className="block text-xs font-semibold text-ink">
                    Your Name
                  </label>
                  <input
                    id="bulk-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Suresh Rao"
                    className="mt-1 h-11 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink focus:border-berry focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="bulk-phone" className="block text-xs font-semibold text-ink">
                    Phone / WhatsApp
                  </label>
                  <input
                    id="bulk-phone"
                    type="tel"
                    inputMode="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98480 00000"
                    className="mt-1 h-11 w-full rounded-xl border border-ink/20 bg-paper px-3.5 text-base text-ink tabular-nums focus:border-berry focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="bulk-occasion" className="block text-xs font-semibold text-ink">
                    Occasion
                  </label>
                  <select
                    id="bulk-occasion"
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                    className="mt-1 h-11 w-full rounded-xl border border-ink/20 bg-paper px-3 text-base text-ink focus:border-berry focus:outline-none sm:text-sm"
                  >
                    {OCCASIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bulk-weight" className="block text-xs font-semibold text-ink">
                    Weight (Kg)
                  </label>
                  <input
                    id="bulk-weight"
                    type="number"
                    min="0.5"
                    max="50"
                    step="0.5"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="mt-1 h-11 w-full rounded-xl border border-ink/20 bg-paper px-3 text-base text-ink tabular-nums focus:border-berry focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="bulk-date" className="block text-xs font-semibold text-ink">
                    Event Date
                  </label>
                  <input
                    id="bulk-date"
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="mt-1 h-11 w-full rounded-xl border border-ink/20 bg-paper px-3 text-base text-ink focus:border-berry focus:outline-none sm:text-sm"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={isEggless}
                      onChange={(e) => setIsEggless(e.target.checked)}
                      className="h-4 w-4 accent-berry"
                    />
                    <span>100% Eggless Preference</span>
                  </label>
                </div>
              </div>

              <div>
                <label htmlFor="bulk-notes" className="block text-xs font-semibold text-ink">
                  Flavour, Quantity & Design Notes
                </label>
                <textarea
                  id="bulk-notes"
                  rows={3}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., 3 Kg Red Velvet two-tier eggless cake + 40 paneer puffs for evening pickup"
                  className="mt-1 w-full rounded-xl border border-ink/20 bg-paper px-3.5 py-2.5 text-base text-ink focus:border-berry focus:outline-none sm:text-sm"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg bg-berry/10 px-3 py-2 text-xs text-berry">
                  {error}
                </p>
              )}

              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-11 flex-1 rounded-xl bg-berry px-5 text-sm font-semibold text-whip transition-colors hover:bg-ink disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Send Bulk Inquiry'}
                </button>
                <a
                  href={buildWhatsAppUrl(fallbackWaText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-berry/40 bg-paper px-4 text-xs font-semibold text-berry hover:bg-berry/5"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>WhatsApp Instead</span>
                </a>
              </div>
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}
