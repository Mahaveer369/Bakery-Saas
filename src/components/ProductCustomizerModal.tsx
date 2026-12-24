import { useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useSheet } from './openSheet';
import { Stepper } from './Stepper';
import { bakePhoto } from '../lib/counterImages';
import { dietOf, displayName, firstInStock, isVariantInStock, type Lang, sizeLabel, takesInscription } from '../lib/display';
import { growInto } from '../lib/motion';
import { formatINR, MAX_INSCRIPTION_LENGTH, MAX_LINE_QUANTITY } from '../lib/pricing';
import { describe, shopInfo } from '../lib/telugu';
import type { Product, ProductVariant } from '../lib/types';

interface ProductSheetProps {
  product: Product | null;
  /** The picture that was tapped; it grows into the sheet. */
  origin: HTMLImageElement | null;
  lang: Lang;
  onClose: () => void;
  onAdd: (product: Product, variant: ProductVariant, quantity: number, isEggless: boolean, message: string) => void;
}

export function ProductSheet({ product, origin, lang, onClose, onAdd }: ProductSheetProps) {
  const sheet = useSheet(product !== null, onClose);
  // Keep the last bake on screen while the sheet slides away.
  const [shown, setShown] = useState<Product | null>(null);
  if (product && product !== shown) setShown(product);
  if (!shown) return null;
  return (
    <dialog {...sheet} className="sheet product" aria-labelledby="product-title">
      <ProductForm key={shown.id} product={shown} origin={origin} host={sheet.ref} lang={lang} onClose={onClose} onAdd={onAdd} />
    </dialog>
  );
}

const WORDS = {
  en: ['Happy Birthday', 'Happy Anniversary', 'Congratulations'],
  te: ['పుట్టినరోజు శుభాకాంక్షలు', 'పెళ్లిరోజు శుభాకాంక్షలు', 'అభినందనలు'],
};

function ProductForm({
  product,
  origin,
  host,
  lang,
  onClose,
  onAdd,
}: Omit<ProductSheetProps, 'product'> & { product: Product; host: React.RefObject<HTMLDialogElement | null> }) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const picture = useRef<HTMLImageElement>(null);
  const [variantId, setVariantId] = useState(() => (firstInStock(product) ?? product.variants[0])?.id ?? '');
  const [eggless, setEggless] = useState(product.isVegan || product.isEgglessAvailable);
  const [message, setMessage] = useState('');
  const [quantity, setQuantity] = useState(1);

  useLayoutEffect(() => {
    // The dialog opens in its parent's layout effect, one step after this one.
    const frame = requestAnimationFrame(() => growInto(origin, picture.current, host.current));
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const name = displayName(product.name, lang);
  const diet = dietOf(product);
  const photo = bakePhoto(product);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const inStock = Boolean(variant && isVariantInStock(product, variant));
  const cap = Math.min(MAX_LINE_QUANTITY, variant?.stockRemaining ?? MAX_LINE_QUANTITY);
  const canWrite = takesInscription(product);
  const canChooseEgg = canWrite && product.isEgglessAvailable && !product.isVegan && !/eggless/i.test(product.name);

  return (
    <>
      <button type="button" className="sheet-close" aria-label={t('Close', 'మూసివేయి')} onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <div className="sheet-scroll">
        <div className="product-pic">
          {photo && <img ref={picture} {...photo} sizes="(min-width: 48rem) 640px, 100vw" alt="" width="640" height="640" referrerPolicy="no-referrer" />}
        </div>
        <div className="product-text">
          <h2 id="product-title">{name}</h2>
          <p className="product-diet">
            <span className="mark" data-veg={diet.veg} aria-hidden="true" />
            {t(diet.label, diet.te)}
          </p>
          <p>{describe(product, lang)}</p>

          <fieldset>
            <legend>{product.variants.length > 1 ? t('How big?', 'ఎంత సైజు?') : t('Size', 'సైజు')}</legend>
            <div className="sizes">
              {product.variants.map((v) => {
                const available = isVariantInStock(product, v);
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={v.id === variant?.id}
                    disabled={!available}
                    onClick={() => {
                      setVariantId(v.id);
                      setQuantity((n) => Math.min(n, v.stockRemaining ?? MAX_LINE_QUANTITY));
                    }}
                  >
                    <span>{sizeLabel(v.label, lang)}</span>
                    <strong className="nums">{formatINR(v.pricePaise)}</strong>
                    {!available ? (
                      <small>{t('Sold out today', 'ఈరోజు అయిపోయింది')}</small>
                    ) : (
                      v.stockRemaining !== null && <small className="nums">{t(`${v.stockRemaining} left today`, `ఈరోజు ${v.stockRemaining} మాత్రమే`)}</small>
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {canChooseEgg && (
            <div className="choice" role="group" aria-label={t('Egg or eggless', 'ఎగ్ లేదా ఎగ్‌లెస్')}>
              <button type="button" aria-pressed={eggless} onClick={() => setEggless(true)}>
                {t('Eggless', 'ఎగ్‌లెస్')}
              </button>
              <button type="button" aria-pressed={!eggless} onClick={() => setEggless(false)}>
                {t('With egg', 'ఎగ్‌తో')}
              </button>
            </div>
          )}

          {canWrite && (
            <div className="field">
              <label htmlFor="cake-words">{t('Write on the cake, free', 'కేక్ మీద ఏం రాయాలి? ఉచితం')}</label>
              <input
                id="cake-words"
                value={message}
                maxLength={MAX_INSCRIPTION_LENGTH}
                placeholder={t('Happy Birthday Meera', 'పుట్టినరోజు శుభాకాంక్షలు మీరా')}
                autoComplete="off"
                enterKeyHint="done"
                onChange={(event) => setMessage(event.target.value)}
              />
              <div className="words">
                {WORDS[lang].map((words) => (
                  <button key={words} type="button" onClick={() => setMessage(`${words} `)}>
                    {words}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="quiet">
            {product.leadTimeHours >= 24
              ? t(`Needs ${product.leadTimeHours} hours’ notice.`, `${product.leadTimeHours} గంటల ముందు చెప్పాలి.`)
              : t(`Takes ${product.leadTimeHours} ${product.leadTimeHours === 1 ? 'hour' : 'hours'} to make.`, `తయారు చేయడానికి ${product.leadTimeHours} ${product.leadTimeHours === 1 ? 'గంట' : 'గంటలు'} పడుతుంది.`)}{' '}
            {shopInfo(lang).imageDisclaimer}
          </p>
        </div>
      </div>
      <div className="sheet-foot">
        <Stepper
          name={name}
          quantity={quantity}
          lang={lang}
          canAdd={quantity < cap}
          onLess={() => setQuantity((n) => Math.max(1, n - 1))}
          onMore={() => setQuantity((n) => Math.min(cap, n + 1))}
        />
        <button
          type="button"
          className="buy"
          disabled={!inStock}
          onClick={() => variant && onAdd(product, variant, quantity, product.isVegan || eggless, canWrite ? message : '')}
        >
          {inStock ? (
            <>
              {t('Add to bag', 'బ్యాగ్‌లో వేయండి')} <span className="nums">{formatINR((variant?.pricePaise ?? 0) * quantity)}</span>
            </>
          ) : (
            t('Sold out today', 'ఈరోజు అయిపోయింది')
          )}
        </button>
      </div>
    </>
  );
}
