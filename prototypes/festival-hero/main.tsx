import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { INITIAL_STATIC_CATALOG } from '../../src/lib/staticCatalog';
import { prefersReducedMotion } from '../../src/lib/motion';
import type { Product } from '../../src/lib/types';
import '../../src/tokens.css';
import '../../src/base.css';
import '../../src/storefront.css';
import { Icing, IcingTools } from './Icing';
import { isCoolCake, reasons, type Lang } from './occasions';
import { Bag, Header, Menu, type BagLine, type VariantProps } from './parts';
import { readyNote, Showing } from './Showing';
import { Slider } from './Slider';
import './styles.css';
import './picker.css';

const VARIANTS = [
  { name: 'Icing', Slide: Icing, sells: isCoolCake },
  { name: 'Showtimes', Slide: Showing, sells: () => true },
];

const CLOCKS: Array<[string, string]> = [
  ['', 'Right now'],
  ['2026-12-24T16:00:00+05:30', '24 Dec, 4 PM'],
  ['2026-12-25T16:00:00+05:30', '25 Dec, 4 PM'],
  ['2026-12-31T11:00:00+05:30', '31 Dec, 11 AM'],
  ['2027-01-08T11:00:00+05:30', '8 Jan, 11 AM'],
  ['2027-02-10T11:00:00+05:30', '10 Feb, 11 AM'],
];

const query = new URLSearchParams(location.search);
const remember = (key: string, value: string) => {
  const url = new URL(location.href);
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  history.replaceState(null, '', url);
};

/** The real menu when the shop's server is running, its built-in copy otherwise. Read only. */
function useProducts(): Product[] | null {
  const [products, setProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    fetch('/api/products')
      .then((r) => r.json())
      .then((data: { products: Product[] }) => data.products)
      .catch(() => INITIAL_STATIC_CATALOG)
      // Labels are measured, so wait for their font.
      .then((menu) => Promise.allSettled([document.fonts.load('700 40px "Telugu UI"', 'క'), document.fonts.load('40px Icing', 'aక')]).then(() => setProducts(menu)));
  }, []);
  return products;
}

/** What was bought shrinks into the bag. */
function fly(from: Element | null) {
  const bag = document.querySelector('[data-bag]')?.getBoundingClientRect();
  if (!from || !bag || prefersReducedMotion()) return;
  const box = from.getBoundingClientRect();
  const copy = from.cloneNode(true) as HTMLElement;
  copy.classList.add('flying');
  Object.assign(copy.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  document.querySelector('.proto')?.append(copy);
  const x = bag.left + bag.width / 2 - box.left - box.width / 2;
  const y = bag.top + bag.height / 2 - box.top - box.height / 2;
  copy
    .animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'translateY(10px) rotate(-3deg)', opacity: 1, offset: 0.28 },
        { transform: `translate(${x}px, ${y}px) scale(.08) rotate(8deg)`, opacity: 0.4 },
      ],
      { duration: 520, easing: 'cubic-bezier(.32,.72,0,1)' }
    )
    .finished.finally(() => copy.remove());
}

function Prototype() {
  const products = useProducts();
  const [variant, setVariant] = useState(() => {
    const v = Number(query.get('v'));
    return v >= 1 && v <= VARIANTS.length ? v - 1 : 0;
  });
  const [run, setRun] = useState(0);
  const [clockIso, setClockIso] = useState(query.get('now') ?? '');
  const [lang, setLang] = useState<Lang>(query.get('lang') === 'te' ? 'te' : 'en');
  const [live, setLive] = useState(() => new Date());
  const [lines, setLines] = useState<BagLine[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const picker = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setLive(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const [fixed, setFixed] = useState(() => (clockIso ? new Date(clockIso) : null));
  const now = fixed ?? live;

  const show = (i: number) => {
    if (i < 0 || i >= VARIANTS.length) return;
    setVariant(i);
    setRun((n) => n + 1);
    remember('v', String(i + 1));
  };

  useLayoutEffect(() => {
    const place = () => {
      const el = picker.current?.querySelector<HTMLElement>('[data-active]');
      if (!el || !highlight.current) return;
      highlight.current.style.width = `${el.offsetWidth}px`;
      highlight.current.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [variant, products]);
  useEffect(() => {
    if (products) requestAnimationFrame(() => requestAnimationFrame(() => picker.current?.setAttribute('data-ready', '')));
  }, [products]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= VARIANTS.length) show(num - 1);
      else if (e.key === 'ArrowRight') show((variant + 1) % VARIANTS.length);
      else if (e.key === 'ArrowLeft') show((variant - 1 + VARIANTS.length) % VARIANTS.length);
      else if (e.key === 'r' || e.key === 'R') setRun((n) => n + 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [variant]);

  if (!products) return null;
  const add: VariantProps['onAdd'] = (line, from) => {
    fly(from);
    setLines((all) => [...all, { ...line, key: Date.now() + all.length }]);
  };
  return (
    <div className="shop proto" lang={lang}>
      <Header lang={lang} onLang={(next) => { setLang(next); remember('lang', next === 'te' ? 'te' : ''); }} count={lines.length} onBag={() => setBagOpen(true)} />
      <main>
        <Slider
          key={`${variant}-${run}-${clockIso}`}
          Slide={VARIANTS[variant].Slide}
          sells={VARIANTS[variant].sells}
          products={products}
          now={now}
          lang={lang}
          onAdd={add}
          onMore={() => document.getElementById('menu')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'instant' : 'smooth' })}
        />
        <Menu products={products} lang={lang} note={variant === 1 ? readyNote(products, now, lang) : undefined} onAdd={add} />
      </main>
      <IcingTools />
      <Bag lines={lines} lang={lang} open={bagOpen} onClose={() => setBagOpen(false)} onRemove={(key) => setLines((all) => all.filter((l) => l.key !== key))} />

      {query.get('chrome') !== 'off' && (
        <>
          <details className="proto-clock">
            <summary>
              Clock<span>: {CLOCKS.find(([iso]) => iso === clockIso)?.[1] ?? clockIso}</span>
            </summary>
            <div>
              {CLOCKS.map(([iso, label]) => (
                <button
                  key={iso}
                  type="button"
                  aria-pressed={iso === clockIso}
                  onClick={() => {
                    setClockIso(iso);
                    setFixed(iso ? new Date(iso) : null);
                    remember('now', iso);
                  }}
                >
                  {label}
                </button>
              ))}
              <p>Why this order?</p>
              <ol>
                {reasons(now, products.filter(VARIANTS[variant].sells)).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ol>
            </div>
          </details>
          <nav className="proto-picker" aria-label="Prototype variants" ref={picker}>
            <span className="proto-picker-highlight" aria-hidden="true" ref={highlight} />
            {VARIANTS.map((v, i) => (
              <button key={v.name} type="button" className="proto-picker-item" data-active={i === variant ? '' : undefined} aria-current={i === variant ? 'true' : undefined} onClick={() => show(i)}>
                {v.name}
              </button>
            ))}
            <span className="proto-picker-divider" aria-hidden="true" />
            <button type="button" className="proto-picker-item proto-picker-replay" aria-label="Replay animation (R)" onClick={() => setRun((n) => n + 1)}>
              ↻
            </button>
          </nav>
        </>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Prototype />);
