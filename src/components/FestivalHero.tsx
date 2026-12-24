import { type CSSProperties, type DependencyList, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type BakeryHeroProps, hand, IcingLight, measure } from './BakeryHero';
import type { BakeHandlers } from './ProductCard';
import { bakePhoto, type CutOut, cutOutOf } from '../lib/counterImages';
import { displayName, firstInStock, isVariantInStock, type Lang, sizeLabel } from '../lib/display';
import { flavourName } from '../lib/flavours';
import { writeHero } from '../lib/heroArt';
import { type Live, skyshots, type Skyshots, snowfall } from '../lib/liveScene';
import { prefersReducedMotion } from '../lib/motion';
import { type OpenFestival, orderByWords, type Scene } from '../lib/occasions';
import { formatINR, MAX_INSCRIPTION_LENGTH, sanitizeInscription } from '../lib/pricing';
import type { Product } from '../lib/types';

interface FestivalHeroProps extends Omit<BakeryHeroProps, 'products' | 'leads' | 'onMoreCakes'> {
  offer: OpenFestival;
  now: Date;
  /** This is the scene on show; the others wait behind their doors. */
  open: boolean;
  /** The page has nothing urgent left to do: time to make ready what may be wanted next. */
  quiet: boolean;
  onQuickAdd: BakeHandlers['onQuickAdd'];
}

interface Flavour {
  id: string;
  name: string;
  classic?: Product;
  eggless?: Product;
}

/** One choice per flavour, whether it is baked with egg, without, or both. */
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

/** How far a name has to shrink to stay inside its field. */
function useFit(text: string, ref: RefObject<HTMLInputElement | null>): number {
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || !text) return;
    let live = true;
    const size = () => {
      if (!live) return;
      const style = getComputedStyle(field);
      const px = parseFloat(style.getPropertyValue('font-size')) / (parseFloat(style.getPropertyValue('--fit')) || 1);
      setFit(Math.min(1, field.clientWidth / (px * (measure(text, style.fontFamily) / 100 + 0.5))));
    };
    size();
    void document.fonts?.load(`40px ${getComputedStyle(field).fontFamily}`, text).then(size);
    window.addEventListener('resize', size);
    return () => {
      live = false;
      window.removeEventListener('resize', size);
    };
  }, [text, ref]);
  return text ? fit : 1;
}

/** A moving part of a scene. It is made as soon as it may be needed, and plays only while the scene is open. */
export function useLive<T extends Live>(make: () => T | null, playing: boolean, needs: DependencyList): RefObject<T | null> {
  const part = useRef<T | null>(null);
  useEffect(() => {
    part.current = make();
    return () => part.current?.stop();
  }, needs);
  useEffect(() => part.current?.play(playing), [playing, ...needs]);
  return part;
}

const [CAKE_SIZES, THUMB_SIZES] = ['(min-width: 64rem) min(56vw, 100svh), 82vw', '60px'];
/** Cakes fetched ahead, for the banner and for beside the flavour's name. Holding on to them lets the browser show one in the very next frame. */
const held = new Map<string, HTMLImageElement[]>();
function hold({ id, src, srcSet }: CutOut) {
  if (!held.has(id)) held.set(id, [CAKE_SIZES, THUMB_SIZES].map((sizes) => Object.assign(new Image(), { fetchPriority: 'low', sizes, srcset: srcSet, src })));
}

/** A photo of the scene: AVIF in two sizes, and WebP for older browsers. */
const ScenePhoto = ({ name, widths, sizes, alt, priority = 'high' }: Omit<NonNullable<Scene['photo']>, 'alt'> & { alt: string; priority?: 'high' | 'low' }) => (
  <picture>
    <source type="image/avif" srcSet={widths.map((w) => `/hero/${name}-${w}.avif ${w}w`).join(', ')} sizes={sizes} />
    <img src={`/hero/${name}.webp`} alt={alt} fetchPriority={priority} loading={priority === 'low' ? 'lazy' : 'eager'} decoding="async" />
  </picture>
);

/** The typed name in red icing, on the half of the Christmas cake that was left plain for it. */
function PipedName({ text }: { text: string }) {
  const [, loaded] = useState(false);
  useEffect(() => {
    if (text) void document.fonts?.load('40px Icing', text).then(() => loaded(true));
  }, [text]);
  const words = text.trim().split(/\s+/);
  const widest = (rows: string[]) => Math.max(...rows.map((row) => measure(row)));
  // A long name goes on two lines, broken where the letters stay biggest.
  const breaks = words.map((_, i) => [words.slice(0, i).join(' '), words.slice(i).join(' ')].filter(Boolean));
  const rows = text && measure(text) > 420 ? breaks.reduce((best, next) => (widest(next) < widest(best) ? next : best)) : breaks[0];
  const size = text ? Math.min(210, 50_000 / widest(rows)) : 0;
  return (
    <svg viewBox="0 0 1708 2154" className="ic-piped" aria-hidden="true">
      <defs>
        <IcingLight id="piping" />
      </defs>
      <g filter="url(#piping)" transform="translate(1372 1250) rotate(-7)">
        {text && rows.map((row, i) => (
          <text key={i} y={(i - (rows.length - 1) / 2) * size * 1.2 + size * (hand(row).drop - 0.13)} fontSize={size} textAnchor="middle" className="icing" strokeWidth={size * hand(row).nozzle}>
            {row}
          </text>
        ))}
      </g>
    </svg>
  );
}

/** A real cake in its season. The greeting is lettered on the photo by hand, and the name you type joins it. */
export function FestivalHero({ offer, now, open, quiet, isOpen, lang, onAdd, onQuickAdd }: FestivalHeroProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const { festival, cakes, extra } = offer;
  const { scene } = festival;
  const drawn = open || quiet;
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
  const cut = cutOutOf(photo);
  const standing = cut ?? photo;
  // The scene opens with a photo of its own cake. Any other flavour takes its place.
  const own = scene.photo?.shows !== undefined && scene.photo.shows === cut?.id;
  const cuts = useMemo(() => cakes.flatMap((c) => cutOutOf(bakePhoto(c)) ?? []), [cakes]);
  useEffect(() => {
    if (open && quiet) cuts.forEach(hold);
  }, [open, quiet, cuts]);
  const field = useRef<HTMLInputElement>(null);
  const fit = useFit(typed, field);
  // Someone on a slow phone may type before the script has loaded; keep what they wrote.
  useEffect(() => {
    const early = field.current?.value.trim();
    if (early) setName(early);
  }, []);

  const stage = useRef<HTMLElement>(null);
  // The scene the page opens on is written before your eyes. The others are ready when their door is pressed.
  const [finished] = useState(!open);
  useLive(
    () => {
      const box = stage.current;
      if (!drawn || !box) return null;
      return writeHero({
        ink: scene.ink,
        lines: [...box.querySelectorAll<HTMLElement>('.ic-greeting > span')],
        letters: box.querySelector<HTMLCanvasElement>('.ic-letters')!,
        air: box.querySelector<HTMLCanvasElement>('.ic-air')!,
        finished,
        still: prefersReducedMotion(),
        onReady: () => {
          box.dataset.written = '';
        },
      });
    },
    open,
    [drawn, scene, lang]
  );

  const sky = useRef<HTMLCanvasElement>(null);
  const cakeNow = useRef<HTMLImageElement>(null);
  const alive = useLive<Live & Partial<Skyshots>>(
    () => {
      const bar = stage.current?.querySelector<HTMLElement>('.ic-order');
      if (!drawn || !sky.current || !bar) return null;
      return festival.id === 'christmas' ? snowfall(sky.current, prefersReducedMotion(), bar) : skyshots(sky.current, prefersReducedMotion(), cakeNow.current);
    },
    open,
    [drawn, festival.id]
  );
  const settled = useRef(cut?.id);
  useEffect(() => {
    const [box, image, show] = [stage.current, cakeNow.current, alive.current?.show];
    if (!box || !image || !drawn) return;
    let current = true;
    const unlit = () => {
      show?.(null);
      delete box.dataset.lit;
    };
    if (show && cut) {
      // By candlelight the cake is drawn with the flames. The picture underneath stays for screen readers.
      void image.decode().then(() => {
        if (!current) return;
        show(image, cut.top);
        box.dataset.lit = '';
      }, () => current && unlit());
    } else {
      unlit();
      if (settled.current !== cut?.id && !prefersReducedMotion()) image.animate([{ transform: 'scale(.965)' }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)' });
    }
    settled.current = cut?.id;
    return () => {
      current = false;
    };
  }, [cut?.id, drawn, alive]);

  const lines = scene.lines[lang];
  const tall = lines.reduce((sum, [, share]) => sum + share, 0);
  return (
    <section ref={stage} className="ic" data-occasion={festival.id} aria-labelledby={`${festival.id}-title`} style={{ '--wide': scene.wide[lang], '--tall': tall } as CSSProperties}>
      <div className="ic-ground">{drawn && festival.id === 'christmas' && <ScenePhoto name="pine" widths={[1000, 2000]} sizes="(min-width: 64rem) 110vw, 80vw" alt="" priority={open ? 'high' : 'low'} />}</div>

      <div className="ic-words">
        <h1 id={`${festival.id}-title`} className="ic-greeting" key={lang} lang={lang}>
          {lines.map(([line, share]) => (
            <span key={line} style={{ '--share': share } as CSSProperties}>
              {line}{' '}
            </span>
          ))}
          <canvas className="ic-letters" aria-hidden="true" />
        </h1>
        <div className="ic-field">
          <input
            ref={field}
            className="ic-name"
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
        </div>
        <p className="ic-note">
          {typed.length < room ? t('It all goes on the cake.', 'శుభాకాంక్షలు, పేరు కేక్ మీద రాస్తాం.') : t('That is all the room on the cake.', 'కేక్ మీద ఇంతవరకే పడుతుంది.')} {isOpen ? orderByWords(festival, cake.leadTimeHours, now, lang) : t('Ordering is paused right now.', 'ప్రస్తుతం ఆర్డర్లు ఆపాం.')}
        </p>
      </div>

      <div className="ic-pic" data-own={own || undefined}>
        {drawn && scene.photo && <ScenePhoto {...scene.photo} alt={scene.photo.alt[lang]} priority={open ? 'high' : 'low'} />}
        {festival.id === 'christmas' && <PipedName text={typed} />}
        {drawn && standing && !own && (
          <img ref={cakeNow} className="ic-cake" data-round={!cut || undefined} src={standing.src} srcSet={standing.srcSet} sizes={standing.srcSet && CAKE_SIZES} alt={t(`${flavour.name} cake`, `${flavour.name} కేక్`)} decoding="sync" referrerPolicy="no-referrer" />
        )}
      </div>
      {festival.id !== 'sankranti' && <canvas ref={sky} className="ic-live" aria-hidden="true" />}
      <canvas className="ic-air" aria-hidden="true" />

      <div className="ic-order">
        <label className="ic-pick" onPointerDown={() => cuts.forEach(hold)} onFocus={() => cuts.forEach(hold)}>
          {standing && <img ref={picture} src={standing.src} srcSet={standing.srcSet} sizes={standing.srcSet && THUMB_SIZES} alt="" width="320" height="320" decoding="async" referrerPolicy="no-referrer" />}
          <span className="sr">{t('Flavour', 'ఫ్లేవర్')}</span>
          <select value={flavour.id} onChange={(event) => setFlavourId(event.target.value)}>
            {flavours.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <div className="choice" role="group" aria-label={t('Size', 'సైజు')}>
          {cake.variants.map((v, i) => (
            <button key={v.id} type="button" aria-pressed={v.id === variant.id} disabled={!isVariantInStock(cake, v)} onClick={() => setSize(i)}>
              {sizeLabel(v.label, lang)}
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
              {t(`Add ${displayName(extra.name)}, ${sizeLabel(extraVariant.label)}`, `${displayName(extra.name, lang)} కూడా, ${sizeLabel(extraVariant.label, lang)}`)}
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
          {t('Add to bag', 'బ్యాగ్‌లో వేయండి')} <span className="nums">{formatINR(variant.pricePaise + (withExtra && extraVariant ? extraVariant.pricePaise : 0))}</span>
        </button>
      </div>
    </section>
  );
}
