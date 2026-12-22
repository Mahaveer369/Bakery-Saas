import { useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { buildWhatsAppUrl, SHOP_INFO } from '../lib/pricing';
import { useSheet } from './openSheet';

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
  const [submitted, setSubmitted] = useState<{ referenceId: string; waText: string } | null>(null);
  const sheet = useSheet(open, onClose);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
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
      const data = (await resp.json()) as { inquiry?: { id: string }; error?: string };
      if (!resp.ok) {
        setError(data.error ?? 'We could not send that. Please try WhatsApp instead.');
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
      setError('We could not reach the bakery. You can send the same details on WhatsApp.');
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
    <dialog {...sheet} className="sheet small" aria-labelledby="bulk-title">
      <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <h2 id="bulk-title" className="sheet-title">
        {submitted ? 'Got it. We’ll call you.' : 'Plan a big order'}
      </h2>
      {submitted ? (
        <>
          <div className="sheet-scroll">
            <p className="lead">We ring you back to settle the flavour, the design and the price.</p>
            <p>
              Your reference is <strong className="nums">{submitted.referenceId}</strong>.
            </p>
          </div>
          <div className="sheet-foot stack">
            <a className="buy" href={buildWhatsAppUrl(submitted.waText)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={20} aria-hidden="true" />
              Send it on WhatsApp too
            </a>
            <button type="button" className="soft" onClick={onClose}>
              Back to the menu
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="sheet-scroll">
            <div className="fields">
              <div className="field">
                <label htmlFor="bulk-name">Your name</label>
                <input id="bulk-name" autoComplete="name" required value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="bulk-phone">Phone or WhatsApp</label>
                <input id="bulk-phone" className="nums" type="tel" inputMode="tel" autoComplete="tel" required value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="bulk-occasion">What’s the occasion?</label>
                <select id="bulk-occasion" value={occasion} onChange={(event) => setOccasion(event.target.value)}>
                  {OCCASIONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="bulk-date">When is it?</label>
                <input id="bulk-date" type="date" required value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="bulk-weight">Cake weight in kg</label>
                <input id="bulk-weight" className="nums" type="number" inputMode="decimal" min="0.5" max="50" step="0.5" value={weightKg} onChange={(event) => setWeightKg(event.target.value)} />
              </div>
              <div className="field">
                <span className="label" id="bulk-egg">
                  Egg or eggless?
                </span>
                <div className="choice" role="group" aria-labelledby="bulk-egg">
                  <button type="button" aria-pressed={isEggless} onClick={() => setIsEggless(true)}>
                    Eggless
                  </button>
                  <button type="button" aria-pressed={!isEggless} onClick={() => setIsEggless(false)}>
                    With egg
                  </button>
                </div>
              </div>
              <div className="field wide">
                <label htmlFor="bulk-notes">Flavours, numbers and design</label>
                <textarea
                  id="bulk-notes"
                  rows={3}
                  maxLength={500}
                  value={notes}
                  placeholder="A two-tier red velvet cake and 40 paneer puffs"
                  onChange={(event) => setNotes(event.target.value)}
                />
              </div>
            </div>
            {error && (
              <p role="alert" className="alert">
                {error}
              </p>
            )}
          </div>
          <div className="sheet-foot stack">
            <button type="submit" className="buy" disabled={submitting}>
              {submitting ? 'Sending' : 'Ask for a price'}
            </button>
            <a className="link" href={buildWhatsAppUrl(fallbackWaText)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} aria-hidden="true" />
              Use WhatsApp instead
            </a>
          </div>
        </form>
      )}
    </dialog>
  );
}
