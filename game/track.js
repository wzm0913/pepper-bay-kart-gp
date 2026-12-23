// Pepper Bay circuit: a closed harbour loop drawn from one Catmull-Rom spline.
// Everything the renderer and the physics need is precomputed from the same
// samples, so the painted road and the road you drive on can never disagree.

export const ROAD_HALF = 96;          // half the asphalt width, world units
export const SAMPLE_COUNT = 960;      // centerline samples around the loop

// Control points of the loop, clockwise from the start straight on the
// north quay. The bay bites into the middle, so the south leg hugs the
// lighthouse point and the west leg threads the pepper stalls.
const CONTROL = [
  [-560, -640], [-120, -700], [380, -680], [760, -560],
  [940, -300], [880, -40], [640, 90], [700, 330],
  [520, 580], [180, 700], [-180, 640], [-420, 760],
  [-760, 640], [-940, 380], [-860, 90], [-980, -190],
  [-880, -470], [-720, -600],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = [];
  const n = CONTROL.length;
  const per = Math.floor(SAMPLE_COUNT / n);
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) pts.push(catmull(p0, p1, p2, p3, j / per));
  }
  const samples = [];
  let length = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[(i + 1) % pts.length];
    const [px, py] = pts[(i - 1 + pts.length) % pts.length];
    let tx = nx - px, ty = ny - py;
    const m = Math.hypot(tx, ty) || 1;
    tx /= m; ty /= m;
    if (i > 0) length += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    samples.push({ x, y, tx, ty, nx: -ty, ny: tx, s: length });
  }
  const total = length + Math.hypot(pts[0][0] - pts[pts.length - 1][0],
    pts[0][1] - pts[pts.length - 1][1]);
  return { samples, total };
}

const built = buildSamples();
export const SAMPLES = built.samples;
export const TRACK_LENGTH = built.total;

// Point at arc-distance s (wraps), pushed sideways by `lateral`.
export function pointAt(s, lateral = 0) {
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Binary search the sample whose arc length brackets s.
  let lo = 0, hi = SAMPLES.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (SAMPLES[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = SAMPLES[lo], b = SAMPLES[(lo + 1) % SAMPLES.length];
  const segLen = ((b.s - a.s) + TRACK_LENGTH) % TRACK_LENGTH || 1;
  const f = Math.min(1, (wrapped - a.s) / segLen);
  const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
  const tx = a.tx + (b.tx - a.tx) * f, ty = a.ty + (b.ty - a.ty) * f;
  const m = Math.hypot(tx, ty) || 1;
  return {
    x: x + (-ty / m) * lateral,
    y: y + (tx / m) * lateral,
    tx: tx / m, ty: ty / m,
    angle: Math.atan2(ty, tx),
  };
}

// Nearest centerline sample to (x, y), searching a window around `hint`
// (the caller's last index) so a kart never snaps to the far side of the bay.
export function nearestIndex(x, y, hint = 0, window = 90) {
  const n = SAMPLES.length;
  let best = hint, bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = ((hint + k) % n + n) % n;
    const dx = SAMPLES[i].x - x, dy = SAMPLES[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

export function nearestAnywhere(x, y) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < SAMPLES.length; i += 4) {
    const dx = SAMPLES[i].x - x, dy = SAMPLES[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return nearestIndex(x, y, best, 8);
}

// Signed sideways offset of a point from its nearest centerline sample.
export function lateralOf(x, y, index) {
  const s = SAMPLES[index];
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

// Deterministic little RNG so scenery, coins and screenshot poses are the
// same on every load.
export function rng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// --- Fixed furniture of the circuit ---------------------------------------

// Item-box rows: arc distance + lateral offsets of each box in the row.
export const ITEM_ROWS = [0.10, 0.30, 0.52, 0.74, 0.90].map((f) => ({
  s: f * TRACK_LENGTH,
  offsets: [-52, 0, 52],
}));

// Boost pads sit on the racing line at the exits of the slow corners.
export const BOOST_PADS = [0.205, 0.445, 0.665, 0.845].map((f) => ({
  s: f * TRACK_LENGTH,
  lateral: 0,
}));

// Golden peppercorns in arcs of five, worth a whisper of top speed each.
export const COINS = (() => {
  const coins = [];
  const rand = rng(20261223);
  for (let arc = 0; arc < 14; arc++) {
    const base = (arc / 14 + 0.035) * TRACK_LENGTH;
    const side = (rand() - 0.5) * 90;
    for (let i = 0; i < 5; i++) {
      const p = pointAt(base + i * 34, side + Math.sin(i / 4 * Math.PI) * 26);
      coins.push({ x: p.x, y: p.y, taken: false, phase: rand() * 6.28 });
    }
  }
  return coins;
})();

// Scenery scattered on the sand and in the shallows, kept clear of the road.
export const SCENERY = (() => {
  const items = [];
  const rand = rng(777001);
  const kinds = ['palm', 'palm', 'umbrella', 'stall', 'rock', 'flowers', 'crate', 'lamp'];
  let guard = 0;
  while (items.length < 240 && guard++ < 6000) {
    const s = rand() * TRACK_LENGTH;
    const side = rand() < 0.5 ? -1 : 1;
    const lateral = side * (ROAD_HALF + 48 + rand() * 92);
    const p = pointAt(s, lateral);
    if (nearestAnywhere(p.x, p.y).dist < ROAD_HALF + 42) continue;
    items.push({
      kind: kinds[Math.floor(rand() * kinds.length)],
      x: p.x, y: p.y,
      scale: 0.8 + rand() * 0.55,
      rot: rand() * 6.28,
      hue: rand(),
    });
  }
  // Hand-placed landmarks: lighthouse on the south point, boats in the bay,
  // and the start gantry straddling the line.
  const light = pointAt(0.565 * TRACK_LENGTH, ROAD_HALF + 210);
  items.push({ kind: 'lighthouse', x: light.x, y: light.y, scale: 1.5, rot: 0, hue: 0 });
  for (let i = 0; i < 7; i++) {
    const p = pointAt(rand() * TRACK_LENGTH, (rand() < 0.5 ? -1 : 1) * (ROAD_HALF + 430 + rand() * 260));
    if (nearestAnywhere(p.x, p.y).dist < ROAD_HALF + 300) continue;
    items.push({ kind: 'boat', x: p.x, y: p.y, scale: 0.9 + rand() * 0.7, rot: rand() * 6.28, hue: rand() });
  }
  return items;
})();

// The six grid slots, staggered two abreast behind the start line.
export function gridSlot(i) {
  const row = Math.floor(i / 2);
  const col = i % 2 === 0 ? -42 : 42;
  return pointAt(-70 - row * 86, col);
}
