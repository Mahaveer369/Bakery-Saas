import { type CSSProperties, Fragment, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type BakeryHeroProps, measure } from './BakeryHero';
import { Motif } from './Motif';
import { PhotoCredit } from './PhotoCredit';
import type { BakeHandlers } from './ProductCard';
import { AP_PHOTOS, bakePhoto, photoOf } from '../lib/counterImages';
import { displayName, firstInStock, isVariantInStock, type Lang, sizeLabel } from '../lib/display';
import { flavourName } from '../lib/flavours';
import { type OpenFestival, orderByWords } from '../lib/occasions';
import { formatINR, MAX_INSCRIPTION_LENGTH, sanitizeInscription } from '../lib/pricing';
import type { Product } from '../lib/types';

interface FestivalHeroProps extends Omit<BakeryHeroProps, 'products' | 'leads'> {
  offer: OpenFestival;
  now: Date;
  onQuickAdd: BakeHandlers['onQuickAdd'];
}

interface Flavour {
  id: string;
  name: string;
  classic?: Product;
  eggless?: Product;
}

/** One chip per flavour, whether it is baked with egg, without, or both. */
function flavoursOf(cakes: Product[], lang: Lang): Flavour[] {
  const all = new Map<string, Flavour>();
  for (const cake of cakes) {
    const id = cake.slug.replace('-eggless', '');
    const flavour = all.get(id) ?? { id, name: flavourName(cake, lang) };
    flavour[/eggless/.test(cake.slug) ? 'eggless' : 'classic'] = cake;
    all.set(id, flavour);
  }
  return [...all.values()];
}

/** How far a name has to shrink to stay on one line under the greeting. */
function useFit(text: string, ref: RefObject<HTMLInputElement | null>): number {
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || !text) return;
    let live = true;
    const size = () => {
      if (!live || !field.previousElementSibling) return;
      const px = parseFloat(getComputedStyle(field.previousElementSibling).fontSize);
      setFit(Math.min(1, field.clientWidth / (px * (measure(text) / 100 + 0.46))));
    };
    size();
    void document.fonts?.load('40px Icing', text).then(size);
    window.addEventListener('resize', size);
    return () => {
      live = false;
      window.removeEventListener('resize', size);
    };
  }, [text, ref]);
  return text ? fit : 1;
}

function Print({ lang }: { lang: Lang }) {
  return (
    <figure className="ic-print">
      <img
        {...photoOf(AP_PHOTOS.newYear.id)}
        sizes="300px"
        alt="A heart-shaped New Year cake in pale green cream with a piped border and silver balls, on a foil board"
        width="640"
        height="640"
        loading="lazy"
        decoding="async"
      />
      <figcaption>{lang === 'te' ? 'విశాఖపట్నంలో న్యూ ఇయర్ కేక్, 1 జనవరి 2013, రాత్రి 12:14' : 'A New Year cake in Visakhapatnam, 12:14 am, 1 January 2013'}</figcaption>
    </figure>
  );
}

/** The light on the icing and the piped shells. Drawn once, used by every festival slide. */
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

/** The greeting is the hero: it is piped in icing, the name you type joins it, and that is what goes on the cake. */
export function FestivalHero({ offer, now, isOpen, lang, onAdd, onQuickAdd, onMoreCakes }: FestivalHeroProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const { festival, cakes, extra } = offer;
  const [name, setName] = useState('');
  const [flavourId, setFlavourId] = useState<string | null>(null);
  const [wantsEggless, setWantsEggless] = useState(false);
  // Everyone is home for Sankranti, so it starts on the bigger cake.
  const [size, setSize] = useState(festival.id === 'sankranti' ? 1 : 0);
  const [withExtra, setWithExtra] = useState(false);

  const flavours = useMemo(() => flavoursOf(cakes, lang), [cakes, lang]);
  const flavour = flavours.find((f) => f.id === flavourId) ?? flavours[0];
  const eggless = Boolean(flavour.eggless && (wantsEggless || !flavour.classic));
  const cake = (eggless ? flavour.eggless : flavour.classic)!;
  const variant = cake.variants[size] && isVariantInStock(cake, cake.variants[size]) ? cake.variants[size] : firstInStock(cake)!;
  const extraVariant = extra && firstInStock(extra);

  const greeting = festival.greeting[lang];
  const room = MAX_INSCRIPTION_LENGTH - greeting.length - 1;
  const typed = name.slice(0, room);
  const message = typed.trim() ? `${greeting} ${sanitizeInscription(typed)}` : greeting;
  const picture = useRef<HTMLImageElement>(null);
  const photo = bakePhoto(cake);
  const field = useRef<HTMLInputElement>(null);
  const fit = useFit(typed, field);
  // Someone on a slow phone may type before the script has loaded; keep what they wrote.
  useEffect(() => {
    const early = field.current?.value.trim();
    if (early) setName(early);
  }, []);

  const print = festival.id === 'new-year' && <Print lang={lang} />;
  const [line, half] = festival.width[lang];

  return (
    <section className="ic" data-occasion={festival.id} aria-labelledby={`${festival.id}-title`}>
      <div className="ic-field" style={{ '--len': line, '--word': half } as CSSProperties}>
        <div className="ic-art" aria-hidden="true">
          <Motif id={festival.id} />
        </div>
        <h1 id={`${festival.id}-title`} className="ice" key={lang} lang={lang}>
          {greeting.split(' ').map((word, i) => (
            <Fragment key={i}>
              <span style={{ '--i': i } as CSSProperties}>{word}</span>{' '}
            </Fragment>
          ))}
        </h1>
        <input
          ref={field}
          className="ice ic-name"
          data-filled={typed !== '' || undefined}
          style={{ '--fit': fit } as CSSProperties}
          value={typed}
          maxLength={room}
          onChange={(event) => setName(event.target.value.replace(/^\s+/, ''))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          aria-label={t('Name to write on the cake', 'కేక్ మీద రాయాల్సిన పేరు')}
          placeholder={t('Type a name', 'పేరు టైప్ చేయండి')}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
        />
        <p className="ic-hint">{t('It goes on the cake.', 'కేక్ మీద ఇదే రాస్తాం.')}</p>
        {print}
        <svg className="ic-edge" aria-hidden="true">
          <rect width="100%" height="46" fill="url(#shells)" />
        </svg>
      </div>

      <div className="ic-order">
        <div className="ic-cake">
          {photo && <img key={photo.src} ref={picture} {...photo} sizes={photo.srcSet && '(min-width: 64rem) 156px, 84px'} alt="" width="320" height="320" decoding="async" referrerPolicy="no-referrer" />}
          <div>
            <h2>{displayName(cake.name)}</h2>
            <p>{cake.tastingNotes.split(' · ').join(', ')}</p>
          </div>
        </div>
        <div className="ic-flavours" role="group" aria-label={t('Flavour', 'ఫ్లేవర్')}>
          {flavours.slice(0, 4).map((f) => (
            <button key={f.id} type="button" aria-pressed={f.id === flavour.id} onClick={() => setFlavourId(f.id)}>
              {f.name}
            </button>
          ))}
          <a
            href="/cool-cakes"
            onClick={(event) => {
              event.preventDefault();
              onMoreCakes();
            }}
          >
            {t('All flavours', 'అన్ని ఫ్లేవర్స్')}
          </a>
        </div>
        <div className="ic-buy">
          <div className="choice" role="group" aria-label={t('Size', 'సైజు')}>
            {cake.variants.map((v, i) => (
              <button key={v.id} type="button" aria-pressed={v.id === variant.id} disabled={!isVariantInStock(cake, v)} onClick={() => setSize(i)}>
                {sizeLabel(v.label)}
              </button>
            ))}
          </div>
          <div className="choice" role="group" aria-label={t('Egg or eggless', 'ఎగ్ లేదా ఎగ్‌లెస్')}>
            <button type="button" aria-pressed={!eggless} disabled={!flavour.classic} onClick={() => setWantsEggless(false)}>
              {t('With egg', 'ఎగ్‌తో')}
            </button>
            <button type="button" aria-pressed={eggless} disabled={!flavour.eggless} onClick={() => setWantsEggless(true)}>
              {t('Eggless', 'ఎగ్‌లెస్')}
            </button>
          </div>
          {extra && extraVariant && (
            <label className="ic-extra">
              <input type="checkbox" checked={withExtra} onChange={(event) => setWithExtra(event.target.checked)} />
              <span>
                {t('Add a', 'దీనితో')} {displayName(extra.name)}, {sizeLabel(extraVariant.label)}
              </span>
              <b className="nums">{formatINR(extraVariant.pricePaise)}</b>
            </label>
          )}
          <button
            type="button"
            className="buy"
            onClick={() => {
              if (withExtra && extra && extraVariant) onQuickAdd(extra, extraVariant, null);
              onAdd(cake, variant, message, eggless, picture.current);
            }}
          >
            {t('Add to bag', 'బ్యాగ్‌లో వేయండి')}{' '}
            <span className="nums">{formatINR(variant.pricePaise + (withExtra && extraVariant ? extraVariant.pricePaise : 0))}</span>
          </button>
          <p className="ic-when">{isOpen ? orderByWords(festival, cake.leadTimeHours, now, lang) : t('Ordering is paused right now.', 'ప్రస్తుతం ఆర్డర్లు ఆపాం.')}</p>
        </div>
        {print && (
          <div className="ic-proof">
            {print}
            <PhotoCredit photo={AP_PHOTOS.newYear} lang={lang} />
          </div>
        )}
      </div>
    </section>
  );
}
