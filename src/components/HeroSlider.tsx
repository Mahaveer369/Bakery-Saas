import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BakeryHero, type BakeryHeroProps } from './BakeryHero';
import { FestivalHero, IcingTools } from './FestivalHero';
import type { BakeHandlers } from './ProductCard';
import { prefersReducedMotion } from '../lib/motion';
import { festivalsAt, shortDay } from '../lib/occasions';

const MINUTE = 60_000;
const everyMinute = (tick: () => void) => {
  const timer = window.setInterval(tick, MINUTE / 2);
  return () => window.clearInterval(timer);
};

/** The time, to the minute. A prebuilt page is first drawn at its build time, exactly as in its HTML; then the real clock takes over. */
function useNow(builtAt: number): Date {
  const minute = useSyncExternalStore(everyMinute, () => Math.floor(Date.now() / MINUTE), () => Math.floor(builtAt / MINUTE));
  return useMemo(() => new Date(minute * MINUTE), [minute]);
}

interface HeroSliderProps extends Omit<BakeryHeroProps, 'leads'> {
  /** When this page was built, or opened if it was not prebuilt. */
  builtAt: number;
  onQuickAdd: BakeHandlers['onQuickAdd'];
}

/**
 * One slide per festival the shop can still deliver for, nearest first, then the birthday hero.
 * It moves only when someone moves it: a swipe, a tab, an arrow. With no festival open, only the birthday hero is left.
 */
export function HeroSlider({ products, isOpen, lang, builtAt, onAdd, onQuickAdd, onMoreCakes }: HeroSliderProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const now = useNow(builtAt);
  const offers = useMemo(() => festivalsAt(now, products), [now, products]);
  const occasions = [
    ...offers.map(({ festival, slot }) => ({ id: festival.id as string, name: festival.name[lang], day: shortDay(slot, lang) })),
    { id: 'birthday', name: t('Birthday', 'పుట్టినరోజు'), day: t('Any day', 'ఏ రోజైనా') },
  ];
  const many = occasions.length > 1;
  const [at, setAt] = useState(0);
  /** The slide someone moved to. */
  const chosen = useRef<string | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const buttons = () => [...(tabs.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];

  // The mark sits under the tab of the slide you see, and travels with your finger in between.
  const follow = (): number => {
    const box = track.current;
    if (!box?.clientWidth) return at;
    const place = Math.min(Math.max(box.scrollLeft / box.clientWidth, 0), occasions.length - 1);
    const nearest = Math.round(place);
    setAt(nearest);
    const all = buttons();
    if (mark.current && all.length) {
      const [from, to, part] = [all[Math.floor(place)], all[Math.ceil(place)], place % 1];
      mark.current.style.transform = `translateX(${from.offsetLeft + (to.offsetLeft - from.offsetLeft) * part}px)`;
      mark.current.style.width = `${from.offsetWidth + (to.offsetWidth - from.offsetWidth) * part}px`;
    }
    return nearest;
  };

  // A turned phone, or a festival closing while the page is open, must not change the slide you chose.
  const ids = occasions.map((o) => o.id).join();
  useLayoutEffect(() => {
    const box = track.current;
    if (!box) return;
    let width = 0;
    const settle = () => {
      if (box.clientWidth !== width) {
        width = box.clientWidth;
        if (chosen.current) box.scrollLeft = Math.max(0, occasions.findIndex((o) => o.id === chosen.current)) * width;
      }
      follow();
    };
    settle();
    const watch = new ResizeObserver(settle);
    [box, tabs.current].forEach((el) => el && watch.observe(el));
    return () => watch.disconnect();
  }, [ids, lang]);

  // The build script marks a page whose first festival has ended (see prerender-seo.ts). The slides are right again from here.
  useLayoutEffect(() => {
    if (Date.now() - now.getTime() < 2 * MINUTE) delete document.documentElement.dataset.late;
  }, [now]);

  // Built only when something in them changes, so turning a slide never redraws the others.
  const slides = useMemo(
    () => [
      ...offers.map((offer) => <FestivalHero offer={offer} now={now} isOpen={isOpen} lang={lang} onAdd={onAdd} onQuickAdd={onQuickAdd} onMoreCakes={onMoreCakes} />),
      <BakeryHero products={products} isOpen={isOpen} lang={lang} leads={offers.length === 0} onAdd={onAdd} onMoreCakes={onMoreCakes} />,
    ],
    [offers, now, products, isOpen, lang, onAdd, onQuickAdd, onMoreCakes]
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
          onKeyDown={(event) => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            buttons()[go(at + step)]?.focus({ preventScroll: true });
          }}
        >
          <span className="slider-mark" aria-hidden="true" ref={mark} />
          {occasions.map((o, i) => (
            <button key={o.id} type="button" role="tab" id={`tab-${o.id}`} aria-controls={`slide-${o.id}`} aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => go(i)}>
              {o.name}
              <small className="nums">{o.day}</small>
            </button>
          ))}
        </div>
      )}
      <div
        className="slider-track"
        ref={track}
        onScroll={() => {
          chosen.current = occasions[follow()].id;
        }}
      >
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
      {many && <IcingTools />}
    </section>
  );
}
