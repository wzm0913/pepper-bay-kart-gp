// Pepper Bay Kart GP — a six-kart harbour racer in one static module.
// No libraries, no network, no assets: the track, karts, items and sounds
// are all drawn or synthesized here. Open index.html through any static
// server and race three laps against five rubber-band rivals.

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = cv.width, H = cv.height;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const wrap01 = v => ((v % 1) + 1) % 1;

// ---------------------------------------------------------------- track
// The circuit is a closed Catmull-Rom spline through harbour landmarks.
// A kart's place on it is (s = distance along the spline in px,
// lat = sideways offset from the centre line in px), which keeps racing,
// laps, standings and the minimap exact without collision meshes.
const CONTROL = [
  [0, -1500], [900, -1450], [1500, -900], [1350, -250], [1750, 350],
  [1400, 950], [650, 1150], [250, 700], [-350, 900], [-1050, 650],
  [-900, 0], [-1450, -450], [-1250, -1100], [-600, -1350],
];
const ROAD_HALF = 150;          // drivable half-width
const SAMPLES = 1600;           // spline lookup resolution

function splinePoint(t) {
  const n = CONTROL.length;
  const f = wrap01(t) * n;
  const i = Math.floor(f), u = f - i;
  const p = k => CONTROL[((i + k) % n + n) % n];
  const [x0, y0] = p(-1), [x1, y1] = p(0), [x2, y2] = p(1), [x3, y3] = p(2);
  const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * u +
    (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  return [cr(x0, x1, x2, x3), cr(y0, y1, y2, y3)];
}

const PTS = [];                 // {x, y, tx, ty, d} d = cumulative px
{
  let prev = splinePoint(0), d = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const [x, y] = splinePoint(i / SAMPLES);
    if (i) d += Math.hypot(x - prev[0], y - prev[1]);
    PTS.push({ x, y, d });
    prev = [x, y];
  }
}
const TRACK_LEN = PTS[SAMPLES - 1].d +
  Math.hypot(PTS[0].x - PTS[SAMPLES - 1].x, PTS[0].y - PTS[SAMPLES - 1].y);
for (let i = 0; i < SAMPLES; i++) {
  const a = PTS[(i - 1 + SAMPLES) % SAMPLES], b = PTS[(i + 1) % SAMPLES];
  const m = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  PTS[i].tx = (b.x - a.x) / m; PTS[i].ty = (b.y - a.y) / m;
  // curvature: heading change per px, used for AI braking + drift hints
  const c = PTS[(i + 14) % SAMPLES];
  PTS[i].curve = Math.abs(Math.atan2(c.y - PTS[i].y, c.x - PTS[i].x) -
    Math.atan2(PTS[i].ty, PTS[i].tx));
}

// world position + heading for a kart at (s, lat)
function place(s, lat) {
  const d = ((s % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  let lo = 0, hi = SAMPLES - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; (PTS[mid].d <= d) ? lo = mid : hi = mid - 1; }
  const a = PTS[lo], b = PTS[(lo + 1) % SAMPLES];
  const seg = ((b.d - a.d) + TRACK_LEN) % TRACK_LEN || 1;
  const t = clamp((d - a.d) / seg, 0, 1);
  const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t);
  const tx = lerp(a.tx, b.tx, t), ty = lerp(a.ty, b.ty, t);
  const m = Math.hypot(tx, ty) || 1;
  return {
    x: x + (-ty / m) * lat, y: y + (tx / m) * lat,
    ang: Math.atan2(ty, tx), curve: a.curve,
  };
}
const curveAt = s => place(s, 0).curve;

// scenery that lives beside the road: palms, crates, lamps, buoys
const SCENERY = [];
{
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 150; i++) {
    const s = rnd() * TRACK_LEN;
    const side = rnd() < 0.5 ? -1 : 1;
    const lat = side * (ROAD_HALF + 70 + rnd() * 420);
    const p = place(s, lat);
    SCENERY.push({ x: p.x, y: p.y, kind: i % 4, r: 16 + rnd() * 30, rot: rnd() * TAU });
  }
}

// ---------------------------------------------------------------- karts
const LAPS = 3;
const RACERS = [
  { name: 'YOU',    body: '#ff7a1a', trim: '#fff3e0', skill: 1.00 },
  { name: 'MANGO',  body: '#ffc21c', trim: '#5b3a00', skill: 0.965 },
  { name: 'CORAL',  body: '#ff4d6d', trim: '#ffffff', skill: 0.975 },
  { name: 'LAGOON', body: '#12b5a5', trim: '#eafffb', skill: 0.955 },
  { name: 'VIOLET', body: '#8b5cf6', trim: '#f3e8ff', skill: 0.985 },
  { name: 'SLATE',  body: '#5b7a99', trim: '#e8f1f8', skill: 0.945 },
];
const ITEMS = ['rocket', 'shield', 'bomb', 'oil', 'boost'];
const ITEM_LABEL = { rocket: 'CHILI ROCKET', shield: 'BUBBLE SHIELD',
  bomb: 'PEPPER POT', oil: 'COCONUT OIL', boost: 'GINGER BOOST' };

let karts, boxes, coins, hazards, shots, particles, floaters;
let state, stateT, raceT, cam, shake, difficulty = 1; // 0 easy 1 normal 2 hard
const DIFF = [
  { label: 'EASY',   ai: 0.90, rubber: 0.05 },
  { label: 'NORMAL', ai: 0.97, rubber: 0.09 },
  { label: 'HARD',   ai: 1.03, rubber: 0.13 },
];

function reset() {
  karts = RACERS.map((r, i) => ({
    ...r, idx: i, player: i === 0,
    s: -140 - Math.floor((RACERS.length - 1 - i) / 2) * 95, // player starts last
    lat: (i % 2 ? 62 : -62),
    v: 0, latV: 0, steer: 0, drift: 0, driftDir: 0, boost: 0,
    item: null, shield: 0, spin: 0, coins: 0, finished: 0,
    lap: 1, bestLap: 0, lapStart: 0, aiLat: (i % 2 ? 55 : -55),
    aiWobble: Math.random() * TAU, itemT: 2 + Math.random() * 5,
  }));
  boxes = [];
  for (let s = 500; s < TRACK_LEN; s += 1150)
    for (const lat of [-80, 0, 80]) boxes.push({ s, lat, taken: 0 });
  coins = [];
  for (let s = 260; s < TRACK_LEN; s += 640)
    for (let k = 0; k < 4; k++)
      coins.push({ s: s + k * 55, lat: Math.sin(s / 300) * 70, taken: 0 });
  hazards = []; shots = []; particles = []; floaters = [];
  state = 'count'; stateT = 3.6; raceT = 0; shake = 0;
  cam = { x: 0, y: 0, ang: 0, zoom: 0.62 };
  const p = place(karts[0].s, karts[0].lat);
  cam.x = p.x; cam.y = p.y; cam.ang = p.ang;
}
const progress = k => k.s;                       // s already counts laps
const standings = () => [...karts].sort((a, b) =>
  (b.finished ? 1e9 - b.finished : progress(b)) -
  (a.finished ? 1e9 - a.finished : progress(a)));
const placeOf = k => standings().indexOf(k) + 1;
const fmtTime = t => {
  if (!t) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
};

// ---------------------------------------------------------------- audio
let AC = null, engineOsc = null, engineGain = null, muted = false;
function audio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth';
    const filt = AC.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 700;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(filt).connect(engineGain).connect(AC.destination);
    engineOsc.start();
  } catch { AC = null; }
}
function beep(freq, dur = 0.12, type = 'square', vol = 0.06, slide = 0) {
  if (!AC || muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
}
const sfx = {
  count: last => beep(last ? 880 : 440, last ? 0.4 : 0.15, 'square', 0.07),
  coin: () => beep(1320, 0.09, 'sine', 0.05, 500),
  box: () => { beep(660, 0.08); setTimeout(() => beep(990, 0.1), 70); },
  boost: () => beep(300, 0.35, 'sawtooth', 0.05, 700),
  hit: () => beep(160, 0.25, 'square', 0.08, -90),
  boom: () => beep(90, 0.4, 'triangle', 0.12, -50),
  lap: () => { beep(784, 0.12); setTimeout(() => beep(1046, 0.18), 110); },
};

// ---------------------------------------------------------------- input
const keys = {};
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code))
    e.preventDefault();
  if (!e.repeat) {
    audio();
    if (e.code === 'KeyM') muted = !muted;
    if (e.code === 'KeyR' && state !== 'title') reset();
    if (e.code === 'KeyP' && (state === 'race' || state === 'pause'))
      state = state === 'race' ? 'pause' : 'race';
    if (e.code === 'Digit1') difficulty = 0;
    if (e.code === 'Digit2') difficulty = 1;
    if (e.code === 'Digit3') difficulty = 2;
    if ((e.code === 'Enter' || e.code === 'Space') && state === 'title') reset();
    if (e.code === 'Enter' && state === 'done') reset();
  }
  keys[e.code] = true;
});
addEventListener('keyup', e => keys[e.code] = false);
cv.addEventListener('pointerdown', () => {
  audio();
  if (state === 'title' || state === 'done') reset();
});
for (const btn of document.querySelectorAll('#touch button')) {
  const k = btn.dataset.k;
  const on = e => { e.preventDefault(); audio(); keys['touch_' + k] = true; btn.classList.add('on');
    if (state === 'title' || state === 'done') reset(); };
  const off = e => { e.preventDefault(); keys['touch_' + k] = false; btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointercancel', off);
  btn.addEventListener('pointerleave', off);
}
const input = () => ({
  up: keys.KeyW || keys.ArrowUp || keys.touch_up,
  down: keys.KeyS || keys.ArrowDown || keys.touch_down,
  left: keys.KeyA || keys.ArrowLeft || keys.touch_left,
  right: keys.KeyD || keys.ArrowRight || keys.touch_right,
  drift: keys.ShiftLeft || keys.ShiftRight || keys.touch_drift,
  item: keys.Space || keys.KeyE || keys.touch_item,
});

// ---------------------------------------------------------------- items
function giveItem(k) {
  // trailing karts draw stronger items, leaders draw defence
  const pos = placeOf(k);
  const pool = pos <= 2 ? ['shield', 'oil', 'boost', 'bomb']
    : pos <= 4 ? ['rocket', 'boost', 'bomb', 'shield']
    : ['rocket', 'rocket', 'boost', 'bomb'];
  k.item = pool[Math.floor(Math.random() * pool.length)];
  if (k.player) { sfx.box(); floaters.push({ text: ITEM_LABEL[k.item], t: 1.6 }); }
}
function useItem(k) {
  if (!k.item || k.spin > 0) return;
  const it = k.item; k.item = null;
  if (it === 'boost') { k.boost = Math.max(k.boost, 1.5); if (k.player) sfx.boost(); }
  if (it === 'shield') k.shield = 6;
  if (it === 'oil') hazards.push({ s: k.s - 70, lat: k.lat, kind: 'oil', life: 25, owner: k.idx });
  if (it === 'bomb') hazards.push({ s: k.s + 260, lat: k.lat, kind: 'bomb', life: 25, owner: k.idx });
  if (it === 'rocket') shots.push({ s: k.s + 60, lat: k.lat, v: k.v + 520, owner: k.idx, life: 4 });
  burst(k, it === 'boost' ? '#ffb020' : '#ffffff', 10);
}
function burst(k, color, n) {
  const p = place(k.s, k.lat);
  for (let i = 0; i < n; i++)
    particles.push({ x: p.x, y: p.y, vx: (Math.random() - .5) * 260,
      vy: (Math.random() - .5) * 260, life: .5 + Math.random() * .5, color, r: 3 + Math.random() * 5 });
}
function hitKart(k, byIdx) {
  if (k.finished) return;
  if (k.shield > 0) { k.shield = 0; burst(k, '#9be7ff', 14); return; }
  k.spin = 1.15; k.v *= 0.25; k.drift = 0;
  burst(k, '#ffd23f', 16);
  if (k.player) { sfx.hit(); shake = 14; floaters.push({ text: 'SPUN OUT!', t: 1.4 }); }
  else if (byIdx === 0) floaters.push({ text: 'GOT ' + k.name + '!', t: 1.4 });
}

// ---------------------------------------------------------------- update
function driveKart(k, dt, ctl) {
  const topBase = 620 * (k.player ? 1 : k.skill * DIFF[difficulty].ai);
  let top = topBase + Math.min(40, k.coins * 2);
  if (!k.player) { // rubber band keeps the pack honest but beatable
    const gap = progress(karts[0]) - progress(k);
    top *= 1 + clamp(gap / 6000, -1, 1) * DIFF[difficulty].rubber;
  }
  if (k.boost > 0) { k.boost -= dt; top += 300; }
  if (k.spin > 0) { k.spin -= dt; ctl = { up: false, down: true, left: false, right: false, drift: false }; }

  const offRoad = Math.abs(k.lat) > ROAD_HALF;
  if (offRoad) top *= 0.55;
  if (ctl.up) k.v += (k.boost > 0 ? 620 : 430) * dt;
  else if (ctl.down) k.v -= 560 * dt;
  else if (k.v > 0) k.v = Math.max(0, k.v - 130 * dt); // engine braking
  k.v -= k.v * (offRoad ? 0.9 : 0.32) * dt;          // drag
  k.v = clamp(k.v, -140, top + (k.boost > 0 ? 120 : 0));
  if (k.v > top) k.v = Math.max(top, k.v - 500 * dt);

  // steering slides the kart sideways; drift charges a release boost
  const steerIn = (ctl.right ? 1 : 0) - (ctl.left ? 1 : 0);
  k.steer = lerp(k.steer, steerIn, 1 - Math.pow(0.001, dt));
  const grip = clamp(Math.abs(k.v) / 420, 0, 1);
  if (ctl.drift && steerIn !== 0 && k.v > 300) {
    if (!k.driftDir) k.driftDir = steerIn;
    k.drift = Math.min(1.6, k.drift + dt);
    k.latV += k.driftDir * 900 * dt;
    if (Math.random() < 0.7) burst(k, k.drift > 0.9 ? '#ff8a00' : '#cfe8ff', 1);
  } else {
    if (k.drift > 0.45 && k.v > 200) {
      k.boost = Math.max(k.boost, k.drift > 1.1 ? 1.5 : 0.8);
      if (k.player) sfx.boost();
    }
    k.drift = 0; k.driftDir = 0;
    k.latV += steerIn * 1500 * grip * dt;
  }
  k.latV -= k.latV * 6.5 * dt;
  k.lat += k.latV * dt;
  if (Math.abs(k.lat) > ROAD_HALF + 130) {           // harbour wall
    k.lat = Math.sign(k.lat) * (ROAD_HALF + 130);
    k.latV *= -0.35; k.v *= 0.82;
    if (k.player) shake = Math.max(shake, 6);
  }
  const prevLap = Math.floor(k.s / TRACK_LEN);
  k.s += k.v * dt;
  const lap = Math.floor(k.s / TRACK_LEN);
  if (lap > prevLap && k.s > 0) {
    const lapTime = raceT - k.lapStart;
    if (k.lapStart > 0 && (!k.bestLap || lapTime < k.bestLap)) k.bestLap = lapTime;
    k.lapStart = raceT; k.lap = lap + 1;
    if (k.player && lap < LAPS) { sfx.lap(); floaters.push({ text: 'LAP ' + (lap + 1) + ' / ' + LAPS, t: 1.8 }); }
    if (lap >= LAPS && !k.finished) {
      k.finished = raceT;
      if (k.player) { state = 'done'; stateT = 0; sfx.lap(); }
    }
  }
  if (k.shield > 0) k.shield -= dt;
}

function aiControl(k, dt) {
  const ahead = curveAt(k.s + 420 + k.v * 0.55);
  const targetV = 640 * k.skill * DIFF[difficulty].ai * clamp(1.15 - ahead * 2.4, 0.52, 1);
  k.aiWobble += dt * 0.7;
  let wantLat = Math.sin(k.aiWobble + k.idx * 1.7) * 78;
  // dodge hazards and slower karts just ahead
  for (const h of hazards)
    if (h.s - k.s > 40 && h.s - k.s < 340 && Math.abs(h.lat - k.lat) < 70)
      wantLat = h.lat + (k.lat >= h.lat ? 110 : -110);
  for (const o of karts)
    if (o !== k && o.s - k.s > 30 && o.s - k.s < 200 && Math.abs(o.lat - k.lat) < 56)
      wantLat = o.lat + (k.lat >= o.lat ? 95 : -95);
  const err = wantLat - k.lat;
  k.itemT -= dt;
  if (k.item && k.itemT <= 0) { useItem(k); k.itemT = 3 + Math.random() * 6; }
  return {
    up: k.v < targetV, down: k.v > targetV + 90,
    left: err < -14, right: err > 14,
    drift: ahead > 0.16 && k.v > 430 && Math.abs(err) > 30,
  };
}

function update(dt) {
  stateT += dt;
  for (const f of floaters) f.t -= dt;
  floaters = floaters.filter(f => f.t > 0);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  shake = Math.max(0, shake - dt * 40);

  if (state === 'count') {
    const n = Math.ceil(stateT - 0.6);
    if (n !== update.lastCount && n >= 0 && n <= 3) { update.lastCount = n; sfx.count(n === 0); }
    if (stateT >= 3.6) { state = 'race'; stateT = 0; raceT = 0;
      for (const k of karts) k.lapStart = 0; }
  }
  if (state === 'race' || state === 'done') {
    if (state === 'race') raceT += dt;
    const ctl = input();
    if (ctl.item && !update.itemHeld) useItem(karts[0]);
    update.itemHeld = ctl.item;
    driveKart(karts[0], dt, state === 'done' ? aiControl(karts[0], dt) : ctl);
    for (let i = 1; i < karts.length; i++) driveKart(karts[i], dt, aiControl(karts[i], dt));

    // kart-to-kart bumps
    for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      if (Math.abs(a.s - b.s) < 52 && Math.abs(a.lat - b.lat) < 44) {
        const push = (a.lat <= b.lat ? -1 : 1) * 130;
        a.latV += push * dt * 8; b.latV -= push * dt * 8;
        const slow = Math.min(a.v, b.v);
        if (a.v > slow + 60) a.v -= 160 * dt;
        if (b.v > slow + 60) b.v -= 160 * dt;
      }
    }
    // pickups
    for (const bx of boxes) {
      if (bx.taken > 0) { bx.taken -= dt; continue; }
      for (const k of karts) {
        const ds = ((k.s - bx.s) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;
        if ((ds < 46 || ds > TRACK_LEN - 46) && Math.abs(k.lat - bx.lat) < 48 && !k.item) {
          bx.taken = 6; giveItem(k); break;
        }
      }
    }
    for (const c of coins) {
      if (c.taken > 0) { c.taken -= dt; continue; }
      for (const k of karts) {
        const ds = ((k.s - c.s) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;
        if ((ds < 42 || ds > TRACK_LEN - 42) && Math.abs(k.lat - c.lat) < 44) {
          c.taken = 14; k.coins = Math.min(20, k.coins + 1);
          if (k.player) sfx.coin();
          break;
        }
      }
    }
    // hazards + rockets
    for (const h of hazards) {
      h.life -= dt;
      for (const k of karts) {
        if (k.idx === h.owner && h.life > 24) continue;
        const ds = ((k.s - h.s) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;
        if ((ds < 40 || ds > TRACK_LEN - 40) && Math.abs(k.lat - h.lat) < 46) {
          h.life = 0; hitKart(k, h.owner);
          if (h.kind === 'bomb') sfx.boom();
        }
      }
    }
    hazards = hazards.filter(h => h.life > 0);
    for (const r of shots) {
      r.life -= dt; r.s += r.v * dt;
      // home gently on the nearest kart ahead
      let best = null, bd = 900;
      for (const k of karts) {
        if (k.idx === r.owner) continue;
        const d = k.s - r.s;
        if (d > 0 && d < bd) { bd = d; best = k; }
      }
      if (best) r.lat = lerp(r.lat, best.lat, 1 - Math.pow(0.02, dt));
      if (best && bd < 48 && Math.abs(best.lat - r.lat) < 50) {
        r.life = 0; hitKart(best, r.owner); sfx.boom();
      }
      if (Math.random() < 0.8) {
        const p = place(r.s, r.lat);
        particles.push({ x: p.x, y: p.y, vx: 0, vy: 0, life: .35, color: '#ff5a2a', r: 5 });
      }
    }
    shots = shots.filter(r => r.life > 0);
  }

  // camera trails the player, looking up-track
  const me = karts[0], p = place(me.s + 130, me.lat * 0.55);
  const k = 1 - Math.pow(0.02, dt);
  cam.x = lerp(cam.x, p.x, k); cam.y = lerp(cam.y, p.y, k);
  let da = p.ang - cam.ang;
  while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
  cam.ang += da * (1 - Math.pow(0.01, dt));
  cam.zoom = lerp(cam.zoom, 0.66 - clamp(me.v, 0, 900) / 900 * 0.13, k);

  if (AC && engineGain) {
    const on = (state === 'race' || state === 'count') && !muted;
    engineGain.gain.value = lerp(engineGain.gain.value, on ? 0.028 : 0, 0.1);
    engineOsc.frequency.value = 55 + Math.abs(me.v) * 0.32 + (me.boost > 0 ? 40 : 0);
  }
}

// ---------------------------------------------------------------- render
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color = '#fff', align = 'left', weight = 800) {
  ctx.font = weight + ' ' + size + 'px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = 'rgba(6,32,44,.75)';
  ctx.strokeText(str, x, y); ctx.fillStyle = color; ctx.fillText(str, x, y);
}

function drawWorld() {
  // sea + sand base, in screen space
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, '#8fd8e8'); sea.addColorStop(1, '#4aa8c4');
  ctx.fillStyle = sea; ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(W / 2 + (Math.random() - .5) * shake, H * 0.58 + (Math.random() - .5) * shake);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.rotate(-cam.ang - Math.PI / 2);
  ctx.translate(-cam.x, -cam.y);

  const view = 1500 / cam.zoom;
  const near = (x, y) => Math.abs(x - cam.x) < view && Math.abs(y - cam.y) < view;

  // island under the circuit
  ctx.beginPath();
  PTS.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#f2d492'; ctx.lineWidth = (ROAD_HALF + 210) * 2; ctx.stroke();
  ctx.strokeStyle = '#7ec850'; ctx.lineWidth = (ROAD_HALF + 130) * 2; ctx.stroke();

  // kerbs, asphalt, centre dashes
  const ribbon = (half, style, dash) => {
    ctx.beginPath();
    PTS.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.strokeStyle = style; ctx.lineWidth = half * 2;
    ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]);
  };
  ribbon(ROAD_HALF + 16, '#e64545');
  ribbon(ROAD_HALF + 16, '#ffffff', [46, 46]);
  ribbon(ROAD_HALF, '#46525e');
  ribbon(ROAD_HALF - 8, '#525f6b');
  ribbon(4, 'rgba(255,255,255,.55)', [34, 44]);

  // start line chequers
  {
    const p = place(0, 0);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 12; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#14202a' : '#ffffff';
      ctx.fillRect(-14 + r * 14, -ROAD_HALF + c * (ROAD_HALF * 2 / 12),
        14, ROAD_HALF * 2 / 12);
    }
    ctx.restore();
  }

  for (const sc of SCENERY) {
    if (!near(sc.x, sc.y)) continue;
    ctx.save(); ctx.translate(sc.x, sc.y); ctx.rotate(sc.rot);
    if (sc.kind === 0) {                       // palm
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6, -sc.r); ctx.stroke();
      ctx.strokeStyle = '#2e9e4f'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU;
        ctx.beginPath(); ctx.moveTo(6, -sc.r);
        ctx.quadraticCurveTo(6 + Math.cos(a) * sc.r, -sc.r + Math.sin(a) * sc.r - 8,
          6 + Math.cos(a) * sc.r * 1.5, -sc.r + Math.sin(a) * sc.r * 1.5 + 14);
        ctx.stroke();
      }
    } else if (sc.kind === 1) {                // crate stack
      ctx.fillStyle = '#c98d4b'; ctx.fillRect(-sc.r, -sc.r, sc.r * 2, sc.r * 2);
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 4;
      ctx.strokeRect(-sc.r, -sc.r, sc.r * 2, sc.r * 2);
      ctx.beginPath(); ctx.moveTo(-sc.r, -sc.r); ctx.lineTo(sc.r, sc.r);
      ctx.moveTo(sc.r, -sc.r); ctx.lineTo(-sc.r, sc.r); ctx.stroke();
    } else if (sc.kind === 2) {                // harbour lamp
      ctx.fillStyle = '#22303c'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe9a3'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU);
      ctx.globalAlpha = .35; ctx.fill(); ctx.globalAlpha = 1;
    } else {                                   // beach umbrella
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? '#ffffff' : '#ff5a5a';
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.arc(0, 0, sc.r * 1.3, i / 8 * TAU, (i + 1) / 8 * TAU);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  // golden peppercorn coins
  for (const c of coins) {
    if (c.taken > 0) continue;
    const p = place(c.s, c.lat);
    if (!near(p.x, p.y)) continue;
    const bob = Math.sin(performance.now() / 240 + c.s) * 3;
    ctx.fillStyle = '#ffcf3f'; ctx.strokeStyle = '#c98a00'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, 13, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c98a00';
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, 5, 0, TAU); ctx.fill();
  }
  // item boxes
  for (const bx of boxes) {
    if (bx.taken > 0) continue;
    const p = place(bx.s, bx.lat);
    if (!near(p.x, p.y)) continue;
    const bob = Math.sin(performance.now() / 200 + bx.s) * 4;
    ctx.save(); ctx.translate(p.x, p.y + bob);
    ctx.rotate(performance.now() / 900 + bx.s);
    const g = ctx.createLinearGradient(-20, -20, 20, 20);
    g.addColorStop(0, '#7ee8fa'); g.addColorStop(.5, '#d16bff'); g.addColorStop(1, '#ffb020');
    ctx.fillStyle = g; rr(-21, -21, 42, 42, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
    text('?', p.x, p.y + bob + 1, 30, '#fff', 'center', 900);
  }
  // hazards
  for (const h of hazards) {
    const p = place(h.s, h.lat);
    if (!near(p.x, p.y)) continue;
    if (h.kind === 'oil') {
      ctx.fillStyle = 'rgba(20,16,40,.82)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 34, 22, p.ang, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(150,180,255,.5)';
      ctx.beginPath(); ctx.ellipse(p.x - 8, p.y - 5, 12, 6, p.ang, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = '#2b2b33'; ctx.beginPath(); ctx.arc(p.x, p.y, 17, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 15);
      ctx.quadraticCurveTo(p.x + 10, p.y - 30, p.x + 4, p.y - 38); ctx.stroke();
      const blink = Math.sin(performance.now() / 90) > 0;
      ctx.fillStyle = blink ? '#ff4040' : '#7a1010';
      ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, TAU); ctx.fill();
    }
  }
  for (const r of shots) {
    const p = place(r.s, r.lat);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
    ctx.fillStyle = '#ff3b1f'; rr(-22, -8, 40, 16, 8); ctx.fill();
    ctx.fillStyle = '#2e9e4f'; ctx.fillRect(-26, -4, 8, 8);
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(-44 - Math.random() * 14, -6);
    ctx.lineTo(-44 - Math.random() * 14, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // karts, farthest first so overlaps read correctly
  for (const k of [...karts].sort((a, b) => a.s - b.s)) drawKart(k);
  ctx.restore();
}

function drawKart(k) {
  const p = place(k.s, k.lat);
  ctx.save(); ctx.translate(p.x, p.y);
  const spinA = k.spin > 0 ? (1.15 - k.spin) * TAU * 2 : 0;
  ctx.rotate(p.ang + k.steer * 0.22 + (k.driftDir ? k.driftDir * 0.38 : 0) + spinA);
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.beginPath(); ctx.ellipse(3, 7, 34, 20, 0, 0, TAU); ctx.fill();
  // wheels
  ctx.fillStyle = '#14181d';
  for (const [wx, wy] of [[18, -21], [18, 21], [-19, -22], [-19, 22]]) {
    ctx.save(); ctx.translate(wx, wy);
    if (wx > 0) ctx.rotate(k.steer * 0.45);
    rr(-10, -6, 20, 12, 5); ctx.fill(); ctx.restore();
  }
  // body + nose
  ctx.fillStyle = k.body; rr(-30, -19, 58, 38, 13); ctx.fill();
  ctx.beginPath(); ctx.moveTo(24, -13); ctx.lineTo(44, 0); ctx.lineTo(24, 13);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = k.trim; rr(-24, -6, 34, 12, 6); ctx.fill();
  // seat + driver
  ctx.fillStyle = '#22303c'; rr(-22, -13, 22, 26, 8); ctx.fill();
  ctx.fillStyle = k.body; ctx.beginPath(); ctx.arc(-6, 0, 12, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe3c2'; ctx.beginPath(); ctx.arc(-4, 0, 8.5, 0, TAU); ctx.fill();
  ctx.fillStyle = k.trim; ctx.beginPath(); ctx.arc(-6, 0, 8.5, Math.PI * .55, Math.PI * 1.45); ctx.fill();
  // spoiler
  ctx.fillStyle = k.trim; rr(-36, -22, 9, 44, 4); ctx.fill();
  if (k.boost > 0) {
    ctx.fillStyle = '#ffb020';
    ctx.beginPath(); ctx.moveTo(-36, -8); ctx.lineTo(-62 - Math.random() * 22, 0);
    ctx.lineTo(-36, 8); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  if (k.shield > 0) {
    ctx.strokeStyle = 'rgba(120,220,255,.85)'; ctx.lineWidth = 4;
    ctx.fillStyle = 'rgba(120,220,255,.16)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 46, 0, TAU); ctx.fill(); ctx.stroke();
  }
  if (!k.player) text(k.name, p.x, p.y - 52, 17, '#fff', 'center', 800);
}

function drawHUD() {
  const me = karts[0];
  // position + lap, top left
  ctx.fillStyle = 'rgba(6,32,44,.62)'; rr(22, 22, 252, 104, 16); ctx.fill();
  const pos = placeOf(me);
  text(pos + (pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'),
    44, 62, 52, pos === 1 ? '#ffd23f' : '#fff');
  text('LAP ' + Math.min(LAPS, me.lap) + ' / ' + LAPS, 150, 48, 27);
  text(fmtTime(raceT), 150, 88, 24, '#bfe9ff');
  // standings, top right
  ctx.fillStyle = 'rgba(6,32,44,.62)'; rr(W - 252, 22, 230, 36 + karts.length * 31, 16); ctx.fill();
  standings().forEach((k, i) => {
    const y = 52 + i * 31;
    ctx.fillStyle = k.body; rr(W - 234, y - 10, 20, 20, 6); ctx.fill();
    text((i + 1) + '. ' + k.name, W - 204, y, 20, k.player ? '#ffd23f' : '#fff');
    if (k.finished) text(fmtTime(k.finished), W - 36, y, 17, '#bfe9ff', 'right');
  });
  // item slot + coins, bottom left
  ctx.fillStyle = 'rgba(6,32,44,.62)'; rr(22, H - 118, 252, 96, 16); ctx.fill();
  text('ITEM', 44, H - 92, 17, '#bfe9ff');
  text(me.item ? ITEM_LABEL[me.item] : '— drive through a ? box —',
    44, H - 58, me.item ? 25 : 18, me.item ? '#ffd23f' : '#d7eef7');
  text('● ' + me.coins, 238, H - 92, 22, '#ffcf3f', 'right');
  // speed, bottom right
  const kmh = Math.round(Math.abs(me.v) * 0.36);
  text(kmh + '', W - 130, H - 66, 58, '#fff', 'right', 900);
  text('km/h', W - 36, H - 52, 22, '#bfe9ff', 'right');
  if (me.boost > 0) text('BOOST!', W - 130, H - 118, 26, '#ffb020', 'right', 900);
  if (me.drift > 0.1) {
    ctx.fillStyle = 'rgba(6,32,44,.62)'; rr(W / 2 - 110, H - 64, 220, 20, 10); ctx.fill();
    ctx.fillStyle = me.drift > 1.1 ? '#ff8a00' : '#7ee8fa';
    rr(W / 2 - 104, H - 58, 208 * clamp(me.drift / 1.6, 0, 1), 8, 4); ctx.fill();
    text('DRIFT', W / 2, H - 84, 16, '#fff', 'center');
  }
  drawMinimap();
  floaters.forEach((f, i) =>
    text(f.text, W / 2, 150 + i * 44, 40, '#ffd23f', 'center', 900));
}

function drawMinimap() {
  const mw = 210, mh = 210, x0 = W - mw - 26, y0 = H - mh - 130;
  ctx.fillStyle = 'rgba(6,32,44,.55)'; rr(x0 - 10, y0 - 10, mw + 20, mh + 20, 16); ctx.fill();
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of PTS) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const sc = Math.min(mw / (maxX - minX), mh / (maxY - minY));
  const mx = x => x0 + (x - minX) * sc + (mw - (maxX - minX) * sc) / 2;
  const my = y => y0 + (y - minY) * sc + (mh - (maxY - minY) * sc) / 2;
  ctx.beginPath();
  PTS.forEach((p, i) => i ? ctx.lineTo(mx(p.x), my(p.y)) : ctx.moveTo(mx(p.x), my(p.y)));
  ctx.closePath();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#46525e'; ctx.lineWidth = 4; ctx.stroke();
  for (const k of karts) {
    const p = place(k.s, k.lat);
    ctx.fillStyle = k.body; ctx.strokeStyle = k.player ? '#ffd23f' : '#fff';
    ctx.lineWidth = k.player ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(mx(p.x), my(p.y), k.player ? 7 : 5.5, 0, TAU);
    ctx.fill(); ctx.stroke();
  }
}

function panel(title, lines, accent = '#ffd23f') {
  ctx.fillStyle = 'rgba(5,26,38,.58)'; ctx.fillRect(0, 0, W, H);
  const bw = 720, bh = 190 + lines.length * 42;
  ctx.fillStyle = 'rgba(8,44,62,.92)'; rr((W - bw) / 2, (H - bh) / 2, bw, bh, 24); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.stroke();
  text(title, W / 2, (H - bh) / 2 + 62, 54, accent, 'center', 900);
  lines.forEach((ln, i) =>
    text(ln, W / 2, (H - bh) / 2 + 128 + i * 42, 25, '#eaf7ff', 'center', 700));
}

function draw() {
  drawWorld();
  if (state === 'title') {
    drawHUDTitle();
  } else {
    drawHUD();
    if (state === 'count') {
      const n = 3 - Math.floor(stateT - 0.6);
      text(stateT < 0.6 ? 'READY…' : n > 0 ? n + '' : 'GO!',
        W / 2, H * 0.36, 120, n > 0 ? '#fff' : '#7ee787', 'center', 900);
    }
    if (state === 'pause')
      panel('PAUSED', ['P — resume', 'R — restart race', 'M — mute']);
    if (state === 'done') {
      const rows = standings().map((k, i) =>
        (i + 1) + '.  ' + k.name + (k.finished ? '   ' + fmtTime(k.finished) : '   racing…'));
      panel(placeOf(karts[0]) === 1 ? 'YOU WIN THE BAY!' : 'FINISHED ' + placeOf(karts[0]) + ' / 6',
        [...rows, 'Your best lap ' + fmtTime(karts[0].bestLap) + '  ·  Enter / tap — race again']);
    }
  }
}
function drawHUDTitle() {
  ctx.fillStyle = 'rgba(5,26,38,.42)'; ctx.fillRect(0, 0, W, H);
  text('PEPPER BAY', W / 2, 168, 104, '#ffd23f', 'center', 900);
  text('KART GP', W / 2, 262, 104, '#ffffff', 'center', 900);
  text('Six karts · three laps · one harbour', W / 2, 336, 30, '#d7f3ff', 'center', 700);
  panel2();
}
function panel2() {
  const bw = 760, bh = 252, x = (W - bw) / 2, y = 392;
  ctx.fillStyle = 'rgba(8,44,62,.9)'; rr(x, y, bw, bh, 22); ctx.fill();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.stroke();
  const lines = [
    'WASD / arrows — drive      Shift — drift, release for boost',
    'Space / E — use item       P — pause    M — mute    R — restart',
    'Grab ? boxes and golden peppercorns. Beat MANGO, CORAL,',
    'LAGOON, VIOLET and SLATE to the chequered line.',
    'Difficulty:  1 EASY   2 NORMAL   3 HARD      now: ' + DIFF[difficulty].label,
  ];
  lines.forEach((ln, i) => text(ln, W / 2, y + 44 + i * 40, 23, '#eaf7ff', 'center', 700));
  if (Math.sin(performance.now() / 320) > -0.25)
    text('PRESS ENTER OR TAP TO RACE', W / 2, y + bh + 44, 30, '#7ee787', 'center', 900);
}

// ---------------------------------------------------------------- poses
// ?shot=grid|action|items|finish stages a deterministic scene from the
// game's own state so screenshots are real renders, never mock-ups.
function stage(shot) {
  reset();
  state = 'race'; raceT = 74.2;
  const me = karts[0];
  if (shot === 'grid') {
    state = 'count'; stateT = 1.6; raceT = 0;
  } else if (shot === 'action') {
    karts.forEach((k, i) => {
      k.s = TRACK_LEN * 0.32 + (5 - i) * 130; k.lat = [-70, 40, -20, 85, -95, 10][i];
      k.v = 560; k.lap = 2;
    });
    me.boost = 1.2; me.item = 'rocket'; me.coins = 7;
    shots.push({ s: me.s + 420, lat: 30, v: 900, owner: 0, life: 3 });
  } else if (shot === 'items') {
    karts.forEach((k, i) => {
      k.s = TRACK_LEN * 0.58 + (5 - i) * 150; k.lat = [0, -85, 70, -40, 95, -10][i];
      k.v = 520; k.lap = 2;
    });
    me.item = 'bomb'; me.shield = 5; me.coins = 11;
    hazards.push({ s: me.s + 330, lat: -30, kind: 'oil', life: 20, owner: 2 });
    hazards.push({ s: me.s + 560, lat: 55, kind: 'bomb', life: 20, owner: 4 });
  } else if (shot === 'finish') {
    karts.forEach((k, i) => {
      k.s = TRACK_LEN * LAPS - 240 + (5 - i) * 95;
      k.lat = [-45, 60, -90, 25, 100, -15][i]; k.v = 600; k.lap = 3;
    });
    me.boost = 1.4; me.coins = 16;
    floaters.push({ text: 'FINAL LAP!', t: 9 });
  }
  const p = place(me.s + 130, me.lat * 0.55);
  cam.x = p.x; cam.y = p.y; cam.ang = p.ang; cam.zoom = 0.6;
}

// ---------------------------------------------------------------- loop
reset();
state = 'title';
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stage(shot);
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (state !== 'pause' && !shot) update(dt);
  else if (shot) { // keep particles/HUD alive without moving the pose
    for (const p of particles) p.life -= dt;
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// headless smoke hook: lets a Node harness verify a full simulated race
globalThis.__kartGP = { reset, update, karts: () => karts, TRACK_LEN, LAPS,
  setState: s => state = s, state: () => state };
