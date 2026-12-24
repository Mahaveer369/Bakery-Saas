import { formatINR } from '../lib/pricing';
import type { Lang } from '../lib/display';

interface BagBarProps {
  lang: Lang;
  totalPaise: number;
  /** Null when picking up, where delivery does not apply. */
  freeOverPaise: number | null;
  onOpen: () => void;
}

/** Phones only: the bag stays under the thumb while you keep shopping. */
export function BagBar({ lang, totalPaise, freeOverPaise, onOpen }: BagBarProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const left = freeOverPaise === null ? 0 : Math.max(0, freeOverPaise - totalPaise);
  return (
    <div className="bagbar">
      <div className="bagbar-note">
        <p>
          {freeOverPaise === null
            ? t('Pickup is free', 'పికప్ ఉచితం')
            : left > 0
              ? t(`${formatINR(left)} more for free delivery`, `ఇంకా ${formatINR(left)} వేస్తే డెలివరీ ఉచితం`)
              : t('Delivery is free', 'డెలివరీ ఉచితం')}
        </p>
        {freeOverPaise !== null && (
          <span className="meter" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.min(1, totalPaise / Math.max(1, freeOverPaise))})` }} />
          </span>
        )}
      </div>
      <button type="button" className="buy" onClick={onOpen}>
        {t('View bag', 'బ్యాగ్ చూడండి')} <span className="nums">{formatINR(totalPaise)}</span>
      </button>
    </div>
  );
}
