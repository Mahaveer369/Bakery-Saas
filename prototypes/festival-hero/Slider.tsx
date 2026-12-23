import { useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { BakeryHero } from '../../src/components/BakeryHero';
import { prefersReducedMotion } from '../../src/lib/motion';
import type { Product } from '../../src/lib/types';
import { bestSlot, dayNumber, occasionsAt, picksFor, weekday, type Occasion, type OccasionId } from './occasions';
import { say, type VariantProps } from './parts';

export interface SlideProps extends VariantProps {
  occasion: Occasion;
}

/**
 * One hero, one slide per occasion. The nearest festival comes first and the shop's own birthday hero is always last.
 * It moves only when someone moves it: a swipe, a tab, an arrow. With no festival open, only the birthday hero is left.
 */
interface SliderProps extends VariantProps {
  onMore: () => void;
  Slide: ComponentType<SlideProps>;
  /** What the festival slides sell. A slide stays only while one of these can still arrive. */
  sells: (product: Product) => boolean;
}
export function Slider({ products, now, lang, onAdd, onMore, Slide, sells }: SliderProps) {
  const t = say(lang);
  const sold = useMemo(() => products.filter(sells), [products, sells]);
  const occasions = useMemo(() => occasionsAt(now, sold), [now, sold]);
  const many = occasions.length > 1;
  const [at, setAt] = useState(0);
  const here = useRef<OccasionId | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const buttons = () => [...(tabs.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];

  // The mark sits under the tab of the slide you see, and travels with your finger in between.
  const follow = () => {
    const box = track.current;
    if (!box?.clientWidth) return;
    const place = Math.min(Math.max(box.scrollLeft / box.clientWidth, 0), occasions.length - 1);
    const nearest = Math.round(place);
    here.current = occasions[nearest].id;
    setAt(nearest);
    const all = buttons();
    if (!mark.current || !all.length) return;
    const [from, to, part] = [all[Math.floor(place)], all[Math.ceil(place)], place % 1];
    mark.current.style.transform = `translateX(${from.offsetLeft + (to.offsetLeft - from.offsetLeft) * part}px)`;
    mark.current.style.width = `${from.offsetWidth + (to.offsetWidth - from.offsetWidth) * part}px`;
  };

  // A turned phone, or a festival closing while the page is open, must not change the slide you are on.
  const ids = occasions.map((o) => o.id).join();
  useLayoutEffect(() => {
    const box = track.current;
    if (!box) return;
    let width = 0;
    const settle = () => {
      if (box.clientWidth !== width) {
        width = box.clientWidth;
        box.scrollLeft = Math.max(0, occasions.findIndex((o) => o.id === here.current)) * width;
      }
      follow();
    };
    settle();
    const watch = new ResizeObserver(settle);
    [box, tabs.current].forEach((el) => el && watch.observe(el));
    return () => watch.disconnect();
  }, [ids, lang]);

  // Built once per change of menu, clock or language, so turning a slide never redraws the others.
  const slides = useMemo(
    () =>
      occasions.map((o) =>
        o.id === 'birthday' ? (
          <BakeryHero
            products={products}
            isOpen
            lang={lang}
            onAdd={(product, variant, message, _eggless, picture) => onAdd({ product, variant, message, when: '' }, picture)}
            onMoreCakes={onMore}
          />
        ) : (
          <Slide occasion={o} products={products} now={now} lang={lang} onAdd={onAdd} />
        )
      ),
    [occasions, products, now, lang]
  );

  const go = (i: number) => {
    const next = (i + occasions.length) % occasions.length;
    track.current?.scrollTo({ left: next * track.current.clientWidth, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
    return next;
  };

  return (
    <section className="slider" data-many={many || undefined} aria-label={t('What are we celebrating?', 'ఏ వేడుక?')}>
      {many && (
        <div
          className="slider-tabs"
          role="tablist"
          ref={tabs}
          onKeyDown={(e) => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            e.stopPropagation();
            buttons()[go(at + step)]?.focus({ preventScroll: true });
          }}
        >
          <span className="slider-mark" aria-hidden="true" ref={mark} />
          {occasions.map((o, i) => {
            const slot = o.days.length ? bestSlot(o, Math.min(...picksFor(o, sold, now).map((p) => p.leadTimeHours)), now) : null;
            return (
              <button key={o.id} type="button" role="tab" id={`tab-${o.id}`} aria-controls={`slide-${o.id}`} aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => go(i)}>
                {o.name[lang]}
                <small className="nums">{slot ? `${weekday(slot.iso, lang)} ${dayNumber(slot.iso)}` : t('Any day', 'ఏ రోజైనా')}</small>
              </button>
            );
          })}
        </div>
      )}
      <div className="slider-track" ref={track} onScroll={follow}>
        {occasions.map((o, i) => (
          <div key={o.id} className="slide" id={`slide-${o.id}`} role={many ? 'tabpanel' : undefined} aria-labelledby={many ? `tab-${o.id}` : undefined} inert={i !== at}>
            {slides[i]}
          </div>
        ))}
      </div>
      {many &&
        ([-1, 1] as const).map((step) => (
          <button key={step} type="button" className="slider-arrow" data-step={step} onClick={() => go(at + step)} aria-label={step < 0 ? t('Previous', 'ముందుది') : t('Next', 'తర్వాతది')}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d={step < 0 ? 'm14.5 5-7 7 7 7' : 'm9.5 5 7 7-7 7'} />
            </svg>
          </button>
        ))}
    </section>
  );
}
