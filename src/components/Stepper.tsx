import { Minus, Plus, Trash2 } from 'lucide-react';
import type { Lang } from '../lib/display';

interface StepperProps {
  name: string;
  quantity: number;
  lang: Lang;
  /** True when the next tap on minus takes the bake out of the bag. */
  removes?: boolean;
  canAdd?: boolean;
  className?: string;
  onLess: () => void;
  onMore: () => void;
}

export function Stepper({ name, quantity, lang, removes, canAdd = true, className = '', onLess, onMore }: StepperProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  return (
    <div className={`step ${className}`} role="group" aria-label={`${name}, ${quantity}`}>
      <button type="button" aria-label={removes ? t(`Remove ${name}`, `${name} తీసేయండి`) : t(`One less ${name}`, `${name} ఒకటి తగ్గించండి`)} disabled={!removes && quantity <= 1} onClick={onLess}>
        {removes ? <Trash2 size={18} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
      </button>
      <span className="nums" aria-live="polite">
        {quantity}
      </span>
      <button type="button" aria-label={t(`One more ${name}`, `${name} ఇంకొకటి`)} disabled={!canAdd} onClick={onMore}>
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
