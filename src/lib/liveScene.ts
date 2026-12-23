/**
 * What is alive in the festival heroes: falling snow for Christmas; skyshots, candle flames and their light on the chosen
 * cake for New Year. The graphics chip works out where everything is, so none of it holds up the page.
 * Without WebGL the photos stand on their own.
 */
interface View {
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  sharp: number;
}

export interface Live {
  play: (on: boolean) => void;
  stop: () => void;
}

/** One that can also be drawn again on the spot, moving or not. */
interface Painted extends Live {
  paint: () => void;
}

const random = (from: number, to: number) => from + Math.random() * (to - from);
const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** Keeps a canvas moving while it plays and is on the screen. `begin` prepares it and answers with what draws one frame. */
function live(canvas: HTMLCanvasElement, still: boolean, begin: (gl: WebGLRenderingContext) => (view: View, time: number) => void): Painted | null {
  const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  // Without it, or when the phone takes it back, what is behind the canvas shows instead.
  canvas.hidden = !gl;
  canvas.addEventListener('webglcontextlost', () => (canvas.hidden = true));
  if (!gl) return null;
  const draw = begin(gl);
  const view: View = { width: 0, height: 0, sharp: 1 };
  let [frame, time, before, playing, visible] = [0, 0, 0, false, false];
  const paint = () => {
    if (!view.width) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // Colour is laid over what is there; with no alpha it is added to it, as light is.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    draw(view, time);
  };
  const tick = (now: number) => {
    time += Math.min(50, now - before) / 1000;
    before = now;
    paint();
    frame = requestAnimationFrame(tick);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (still || !playing || !visible) return;
    before = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const sized = new ResizeObserver(() => {
    [view.width, view.height, view.sharp] = [canvas.clientWidth, canvas.clientHeight, Math.min(2, window.devicePixelRatio || 1)];
    [canvas.width, canvas.height] = [Math.round(view.width * view.sharp), Math.round(view.height * view.sharp)];
    paint();
  });
  sized.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  });
  seen.observe(canvas);
  return {
    paint,
    play: (on) => {
      playing = on;
      run();
    },
    stop: () => {
      cancelAnimationFrame(frame);
      sized.disconnect();
      seen.disconnect();
    },
  };
}

type Values = Record<string, number | number[]>;

/** One way of drawing: its shaders and its points. Answers with what draws `count` of them with these settings. */
function brush(gl: WebGLRenderingContext, vertex: string, fragment: string, inputs: Record<string, number>, points: Float32Array) {
  const program = gl.createProgram()!;
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, `precision highp float;${source}`);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  Object.keys(inputs).forEach((name, i) => gl.bindAttribLocation(program, i, name));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) console.error(gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join('\n'));
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  const sizes = Object.values(inputs);
  const stride = sizes.reduce((a, b) => a + b) * 4;
  const places: Record<string, WebGLUniformLocation | null> = {};
  return (shape: number, count: number, values: Values) => {
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
      offset += size * 4;
    });
    for (const [name, value] of Object.entries(values)) {
      const place = (places[name] ??= gl.getUniformLocation(program, name));
      if (typeof value === 'number') gl.uniform1f(place, value);
      else if (value.length === 2) gl.uniform2fv(place, value);
      else if (value.length === 3) gl.uniform3fv(place, value);
      else gl.uniform4fv(place, value);
    }
    gl.drawArrays(shape, 0, count);
  };
}

/** From CSS pixels to where WebGL draws. */
const PLACE = 'uniform vec2 size; vec4 place(vec2 p) { return vec4(p / size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }';

/* Snow --------------------------------------------------------------------------- */

const CORNERS = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const SNOW = `${PLACE}
attribute vec4 seed; uniform float sharp, time; varying float near;
void main() {
  // Most flakes are far off and small. Some drift past close by, large and out of focus.
  near = pow(seed.z, 4.5);
  float r = mix(1.4, 13., near) * (.8 + .4 * seed.w), deep = mix(.35, 1., seed.z);
  float wind = time * 16. + sin(time * .31) * 46. + sin(time * .83 + 2.) * 14.;
  float x = seed.x * (size.x + 60.) + wind * deep + sin(time * (.5 + seed.w) + seed.w * 50.) * (5. + 16. * deep);
  float y = seed.y * (size.y + 60.) + time * mix(34., 122., deep) * (.85 + .3 * seed.w);
  gl_Position = place(mod(vec2(x, y), size + 60.) - 30.);
  gl_PointSize = 2. * r * sharp;
}`;
const FLAKE = `varying float near;
void main() { float r = 1. - 2. * length(gl_PointCoord - .5); gl_FragColor = vec4(1., .995, .98, 1.) * mix(.96, .4, sqrt(near)) * smoothstep(0., mix(.4, 1., near), r); }`;

const BOX = `${PLACE} attribute vec2 corner; uniform vec4 box; varying vec2 uv; void main() { uv = corner; gl_Position = place(box.xy + corner * box.zw); }`;

/** Snow that has settled: two soft banks, low beside the words and higher towards the right. */
const DRIFT = `varying vec2 uv; uniform vec4 box;
float hash(vec2 p) { p = fract(p * vec2(.1031, .1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
vec4 bank(vec2 p, float high, float seed) {
  float rise = high * (.14 + .86 * smoothstep(.42, .85, uv.x)) * (.7 + .6 * noise(vec2(p.x / 150. + seed, seed))) + 5. * noise(vec2(p.x / 26., seed + 9.));
  float under = rise - p.y, rough = noise(p * .55 + seed) * .6 + noise(p * 1.3 + seed) * .4;
  vec3 snow = mix(vec3(.98, .985, 1.), vec3(.76, .8, .89), smoothstep(-2., 40., under + (rough - .5) * 9.)) * (.94 + .12 * rough);
  return vec4(snow, 1.) * smoothstep(-4., 5., under + (rough - .5) * 5.);
}
void main() {
  vec2 p = vec2(uv.x * box.z, 60. - uv.y * box.w);
  vec4 back = bank(p, 44., 3.), front = bank(p, 27., 17.);
  gl_FragColor = front + vec4(back.rgb * vec3(.8, .84, .93), back.a) * (1. - front.a);
}`;

/** Snow that falls, and has settled around the foot of `bar`. */
export const snowfall = (canvas: HTMLCanvasElement, still: boolean, bar: HTMLElement) =>
  live(canvas, still, (gl) => {
    const MOST = 2400;
    const flakes = brush(gl, SNOW, FLAKE, { seed: 4 }, Float32Array.from({ length: MOST * 4 }, Math.random));
    const drift = brush(gl, BOX, DRIFT, { corner: 2 }, CORNERS);
    return ({ width, height, sharp }, time) => {
      const size = [width, height];
      const foot = bar.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
      drift(gl.TRIANGLE_STRIP, 4, { size, box: [0, foot - 60, width, height - foot + 60] });
      flakes(gl.POINTS, Math.min(MOST, Math.round((width * height) / 480)), { size, sharp, time });
    };
  });

/* Skyshots and candles ------------------------------------------------------------ */

/** Every star of a shell, as a ribbon of light along its way. Where it is follows from its age alone: thrown out, slowed by the air, pulled down. */
const STARS = `${PLACE}
attribute vec3 dir, rnd; attribute float side; // rnd.z: how far back in the tail, 0 to 1
uniform vec2 start, burst, turn; uniform float sharp, time, age, climb;
uniform vec4 body; // how far it flies, how fast the air stops it, how hard it falls, how long it burns
uniform vec4 tail; // how much of its way still shows, how fast that cools, how much it glitters, how thick it is
uniform vec3 hot, cool; varying vec4 ink; varying float across; vec3 d; float back;
vec2 at(float z) {
  if (age < 0.) {
    // Still climbing: a few threads of sparks.
    float now = age + climb, then = max(now - z * .6, 0.), way = 1. - then / climb;
    back = now - then;
    return mix(burst, start, way * way) + vec2(dir.x * 20. * back, (26. + 50. * rnd.x) * back * back);
  }
  float gone = (1. - exp(-body.y * age)) * (1. - z * tail.x), then = -log(1. - gone * .9999) / body.y;
  back = age - then;
  return burst + d.xy * body.x * (.86 + .14 * rnd.y) * gone + vec2(0., body.z / body.y * (then - gone / body.y) + 12. * back * back);
}
void main() {
  vec2 c = cos(turn), s = sin(turn);
  d = vec3(dir.x, dir.y * c.y - dir.z * s.y, dir.y * s.y + dir.z * c.y);
  d.xy = vec2(d.x * c.x - d.y * s.x, d.x * s.x + d.y * c.x);
  vec2 ahead = at(rnd.z - .02), p = at(rnd.z), way = p - ahead;
  float thick = 1.5;
  if (age < 0.) ink = vec4(mix(vec3(1., .9, .68), vec3(1., .46, .14), min(back * 5., 1.)), exp(-back * 5.5) * (.1 + .4 * rnd.y));
  else {
    float burnt = age / (body.w * (.7 + .3 * rnd.x)), blink = fract(sin(dot(vec3(rnd.xy, floor(time * 15. + rnd.z * 40.)), vec3(12.9, 78.2, 37.7))) * 4375.5);
    ink = vec4(mix(mix(hot, cool, smoothstep(.05, .6, burnt)), vec3(1.), .8 * exp(-age * 5.)),
      (exp(-back * tail.y) * .8 + .9 * exp(-rnd.z * 30.)) * (1. - smoothstep(.5, 1., burnt)) * mix(1., step(.55, blink) * 2., tail.z * smoothstep(.12, .5, burnt)));
    thick = tail.w * (.85 + .3 * d.z);
  }
  across = side;
  gl_Position = place(p + normalize(vec2(-way.y, way.x) + 1e-5) * side * max(thick * mix(.66, .26, rnd.z), .9 / sharp));
}`;
const STAR = `varying vec4 ink; varying float across;
void main() { float r = 1. - abs(across); gl_FragColor = vec4(mix(ink.rgb, vec3(1.), .5 * r * r) * smoothstep(0., .85, r) * ink.a, 0.); }`;

/** The night, the same as in festival.css. It has to be in this picture: light has no opacity of its own, and a browser window drops it where nothing solid is behind it. */
const NIGHT = `varying vec2 uv;
void main() {
  vec3 c = mix(mix(vec3(.016, .016, .051), vec3(.043, .035, .098), min(uv.y / .52, 1.)), vec3(.114, .051, .11), max(0., (uv.y - .52) / .48));
  c = mix(vec3(.263, .094, .169), c, min(length((uv - vec2(.74, 1.04)) / vec2(1.3, .6)) / .72, 1.));
  gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5) / 255., 1.);
}`;
const GLOW = 'varying vec2 uv; uniform vec3 color; void main() { float a = max(0., 1. - length(uv * 2. - 1.)); gl_FragColor = vec4(color * a * a, 0.); }';

/** The cake at night: lit from the top by its candles, and by whatever bursts in the sky. Like film, it never burns out to one flat colour. */
const CAKE = `varying vec2 uv; uniform sampler2D photo; uniform vec2 flame; uniform float warm; uniform vec3 sky;
void main() {
  vec4 c = texture2D(photo, uv);
  vec2 away = (uv - flame) * vec2(1.25, 1.);
  vec3 light = vec3(.17, .15, .22) + vec3(1., .66, .38) * warm * (.2 + 1.3 / (1. + 9. * dot(away, away))) + sky * (1. - .75 * uv.y);
  vec3 seen = c.rgb / max(c.a, .004) * light, over = max(seen - .62, 0.);
  gl_FragColor = vec4((min(seen, .62) + .38 * (1. - exp(-over / .38))) * (1. - .55 * smoothstep(.62, 1., uv.y)) * c.a, c.a);
}`;

/** One candle. `q` is in CSS pixels from the foot of the wick, upwards. */
const CANDLE = `varying vec2 uv; uniform vec4 box; uniform vec4 shape; uniform float lean, warm, halo, time;
void main() {
  float r = shape.x, tall = shape.y, f = shape.z, soft = shape.w;
  vec2 q = vec2((uv.x - .5) * box.z, (1. - uv.y) * box.w - tall - r);
  float n = clamp(q.x / r, -1., 1.), round = sqrt(1. - n * n);
  // Wax with a gold thread wound round it. It glows from inside near the flame.
  float thread = smoothstep(.34, .4, abs(fract((q.y - asin(n) * r * .9) / (r * 5.)) - .5)), deep = exp(q.y / (tall * .34 + f * .2));
  vec3 wax = mix(vec3(1., .93, .84), vec3(.96, .66, .26), thread) * mix(vec3(1., .62, .4), vec3(1., .9, .76), deep) * (.5 + .75 * deep * warm) * (.42 + .58 * round);
  float side = smoothstep(r + soft, r - soft, abs(q.x)), lid = length(vec2(q.x / r, q.y / (r * .34)));
  float body = side * smoothstep(-tall - r * .34 * round - soft, -tall - r * .34 * round + soft, q.y) * step(q.y, 0.), pool = smoothstep(1. + soft / r, 1. - soft / r, lid);
  vec4 o = vec4(mix(wax, vec3(1., .86, .6) * warm, pool), 1.) * max(body, pool);
  // The wick, black and then red-hot at its tip.
  float y = q.y / f, wick = smoothstep(r * .16 + soft, r * .16 - soft, abs(q.x - y * y * f * .3)) * step(0., q.y) * smoothstep(.2, .17, y);
  o = mix(o, vec4(mix(vec3(.1, .05, .04), vec3(1., .42, .1), smoothstep(.09, .17, y)), 1.), wick);
  // The flame: a drop that leans with the air, clear and blue at the foot, white in the heart, orange at the edge.
  float bend = lean * y * y * .2 + sin(y * 7. - time * 9.) * .012 * y;
  float x = q.x / f - bend, wide = .37 * sqrt(max(y + .03, 0.)) * pow(max(1. - y, 0.), .78), d = abs(x) / max(wide, .0001);
  float drop = smoothstep(1.06, .62, d) * smoothstep(-.02, .04, y) * step(y, 1.);
  vec3 fire = mix(vec3(1., .43, .08), vec3(1., .8, .34), smoothstep(1., .55, d));
  fire = mix(fire, vec3(1., .97, .86), smoothstep(.75, .12, d) * smoothstep(1.02, .5, y));
  float thin = mix(.3, 1., smoothstep(.06, .4, y)) * (1. - .55 * exp(-pow((y - .14) / .09, 2.) - pow(x / .05, 2.)));
  o = mix(o, vec4(fire * warm, 1.), drop * thin);
  o.rgb += vec3(.12, .3, 1.) * .75 * smoothstep(.3, .02, y) * smoothstep(-.03, .02, y) * smoothstep(.3, .95, d) * smoothstep(1.35, .95, d);
  // Its light in the air.
  float far = length(q - vec2(bend * f * .5, f * .42)) / f;
  o.rgb += vec3(1., .52, .18) * warm * (.34 * exp(-far * far * 1.6) + .2 * pow(max(0., 1. - far / 3.), 2.)) * halo;
  gl_FragColor = o;
}`;

type Color = [r: number, g: number, b: number];
/** How a shell opens: its stars, then `body` and `tail` as in STARS. The first number of `body` is a share of the room. */
const SHELLS = [
  { stars: 84, body: [1.05, 1.35, 44, 3.6], tail: [0.94, 0.85, 1, 2.1], golden: true }, // a golden willow, slow to fade
  { stars: 120, body: [0.95, 2, 30, 2.4], tail: [0.62, 1.7, 0.3, 2.3], golden: false }, // a chrysanthemum
  { stars: 150, body: [0.8, 2.5, 32, 2], tail: [0.34, 3, 0, 3], golden: false }, // a peony, round and full
  { stars: 24, body: [1, 1.5, 62, 2.6], tail: [0.92, 1.2, 0.55, 3.8], golden: true }, // a palm tree
] as const;
const GOLD: [Color, Color] = [[1, 0.8, 0.42], [1, 0.46, 0.13]];
const COLORS: [Color, Color][] = [GOLD, [[1, 0.6, 0.72], [0.95, 0.14, 0.36]], [[0.86, 0.7, 1], [0.5, 0.24, 1]], [[0.66, 1, 0.8], [0.06, 0.8, 0.5]], [[0.7, 0.86, 1], [0.16, 0.42, 1]]];
/** Candles on a cake, from the middle of its top: sideways, down, and how tall. Those at the back come first. */
const CANDLES = [[-52, -20, 1.06], [58, -22, 1.12], [-112, 4, 0.92], [116, 2, 0.96], [4, 14, 1]];

interface Shell {
  kind: (typeof SHELLS)[number];
  colors: [Color, Color];
  start: number[];
  burst: number[];
  turn: number[];
  /** 1 is close by; less is further off, smaller and fainter. */
  near: number;
  climb: number;
  /** When it bursts. */
  at: number;
}

export interface Skyshots extends Live {
  /** Puts this cake under the candles, or takes it away with them. `top` is where its upper side is, on a frame 1000 wide. */
  show: (photo: HTMLImageElement | null, top?: number) => void;
}

/** The New Year's sky. With `cake`, the page's own picture of it, the cake is drawn where that picture stands; without, one tall candle fills a door. */
export function skyshots(canvas: HTMLCanvasElement, still: boolean, cake: HTMLImageElement | null): Skyshots | null {
  let show: Skyshots['show'] = () => {};
  const alive = live(canvas, still, (gl) => {
    const STARS_MOST = 150;
    const TAIL = 20;
    /** Corners of one star's ribbon. The first and the last count twice: that ends one ribbon and starts the next. */
    const RIBBON = 2 * TAIL + 2;
    const points: number[] = [];
    for (let i = 0; i < STARS_MOST; i++) {
      // Spread evenly over a ball, in an order that keeps any first part of them even too.
      const [up, round, a, b] = [1 - (2 * ((i * 0.618034) % 1)), i * 2.399963 * 7, Math.random(), Math.random()];
      const flat = Math.sqrt(1 - up * up);
      for (let j = 0; j < RIBBON; j++) {
        const corner = Math.min(2 * TAIL - 1, Math.max(0, j - 1));
        points.push(flat * Math.cos(round), up, flat * Math.sin(round), a, b, Math.floor(corner / 2) / (TAIL - 1), (corner % 2) * 2 - 1);
      }
    }
    const stars = brush(gl, STARS, STAR, { dir: 3, rnd: 3, side: 1 }, new Float32Array(points));
    const [night, glow, plate, candle] = [NIGHT, GLOW, CAKE, CANDLE].map((look) => brush(gl, BOX, look, { corner: 2 }, CORNERS));
    const texture = gl.createTexture();
    let [top, swapped, clock, next, launched] = [0, -1, 0, 0, 0];
    let shells: Shell[] = [];

    show = (photo, at = 0) => {
      [top, swapped] = [at, photo ? clock : -1];
      if (!photo) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
      for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    };

    return ({ width, height, sharp }, time) => {
      clock = time;
      const size = [width, height];
      const [around, own] = [canvas.getBoundingClientRect(), cake?.getBoundingClientRect()];
      const box = own && { x: own.left - around.left, y: own.top - around.top, w: own.width, h: own.height, unit: own.width / 1000 };
      const slim = height > width;
      // The part of the sky the shells open in, and how far their stars fly.
      const sky = box
        ? { x: box.x + box.w * 0.46, spread: Math.min(width * 0.4, box.w * 0.48), from: 112, to: Math.max(210, box.y + 200 * box.unit), reach: Math.min(220, box.w * 0.38) }
        : slim ? { x: (width - 36) / 2, spread: width * 0.26, from: height * 0.2, to: height * 0.38, reach: width * 0.52 } : { x: width / 2, spread: width * 0.4, from: height * 0.16, to: height * 0.5, reach: height * 0.5 };

      const launch = (at: number, kind: Shell['kind'] = any(SHELLS), colors = kind.golden ? GOLD : any(COLORS), x = sky.x + random(-1, 1) * sky.spread, y = random(sky.from, sky.to), near = any([0.5, 0.8, 0.95, 1.1])) => {
        const climb = random(0.95, 1.3);
        shells.push({ kind, colors: colors.map((c) => c.map((v) => v * Math.min(1, 0.35 + 0.7 * near))) as [Color, Color], burst: [x, y], start: [x + random(-0.1, 0.1) * width * 0.6, height + 8], turn: [random(0, 6.3), random(0, 6.3)], near, climb, at: at + climb });
      };
      // The sky is already busy when you first look up.
      if (!launched) for (const [i, ago] of [2.35, 1.75, 1.35].entries()) launch(-ago, SHELLS[i], i ? COLORS[i] : GOLD, sky.x + [0.1, -0.85, 0.9][i] * sky.spread, undefined, 1);
      for (; next <= time; launched++) {
        if (launched % 4 === 1) {
          // Skyshots: five from one box, one after the other, opening like a fan.
          const [kind, colors, way] = [any(SHELLS), any(COLORS), any([-1, 1])];
          for (let i = 0; i < 5; i++) launch(next + i * 0.19, kind, kind.golden ? GOLD : colors, sky.x + way * (i / 2 - 1) * sky.spread * 1.15, sky.from + (sky.to - sky.from) * (0.1 + 0.6 * Math.abs(i / 2 - 1)), 0.8);
          next += 2.6;
        } else {
          launch(next);
          next += random(0.45, 1.1);
        }
      }
      shells = shells.filter((s) => time - s.at < s.kind.body[3]);

      night(gl.TRIANGLE_STRIP, 4, { size, box: [0, 0, width, height] });
      const lit: Color = [0, 0, 0];
      for (const { kind, colors, start, burst, turn, near, climb, at } of shells) {
        const age = time - at;
        if (age < -climb) continue;
        const far = sky.reach * near * kind.body[0];
        const [shown, cools, glitter, thick] = kind.tail;
        if (age >= 0) {
          const flash = 0.62 * Math.exp(-age * 6) + 0.13 * Math.max(0, 1 - age / kind.body[3]);
          glow(gl.TRIANGLE_STRIP, 4, { size, box: [burst[0] - far * 1.7, burst[1] - far * 1.7, far * 3.4, far * 3.4], color: colors[0].map((c) => c * flash) });
          for (let i = 0; i < 3; i++) lit[i] += colors[0][i] * 0.62 * Math.exp(-age * 2.4);
        } else {
          // The rocket itself: a small warm light on its way up.
          const [left, r] = [(age / climb) ** 2, 9 * Math.max(0.6, near)];
          glow(gl.TRIANGLE_STRIP, 4, { size, box: [burst[0] + (start[0] - burst[0]) * left - r, burst[1] + (start[1] - burst[1]) * left - r, 2 * r, 2 * r], color: [1, 0.72, 0.36] });
        }
        stars(gl.TRIANGLE_STRIP, (age < 0 ? 14 : kind.stars) * RIBBON, { size, sharp, time, start, burst, turn, age, climb, body: [far, ...kind.body.slice(1)], tail: [shown, cools, glitter, thick * Math.max(0.6, near)], hot: colors[0], cool: colors[1] });
      }

      // Every flame has its own breath. Together they light the cake.
      const warmth = (i: number) => 0.97 + 0.05 * Math.sin(time * 9.1 + i * 2.3) + 0.04 * Math.sin(time * 17.3 + i * 5.1) + 0.05 * Math.sin(time * 3.7 + i);
      const light = (i: number, x: number, y: number, r: number, tall: number, f: number) => {
        const [w, h] = [f * 6.2, tall + r + f * 3.5];
        const lean = 0.5 * Math.sin(time * 0.9 + i * 0.8) + 0.3 * Math.sin(time * 2.3 + i * 1.9) + 0.2 * Math.sin(time * 5.9 + i * 4.1);
        candle(gl.TRIANGLE_STRIP, 4, { size, time: time + i * 3, box: [x - w / 2, y + r - h, w, h], shape: [r, tall, f * (0.94 + 0.08 * Math.sin(time * 4.1 + i * 1.7)), 0.7 / sharp], lean, warm: warmth(i), halo: box ? 0.62 : 1 });
      };
      if (!box) {
        const [x, foot, f] = slim ? [(width - 36) / 2, height + 6, height * 0.13] : [width / 2, height + 6, height * 0.4];
        const wick = height * (slim ? 0.56 : 0.6);
        return light(0, x, foot, f * (slim ? 0.17 : 0.2), foot - wick, f);
      }
      if (swapped < 0) return;
      const warm = (warmth(0) + warmth(2) + warmth(4)) / 3;
      const { unit } = box;
      // A new cake sets itself down in a fifth of a second.
      const settle = still ? 1 : 1 - 0.035 * Math.max(0, 1 - (time - swapped) / 0.2) ** 2;
      const middle = [box.x + box.w / 2, box.y + top * unit];
      glow(gl.TRIANGLE_STRIP, 4, { size, box: [middle[0] - 620 * unit, box.y + 560 * unit, 1240 * unit, 330 * unit], color: [0.5 * warm, 0.24 * warm, 0.12 * warm] });
      gl.bindTexture(gl.TEXTURE_2D, texture);
      plate(gl.TRIANGLE_STRIP, 4, { size, box: [box.x + box.w * (1 - settle) / 2, box.y + box.h * 0.9 * (1 - settle), box.w * settle, box.h * settle], flame: [0.5, top / 800 - 0.17], warm, sky: lit });
      CANDLES.forEach(([dx, dy, tall], i) => light(i, middle[0] + dx * unit, middle[1] + dy * unit, 8.5 * unit, 122 * tall * unit, 88 * unit));
    };
  });
  if (!alive) return null;
  return {
    ...alive,
    show: (...cakeNow) => {
      show(...cakeNow);
      alive.paint();
    },
  };
}
