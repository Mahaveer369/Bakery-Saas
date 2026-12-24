/**
 * The lettering of the festival heroes, drawn over their real text: icing sugar sifted on a table, or light written with
 * a sparkler. Without this script the text itself is on the page, so nothing here is needed to read or to order.
 */
import type { Live } from './liveScene';

export type Ink = 'sugar' | 'light';

type Point = [x: number, y: number];
/** Draws the lettering up to a moment between 0 and 1. Answers with the places it has just reached. */
type Write = (progress: number) => Point[];

interface Letters {
  width: number;
  height: number;
  scale: number;
  /** How solid the lettering is at each pixel, 0 to 255, softened by this many pixels. */
  alphaOf: (blur: number) => Uint8ClampedArray;
  /** The line each pixel of the last `alphaOf` belongs to, where lines come close to each other. */
  row: Uint8Array;
  lines: { top: number; bottom: number; left: number; right: number; size: number }[];
  draw: (ctx: CanvasRenderingContext2D, colors?: string[]) => void;
}

const TAU = Math.PI * 2;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (from: number, to: number, n: number) => {
  const x = clamp((n - from) / (to - from));
  return x * x * (3 - 2 * x);
};
const any = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
/** `read` is for canvases whose pixels are read back. That keeps them off the graphics chip, where drawing them is a hundred times slower. */
const board = (width: number, height: number, read = false) => {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  return canvas.getContext('2d', { willReadFrequently: read })!;
};
/** A soft round dot. `core` is how much of it is solid. */
const dot = (core: number, color: string) => {
  const ctx = board(64, 64);
  const glow = ctx.createRadialGradient(32, 32, 32 * core, 32, 32, 32);
  glow.addColorStop(0, `rgba(${color},1)`);
  glow.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return ctx.canvas;
};

/** Reads where the page has put each line of the greeting, and draws it at the same place. */
function readLetters(canvas: HTMLCanvasElement, spans: HTMLElement[], scale: number, nib: number): Letters {
  const frame = canvas.getBoundingClientRect();
  const { width, height } = canvas;
  const placed = spans.map((span) => {
    const box = span.getBoundingClientRect();
    const { fontSize, fontFamily } = getComputedStyle(span);
    const size = parseFloat(fontSize) * scale;
    return { text: span.textContent ?? '', size, font: `${size}px ${fontFamily}`, x: (box.left - frame.left) * scale, y: (box.top - frame.top) * scale, w: box.width * scale, h: box.height * scale };
  });
  const draw = (ctx: CanvasRenderingContext2D, colors?: string[]) => {
    placed.forEach((line, i) => {
      if (colors) ctx.fillStyle = ctx.strokeStyle = ctx.shadowColor = colors[i];
      ctx.font = line.font;
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ctx.measureText(line.text);
      const y = line.y + (line.h - up - down) / 2 + up;
      ctx.lineWidth = line.size * nib;
      ctx.lineJoin = 'round';
      if (nib) ctx.strokeText(line.text, line.x, y);
      ctx.fillText(line.text, line.x, y);
    });
  };
  /** A blurred copy is the shadow of letters drawn off to the side: every browser can do that. Up to three lines, one colour each. */
  const row = new Uint8Array(width * height);
  const alphaOf = (blur: number) => {
    const ctx = board(width, height, true);
    ctx.globalCompositeOperation = 'lighter';
    if (blur) {
      ctx.shadowBlur = blur * 2;
      ctx.shadowOffsetX = width * 2;
      ctx.translate(-width * 2, 0);
    }
    draw(ctx, ['#f00', '#0f0', '#00f']);
    const { data } = ctx.getImageData(0, 0, width, height);
    const alpha = new Uint8ClampedArray(width * height);
    for (let i = 0; i < alpha.length; i++) {
      const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
      alpha[i] = data[i * 4 + 3];
      row[i] = r >= g && r >= b ? 0 : g >= b ? 1 : 2;
    }
    return alpha;
  };
  return {
    width,
    height,
    scale,
    alphaOf,
    row,
    lines: placed.map((l) => ({ top: l.y, bottom: l.y + l.h, left: l.x, right: l.x + l.w, size: l.size })),
    draw,
  };
}

/** Icing sugar through a sieve: solid where it fell thick, grainy at the edges, with loose grains around. */
function sugar(canvas: HTMLCanvasElement, letters: Letters): Write {
  const ctx = canvas.getContext('2d')!;
  const { width, height, scale, alphaOf, row, lines } = letters;
  const [soft, haze] = [alphaOf(1.1 * scale), alphaOf(9 * scale)];
  const picture = ctx.createImageData(width, height);
  const { data } = picture;
  const coarse = board(Math.ceil(width / (7 * scale)) + 1, Math.ceil(height / (7 * scale)) + 1);
  const noise = coarse.createImageData(coarse.canvas.width, coarse.canvas.height);
  for (let i = 0; i < noise.data.length; i++) noise.data[i] = Math.random() * 255;
  coarse.putImageData(noise, 0, 0);
  const patches = board(width, height, true);
  patches.drawImage(coarse.canvas, 0, 0, width, height);
  const patchy = patches.getImageData(0, 0, width, height).data;

  // Every grain gets the frame it lands in, so a frame only touches its own grains.
  const FRAMES = 80;
  const landing: number[][] = Array.from({ length: FRAMES }, () => []);
  const solid = new Uint8ClampedArray(width * height);
  for (let i = 0; i < solid.length; i++) {
    const near = haze[i] / 255;
    if (near < 0.004) continue;
    const grain = Math.random();
    const patch = patchy[i * 4] / 255;
    let a = smooth(0.3, 0.74, soft[i] / 255 + (grain - 0.5) * 0.62 + (patch - 0.5) * 0.3) * (0.84 + 0.16 * grain) * (0.86 + 0.14 * patch);
    if (a < 0.1 && Math.random() < near * near * 0.16) a = 0.25 + Math.random() * 0.6;
    if (a < 0.04) continue;
    solid[i] = a * 255;
    // A low heap of sugar: its lower right side is in shade.
    const shade = Math.max(0, (soft[i - width - 1] ?? 0) - (soft[i + width + 1] ?? 0)) / 255;
    const tone = 250 - shade * 92 - (1 - patch) * 10;
    data[i * 4] = tone;
    data[i * 4 + 1] = tone - 2;
    data[i * 4 + 2] = tone - 7;
    const line = lines[row[i]];
    const when = (row[i] + clamp(((i % width) - line.left) / (line.right - line.left))) / lines.length;
    landing[Math.min(FRAMES - 1, Math.floor((when * 0.72 + grain * grain * 0.28) * FRAMES))].push(i);
  }
  let shown = 0;
  return (progress) => {
    const fresh: Point[] = [];
    for (; shown < Math.round(progress * FRAMES); shown++) {
      const grains = landing[shown];
      for (const i of grains) data[i * 4 + 3] = solid[i];
      for (let n = 0; n < 40 && grains.length; n++) {
        const i = any(grains);
        fresh.push([(i % width) / scale, Math.floor(i / width) / scale]);
      }
    }
    if (fresh.length || progress === 1) ctx.putImageData(picture, 0, 0);
    return fresh;
  };
}

/** The lettering as a fuse: every point of it, in the order a flame would reach them, word by word. Finished lettering needs no order. */
function fuse({ width, height, scale, alphaOf, row, lines }: Letters, finished: boolean): { x: number; y: number; at: number; size: number }[] {
  const sharp = alphaOf(0);
  const [w, h] = [Math.floor(width / scale), Math.floor(height / scale)];
  // One cell per CSS pixel: 0 is empty, 1 to 3 is the ink of that line.
  const inked = new Uint8Array(w * h);
  for (let i = 0; i < inked.length; i++) {
    const at = Math.floor((Math.floor(i / w) + 0.5) * scale) * width + Math.floor(((i % w) + 0.5) * scale);
    if (sharp[at] > 70) inked[i] = row[at] + 1;
  }
  if (finished) return Array.from(inked, (ink, i) => ({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5, at: 0, size: ink && lines[ink - 1].size / scale })).filter((p) => p.size);
  const spread = (from: number) => {
    const ink = inked[from];
    const mark = ink + 10;
    const queue = [from];
    const steps = [0];
    inked[from] = mark;
    for (let q = 0; q < queue.length; q++) {
      for (const [dx, dy] of [[1, 0], [0, 1], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const [x, y] = [(queue[q] % w) + dx, Math.floor(queue[q] / w) + dy];
        const next = y * w + x;
        if (x < 0 || y < 0 || x >= w || y >= h || inked[next] !== ink) continue;
        inked[next] = mark;
        queue.push(next);
        steps.push(steps[q] + 1);
      }
    }
    return { cells: queue, steps };
  };
  const strokes = [];
  for (let i = 0; i < inked.length; i++) {
    if (!inked[i] || inked[i] > 10) continue;
    const line = inked[i] - 1;
    const { cells } = spread(i);
    // The pen starts at the top left of the word.
    const lead = (c: number) => (c % w) + Math.floor(c / w) * 0.8;
    const first = cells.reduce((a, b) => (lead(b) < lead(a) ? b : a));
    strokes.push({ line, left: first % w, size: lines[line].size / scale, ...spread(first) });
  }
  strokes.sort((a, b) => a.line - b.line || a.left - b.left);
  let clock = 0;
  const points = strokes.flatMap(({ cells, steps, size }) => {
    const begun = clock;
    clock += steps[steps.length - 1] + 4;
    return cells.map((c, i) => ({ x: (c % w) + 0.5, y: Math.floor(c / w) + 0.5, at: begun + steps[i], size }));
  });
  for (const p of points) p.at /= clock;
  return points.sort((a, b) => a.at - b.at);
}

/** A sparkler in the dark, on a long exposure: a white-hot line, a gold glow, and a hair of sparks along it. */
function light(canvas: HTMLCanvasElement, letters: Letters, finished: boolean): Write {
  const ctx = canvas.getContext('2d')!;
  const { width, height, scale, lines } = letters;
  const path = fuse(letters, finished);
  const size = Math.max(...lines.map((l) => l.size));
  const full = board(width, height);
  full.globalCompositeOperation = 'lighter';
  full.fillStyle = 'rgba(255,150,50,.34)';
  full.shadowColor = 'rgba(255,120,30,.85)';
  full.shadowBlur = size * 0.24;
  letters.draw(full);
  full.shadowBlur = 0;
  // Sparks fly off the line in every direction: many short bright ones, a few long faint ones.
  for (const { share, reach, width: thin, ink } of [
    { share: 0.24, reach: 0.06, width: 0.9, ink: '255,226,160,.5' },
    { share: 0.11, reach: 0.12, width: 0.75, ink: '255,196,104,.42' },
    { share: 0.035, reach: 0.24, width: 0.6, ink: '255,158,66,.36' },
  ]) {
    full.beginPath();
    for (const p of path) {
      if (Math.random() > share) continue;
      const angle = Math.random() * TAU;
      const long = reach * p.size * scale * (0.4 + Math.random());
      full.moveTo(p.x * scale, p.y * scale);
      full.lineTo(p.x * scale + Math.cos(angle) * long, p.y * scale + Math.sin(angle) * long + long * 0.12);
    }
    full.strokeStyle = `rgba(${ink})`;
    full.lineWidth = thin * scale;
    full.stroke();
  }
  full.shadowColor = 'rgba(255,190,90,.95)';
  full.shadowBlur = size * 0.05;
  full.fillStyle = 'rgba(255,238,200,.95)';
  letters.draw(full);

  const burnt = board(width, height);
  const brush = dot(0.35, '0,0,0');
  let shown = 0;
  return (progress) => {
    const from = shown;
    while (shown < path.length && path[shown].at <= progress) shown++;
    const fresh = path.slice(from, shown);
    if (!fresh.length && progress < 1) return [];
    // The brush is far wider than the step between points, so every sixth will do.
    for (let i = 0; i < fresh.length && progress < 1; i += 6) {
      const p = fresh[i];
      const r = p.size * scale * 0.2;
      burnt.drawImage(brush, p.x * scale - r, p.y * scale - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(full.canvas, 0, 0);
    if (progress < 1) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(burnt.canvas, 0, 0);
    }
    return fresh.map((p): Point => [p.x, p.y]);
  };
}

interface Mote {
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  age: number;
  life: number;
}

/** What flies up from the lettering. `fresh` is what is being written right now, `ends` all that is written. Says whether anything still moves. */
function air(ctx: CanvasRenderingContext2D, ink: Ink, ends: Point[]) {
  const { width, height } = ctx.canvas;
  const flakes = [0.6, 0.42, 0.24, 0.07].map((core) => dot(core, '255,253,248'));
  const flare = dot(0.02, '255,214,140');
  let motes: Mote[] = [];
  let owed = 0;
  /** Moves every mote on, and drops the ones that are done. */
  const age = (step: number) => {
    for (const m of motes) m.age += step;
    motes = motes.filter((m) => m.age < m.life);
  };
  const grains = (step: number, fresh: Point[]) => {
    // Seen from above, a grain falls away from you: large and out of focus first, then small on the table.
    for (const [x, y] of fresh.filter((_, i) => i % 5 === 0)) motes.push({ x, y, dx: (Math.random() - 0.5) * 70, dy: -Math.random() * 70, size: 1 + Math.random(), age: 0, life: 0.4 + Math.random() * 0.3 });
    age(step);
    for (const m of motes) {
      const far = 1 - m.age / m.life;
      const size = m.size * (1.6 + 11 * far * far);
      ctx.globalAlpha = Math.min(1, (1 - far) * 3.4) * (0.9 - 0.62 * far) * Math.min(1, far * 9);
      ctx.drawImage(flakes[Math.min(3, Math.floor(far * 4.6))], m.x + m.dx * far - size / 2, m.y + m.dy * far - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  };
  const sparks = (step: number, fresh: Point[]) => {
    // Thrown, pulled down a little, gone in half a second.
    const thrown = (from: Point[], count: number, force: number, life: number) => {
      for (let i = 0; i < count && from.length; i++) {
        const [[x, y], angle, speed] = [any(from), Math.random() * TAU, force * (0.25 + Math.random())];
        motes.push({ x, y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, size: 0.6 + Math.random() * 1.1, age: 0, life: 0.14 + Math.random() * life });
      }
    };
    owed += step * 24;
    const due = Math.floor(owed);
    owed -= due;
    thrown(fresh, fresh.length ? 9 : 0, 190, 0.5);
    thrown(ends, due, 70, 0.26);
    age(step);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const m of motes) {
      const left = 1 - m.age / m.life;
      m.x += m.dx * step;
      m.y += m.dy * step;
      m.dy += 240 * step;
      ctx.strokeStyle = `rgba(255,${Math.round(170 + 80 * left)},${Math.round(80 + 150 * left * left)},${left})`;
      ctx.lineWidth = m.size * (0.4 + left);
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - m.dx * 0.034, m.y - m.dy * 0.034);
      ctx.stroke();
    }
    // The burning tip.
    for (const [x, y] of fresh.slice(-1)) ctx.drawImage(flare, x - 34, y - 34, 68, 68);
    ctx.globalCompositeOperation = 'source-over';
  };
  return (step: number, fresh: Point[]) => {
    ctx.clearRect(0, 0, width, height);
    (ink === 'sugar' ? grains : sparks)(step, fresh);
    return ink === 'light' || motes.length > 0;
  };
}

export interface HeroArt {
  ink: Ink;
  /** The greeting, one element per line, and the canvas laid over it. */
  lines: HTMLElement[];
  letters: HTMLCanvasElement;
  /** Covers the whole scene. */
  air: HTMLCanvasElement;
  /** Show the finished lettering at once, not being written. */
  finished: boolean;
  /** The same, and nothing moves. */
  still: boolean;
  /** The lettering is about to be drawn: the text below it can step back. */
  onReady: () => void;
}

const WRITING = { sugar: 2100, light: 2600 };

/** Makes the greeting ready as soon as its font is there, on the screen or not. It is written, and throws sparks, only while it plays. */
export function writeHero({ ink, lines, letters: canvas, air: above, finished, still, onReady }: HeroArt): Live {
  let frame = 0;
  let live = true;
  let visible = false;
  let playing = false;
  let ready = false;
  let written = finished || still;
  /** Moves on by so many milliseconds. Says whether there is more to come. */
  let draw: (elapsed: number) => boolean = () => false;

  const run = () => {
    cancelAnimationFrame(frame);
    if (!live || !visible || !playing) return;
    let before = performance.now();
    const tick = (now: number) => {
      const more = draw(Math.min(50, now - before));
      before = now;
      if (more) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  const build = () => {
    const [box, around] = [canvas.getBoundingClientRect(), above.getBoundingClientRect()];
    if (!live || !box.width || !around.width) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    [canvas.width, canvas.height] = [Math.round(box.width * scale), Math.round(box.height * scale)];
    [above.width, above.height] = [Math.round(around.width), Math.round(around.height)];
    const letters = readLetters(canvas, lines, scale, ink === 'sugar' ? 0.03 : 0);
    const write = ink === 'sugar' ? sugar(canvas, letters) : light(canvas, letters, written);
    const inScene = ([x, y]: Point): Point => [x + box.left - around.left, y + box.top - around.top];
    const ends: Point[] = [];
    let spent = written ? WRITING[ink] : 0;
    const move = air(above.getContext('2d')!, ink, ends);
    let done = false;
    draw = (elapsed) => {
      spent += elapsed;
      const fresh = done ? [] : write(clamp(spent / WRITING[ink])).map(inScene);
      done ||= spent >= WRITING[ink];
      for (let i = 0; i < fresh.length; i += 9) ends.push(fresh[i]);
      return !still && (move(elapsed / 1000, done ? [] : fresh) || !done);
    };
    if (written) draw(0);
    // Another size later on gets the finished lettering straight away.
    written = true;
    onReady();
    run();
  };

  void document.fonts.load(`40px ${getComputedStyle(lines[0]).fontFamily}`, lines.map((l) => l.textContent).join('')).then(() => {
    ready = true;
    build();
  });
  let width = 0;
  const sized = new ResizeObserver(() => {
    if (ready && above.clientWidth !== width) build();
    width = above.clientWidth;
  });
  sized.observe(above);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  });
  seen.observe(above);
  return {
    play: (on) => {
      playing = on;
      run();
    },
    stop: () => {
      live = false;
      cancelAnimationFrame(frame);
      sized.disconnect();
      seen.disconnect();
      above.width = above.width;
    },
  };
}
