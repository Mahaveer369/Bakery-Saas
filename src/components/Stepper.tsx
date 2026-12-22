import { Minus, Plus, Trash2 } from 'lucide-react';

interface StepperProps {
  name: string;
  quantity: number;
  /** True when the next tap on minus takes the bake out of the bag. */
  removes?: boolean;
  canAdd?: boolean;
  className?: string;
  onLess: () => void;
  onMore: () => void;
}

export function Stepper({ name, quantity, removes, canAdd = true, className = '', onLess, onMore }: StepperProps) {
  return (
    <div className={`step ${className}`} role="group" aria-label={`${name}, ${quantity}`}>
      <button type="button" aria-label={removes ? `Remove ${name}` : `One less ${name}`} disabled={!removes && quantity <= 1} onClick={onLess}>
        {removes ? <Trash2 size={18} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
      </button>
      <span className="nums" aria-live="polite">
        {quantity}
      </span>
      <button type="button" aria-label={`One more ${name}`} disabled={!canAdd} onClick={onMore}>
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
