import { useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import type { Lang } from '../lib/display';
import { MAX, RANGE } from '../lib/inputRules';
import { buildWhatsAppUrl } from '../lib/pricing';
import { formWords, say, shopInfo } from '../lib/telugu';
import { useSheet } from './openSheet';

interface BulkInquiryModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  /** Set by the tests, to draw what the server would answer. */
  initialError?: string;
  initialReference?: string;
}

/** The kitchen gets the English one, whatever the customer reads. */
const OCCASIONS: Record<string, string> = {
  Birthday: 'పుట్టినరోజు',
  'Wedding / Engagement': 'పెళ్లి / నిశ్చితార్థం',
  Anniversary: 'పెళ్లి రోజు',
  'Festival / Pooja': 'పండగ / పూజ',
  'School / Office Event': 'స్కూల్ / ఆఫీస్ ఫంక్షన్',
  'Other Bulk Order': 'వేరే పెద్ద ఆర్డర్',
};

/** The date so many days from now, written 2026-12-25. */
const dayFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const TELUGU_DAY = new Intl.DateTimeFormat('te-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export function BulkInquiryModal({ open, onClose, lang, initialError, initialReference }: BulkInquiryModalProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const shop = shopInfo(lang).name;
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [occasion, setOccasion] = useState('Birthday');
  const [eventDate, setEventDate] = useState(() => dayFromNow(2));
  const [weightKg, setWeightKg] = useState('2');
  const [isEggless, setIsEggless] = useState(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [submitted, setSubmitted] = useState<{ referenceId: string; waText: string } | null>(
    initialReference ? { referenceId: initialReference, waText: '' } : null
  );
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
        t(`Hi ${shop}! I submitted a custom/bulk cake inquiry (#${refId}).`, `హాయ్ ${shop}! పెద్ద ఆర్డర్ వివరాలు సైట్‌లో పంపాను (#${refId}).`),
        `${t('Name', 'పేరు')}: ${customerName.trim()}`,
        `${t('Phone', 'ఫోన్')}: ${customerPhone.trim()}`,
        t(`Occasion: ${occasion}`, `ఫంక్షన్: ${OCCASIONS[occasion]}`),
        eventDate ? `${t('Event Date', 'తేదీ')}: ${eventDate}` : null,
        t(`Weight: ${weightKg} Kg (${isEggless ? '100% Eggless' : 'Classic'})`, `కేక్ బరువు: ${weightKg} కిలో (${isEggless ? 'ఎగ్‌లెస్' : 'ఎగ్‌తో'})`),
        notes.trim() ? `${t('Details', 'వివరాలు')}: ${notes.trim()}` : null,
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
    t(`Hi ${shop}! I would like to inquire about a custom / bulk cake order.`, `హాయ్ ${shop}! ఒక పెద్ద ఆర్డర్ గురించి అడగాలి.`),
    t(`Occasion: ${occasion}`, `ఫంక్షన్: ${OCCASIONS[occasion]}`),
    eventDate ? `${t('Date', 'తేదీ')}: ${eventDate}` : null,
    t(`Approx Weight: ${weightKg} Kg (${isEggless ? 'Eggless' : 'Classic'})`, `కేక్ బరువు: ${weightKg} కిలో (${isEggless ? 'ఎగ్‌లెస్' : 'ఎగ్‌తో'})`),
    notes.trim() ? `${t('Notes', 'వివరాలు')}: ${notes.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <dialog {...sheet} className="sheet small" aria-labelledby="bulk-title">
      <button type="button" className="sheet-close" aria-label={t('Close', 'మూసేయండి')} onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <h2 id="bulk-title" className="sheet-title">
        {submitted ? t('Got it. We’ll call you.', 'అందింది. మేమే కాల్ చేస్తాం.') : t('Plan a big order', 'పెద్ద ఆర్డర్ ప్లాన్ చేయండి')}
      </h2>
      {submitted ? (
        <>
          <div className="sheet-scroll">
            <p className="lead">{t('We ring you back to settle the flavour, the design and the price.', 'ఫ్లేవర్, డిజైన్, ధర మాట్లాడటానికి మేము కాల్ చేస్తాం.')}</p>
            <p>
              {t('Your reference is', 'మీ రిఫరెన్స్ నంబర్')} <strong className="nums">{submitted.referenceId}</strong>.
            </p>
          </div>
          <div className="sheet-foot stack">
            <a className="buy" href={buildWhatsAppUrl(submitted.waText)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={20} aria-hidden="true" />
              {t('Send it on WhatsApp too', 'వాట్సాప్‌లో కూడా పంపండి')}
            </a>
            <button type="button" className="soft" onClick={onClose}>
              {t('Back to the menu', 'మెనూకి వెళ్లండి')}
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={handleSubmit} {...formWords(lang)}>
          <div className="sheet-scroll">
            <div className="fields">
              <div className="field">
                <label htmlFor="bulk-name">{t('Your name', 'మీ పేరు')}</label>
                <input id="bulk-name" autoComplete="name" required maxLength={MAX.name} value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="bulk-phone">{t('Phone or WhatsApp', 'ఫోన్ లేదా వాట్సాప్ నంబర్')}</label>
                <input id="bulk-phone" className="nums" type="tel" inputMode="tel" autoComplete="tel" required maxLength={MAX.phone} value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="bulk-occasion">{t('What’s the occasion?', 'ఏ ఫంక్షన్‌కి?')}</label>
                <select id="bulk-occasion" value={occasion} onChange={(event) => setOccasion(event.target.value)}>
                  {Object.entries(OCCASIONS).map(([item, telugu]) => (
                    <option key={item} value={item}>
                      {t(item, telugu)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="bulk-date">{t('When is it?', 'ఎప్పుడు?')}</label>
                {lang === 'en' ? (
                  <input id="bulk-date" type="date" required value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
                ) : (
                  // The browser's calendar speaks the browser's language, so in Telugu the next half year is a list.
                  <select id="bulk-date" value={eventDate} onChange={(event) => setEventDate(event.target.value)}>
                    {Array.from({ length: 180 }, (_, i) => dayFromNow(i + 1)).map((day) => (
                      <option key={day} value={day}>
                        {TELUGU_DAY.format(new Date(day))}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="field">
                <label htmlFor="bulk-weight">{t('Cake weight in kg', 'కేక్ ఎన్ని కిలోలు?')}</label>
                <input id="bulk-weight" className="nums" type="number" inputMode="decimal" {...RANGE.cakeKg} step="0.5" value={weightKg} onChange={(event) => setWeightKg(event.target.value)} />
              </div>
              <div className="field">
                <span className="label" id="bulk-egg">
                  {t('Egg or eggless?', 'ఎగ్‌తోనా, ఎగ్‌లెస్సా?')}
                </span>
                <div className="choice" role="group" aria-labelledby="bulk-egg">
                  <button type="button" aria-pressed={isEggless} onClick={() => setIsEggless(true)}>
                    {t('Eggless', 'ఎగ్‌లెస్')}
                  </button>
                  <button type="button" aria-pressed={!isEggless} onClick={() => setIsEggless(false)}>
                    {t('With egg', 'ఎగ్‌తో')}
                  </button>
                </div>
              </div>
              <div className="field wide">
                <label htmlFor="bulk-notes">{t('Flavours, numbers and design', 'ఫ్లేవర్స్, ఎన్ని కావాలి, డిజైన్')}</label>
                <textarea
                  id="bulk-notes"
                  rows={3}
                  maxLength={MAX.notes}
                  value={notes}
                  placeholder={t('A two-tier red velvet cake and 40 paneer puffs', 'రెండు అంతస్తుల రెడ్ వెల్వెట్ కేక్, 40 పనీర్ పఫ్స్')}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </div>
            </div>
            {error && (
              <p role="alert" className="alert">
                {say(error, lang)}
              </p>
            )}
          </div>
          <div className="sheet-foot stack">
            <button type="submit" className="buy" disabled={submitting}>
              {submitting ? t('Sending', 'పంపుతున్నాం') : t('Ask for a price', 'ధర అడగండి')}
            </button>
            <a className="link" href={buildWhatsAppUrl(fallbackWaText)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} aria-hidden="true" />
              {t('Use WhatsApp instead', 'వాట్సాప్‌లో అడగండి')}
            </a>
          </div>
        </form>
      )}
    </dialog>
  );
}
