import type { OccasionId } from './occasions';

/** Flat drawings for the page around the cakes. None of them pretends to be something you can buy. */
const at = (r: number, turn: number) => `${(50 + r * Math.sin(turn * 2 * Math.PI)).toFixed(2)} ${(50 - r * Math.cos(turn * 2 * Math.PI)).toFixed(2)}`;

/** The folded paper star that hangs outside houses at Christmas. */
function Star() {
  const facet = (outer: number, inner: number, i: number) =>
    `M50 50L${at(i % 2 ? inner : outer, i / 10)}L${at(i % 2 ? outer : inner, (i + 1) / 10)}Z`;
  return (
    <svg viewBox="0 0 100 100" className="motif star" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <path key={i} d={facet(49, 20, i)} className={i % 2 ? 'm-a' : 'm-b'} />
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <path key={`in${i}`} d={facet(25, 10.5, i)} className={i % 2 ? 'm-c' : 'm-d'} />
      ))}
      {Array.from({ length: 5 }, (_, i) =>
        [31, 36, 40.5].map((r, j) => {
          const [x, y] = at(r, i / 5).split(' ');
          return <circle key={`${i}${j}`} cx={x} cy={y} r={1.9 - j * 0.45} className="m-d" />;
        })
      )}
    </svg>
  );
}

/** Muggu: the lotus drawn at the doorstep for Sankranti. */
function Muggu() {
  return (
    <svg viewBox="0 0 100 100" className="motif muggu" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 45} 50 50)`}>
          <path pathLength="1" d="M50 50C40 38 41 25 50 15C59 25 60 38 50 50" />
          <path pathLength="1" d="M50 15C44 9 46 4 50 2C54 4 56 9 50 15" />
          <path pathLength="1" d="M58 30.5C62 20 69 14 78 11C78 20 73 28 66 34" transform="rotate(-.5 50 50)" />
          <circle cx="50" cy="27" r="1.7" />
          <circle cx="50" cy="35" r="1.2" />
          <circle cx="69.5" cy="21" r="1.4" />
          <circle cx="62" cy="4.6" r="1.4" transform="rotate(9.5 50 50)" />
        </g>
      ))}
    </svg>
  );
}

/** The silver balls every New Year cake here seems to wear. */
function Balls() {
  // Scattered by a fixed rule, so they land in the same place every time.
  const spots = Array.from({ length: 70 }, (_, i) => [(i * 61.8) % 100, (i * 37.7 + 11) % 100, 0.35 + ((i * 7) % 10) / 11]);
  return (
    <svg viewBox="0 0 100 100" className="motif balls" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      {spots.map(([x, y, r]) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r} className="m-a" />
          <circle cx={x - r * 0.3} cy={y - r * 0.35} r={r * 0.34} className="m-d" />
        </g>
      ))}
    </svg>
  );
}

const ART: Partial<Record<OccasionId, () => React.JSX.Element>> = { christmas: Star, 'new-year': Balls, sankranti: Muggu };

export function Motif({ id }: { id: OccasionId }) {
  const Art = ART[id];
  return Art ? <Art /> : null;
}
