import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { displayName, firstInStock, isVariantInStock, sizeLabel } from '../../src/lib/display';
import { formatINR, MAX_INSCRIPTION_LENGTH, sanitizeInscription } from '../../src/lib/pricing';
import type { Product } from '../../src/lib/types';
import { Motif } from './motifs';
import { labelOf } from './names';
import { inTimeFor, isCoolCake, lastOrder, orderByWords, picksFor, type Lang, type Occasion } from './occasions';
import { Credit, emsOf, Picture, say } from './parts';
import { occasionPhoto, type Photo } from './pictures';
import type { SlideProps } from './Slider';

interface Flavour {
  id: string;
  name: Record<Lang, string>;
  classic?: Product;
  eggless?: Product;
}

/** Cool cakes that can still arrive in time, grouped by flavour, the ones that suit the occasion first. */
function flavoursFor(occasion: Occasion, products: Product[], now: Date): Flavour[] {
  const all = new Map<string, Flavour>();
  const cakes = inTimeFor(occasion, products.filter(isCoolCake), now);
  for (const product of [...picksFor(occasion, cakes, now), ...cakes]) {
    const id = product.slug.replace('-eggless', '');
    const flavour = all.get(id) ?? { id, name: { en: displayName(product.name).replace(/\s*(eggless\s*)?cool cake/i, ''), te: labelOf(product).big } };
    if (/eggless/.test(product.slug)) flavour.eggless = product;
    else flavour.classic = product;
    all.set(id, flavour);
  }
  return [...all.values()];
}

/** Width of a line of icing in ems, with room for the thickness of the line. */
const wide = (text: string) => emsOf(text, '100px Icing') + 0.16;

/** How far a name has to shrink to stay on one line. */
function useFit(text: string, ref: React.RefObject<HTMLInputElement | null>): number {
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    let live = true;
    const measure = () => {
      if (!live || !field.previousElementSibling) return;
      const base = parseFloat(getComputedStyle(field.previousElementSibling).fontSize);
      setFit(Math.min(1, field.clientWidth / (base * (wide(text) + 0.3))));
    };
    measure();
    void document.fonts.load('40px Icing', text || 'a').then(measure);
    window.addEventListener('resize', measure);
    return () => {
      live = false;
      window.removeEventListener('resize', measure);
    };
  }, [text, ref]);
  return fit;
}

function Print({ photo, lang }: { photo: Photo; lang: Lang }) {
  return (
    <figure className="ic-print">
      <img src={photo.src} alt={photo.alt} width="880" height="880" />
      <figcaption>{say(lang)('A New Year cake in Visakhapatnam, 12:14 am, 1 January 2013', 'విశాఖపట్నంలో న్యూ ఇయర్ కేక్, 1 జనవరి 2013, రాత్రి 12:14')}</figcaption>
    </figure>
  );
}

/** The longer line when a greeting is split over two lines as evenly as it can be. */
function widerHalf(text: string): number {
  const words = text.split(' ');
  return Math.min(...words.slice(1).map((_, i) => Math.max(wide(words.slice(0, i + 1).join(' ')), wide(words.slice(i + 1).join(' ')))));
}

/** The light on the icing and the piped shells. Drawn once for the page, used by every slide. */
export function IcingTools() {
  return (
    <svg className="sr" aria-hidden="true">
      {[
        { id: 'ice-s', blur: 1.5, drop: 2 },
        { id: 'ice-l', blur: 2.7, drop: 4 },
      ].map((f) => (
        <filter key={f.id} id={f.id} x="-4%" y="-20%" width="108%" height="150%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation={f.blur} result="b" />
          <feDiffuseLighting in="b" surfaceScale={f.blur * 1.5} diffuseConstant="1.05" lightingColor="#fff" result="d">
            <feDistantLight azimuth="235" elevation="56" />
          </feDiffuseLighting>
          <feComposite in="SourceGraphic" in2="d" operator="arithmetic" k1=".66" k2=".46" k3="0" k4="0" result="lit" />
          <feComposite in="lit" in2="SourceAlpha" operator="in" result="icing" />
          <feGaussianBlur in="SourceAlpha" stdDeviation={f.drop * 0.8} />
          <feOffset dx={f.drop * 0.5} dy={f.drop} result="o" />
          <feFlood floodColor="#780F3A" floodOpacity=".42" />
          <feComposite in2="o" operator="in" />
          <feMerge>
            <feMergeNode />
            <feMergeNode in="icing" />
          </feMerge>
        </filter>
      ))}
      <pattern id="shells" width="38" height="46" patternUnits="userSpaceOnUse">
        <path d="M-2 46V24C-2 9 9 2 20 3C32 4 40 13 40 26V46Z" className="shell" />
        <path d="M8 38C5 28 9 17 18 11M18 38C15 30 18 21 26 15M28 38C26 33 28 27 34 21" className="shell-line" />
      </pattern>
    </svg>
  );
}

export function Icing({ occasion, products, now, lang, onAdd }: SlideProps) {
  const t = say(lang);
  const [name, setName] = useState('');
  const [flavourId, setFlavourId] = useState<string | null>(null);
  const [wantsEggless, setWantsEggless] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  const [withExtra, setWithExtra] = useState(false);

  const flavours = useMemo(() => flavoursFor(occasion, products, now), [occasion, products, now]);
  const flavour = flavours.find((f) => f.id === flavourId) ?? flavours[0];
  const eggless = Boolean(flavour?.eggless && (wantsEggless || !flavour.classic));
  const cake = eggless ? flavour?.eggless : flavour?.classic;
  const wanted = size ?? (occasion.id === 'sankranti' ? 1 : 0);
  const variant = cake ? (cake.variants[wanted] && isVariantInStock(cake, cake.variants[wanted]) ? cake.variants[wanted] : firstInStock(cake)) : null;

  const extra = picksFor(occasion, products, now).find((p) => !isCoolCake(p));
  const extraVariant = extra ? firstInStock(extra) : null;

  const greeting = occasion.greeting[lang];
  const room = MAX_INSCRIPTION_LENGTH - greeting.length - 1;
  const typed = name.slice(0, room);
  const field = useRef<HTMLInputElement>(null);
  const fit = useFit(typed, field);
  const message = typed.trim() ? `${greeting} ${sanitizeInscription(typed)}` : greeting;

  const last = cake ? lastOrder(occasion, cake.leadTimeHours, now) : null;

  const photo = occasionPhoto(occasion.id);
  const words = greeting.split(' ');

  return (
    <section className="ic" data-occasion={occasion.id} aria-labelledby={`${occasion.id}-title`}>
      <div className="ic-field" style={{ '--len': wide(greeting), '--word': widerHalf(greeting) } as React.CSSProperties}>
        <div className="ic-art" aria-hidden="true">
          <Motif id={occasion.id} />
        </div>

        <h1 id={`${occasion.id}-title`} className="ice" key={lang} lang={lang}>
          {words.map((word, i) => (
            <Fragment key={i}>
              <span style={{ '--i': i } as React.CSSProperties}>{word}</span>{' '}
            </Fragment>
          ))}
        </h1>
        <input
          ref={field}
          className="ice ic-name"
          data-filled={typed !== '' || undefined}
          style={{ '--fit': fit } as React.CSSProperties}
          value={typed}
          maxLength={room}
          onChange={(e) => setName(e.target.value.replace(/^\s+/, ''))}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label={t('Name to write on the cake', 'కేక్ మీద రాయాల్సిన పేరు')}
          placeholder={t('Type a name', 'పేరు టైప్ చేయండి')}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
        />
        <p className="ic-hint">{t('It goes on the cake.', 'కేక్ మీద ఇదే రాస్తాం.')}</p>
        {photo && <Print photo={photo} lang={lang} />}
        <svg className="ic-edge" aria-hidden="true">
          <rect width="100%" height="46" fill="url(#shells)" />
        </svg>
      </div>

      <div className="ic-order">
        <div className="ic-cake">
          {cake && <Picture product={cake} first />}
          <div>
            <h2>{cake ? displayName(cake.name) : t('Cool cakes', 'కూల్ కేక్స్')}</h2>
            <p>{cake?.tastingNotes.split(' · ').join(', ')}</p>
          </div>
        </div>
        <div className="ic-flavours" role="group" aria-label={t('Flavour', 'ఫ్లేవర్')}>
          {flavours.slice(0, 4).map((f) => (
            <button key={f.id} type="button" aria-pressed={f.id === flavour?.id} onClick={() => setFlavourId(f.id)}>
              {f.name[lang]}
            </button>
          ))}
          <a href="#menu">{t('All flavours', 'అన్ని ఫ్లేవర్స్')}</a>
        </div>
        {cake && variant && (
          <div className="ic-buy">
            <div className="choice" role="group" aria-label={t('Size', 'సైజు')}>
              {cake.variants.map((v, i) => (
                <button key={v.id} type="button" aria-pressed={v.id === variant.id} disabled={!isVariantInStock(cake, v)} onClick={() => setSize(i)}>
                  {sizeLabel(v.label)}
                </button>
              ))}
            </div>
            <div className="choice" role="group" aria-label={t('Egg or eggless', 'ఎగ్ లేదా ఎగ్‌లెస్')}>
              <button type="button" aria-pressed={!eggless} disabled={!flavour?.classic} onClick={() => setWantsEggless(false)}>
                {t('With egg', 'ఎగ్‌తో')}
              </button>
              <button type="button" aria-pressed={eggless} disabled={!flavour?.eggless} onClick={() => setWantsEggless(true)}>
                {t('Eggless', 'ఎగ్‌లెస్')}
              </button>
            </div>
            {extra && extraVariant && (
              <label className="ic-extra">
                <input type="checkbox" checked={withExtra} onChange={(e) => setWithExtra(e.target.checked)} />
                <span>
                  {t('Add a', 'దీనితో')} {displayName(extra.name)}, {sizeLabel(extraVariant.label)}
                </span>
                <b className="nums">{formatINR(extraVariant.pricePaise)}</b>
              </label>
            )}
            <button
              type="button"
              className="buy"
              onClick={(e) => {
                const from = e.currentTarget.closest('.ic')?.querySelector('.ic-cake .pic') ?? null;
                onAdd({ product: cake, variant, message, when: '' }, from);
                if (withExtra && extra && extraVariant) onAdd({ product: extra, variant: extraVariant, message: '', when: '' }, null);
              }}
            >
              {t('Add to bag', 'బ్యాగ్‌లో వేయండి')}{' '}
              <span className="nums">{formatINR(variant.pricePaise + (withExtra && extraVariant ? extraVariant.pricePaise : 0))}</span>
            </button>
            {last && <p className="ic-when">{orderByWords(last, now, lang)}</p>}
          </div>
        )}
        {photo && (
          <div className="ic-proof">
            <Print photo={photo} lang={lang} />
            <Credit photo={photo} lang={lang} />
          </div>
        )}
      </div>
    </section>
  );
}
