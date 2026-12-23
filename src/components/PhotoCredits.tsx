import type { Lang } from '../lib/display';
import { LICENCES, PHOTO_CREDITS } from '../lib/photoCredits';

/** Folded away at the foot of every page: the photographers whose licence asks for a credit. */
export function PhotoCredits({ lang }: { lang: Lang }) {
  const t = (en: string, te: string) => (lang === 'te' ? te : en);
  return (
    <details className="credits">
      <summary>{t('Photo credits', 'ఫోటోలు తీసినవారు')}</summary>
      <ul>
        {PHOTO_CREDITS.map((photo) => (
          <li key={photo.id}>
            {photo.shows[lang]}:{' '}
            <a href={photo.source} target="_blank" rel="noreferrer">
              {photo.by}
            </a>
            ,{' '}
            <a href={LICENCES[photo.licence]} target="_blank" rel="noreferrer">
              {photo.licence}
            </a>
          </li>
        ))}
      </ul>
      <p>{t('We cropped these photos and corrected the colours of a few.', 'ఈ ఫోటోలను కత్తిరించాం, కొన్నింటి రంగులు సరిచేశాం.')}</p>
    </details>
  );
}
