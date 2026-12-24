/** Two small flights, transform and opacity only: a picture grows from its tile into the sheet, and a bake drops into the bag. */
export function prefersReducedMotion(): boolean {
  return typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A copy of the picture in the top layer, so it can cross over open sheets. */
function lift(source: HTMLImageElement, box: DOMRect, radius: string) {
  const ghost = document.createElement('img');
  ghost.src = source.currentSrc || source.src;
  ghost.alt = '';
  Object.assign(ghost.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    borderRadius: radius,
  });
  const carrier = document.createElement('div');
  carrier.className = 'ghost';
  carrier.setAttribute('aria-hidden', 'true');
  carrier.setAttribute('popover', 'manual');
  carrier.append(ghost);
  document.querySelector('.shop')?.append(carrier);
  carrier.showPopover?.();
  return { ghost, carrier };
}

export function flyToBag(source: HTMLImageElement | null | undefined): Promise<void> {
  const bag = document.querySelector<HTMLElement>('[data-bag]');
  if (!source || !bag || prefersReducedMotion() || typeof source.animate !== 'function') return Promise.resolve();
  const from = source.getBoundingClientRect();
  const to = bag.getBoundingClientRect();
  if (from.width === 0) return Promise.resolve();
  const { ghost, carrier } = lift(source, from, '50%');
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  // Sideways and upwards run on different curves, on two nested boxes, which draws an arc.
  const timing = { duration: 480, fill: 'forwards' as const };
  carrier.animate([{ transform: 'none' }, { transform: `translate3d(${dx}px,0,0)` }], { ...timing, easing: 'cubic-bezier(.3,.1,.5,1)' });
  const drop = ghost.animate(
    [
      { transform: 'none', opacity: 1 },
      { opacity: 1, offset: 0.82 },
      { transform: `translate3d(0,${dy}px,0) scale(${36 / from.width})`, opacity: 0.3 },
    ],
    { ...timing, easing: 'cubic-bezier(.5,-.1,.75,.65)' }
  );
  return drop.finished.then(
    () => {
      carrier.remove();
      bag.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1)' }], {
        duration: 260,
        easing: 'cubic-bezier(.23,1,.32,1)',
      });
    },
    () => carrier.remove()
  );
}

/** Call once the sheet is open: `target` is the picture inside it and `host` the sliding sheet. */
export function growInto(
  source: HTMLImageElement | null | undefined,
  target: HTMLImageElement | null,
  host: HTMLElement | null
): void {
  if (!source || !target || !host || prefersReducedMotion() || typeof source.animate !== 'function') return;
  const from = source.getBoundingClientRect();
  if (from.width === 0 || from.bottom < 0 || from.top > window.innerHeight) return;
  // Where the picture will rest once the sheet has finished sliding in.
  const slide = new DOMMatrixReadOnly(getComputedStyle(host).transform);
  const now = target.getBoundingClientRect();
  if (now.width === 0) return;
  const rest = new DOMRect(now.left - slide.m41, now.top - slide.m42, now.width, now.height);
  const { ghost, carrier } = lift(source, rest, getComputedStyle(target).borderRadius);
  target.style.visibility = 'hidden';
  // The tile's picture stays behind the larger one until that has loaded.
  target.style.background = `url("${ghost.src}") center / cover`;
  const run = ghost.animate(
    [
      { transform: `translate3d(${from.left - rest.left}px,${from.top - rest.top}px,0) scale(${from.width / rest.width},${from.height / rest.height})` },
      { transform: 'none' },
    ],
    { duration: 360, easing: 'cubic-bezier(.32,.72,0,1)' }
  );
  const land = () => {
    target.style.visibility = '';
    carrier.remove();
  };
  run.finished.then(land, land);
}
