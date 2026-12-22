import { type ComponentType, useEffect, useState } from 'react';

/**
 * A view that is downloaded after the first screen. `fetch()` lets the caller wait for it,
 * so the page changes once, straight to the finished view.
 */
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  let Ready: ComponentType<P> | null = null;
  const fetch = async () => {
    Ready ??= await load();
  };
  function Later(props: P) {
    const [, redraw] = useState(0);
    useEffect(() => {
      if (!Ready) void fetch().then(() => redraw(1), () => undefined);
    }, []);
    return Ready ? <Ready {...props} /> : null;
  }
  Later.fetch = fetch;
  return Later;
}
