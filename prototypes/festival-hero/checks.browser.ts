import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Opens the mock-ups in a real Chrome and reports what a visitor would see. Nothing to install, nothing is changed. */
export const root = fileURLToPath(new URL('../../', import.meta.url));
const CHROMES = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];

export interface Visit {
  name: string;
  now: string;
  concept: number;
  /** Slides in order, with the heading and the order-by line of each. */
  slides: Array<{ id: string; heading: string; deadline: string }>;
  tabs: string[];
  /** Every picture the page uses, from img, srcset, svg and CSS, with where it is used. */
  pictures: Array<{ path: string; slug: string | null; slide: string | null; inBirthdayHero: boolean; caption: string }>;
  cards: Array<{ slug: string; shows: 'photo' | 'label' | 'nothing' }>;
  credits: Array<{ text: string; links: string[] }>;
  /** Everything asked of the shop's own API, as "GET /api/products". */
  api: string[];
  errors: string[];
}

/** Runs inside the page. */
function look() {
  const pictures: Visit['pictures'] = [];
  const add = (el: Element, url: string) => {
    const { pathname, protocol } = new URL(url, location.href);
    const slide = el.closest('.slide');
    pictures.push({
      path: protocol === 'data:' ? 'data:' : pathname,
      slug: el.closest<HTMLElement>('.pic')?.dataset.slug ?? null,
      slide: slide?.id.slice(6) ?? null,
      inBirthdayHero: Boolean(el.closest('#slide-birthday .hero')),
      caption: [el.closest('figure')?.querySelector('figcaption'), slide?.querySelector('.credit')].map((c) => c?.textContent ?? '').join(' '),
    });
  };
  for (const el of document.querySelectorAll('.shop, .shop *')) {
    if (el instanceof HTMLImageElement) add(el, el.src);
    if (el instanceof SVGImageElement) add(el, el.href.baseVal);
    for (const part of (el.getAttribute('srcset') ?? '').split(',')) if (part.trim()) add(el, part.trim().split(/\s+/)[0]);
    for (const pseudo of [null, '::before', '::after']) {
      const style = getComputedStyle(el, pseudo);
      for (const [, url] of `${style.backgroundImage} ${style.maskImage} ${style.content} ${style.listStyleImage} ${style.borderImageSource}`.matchAll(/url\("([^"]+)"\)/g)) if (!url.startsWith('#')) add(el, url);
    }
  }
  return {
    slides: [...document.querySelectorAll('.slide')].map((s) => ({ id: s.id.slice(6), heading: s.querySelector('h1')?.textContent?.trim() ?? '', deadline: s.querySelector('.ic-when, .pass-stub > small, .hero-when')?.textContent ?? '' })),
    tabs: [...document.querySelectorAll('[role="tab"]')].map((t) => t.id.slice(4)),
    pictures,
    cards: [...document.querySelectorAll<HTMLElement>('#menu .card')].map((c) => ({ slug: c.dataset.slug ?? '', shows: c.querySelector('.pic img') ? 'photo' : c.querySelector('.pic .label') ? 'label' : 'nothing' })),
    credits: [...document.querySelectorAll('#credits .credit')].filter((c) => c.checkVisibility()).map((c) => ({ text: c.textContent ?? '', links: [...c.querySelectorAll('a')].map((a) => a.href) })),
  };
}

/** The shop's dev server if it is running, a quiet one of our own otherwise. */
async function site(): Promise<{ url: string; stop: () => Promise<void> }> {
  const page = await fetch('http://localhost:3000/prototypes/festival-hero/', { signal: AbortSignal.timeout(3000) }).then((r) => r.text()).catch(() => '');
  if (page.includes('Festival hero: two mock-ups')) return { url: 'http://localhost:3000', stop: async () => {} };
  const { createServer } = await import('vite');
  const server = await createServer({ root, cacheDir: join(tmpdir(), 'festival-hero-vite'), logLevel: 'error', server: { port: 5199, hmr: false } });
  await server.listen();
  return { url: server.resolvedUrls!.local[0].replace(/\/$/, ''), stop: () => server.close() };
}

type Message = { id?: number; sessionId?: string; method?: string; params?: Record<string, any>; result?: any; error?: { message: string } };

async function chrome() {
  const path = CHROMES.find((p) => p && existsSync(p));
  if (!path) throw new Error('Chrome not found. Set CHROME_PATH to its full path.');
  const child: ChildProcess = spawn(path, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(tmpdir(), 'festival-hero-chrome')}`, '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise<string>((resolve, reject) => {
    let said = '';
    child.stderr!.on('data', (chunk) => {
      said += chunk;
      const found = /ws:\/\/\S+/.exec(said);
      if (found) resolve(found[0]);
    });
    child.on('exit', () => reject(new Error(`Chrome stopped early. ${said.slice(-300)}`)));
  });
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }));
  const waiting = new Map<number, (m: Message) => void>();
  const listeners = new Set<(m: Message) => void>();
  socket.onmessage = (event) => {
    const message: Message = JSON.parse(String(event.data));
    if (message.id) waiting.get(message.id)?.(message);
    else listeners.forEach((listen) => listen(message));
  };
  let last = 0;
  const send = (method: string, params = {}, sessionId?: string) =>
    new Promise<any>((resolve, reject) => {
      const id = ++last;
      waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  return { send, listeners, stop: () => child.kill() };
}

export interface Stop {
  name: string;
  concept: number;
  query: string;
  now: string;
  phone: boolean;
}

/** Visits every stop, four windows at a time. */
export async function visitAll(stops: Stop[]): Promise<{ visits: Visit[]; products: unknown }> {
  const [shop, browser] = await Promise.all([site(), chrome()]);
  const visit = async ({ name, concept, query, now, phone }: Stop): Promise<Visit> => {
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method: string, params = {}) => browser.send(method, params, sessionId);
    const api = new Set<string>();
    const errors: string[] = [];
    const listen = (m: Message) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Network.requestWillBeSent') {
        const { method, url } = m.params!.request;
        if (new URL(url).pathname.startsWith('/api')) api.add(`${method} ${new URL(url).pathname}`);
      }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params!.exceptionDetails.exception?.description ?? m.params!.exceptionDetails.text);
    };
    browser.listeners.add(listen);
    await Promise.all([send('Network.enable'), send('Runtime.enable'), send('Page.enable'), send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kolkata' })]);
    await send('Emulation.setDeviceMetricsOverride', phone ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `${shop.url}/prototypes/festival-hero/?v=${concept}${query}&now=${encodeURIComponent(now)}` });
    // The menu appears once the products and the lettering are there.
    const expression = `(async () => {
      const __name = (f) => f;
      const until = Date.now() + 20000;
      while (!document.querySelector('#menu .card')) { if (Date.now() > until) throw new Error('The mock-up did not open'); await new Promise((r) => setTimeout(r, 50)); }
      return (${look})();
    })()`;
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    browser.listeners.delete(listen);
    await browser.send('Target.closeTarget', { targetId });
    if (exceptionDetails) throw new Error(`${name}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return { name, now, concept, api: [...api], errors, ...result.value };
  };
  try {
    const queue = stops.map((stop, i) => ({ stop, i }));
    const visits: Visit[] = [];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) visits[next.i] = await visit(next.stop);
      })
    );
    const products = await fetch(`${shop.url}/api/products`).then((r) => r.json()).then((data) => data.products).catch(() => null);
    return { visits, products };
  } finally {
    browser.stop();
    await shop.stop();
  }
}
