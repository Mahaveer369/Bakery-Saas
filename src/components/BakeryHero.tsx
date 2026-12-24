import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatINR, lastSameDayOrderHour, MAX_INSCRIPTION_LENGTH, sanitizeInscription } from '../lib/pricing';
import { clockHour, firstInStock, isVariantInStock, type Lang, sizeLabel } from '../lib/display';
import { HAPPY_BIRTHDAY_PATH } from '../lib/happyBirthdayPath';
import { prefersReducedMotion } from '../lib/motion';
import type { Product, ProductVariant } from '../lib/types';

const GREETING = { en: 'Happy Birthday', te: 'పుట్టినరోజు శుభాకాంక్షలు' };

/** Each cake is photographed blank from above, so there is room for a name. */
const CAKES = [
  { id: 'strawberry', slug: 'strawberry-cool-cake', eggless: 'strawberry-eggless-cool-cake', en: 'Strawberry', te: 'స్ట్రాబెర్రీ' },
  { id: 'red-velvet', slug: 'red-velvet-cool-cake', eggless: null, en: 'Red velvet', te: 'రెడ్ వెల్వెట్' },
] as const;

// Lettering is laid out in a 1000-unit square that covers the cake board.
const LINE_WIDTH = 520;
const LARGEST = 150;
/** Telugu letters are rounder and sit higher than Latin ones: a finer nozzle keeps their loops open. */
export const hand = (text: string) => (/[\u0C00-\u0C7F]/.test(text) ? { drop: 0.7, nozzle: 0.022 } : { drop: 0.47, nozzle: 0.09 });

export interface BakeryHeroProps {
  products: Product[];
  isOpen: boolean;
  lang: Lang;
  /** This is the first thing on the page, so its cake is fetched first. */
  leads: boolean;
  onAdd: (product: Product, variant: ProductVariant, message: string, eggless: boolean, picture: HTMLImageElement | null) => void;
  onMoreCakes: () => void;
}

/** Width of a name at 100 px, in icing unless told otherwise. */
export function measure(text: string, font = 'Icing'): number {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * 52;
  ctx.font = `100px ${font}`;
  return ctx.measureText(text).width;
}

/** Turns flat lettering into piped icing: rounded, lit from the upper left, with a soft shadow on the cake. */
export const IcingLight = ({ id }: { id: string }) => (
  <filter id={id} x="-8%" y="-30%" width="116%" height="170%" colorInterpolationFilters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="4.4" result="b" />
    <feDiffuseLighting in="b" surfaceScale="5" diffuseConstant="1.05" lightingColor="#fff" result="d">
      <feDistantLight azimuth="235" elevation="56" />
    </feDiffuseLighting>
    <feComposite in="SourceGraphic" in2="d" operator="arithmetic" k1=".78" k2=".3" k3="0" k4="0" result="lit" />
    <feSpecularLighting in="b" surfaceScale="6" specularConstant=".9" specularExponent="24" lightingColor="#fff" result="s">
      <feDistantLight azimuth="235" elevation="52" />
    </feSpecularLighting>
    <feComposite in="s" in2="SourceAlpha" operator="in" result="s2" />
    <feComposite in="lit" in2="s2" operator="arithmetic" k1="0" k2="1" k3=".8" k4="0" result="l2" />
    <feComposite in="l2" in2="SourceAlpha" operator="in" result="l3" />
    <feGaussianBlur in="SourceAlpha" stdDeviation="5" />
    <feOffset dx="4" dy="8" result="o" />
    <feFlood floodColor="#780F3A" floodOpacity=".3" />
    <feComposite in2="o" operator="in" />
    <feMerge>
      <feMergeNode />
      <feMergeNode in="l3" />
    </feMerge>
  </filter>
);

export function BakeryHero({ products, isOpen, lang, leads, onAdd, onMoreCakes }: BakeryHeroProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const cakes = CAKES.flatMap((cake) => {
    const classic = products.find((p) => p.slug === cake.slug && firstInStock(p));
    const eggless = cake.eggless ? products.find((p) => p.slug === cake.eggless && firstInStock(p)) : undefined;
    return classic || eggless ? [{ ...cake, classic, egglessCake: eggless }] : [];
  });

  const [cakeId, setCakeId] = useState<string>(CAKES[0].id);
  const [sizeIndex, setSizeIndex] = useState(0);
  const [wantsEggless, setWantsEggless] = useState(false);
  const greeting = GREETING[lang];
  const room = MAX_INSCRIPTION_LENGTH - greeting.length - 1;
  const [typed, setName] = useState('');
  const name = typed.slice(0, room);
  const [fontSize, setFontSize] = useState(LARGEST);

  const cake = cakes.find((c) => c.id === cakeId) ?? cakes[0];
  const eggless = Boolean(cake?.egglessCake && (wantsEggless || !cake.classic));
  const product = eggless ? cake?.egglessCake : cake?.classic;
  const variant = product ? (product.variants[sizeIndex] && isVariantInStock(product, product.variants[sizeIndex]) ? product.variants[sizeIndex] : firstInStock(product)) : null;

  const picture = useRef<HTMLImageElement>(null);
  const mask = useRef<HTMLDivElement>(null);
  const icing = useRef<HTMLDivElement>(null);
  const written = useRef({ text: '', width: 0, size: LARGEST });

  const field = useRef<HTMLInputElement>(null);
  // Someone on a slow phone may type before the script has loaded; keep what they wrote.
  useEffect(() => {
    const early = field.current?.value.trim();
    if (early) setName(early);
  }, []);

  // The icing hand and the other cakes are fetched once the page is quiet, so they never hold up the first one.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const load = () => {
      void document.fonts?.load('40px Icing', 'Meera');
      setSettled(true);
    };
    const idle = window.requestIdleCallback?.(load, { timeout: 4000 }) ?? window.setTimeout(load, 2500);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(idle) : window.clearTimeout(idle));
  }, []);

  // Pipe the new letters on: old ones glide to their new place while the end of the line is uncovered.
  const pipe = useCallback(() => {
    const box = mask.current;
    const inner = icing.current;
    if (!box || !inner) return;
    const unit = measure(name) / 100;
    const size = unit > 0 ? Math.min(LARGEST, LINE_WIDTH / unit) : LARGEST;
    const before = written.current;
    const width = unit * size;
    written.current = { text: name, width, size };
    setFontSize(size);
    if (!name || prefersReducedMotion() || before.text === name) return;
    const px = box.clientWidth / 1000;
    const scale = before.text ? before.size / size : 1;
    const shift = before.text ? (width * scale - before.width) / 2 : 0;
    const adding = name.length > before.text.length;
    const edge = adding ? (500 + (before.text ? before.width / 2 : -width / 2) + 6 - 1000) * px : 0;
    const stop = Math.min(0, (500 + width / 2 + 40 - 1000) * px);
    const timing = { duration: before.text ? 200 : 420, easing: 'cubic-bezier(.23,1,.32,1)' };
    [box, inner].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    box.animate([{ transform: `translateX(${edge}px)` }, { transform: `translateX(${adding ? stop : 0}px)` }], timing);
    inner.animate(
      [
        { transform: `translateX(${shift * px - edge}px) scale(${scale})` },
        { transform: `translateX(${adding ? -stop : 0}px) scale(1)` },
      ],
      timing
    );
  }, [name]);

  useLayoutEffect(() => {
    pipe();
    if (!name) return;
    let live = true;
    void document.fonts?.load('40px Icing', name).then((faces) => {
      if (live && faces.length) pipe();
    });
    return () => {
      live = false;
    };
  }, [name, pipe]);

  const message = name.trim() ? `${greeting} ${sanitizeInscription(name)}` : greeting;
  const cutoff = lastSameDayOrderHour(product?.leadTimeHours ?? 4);
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(new Date().getHours()), []);

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-in">
        <div className="hero-title">
          <h1 id="hero-title">{t('Whose birthday is it?', 'ఎవరి పుట్టినరోజు?')}</h1>
          <p className="lead">{t('Type a name. We write it on the cake.', 'పేరు టైప్ చేయండి. కేక్ మీద మేము రాస్తాం.')}</p>
        </div>

        <div className="cake" data-cake={cake?.id ?? 'strawberry'}>
          {(cakes.length ? cakes : [CAKES[0]]).map((c) => {
            const shown = c.id === (cake?.id ?? 'strawberry');
            if (!shown && !settled) return null;
            return (
              <picture key={c.id} data-shown={shown || undefined}>
                <source
                  type="image/avif"
                  srcSet={`/hero/${c.id}-480.avif 480w, /hero/${c.id}-720.avif 720w, /hero/${c.id}-900.avif 900w`}
                  sizes="(min-width: 64rem) min(45vw, 100svh - 216px, 700px), clamp(210px, min(92vw, 100svh - 376px), 460px)"
                />
                <img
                  ref={shown ? picture : undefined}
                  src={`/hero/${c.id}-720.webp`}
                  alt={shown ? t(`${c.en} cool cake seen from above, plain on top and ready for a name`, `పైనుంచి చూసిన ${c.te} కూల్ కేక్, పేరు రాయడానికి మధ్యలో ఖాళీగా ఉంది`) : ''}
                  width="900"
                  height="900"
                  fetchPriority={leads && c.id === CAKES[0].id ? 'high' : 'low'}
                  loading={c.id === CAKES[0].id ? 'eager' : 'lazy'}
                  decoding="async"
                />
              </picture>
            );
          })}

          <div className="greeting" aria-hidden="true">
            <div>
              <svg viewBox="0 0 1000 1000">
                <defs>
                  <IcingLight id="icing" />
                </defs>
                {lang === 'te' ? (
                  <g filter="url(#icing)">
                    {greeting.split(' ').map((word, i) => (
                      <text key={word} x="505" y={362 + i * 92} fontSize="84" textAnchor="middle" className="icing" strokeWidth={84 * hand(word).nozzle}>
                        {word}
                      </text>
                    ))}
                  </g>
                ) : (
                  <g filter="url(#icing)" transform="translate(505 418) scale(.94) translate(-500 0)">
                    <path d={HAPPY_BIRTHDAY_PATH} className="icing" strokeWidth="7.5" />
                  </g>
                )}
              </svg>
            </div>
          </div>

          <div className="written" aria-hidden="true" ref={mask}>
            <div ref={icing}>
              <svg viewBox="0 0 1000 1000">
                {name && (
                  <g filter="url(#icing)">
                    <text x="505" y={520 + fontSize * hand(name).drop} fontSize={fontSize} textAnchor="middle" className="icing" strokeWidth={fontSize * hand(name).nozzle}>
                      {name}
                    </text>
                  </g>
                )}
              </svg>
            </div>
          </div>

          <input
            ref={field}
            id="cake-name"
            className="cake-name"
            data-filled={name !== '' || undefined}
            style={{ '--fs': fontSize } as React.CSSProperties}
            value={name}
            maxLength={room}
            onChange={(event) => setName(event.target.value.replace(/^\s+/, ''))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            aria-label={t('Name to write on the cake', 'కేక్ మీద రాయాల్సిన పేరు')}
            placeholder={t('Type a name', 'పేరు రాయండి')}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
        </div>

        <div className="hero-order">
          <div className="flavours" role="group" aria-label={t('Flavour', 'ఫ్లేవర్')}>
            {cakes.map((c) => (
              <button key={c.id} type="button" className="pill" aria-pressed={c.id === cake?.id} onClick={() => setCakeId(c.id)}>
                <span className="swatch">
                  <img src={`/hero/${c.id}-96.webp`} alt="" width="40" height="40" />
                </span>
                {t(c.en, c.te)}
              </button>
            ))}
            <a
              href="/cool-cakes"
              className="pill more"
              onClick={(event) => {
                event.preventDefault();
                onMoreCakes();
              }}
            >
              {t('More flavours', 'మరిన్ని ఫ్లేవర్స్')}
            </a>
          </div>

          {product && variant ? (
            <>
              <div className="hero-options">
                <div className="choice" role="group" aria-label={t('Size', 'సైజు')}>
                  {product.variants.map((v, i) => (
                    <button key={v.id} type="button" aria-pressed={v.id === variant.id} disabled={!isVariantInStock(product, v)} onClick={() => setSizeIndex(i)}>
                      {sizeLabel(v.label, lang)}
                    </button>
                  ))}
                </div>
                <div className="choice" role="group" aria-label={t('Egg or eggless', 'ఎగ్ లేదా ఎగ్‌లెస్')}>
                  <button type="button" aria-pressed={!eggless} disabled={!cake?.classic} onClick={() => setWantsEggless(false)}>
                    {t('With egg', 'ఎగ్‌తో')}
                  </button>
                  <button type="button" aria-pressed={eggless} disabled={!cake?.egglessCake} onClick={() => setWantsEggless(true)}>
                    {t('Eggless', 'ఎగ్‌లెస్')}
                  </button>
                </div>
              </div>
              <button type="button" className="buy hero-buy" onClick={() => onAdd(product, variant, message, eggless, picture.current)}>
                {t('Add to bag', 'బ్యాగ్‌లో వేయండి')} <span className="nums">{formatINR(variant.pricePaise)}</span>
              </button>
              <p className="hero-when">
                {!isOpen
                  ? t('Ordering is paused right now.', 'ప్రస్తుతం ఆర్డర్లు ఆపాం.')
                  : hour !== null && hour >= cutoff
                    ? t('Order now, cut it tomorrow.', 'ఇప్పుడు ఆర్డర్ చేయండి, రేపు కట్ చేయండి.')
                    : t(`Order by ${clockHour(cutoff)}, cut it tonight.`, `${clockHour(cutoff, lang)} లోపు ఆర్డర్ చేస్తే ఈ రాత్రికే.`)}
              </p>
            </>
          ) : (
            <button type="button" className="buy hero-buy" onClick={onMoreCakes}>
              {t('See all cool cakes', 'అన్ని కూల్ కేక్స్')}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
