import type { AP_PHOTOS } from '../lib/counterImages';
import type { Lang } from '../lib/display';

export function PhotoCredit({ photo, lang }: { photo: (typeof AP_PHOTOS)[keyof typeof AP_PHOTOS]; lang: Lang }) {
  return (
    <small className="credit">
      {lang === 'te' ? `${photo.place.te}లో తీసిన ${photo.shows.te} ఫోటో:` : `${photo.shows.en}, photographed in ${photo.place.en} by`}{' '}
      <a href={photo.source} title={photo.title} target="_blank" rel="noreferrer">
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
