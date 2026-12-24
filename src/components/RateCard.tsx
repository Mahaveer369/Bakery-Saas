import { AddMark } from './AddMark';
import type { BakeHandlers } from './ProductCard';
import { dietOf, displayName, isVariantInStock, type Lang, sizeLabel } from '../lib/display';
import { CATEGORY_META, CATEGORY_ORDER, formatINR } from '../lib/pricing';
import type { Product } from '../lib/types';

interface RateCardProps extends BakeHandlers {
  products: Product[];
  lang: Lang;
  grouped?: boolean;
}

/** The counter's price list: every size on its own row, ready to add. */
export function RateCard({ products, lang, grouped, onSelect, onQuickAdd }: RateCardProps) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  const groups = grouped
    ? CATEGORY_ORDER.map((c) => ({ key: c as string, title: lang === 'te' ? CATEGORY_META[c].teLabel : CATEGORY_META[c].label, list: products.filter((p) => p.category === c) }))
    : [{ key: 'all', title: '', list: products }];
  return (
    <table className="ratecard">
      <thead className="sr">
        <tr>
          <th scope="col">{t('Bake', 'ఐటమ్')}</th>
          <th scope="col">{t('Price', 'ధర')}</th>
          <th scope="col">{t('Order', 'ఆర్డర్')}</th>
        </tr>
      </thead>
      {groups
        .filter((g) => g.list.length > 0)
        .map((group) => (
          <tbody key={group.key}>
            {group.title && (
              <tr>
                <th scope="colgroup" colSpan={3}>
                  {group.title}
                </th>
              </tr>
            )}
            {group.list.flatMap((product) =>
              product.variants.map((variant) => {
                const available = isVariantInStock(product, variant);
                const name = displayName(product.name, lang);
                const diet = dietOf(product);
                return (
                  <tr key={variant.id}>
                    <td>
                      <button type="button" onClick={() => onSelect(product, null)}>
                        {name}
                      </button>
                      <span className="quiet">
                        <span className="mark" data-veg={diet.veg} aria-hidden="true" /> {sizeLabel(variant.label, lang)}, {t(diet.label, diet.te).toLowerCase()}
                      </span>
                    </td>
                    <td className="nums">{formatINR(variant.pricePaise)}</td>
                    <td>
                      {available ? (
                        <button type="button" className="add" aria-label={t(`Add ${name}, ${sizeLabel(variant.label)}`, `${name}, ${sizeLabel(variant.label, lang)} బ్యాగ్‌లో వేయండి`)} onClick={() => onQuickAdd(product, variant, null)}>
                          <AddMark />
                        </button>
                      ) : (
                        <span className="quiet">{t('Sold out', 'అయిపోయింది')}</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        ))}
    </table>
  );
}
