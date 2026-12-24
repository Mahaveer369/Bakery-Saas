import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { displayName, firstInStock, isVariantInStock, sizeLabel } from '../../src/lib/display';
import { formatINR, MAX_INSCRIPTION_LENGTH } from '../../src/lib/pricing';
import type { Product } from '../../src/lib/types';
import { Motif } from './motifs';
import { bestSlot, clock, dayNumber, dayOf, dayWords, hourOf, isCoolCake, month, openSlots, orderBy, orderByWords, picksFor, weekday, type Lang, type Words } from './occasions';
import { Credit, DietMark, emsOf, Picture, say } from './parts';
import { occasionPhoto } from './pictures';
import type { SlideProps } from './Slider';

const SHOWS: Array<{ hour: number; name: Words }> = [
  { hour: 10, name: { en: 'Morning', te: 'ఉదయం' } },
  { hour: 13, name: { en: 'Matinee', te: 'మ్యాట్నీ' } },
  { hour: 16, name: { en: 'Evening', te: 'సాయంత్రం' } },
  { hour: 19, name: { en: 'Night', te: 'రాత్రి' } },
];

/** 13 reads as 1: the show's name already says which half of the day. */
const short = (hour: number) => ((hour + 11) % 12) + 1;

export function Showing({ occasion, products, now, lang, onAdd }: SlideProps) {
  const t = say(lang);
  const picks = picksFor(occasion, products, now).slice(0, 3);
  const [slug, setSlug] = useState<string | null>(null);
  const [iso, setIso] = useState<string | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const stub = useRef<HTMLDivElement>(null);

  const product = picks.find((p) => p.slug === slug) ?? picks[0];
  const lead = product.leadTimeHours;
  const slots = openSlots(lead, now);
  const slot = slots.find((s) => s.iso === iso) ?? bestSlot(occasion, lead, now) ?? slots[0];
  const [day, hour] = [dayOf(slot.iso), hourOf(slot.iso)];
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => new Date(Date.parse(`${dayOf(now)}T12:00:00+05:30`) + i * 86_400_000)), [now]);
  const chooseDay = (date: string) => {
    const sameDay = slots.filter((s) => dayOf(s.iso) === date);
    setIso((sameDay.find((s) => hourOf(s.iso) === hour) ?? sameDay[0]).iso);
  };

  const wanted = size ?? (occasion.id === 'sankranti' ? 1 : 0);
  const variant = product.variants[wanted] && isVariantInStock(product, product.variants[wanted]) ? product.variants[wanted] : firstInStock(product);
  const writes = isCoolCake(product);
  const words = message ?? occasion.greeting[lang];

  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = strip.current;
    const on = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [day]);

  const show = SHOWS.find((s) => s.hour === hour);
  const time = `${clock(hour)} ${t('to', '–')} ${clock(hour + 2)}`;
  const photo = occasionPhoto(occasion.id);
  const best = bestSlot(occasion, Math.min(...picks.map((p) => p.leadTimeHours)), now) ?? slot;

  return (
    <section className="sh" data-occasion={occasion.id} aria-labelledby={`${occasion.id}-title`}>
      <div className="poster">
        {photo ? (
          <figure>
            <img src={photo.src} alt={photo.alt} width="880" height="880" decoding="sync" />
            <figcaption className="nums">
              {photo.place}, {photo.taken.slice(0, 4)}
            </figcaption>
          </figure>
        ) : (
          <Motif id={occasion.id} />
        )}
        <p className="poster-date nums">
          <b>{dayNumber(best.iso)}</b>
          <span>
            {weekday(best.iso, lang)}
            <br />
            {month(best.iso, lang)}
          </span>
        </p>
        <div className="poster-name">
          <h1 id={`${occasion.id}-title`} lang="te">
            {occasion.name.te}
          </h1>
          <p>{occasion.line[lang]}</p>
        </div>
      </div>

      <div className="pass">
        <div className="pass-main">
          <div className="days" ref={strip} role="group" aria-label={t('Day', 'రోజు')}>
            {days.map((d) => {
              const date = dayOf(d);
              const festive = occasion.days.includes(date);
              return (
                <button key={date} type="button" aria-pressed={date === day} disabled={!slots.some((s) => dayOf(s.iso) === date)} data-festive={festive || undefined} onClick={() => chooseDay(date)}>
                  <small>{weekday(d, lang)}</small>
                  <b className="nums">{dayNumber(d)}</b>
                  {festive && <span className="sr">{occasion.name[lang]}</span>}
                </button>
              );
            })}
          </div>
          <div className="shows" role="group" aria-label={t('Time', 'సమయం')}>
            {SHOWS.map((s) => {
              const match = slots.find((o) => dayOf(o.iso) === day && hourOf(o.iso) === s.hour);
              return (
                <button key={s.hour} type="button" aria-pressed={match?.iso === slot.iso} disabled={!match} onClick={() => match && setIso(match.iso)}>
                  <b className="nums">
                    {short(s.hour)} {t('to', '–')} {short(s.hour + 2)}
                  </b>
                  <small>{s.name[lang]}</small>
                </button>
              );
            })}
          </div>
          <div className="cast" role="group" aria-label={t('Bake', 'ఏది కావాలి?')}>
            {picks.map((p) => (
              <button
                key={p.slug}
                type="button"
                aria-pressed={p.slug === product.slug}
                onClick={() => {
                  setSlug(p.slug);
                  setSize(null);
                }}
              >
                <Picture product={p} first />
                <span>
                  <b>{displayName(p.name)}</b>
                  <small className="nums">
                    {formatINR(p.variants[0].pricePaise)}
                    {p.variants.length > 1 && '+'}
                  </small>
                </span>
              </button>
            ))}
          </div>
          {variant && (product.variants.length > 1 || writes) && (
            <div className="extras">
              {product.variants.length > 1 && (
                <div className="choice" role="group" aria-label={t('Size', 'సైజు')}>
                  {product.variants.map((v, i) => (
                    <button key={v.id} type="button" aria-pressed={v.id === variant.id} disabled={!isVariantInStock(product, v)} onClick={() => setSize(i)}>
                      {sizeLabel(v.label)}
                    </button>
                  ))}
                </div>
              )}
              {writes && (
                <label style={{ flexBasis: `calc(${emsOf(occasion.greeting[lang]).toFixed(2)}rem + 30px)` }}>
                  <span>{t('On the cake', 'కేక్ మీద')}</span>
                  <input value={words} maxLength={MAX_INSCRIPTION_LENGTH} onChange={(e) => setMessage(e.target.value)} spellCheck={false} autoComplete="off" />
                </label>
              )}
            </div>
          )}
        </div>
        <div className="pass-stub" ref={stub}>
          <p>
            <b className="nums">{dayNumber(slot.iso)}</b>
            <span>
              {weekday(slot.iso, lang)} {lang === 'en' ? show?.name.en.toLowerCase() : show?.name.te}
              <br />
              <span className="nums">
                {short(hour)} {t('to', '–')} {short(hour + 2)}
              </span>
            </span>
          </p>
          <button
            type="button"
            className="buy"
            disabled={!variant}
            onClick={() => variant && onAdd({ product, variant, message: writes ? words.trim() : '', when: `${dayWords(slot.iso, now, lang)}, ${time}` }, stub.current)}
          >
            {t('Add to bag', 'వేయండి')} <span className="nums">{variant && formatINR(variant.pricePaise)}</span>
          </button>
          <small>{orderByWords(orderBy(slot.iso, lead), now, lang)}</small>
        </div>
      </div>

      <div className="story">
        <p>
          <DietMark product={product} lang={lang} /> <span lang="en">{product.description}</span>
        </p>
        {photo && <Credit photo={photo} lang={lang} />}
      </div>
    </section>
  );
}

/** For the menu below: how much of it can be ready for the next delivery. */
export function readyNote(products: Product[], now: Date, lang: Lang): string {
  const next = openSlots(2, now)[0];
  const ready = products.filter((p) => firstInStock(p) && orderBy(next.iso, p.leadTimeHours) >= now).length;
  const [day, time] = [dayWords(next.iso, now, lang), clock(hourOf(next.iso))];
  return lang === 'te' ? `${day} ${time}కి ${products.length}లో ${ready} రెడీ చేయగలం.` : `${ready} of ${products.length} can be ready by ${time} ${day}.`;
}
