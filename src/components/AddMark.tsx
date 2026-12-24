/** Twelve scallops around a circle of 56, like the paper doily under a sweet. */
const DOILY = (() => {
  const at = (i: number) => [28 + 24.2 * Math.cos((i * Math.PI) / 6), 28 + 24.2 * Math.sin((i * Math.PI) / 6)].map((n) => n.toFixed(2)).join(' ');
  return `M${at(0)}${Array.from({ length: 12 }, (_, i) => `A6.6 6.6 0 0 1 ${at(i + 1)}`).join('')}Z`;
})();

/** The "+" that puts something in the bag. The button around it carries the name. */
export function AddMark() {
  return (
    <svg className="add-mark" viewBox="0 0 56 56" aria-hidden="true">
      <path className="add-doily" d={DOILY} />
      <circle className="add-berry" cx="28" cy="28" r="19" />
      <path className="add-sign" d="M28 19.5v17M19.5 28h17" />
    </svg>
  );
}
