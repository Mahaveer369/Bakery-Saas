import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BakeryHero, type BakeryHeroProps } from './BakeryHero';
import { FestivalHero, useLive } from './FestivalHero';
import type { BakeHandlers } from './ProductCard';
import { skyshots } from '../lib/liveScene';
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

/** The New Year behind its door: a lit candle, and skyshots above it. */
function NightDoor({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLive(() => canvas.current && skyshots(canvas.current, prefersReducedMotion(), null), playing, []);
  return <canvas ref={canvas} aria-hidden="true" />;
}

interface HeroSliderProps extends Omit<BakeryHeroProps, 'leads'> {
  /** When this page was built, or opened if it was not prebuilt. */
  builtAt: number;
  onQuickAdd: BakeHandlers['onQuickAdd'];
}

/**
 * One scene per festival the shop can still deliver for, nearest first, then the birthday hero.
 * One is open. The others stand beside it as doors, a slice of their own photo, and slide open when you press them.
 * With no festival open, only the birthday hero is left.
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
  // Kept by name: a festival closing while the page is open must not change the scene you chose.
  const [chosen, setChosen] = useState<string | null>(null);
  const at = Math.max(0, occasions.findIndex((o) => o.id === chosen));

  // The script in index.html marks a page whose first festival has ended since it was built. The scenes are right again from here.
  useLayoutEffect(() => {
    if (Date.now() - now.getTime() < 2 * MINUTE) delete document.documentElement.dataset.late;
  }, [now]);

  // The scenes behind the doors are made ready once the page is quiet, so that a door has nothing to wait for.
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const later = () => setQuiet(true);
    const idle = window.requestIdleCallback?.(later, { timeout: 2500 }) ?? window.setTimeout(later, 1500);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(idle) : window.clearTimeout(idle));
  }, []);

  const open = (id: string) => {
    setChosen(id);
    // On a phone the doors are under the scene, so go back up to it.
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
    // The door you pressed is gone: a keyboard carries on inside the scene.
    requestAnimationFrame(() => document.getElementById(`slide-${id}`)?.focus({ preventScroll: true }));
  };

  return (
    <section className="slider" data-many={many || undefined} data-moved={chosen !== null || undefined} style={{ '--n': occasions.length } as CSSProperties} aria-label={t('What are we celebrating?', 'ఏ వేడుక?')}>
      {occasions.map((o, i) => {
        const shut = i !== at;
        const offer = offers[i];
        return (
          <div key={o.id} className="scene" id={`slide-${o.id}`} data-shut={shut ? (i < at ? 'left' : 'right') : undefined} style={{ '--i': i } as CSSProperties} tabIndex={-1}>
            <div className="scene-in" inert={shut}>
              {offer ? (
                <FestivalHero offer={offer} now={now} open={!shut} quiet={quiet} isOpen={isOpen} lang={lang} onAdd={onAdd} onQuickAdd={onQuickAdd} />
              ) : (
                <BakeryHero products={products} isOpen={isOpen} lang={lang} leads={!many} onAdd={onAdd} onMoreCakes={onMoreCakes} />
              )}
            </div>
            {many && (
              <button type="button" className="door" inert={!shut} aria-expanded={!shut} aria-controls={`slide-${o.id}`} onClick={() => open(o.id)}>
                <picture>
                  <source media="(min-width: 64rem)" srcSet={`/hero/door-${o.id}-tall.webp`} />
                  <img src={`/hero/door-${o.id}-wide.webp`} alt="" loading="lazy" decoding="async" fetchPriority="low" />
                </picture>
                {quiet && o.id === 'new-year' && <NightDoor playing={shut} />}
                <span>
                  {o.name}
                  <small className="nums">{o.day}</small>
                </span>
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
