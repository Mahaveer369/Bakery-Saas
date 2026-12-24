import { renderToString } from 'react-dom/server';
import { App } from '../src/App';

/** The page exactly as React draws it first, so the browser can take it over without redrawing. */
export function renderPage(route: string, builtAt: number): string {
  return renderToString(<App initialPath={route} builtAt={builtAt} />);
}
