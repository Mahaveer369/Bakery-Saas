import { useEffect, useRef, useState } from 'react';
import { displayName, dietOf, firstInStock, isVariantInStock, sizeLabel } from '../../src/lib/display';
import { CATEGORY_META, CATEGORY_ORDER, formatINR, SHOP_INFO } from '../../src/lib/pricing';
import type { Product, ProductCategory, ProductVariant } from '../../src/lib/types';
import { labelOf } from './names';
import type { Lang } from './occasions';
import { allPhotos, productPhoto, type Photo } from './pictures';

export interface BagLine {
  key: number;
  product: Product;
  variant: ProductVariant;
  message: string;
  when: string;
}

export interface VariantProps {
  products: Product[];
  now: Date;
  lang: Lang;
  onAdd: (line: Omit<BagLine, 'key'>, from: Element | null) => void;
}

export const say = (lang: Lang) => (en: string, te: string) => (lang === 'te' ? te : en);

export function DietMark({ product, lang }: { product: Product; lang: Lang }) {
  const diet = dietOf(product);
  return (
    <span className="diet">
      <span className="mark" data-veg={diet.veg} aria-hidden="true" />
      {lang === 'te' ? diet.te : diet.label}
    </span>
  );
}

/** Points on a wavy circle and a crimped packet, for the label shapes CSS has no word for. */
const wave = Array.from({ length: 96 }, (_, i) => {
  const turn = (i / 96) * 2 * Math.PI;
  const r = 47.6 + 2 * Math.cos(turn * 16);
  return `${(50 + r * Math.sin(turn)).toFixed(2)}% ${(50 - r * Math.cos(turn)).toFixed(2)}%`;
}).join(',');
const teeth = Array.from({ length: 25 }, (_, i) => [(i / 24) * 100, i % 2 ? 0 : 4.5]);
const packet = [...teeth.map(([x, y]) => `${x.toFixed(2)}% ${y}%`), ...teeth.reverse().map(([x, y]) => `${x.toFixed(2)}% ${100 - y}%`)].join(',');
const CUT: Partial<Record<ProductCategory, string>> = { biscuits: `polygon(${wave})`, snacks: `polygon(${packet})` };

const pen = document.createElement('canvas').getContext('2d');
/** Width of some words in ems. main.tsx waits for both fonts before anything is measured. */
export function emsOf(text: string, font = '700 100px "Telugu UI", "Google Sans Flex"'): number {
  if (!pen) return text.length * 0.6;
  pen.font = font;
  return pen.measureText(text).width / 100;
}
/** How much of each tag is free for words, in hundredths of its width. */
const ROOM: Record<ProductCategory, number> = { cool_cakes: 74, cakes: 70, pastries: 82, puffs: 82, breads: 78, biscuits: 70, snacks: 82 };

/** A counter label: the bake's own Telugu name on a tag cut to the shape of its kind. */
function Label({ product }: { product: Product }) {
  const { big, small, tone, telugu } = labelOf(product);
  const longest = Math.max(...big.split(' ').map((word) => emsOf(word)));
  return (
    <span
      className="label"
      data-kind={product.category}
      data-tone={tone}
      lang={telugu ? 'te' : 'en'}
      style={{ '--fit': Math.min(big.includes(' ') ? 25 : 40, ROOM[product.category] / longest).toFixed(1), clipPath: CUT[product.category] } as React.CSSProperties}
      aria-hidden="true"
    >
      <b>{big}</b>
      {small && <i>{small}</i>}
    </span>
  );
}

export function Credit({ photo, lang }: { photo: Photo; lang: Lang }) {
  const t = say(lang);
  return (
    <small className="credit">
      {t(`Taken in ${photo.place}. Photo:`, `${photo.place}లో తీసిన ఫోటో:`)}{' '}
      <a href={photo.source} target="_blank" rel="noreferrer">
        {photo.author}
      </a>
      ,{' '}
      <a href={photo.licenceUrl} target="_blank" rel="noreferrer">
        {photo.licence}
      </a>
      , {photo.changes}
    </small>
  );
}

/** A picture only when its Andhra Pradesh origin is on record, the label otherwise. */
export function Picture({ product, first }: { product: Product; first?: boolean }) {
  const photo = productPhoto(product);
  return <span className="pic" data-slug={product.slug}>{photo ? <img src={photo.src} alt={photo.alt} width="800" height="800" loading={first ? 'eager' : 'lazy'} decoding={first ? 'sync' : 'async'} /> : <Label product={product} />}</span>;
}

export function Header({ lang, onLang, count: items, onBag }: { lang: Lang; onLang: (lang: Lang) => void; count: number; onBag: () => void }) {
  const t = say(lang);
  return (
    <header className="top">
      <span className="top-name">{SHOP_INFO.name}</span>
      <button type="button" className="top-lang" lang={lang === 'te' ? 'en' : 'te'} onClick={() => onLang(lang === 'te' ? 'en' : 'te')}>
        {lang === 'te' ? 'English' : 'తెలుగు'}
      </button>
      <button type="button" className="top-bag" onClick={onBag} data-bag aria-label={t(`Bag, ${items} items`, `బ్యాగ్, ${items}`)}>
        {t('Bag', 'బ్యాగ్')}
        <span key={items} className="top-count nums">
          {items}
        </span>
      </button>
    </header>
  );
}

export function Bag({ lines, lang, open, onClose, onRemove }: { lines: BagLine[]; lang: Lang; open: boolean; onClose: () => void; onRemove: (key: number) => void }) {
  const t = say(lang);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  const total = lines.reduce((sum, line) => sum + line.variant.pricePaise, 0);
  return (
    <dialog ref={dialog} className="bag" aria-labelledby="bag-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <div className="bag-head">
          <h2 id="bag-title">{t('Your bag', 'మీ బ్యాగ్')}</h2>
          <button type="button" className="soft" onClick={onClose}>
            {t('Close', 'మూసేయండి')}
          </button>
        </div>
        {lines.length === 0 && <p>{t('Nothing here yet.', 'ఇంకా ఏమీ లేదు.')}</p>}
        <ul>
          {lines.map((line) => (
            <li key={line.key}>
              <Picture product={line.product} />
              <span>
                <b>{displayName(line.product.name)}</b>
                <small>
                  {sizeLabel(line.variant.label)}
                  {line.when && `, ${line.when}`}
                </small>
                {line.message && <small>“{line.message}”</small>}
              </span>
              <span className="nums">{formatINR(line.variant.pricePaise)}</span>
              <button type="button" className="link" onClick={() => onRemove(line.key)} aria-label={t(`Remove ${displayName(line.product.name)}`, `${displayName(line.product.name)} తీసేయండి`)}>
                {t('Remove', 'తీసేయండి')}
              </button>
            </li>
          ))}
        </ul>
        {lines.length > 0 && (
          <p className="bag-total">
            <span>{t('Total', 'మొత్తం')}</span>
            <b className="nums">{formatINR(total)}</b>
          </p>
        )}
        <p className="bag-note">{t('This is a mock-up. Nothing is ordered.', 'ఇది నమూనా మాత్రమే. ఆర్డర్ ఏదీ వెళ్లదు.')}</p>
      </div>
    </dialog>
  );
}

function Card({ product, lang, onAdd }: { product: Product; lang: Lang; onAdd: VariantProps['onAdd'] }) {
  const t = say(lang);
  const card = useRef<HTMLLIElement>(null);
  const [picked, setPicked] = useState(0);
  const variant = product.variants[picked] && isVariantInStock(product, product.variants[picked]) ? product.variants[picked] : firstInStock(product);
  const photo = productPhoto(product);
  return (
    <li className="card" ref={card} data-slug={product.slug}>
      <Picture product={product} />
      <h3>{displayName(product.name)}</h3>
      <DietMark product={product} lang={lang} />
      {product.variants.length > 1 ? (
        <span className="card-sizes" role="group" aria-label={t('Size', 'సైజు')}>
          {product.variants.map((v, i) => (
            <button key={v.id} type="button" aria-pressed={v.id === variant?.id} disabled={!isVariantInStock(product, v)} onClick={() => setPicked(i)}>
              {sizeLabel(v.label)}
            </button>
          ))}
        </span>
      ) : (
        <span className="size">{sizeLabel(product.variants[0].label)}</span>
      )}
      <button
        type="button"
        className="soft card-add"
        disabled={!variant}
        onClick={() => variant && onAdd({ product, variant, message: '', when: '' }, card.current?.querySelector('.pic') ?? null)}
      >
        {variant ? (
          <>
            {t('Add', 'వేయండి')} <span className="nums">{formatINR(variant.pricePaise)}</span>
          </>
        ) : (
          t('Sold out', 'అయిపోయింది')
        )}
      </button>
      {photo && (
        <a className="stamp" href="#credits" aria-label={t(`Photo taken in ${photo.place}. See credits`, `${photo.place}లో తీసిన ఫోటో. క్రెడిట్స్ చూడండి`)}>
          {photo.place}
        </a>
      )}
    </li>
  );
}

export function Menu({ products, lang, onAdd, note }: { products: Product[]; lang: Lang; onAdd: VariantProps['onAdd']; note?: string }) {
  const t = say(lang);
  const [kind, setKind] = useState<ProductCategory>('cool_cakes');
  const kinds = CATEGORY_ORDER.filter((c) => products.some((p) => p.category === c));
  return (
    <section className="menu" id="menu" aria-labelledby="menu-title">
      <div className="menu-head">
        <h2 id="menu-title">{t('Everything we bake', 'మేము చేసేవన్నీ')}</h2>
        <p>
          {t('Every photo in this menu was taken in Andhra Pradesh. No photo yet? You see the counter label.', 'ఈ మెనూలో ప్రతి ఫోటో ఆంధ్రప్రదేశ్‌లో తీసినదే. ఫోటో లేనివాటికి కౌంటర్ లేబుల్ ఉంటుంది.')}
          {note && <b> {note}</b>}
        </p>
      </div>
      <div className="kinds" role="group" aria-label={t('Kind of bake', 'రకం')}>
        {kinds.map((c) => (
          <button key={c} type="button" aria-pressed={c === kind} onClick={() => setKind(c)}>
            {lang === 'te' ? CATEGORY_META[c].teShortLabel : CATEGORY_META[c].shortLabel} <span className="nums">{products.filter((p) => p.category === c).length}</span>
          </button>
        ))}
      </div>
      {kinds.map((c) => (
        <ul key={c} className="cards" hidden={c !== kind}>
          {products
            .filter((p) => p.category === c)
            .map((product) => (
              <Card key={product.id} product={product} lang={lang} onAdd={onAdd} />
            ))}
        </ul>
      ))}
      <footer className="credits" id="credits">
        <h3>{t('Photo credits', 'ఫోటో క్రెడిట్స్')}</h3>
        {allPhotos().map((photo) => (
          <Credit key={photo.file} photo={photo} lang={lang} />
        ))}
      </footer>
    </section>
  );
}
