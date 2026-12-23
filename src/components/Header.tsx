import { useEffect, useRef, useState } from 'react';
import { Menu, Phone, Search, ShoppingBag, X } from 'lucide-react';
import type { Lang } from '../lib/display';
import { MAX } from '../lib/inputRules';
import { formatINR, SHOP_INFO } from '../lib/pricing';
import { shopInfo } from '../lib/telugu';

export type AppView = 'storefront' | 'checkout' | 'track';

interface HeaderProps {
  activeView: AppView;
  pathname: string;
  cartItemCount: number;
  bagTotalPaise: number;
  lang: Lang;
  query: string;
  onQueryChange: (query: string) => void;
  onLangChange: (lang: Lang) => void;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenCart: () => void;
}

export function Header({
  activeView,
  pathname,
  cartItemCount,
  bagTotalPaise,
  lang,
  query,
  onQueryChange,
  onLangChange,
  onNavigate,
  onOpenCart,
}: HeaderProps) {
  const menu = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const find = useRef<HTMLButtonElement>(null);
  const [searching, setSearching] = useState(false);
  const t = (en: string, te: string) => (lang === 'te' ? te : en);

  useEffect(() => {
    if (searching) field.current?.focus();
  }, [searching]);
  useEffect(() => setSearching(false), [pathname]);

  const go: HeaderProps['onNavigate'] = (view, sectionId) => {
    menu.current?.hidePopover?.();
    setSearching(false);
    onNavigate(view, sectionId);
  };
  const track = (
    <button type="button" aria-current={activeView === 'track' ? 'page' : undefined} onClick={() => go('track')}>
      {t('Track order', 'ఆర్డర్ ట్రాక్')}
    </button>
  );
  const visit = (
    <button type="button" onClick={() => go('storefront', 'craft')}>
      {t('Visit us', 'మా షాప్')}
    </button>
  );
  const language = (
    <button type="button" lang="te" onClick={() => onLangChange(lang === 'te' ? 'en' : 'te')}>
      {lang === 'te' ? 'ఇంగ్లీష్' : 'తెలుగు'}
    </button>
  );

  return (
    <header className="bar" data-searching={searching || undefined}>
      <a
        href="/"
        className="shop-name"
        onClick={(event) => {
          event.preventDefault();
          onQueryChange('');
          go('storefront');
        }}
      >
        {shopInfo(lang).name}
      </a>
      <form
        role="search"
        className="bar-search"
        onSubmit={(event) => {
          event.preventDefault();
          field.current?.blur();
        }}
      >
        <Search size={20} aria-hidden="true" />
        <input
          ref={field}
          type="search"
          enterKeyHint="search"
          maxLength={MAX.search}
          aria-label={t('Search the menu', 'మెనూలో వెతకండి')}
          placeholder={t('Search cakes, puffs, biscuits', 'కేక్స్, పఫ్స్, బిస్కెట్లు')}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        <button
          type="button"
          className="bar-close"
          data-show={query !== '' || undefined}
          aria-label={t('Close search', 'వెతకడం ఆపండి')}
          onClick={() => {
            onQueryChange('');
            setSearching(false);
            // Phones go back to the search button, wide screens to the field that is always there.
            find.current?.focus();
            if (document.activeElement !== find.current) field.current?.focus();
          }}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </form>
      <nav aria-label={t('Primary', 'ముఖ్యమైన లింకులు')} className="bar-links">
        {visit}
        {track}
        {language}
      </nav>
      <button ref={find} type="button" className="bar-icon bar-find" aria-label={t('Search the menu', 'మెనూలో వెతకండి')} onClick={() => setSearching(true)}>
        <Search size={22} aria-hidden="true" />
      </button>
      <button type="button" className="bar-icon bar-more" popoverTarget="shop-links" aria-label={t('More', 'మరిన్ని')}>
        <Menu size={22} aria-hidden="true" />
      </button>
      <nav ref={menu} id="shop-links" popover="auto" aria-label={t('More links', 'మరిన్ని లింకులు')}>
        {track}
        {visit}
        {language}
        <a href={`tel:+91${SHOP_INFO.phoneRaw}`}>
          <Phone size={18} aria-hidden="true" />
          <span className="nums">{SHOP_INFO.phone}</span>
        </a>
      </nav>
      <button
        type="button"
        className="bar-bag"
        data-bag
        data-full={cartItemCount > 0 || undefined}
        onClick={onOpenCart}
        aria-label={
          cartItemCount
            ? t(`Open bag, ${cartItemCount} items, ${formatINR(bagTotalPaise)}`, `బ్యాగ్ తెరవండి, ${cartItemCount} ఐటమ్స్, ${formatINR(bagTotalPaise)}`)
            : t('Open bag, empty', 'బ్యాగ్ తెరవండి, ఖాళీగా ఉంది')
        }
      >
        <ShoppingBag size={20} aria-hidden="true" />
        <span className="bar-bag-word">{cartItemCount ? formatINR(bagTotalPaise) : t('Bag', 'బ్యాగ్')}</span>
        {cartItemCount > 0 && (
          <span key={cartItemCount} className="bar-count nums">
            {cartItemCount}
          </span>
        )}
      </button>
    </header>
  );
}
