// Pepper Bay Kart GP — race state, input, and the main loop.
// Six karts, three laps, item boxes, drift boosts. Static files only:
// open index.html in a desktop browser and race. No network requests.

import { COINS, ITEM_ROWS, SCENERY, TRACK_LENGTH, pointAt, rng } from './track.js';
import { aiInput, collideKarts, makeRacers, rankRacers, speedOf, stepKart } from './karts.js';
import { applyHit, rollItem, useItem } from './items.js';
import { drawHud, drawWorld, formatTime, ordinal } from './render.js';
import { engine, initAudio, isMuted, setMuted, sfx } from './audio.js';

const TOTAL_LAPS = 3;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const menuEl = document.getElementById('menu');
const pauseEl = document.getElementById('pause');
const resultsEl = document.getElementById('results');
const standingsEl = document.getElementById('standings');
const resultTitleEl = document.getElementById('result-title');

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot'); // grid | action | items | finish

const state = {
  mode: 'menu', // menu | countdown | racing | paused | finished
  difficulty: 1,
  racers: makeRacers(),
  scenery: SCENERY,
  itemBoxes: [],
  bombs: [],
  slicks: [],
  particles: [],
  cam: { x: 0, y: 0, zoom: 0.72 },
  time: 0,
  raceTime: 0,
  countdown: 0,
  lastCountShown: 4,
  banner: null,
  bannerTimer: 0,
  totalLaps: TOTAL_LAPS,
  shake: 0,
  wrongWayTimer: 0,
};

function resetItemBoxes() {
  state.itemBoxes = [];
  for (const row of ITEM_ROWS) {
    for (const offset of row.offsets) {
      const p = pointAt(row.s, offset);
      state.itemBoxes.push({
        x: p.x, y: p.y, active: true, respawn: 0,
        phase: (row.s + offset) % 6.28,
      });
    }
  }
}

function resetRace() {
  state.racers = makeRacers();
  state.bombs = [];
  state.slicks = [];
  state.particles = [];
  state.raceTime = 0;
  state.banner = null;
  state.bannerTimer = 0;
  for (const coin of COINS) coin.taken = false;
  resetItemBoxes();
  rankRacers(state.racers);
  const player = state.racers[0];
  state.cam.x = player.x;
  state.cam.y = player.y;
  state.cam.zoom = 0.72;
}

function showBanner(text, sub = '', seconds = 1.6) {
  state.banner = { text, sub, scale: 1 };
  state.bannerTimer = seconds;
}

// --- Input ------------------------------------------------------------------

const keys = new Set();
const touch = { gas: false, brake: false, left: false, right: false, drift: false, item: false };
let itemPressed = false;

addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  if (e.repeat) return;
  keys.add(key);
  if (key === ' ' || key === 'e') itemPressed = true;
  if (key === 'm') setMuted(!isMuted());
  if (key === 'p' || key === 'escape') togglePause();
  if (key === 'r' && (state.mode === 'racing' || state.mode === 'paused' || state.mode === 'finished')) {
    startRace();
  }
  if (key === 'enter' && state.mode === 'menu') startRace();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

for (const btn of document.querySelectorAll('#touch button')) {
  const name = btn.dataset.key;
  const on = (e) => {
    e.preventDefault();
    touch[name] = true;
    if (name === 'item') itemPressed = true;
    initAudio();
  };
  const off = (e) => { e.preventDefault(); touch[name] = false; };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
}

function playerInput() {
  const left = keys.has('a') || keys.has('arrowleft') || touch.left;
  const right = keys.has('d') || keys.has('arrowright') || touch.right;
  return {
    gas: keys.has('w') || keys.has('arrowup') || touch.gas,
    brake: keys.has('s') || keys.has('arrowdown') || touch.brake,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift: keys.has('shift') || touch.drift,
  };
}

// --- Particles ---------------------------------------------------------------

const rand = rng(424242);
function spawn(x, y, count, options) {
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const sp = (options.speed || 90) * (0.35 + rand() * 0.85);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * sp + (options.vx || 0),
      vy: Math.sin(a) * sp + (options.vy || 0),
      life: 0, maxLife: (options.life || 0.7) * (0.6 + rand() * 0.8),
      size: (options.size || 6) * (0.6 + rand() * 0.9),
      color: options.colors[Math.floor(rand() * options.colors.length)],
      shape: options.shape || 'circle',
      rot: rand() * 6.28,
      vr: (rand() - 0.5) * 9,
      gravity: options.gravity || 0,
      drag: options.drag ?? 1.6,
    });
  }
  if (state.particles.length > 900) {
    state.particles.splice(0, state.particles.length - 900);
  }
}

function stepParticles(dt) {
  for (const p of state.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    const keep = Math.exp(-p.drag * dt);
    p.vx *= keep;
    p.vy *= keep;
    p.rot += p.vr * dt;
  }
  state.particles = state.particles.filter((p) => p.life < p.maxLife);
}

// --- Race flow ----------------------------------------------------------------

function startRace() {
  initAudio();
  resetRace();
  menuEl.classList.add('hidden');
  pauseEl.classList.add('hidden');
  resultsEl.classList.add('hidden');
  state.mode = 'countdown';
  state.countdown = 3.6;
  state.lastCountShown = 4;
}

function togglePause() {
  if (state.mode === 'racing' || state.mode === 'countdown') {
    state.modeBeforePause = state.mode;
    state.mode = 'paused';
    pauseEl.classList.remove('hidden');
    engine(0, false, false);
  } else if (state.mode === 'paused') {
    state.mode = state.modeBeforePause || 'racing';
    pauseEl.classList.add('hidden');
  }
}

function finishRace() {
  state.mode = 'finished';
  const sorted = rankRacers(state.racers);
  const player = state.racers[0];
  resultTitleEl.textContent = player.position === 1
    ? '🏆 You win the Bay!'
    : `You finished ${ordinal(player.position)}`;
  standingsEl.innerHTML = sorted.map((r) => `
    <li class="${r.isPlayer ? 'you' : ''}">
      <span class="place">${r.position}</span>
      <span class="dot" style="background:${r.def.color}"></span>
      <span>${r.def.name}</span>
      <span class="time">${r.finishTime != null ? formatTime(r.finishTime) : 'DNF'}</span>
    </li>`).join('');
  resultsEl.classList.remove('hidden');
  sfx.finish(player.position === 1);
  spawn(player.x, player.y - 30, 130, {
    colors: ['#e4572e', '#ffd166', '#2a9d8f', '#ef476f', '#4cc9f0'],
    speed: 260, life: 1.9, size: 11, shape: 'rect', gravity: 300, drag: 0.7,
  });
}

for (const btn of document.querySelectorAll('.difficulty button')) {
  btn.addEventListener('click', () => {
    state.difficulty = Number(btn.dataset.diff);
    for (const b of document.querySelectorAll('.difficulty button')) {
      b.classList.toggle('selected', b === btn);
    }
    initAudio();
  });
}
document.getElementById('play').addEventListener('click', startRace);
document.getElementById('resume').addEventListener('click', togglePause);
document.getElementById('restart-from-pause').addEventListener('click', startRace);
document.getElementById('race-again').addEventListener('click', startRace);
document.getElementById('back-to-menu').addEventListener('click', () => {
  resultsEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
  resetRace();
  state.mode = 'menu';
});

// --- Per-frame race logic ------------------------------------------------------

function grantItem(r) {
  if (r.item || r.itemRollTimer > 0 || r.finished) return false;
  r.itemRollTimer = 0.85;
  if (r.isPlayer) sfx.itemBox();
  return true;
}

function fireItem(r) {
  const event = useItem(r, state);
  if (!event) return;
  if (r.isPlayer) {
    if (event === 'boost') sfx.boost();
    else if (event === 'shield') sfx.shield();
    else if (event === 'bomb') sfx.bombDrop();
    else sfx.bombDrop();
  }
  if (event === 'boost') {
    spawn(r.x, r.y, 22, { colors: ['#ffd166', '#f4842c', '#fff3d6'], speed: 130, life: 0.5, size: 7 });
  } else if (event === 'shield') {
    spawn(r.x, r.y, 18, { colors: ['#caf0f8', '#4cc9f0'], speed: 90, life: 0.6, size: 5 });
  }
}

function hitRacer(r, x, y) {
  const result = applyHit(r);
  if (result === 'blocked') {
    if (r.isPlayer) sfx.shieldBlock();
    spawn(x, y, 20, { colors: ['#caf0f8', '#ffffff'], speed: 170, life: 0.5, size: 5 });
  } else if (result === 'spun') {
    if (r.isPlayer) { sfx.spinOut(); state.shake = 9; }
    spawn(r.x, r.y, 26, { colors: ['#ffd166', '#f4842c', '#ffffff'], speed: 190, life: 0.65, size: 6 });
  }
  return result;
}

function stepRace(dt) {
  state.raceTime += dt;
  const player = state.racers[0];

  for (const r of state.racers) {
    // Item roulette resolves into the rolled item.
    if (r.itemRollTimer > 0) {
      r.itemRollTimer -= dt;
      if (r.itemRollTimer <= 0) {
        r.item = rollItem(r.position);
        if (r.isPlayer) sfx.itemReady();
      }
    }

    let input;
    if (r.finished) {
      input = aiInput(r, state.racers, 0, state.time, dt);
      input.gas = speedOf(r) < 190;
    } else if (r.isPlayer) {
      input = playerInput();
      if (itemPressed) { fireItem(r); }
    } else {
      input = aiInput(r, state.racers, state.difficulty, state.time, dt);
      // AI spends items after a believable pause, sooner when threatened.
      if (r.item) {
        r.aiItemTimer -= dt;
        if (r.aiItemTimer <= 0) {
          fireItem(r);
          r.aiItemTimer = 2.5 + rand() * 4;
        }
      } else {
        r.aiItemTimer = Math.max(r.aiItemTimer, 1.2 + rand() * 2.4);
      }
    }
    const wasDrifting = r.drifting;
    const chargeBefore = r.driftCharge;
    stepKart(r, input, dt, state.difficulty);
    if (r.isPlayer && wasDrifting && !r.drifting && chargeBefore > 0.55) {
      sfx.driftBoost(chargeBefore > 1.15 ? 2 : 1);
    }
    if (r.drifting && speedOf(r) > 200) {
      spawn(r.x - Math.cos(r.angle) * 24, r.y - Math.sin(r.angle) * 24, 2, {
        colors: r.driftCharge > 1.15 ? ['#ffd166', '#fff3d6']
          : r.driftCharge > 0.55 ? ['#4cc9f0', '#caf0f8'] : ['#e8ecef', '#cfd8dc'],
        speed: 55, life: 0.55, size: 7, drag: 2.4,
      });
    }
    if (r.offRoad && speedOf(r) > 170) {
      spawn(r.x, r.y + 14, 2, {
        colors: ['#f2d492', '#e6c87a', '#ffffff'], speed: 80, life: 0.5, size: 6,
      });
    }
    if (r.boostTimer > 0 && speedOf(r) > 120) {
      spawn(r.x - Math.cos(r.angle) * 34, r.y - Math.sin(r.angle) * 34, 2, {
        colors: ['#ff8a3d', '#ffd166'], speed: 40, life: 0.32, size: 8,
      });
    }

    // Lap bookkeeping from total progress.
    const lapNow = Math.floor(Math.max(0, r.progress) / TRACK_LENGTH) + 1;
    if (lapNow > r.lap && !r.finished) {
      const lapTime = state.raceTime - r.lapStart;
      if (r.lap >= 1 && lapTime > 5) {
        r.bestLap = r.bestLap == null ? lapTime : Math.min(r.bestLap, lapTime);
      }
      r.lapStart = state.raceTime;
      r.lap = lapNow;
      if (r.isPlayer) {
        if (r.lap === TOTAL_LAPS) { showBanner('FINAL LAP!', '', 1.7); sfx.finalLap(); }
        else if (r.lap < TOTAL_LAPS) { showBanner(`LAP ${r.lap}`, formatTime(lapTime), 1.3); sfx.lap(); }
      }
    }
    if (!r.finished && r.progress >= TOTAL_LAPS * TRACK_LENGTH) {
      r.finished = true;
      r.finishTime = state.raceTime;
      if (r.isPlayer) {
        showBanner('FINISH!', '', 2.2);
        setTimeout(() => { if (state.mode === 'racing') finishRace(); }, 1600);
      }
    }
  }
  itemPressed = false;

  collideKarts(state.racers, () => sfx.bump());
  rankRacers(state.racers);

  // Pickups.
  for (const box of state.itemBoxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const r of state.racers) {
      if (Math.hypot(r.x - box.x, r.y - box.y) < 42 && grantItem(r)) {
        box.active = false;
        box.respawn = 6;
        spawn(box.x, box.y, 16, { colors: ['#ffd166', '#ffb703', '#ffffff'], speed: 140, life: 0.5, size: 6 });
        break;
      }
    }
  }
  for (const coin of COINS) {
    if (coin.taken) continue;
    for (const r of state.racers) {
      if (Math.hypot(r.x - coin.x, r.y - coin.y) < 36) {
        coin.taken = true;
        r.coins = Math.min(15, r.coins + 1);
        if (r.isPlayer) sfx.coin();
        spawn(coin.x, coin.y, 8, { colors: ['#f6bd2f', '#ffe08a'], speed: 90, life: 0.45, size: 5 });
        break;
      }
    }
  }

  // Bombs and slicks.
  for (const bomb of state.bombs) {
    bomb.armTimer -= dt;
    bomb.fuse -= dt;
    bomb.pulse += dt;
    if (bomb.armTimer > 0) continue;
    for (const r of state.racers) {
      if (Math.hypot(r.x - bomb.x, r.y - bomb.y) < 52) {
        bomb.fuse = 0;
        break;
      }
    }
    if (bomb.fuse <= 0) {
      bomb.dead = true;
      spawn(bomb.x, bomb.y, 46, {
        colors: ['#e4572e', '#f4842c', '#ffd166', '#5a5a5a'],
        speed: 300, life: 0.8, size: 10,
      });
      const nearPlayer = Math.hypot(player.x - bomb.x, player.y - bomb.y) < 520;
      if (nearPlayer) { sfx.explosion(); state.shake = Math.max(state.shake, 6); }
      for (const r of state.racers) {
        if (Math.hypot(r.x - bomb.x, r.y - bomb.y) < 96) hitRacer(r, bomb.x, bomb.y);
      }
    }
  }
  state.bombs = state.bombs.filter((b) => !b.dead);
  for (const slick of state.slicks) {
    slick.armTimer -= dt;
    slick.life -= dt;
    if (slick.armTimer > 0) continue;
    for (const r of state.racers) {
      if (r.id === slick.owner && slick.life > 20.5) continue;
      if (Math.hypot(r.x - slick.x, r.y - slick.y) < 40) {
        if (hitRacer(r, slick.x, slick.y)) slick.life = 0;
      }
    }
  }
  state.slicks = state.slicks.filter((s) => s.life > 0);

  // Wrong-way nudge.
  const playerSample = pointAt(player.progress, 0);
  const headingDot = Math.cos(player.angle) * playerSample.tx +
    Math.sin(player.angle) * playerSample.ty;
  if (headingDot < -0.45 && speedOf(player) > 130 && !player.finished) {
    state.wrongWayTimer += dt;
    if (state.wrongWayTimer > 0.7 && !state.banner) {
      showBanner('WRONG WAY!', 'turn around', 0.9);
    }
  } else {
    state.wrongWayTimer = 0;
  }

  engine(Math.min(1, speedOf(player) / 560), true, player.drifting);
}

// --- Camera ---------------------------------------------------------------------

function stepCamera(dt) {
  const player = state.racers[0];
  let tx, ty, zoom;
  if (state.mode === 'menu') {
    // Slow orbit of the start straight behind the title panel.
    const p = pointAt(Math.sin(state.time * 0.07) * 500 - 60, 0);
    tx = p.x; ty = p.y; zoom = 0.62;
  } else if (state.mode === 'countdown') {
    const back = pointAt(player.progress - 210, 0);
    tx = (player.x + back.x) / 2;
    ty = (player.y + back.y) / 2;
    zoom = 0.78;
  } else {
    tx = player.x + player.vx * 0.34;
    ty = player.y + player.vy * 0.34;
    zoom = 0.86 - Math.min(0.13, speedOf(player) / 5200);
  }
  const k = Math.min(1, dt * 3.4);
  state.cam.x += (tx - state.cam.x) * k;
  state.cam.y += (ty - state.cam.y) * k;
  state.cam.zoom += (zoom - state.cam.zoom) * Math.min(1, dt * 2);
  if (state.shake > 0) {
    state.cam.x += (rand() - 0.5) * state.shake;
    state.cam.y += (rand() - 0.5) * state.shake;
    state.shake = Math.max(0, state.shake - dt * 26);
  }
}

// --- Screenshot poses -------------------------------------------------------------
// ?shot=grid|action|items|finish stages a deterministic moment of the real
// game (same code paths, fixed positions) so screenshots are honest renders.

function stageShot(kind) {
  resetRace();
  menuEl.classList.add('hidden');
  state.mode = 'racing';
  const place = (r, s, lateral, speed) => {
    const p = pointAt(s, lateral);
    r.x = p.x; r.y = p.y; r.angle = p.angle;
    r.vx = Math.cos(p.angle) * speed;
    r.vy = Math.sin(p.angle) * speed;
    r.progress = s;
    r.lap = Math.floor(Math.max(0, s) / TRACK_LENGTH) + 1;
  };
  const L = TRACK_LENGTH;
  if (kind === 'grid') {
    state.mode = 'countdown';
    state.countdown = 3.6;
    showBanner('3', 'Pepper Bay Kart GP', 99);
    const p = pointAt(-150, 0);
    state.cam.x = p.x; state.cam.y = p.y; state.cam.zoom = 0.8;
  } else if (kind === 'action') {
    const base = 0.315 * L;
    place(state.racers[1], base + 150, -30, 430);
    place(state.racers[0], base + 40, 26, 470);
    place(state.racers[2], base - 30, -44, 415);
    place(state.racers[3], base - 120, 40, 400);
    place(state.racers[4], base - 210, -16, 385);
    place(state.racers[5], base - 300, 30, 370);
    state.racers[0].boostTimer = 1.2;
    state.racers[0].drifting = true;
    state.racers[0].driftDir = 1;
    state.racers[0].driftCharge = 0.9;
    state.racers[0].coins = 6;
    state.racers[0].item = 'chili';
    state.raceTime = 74.3;
    state.racers.forEach((r) => { r.lap = 2; });
    const cam = pointAt(base + 60, 0);
    state.cam.x = cam.x; state.cam.y = cam.y; state.cam.zoom = 0.84;
  } else if (kind === 'items') {
    const base = 0.735 * L;
    place(state.racers[0], base, 10, 430);
    place(state.racers[2], base + 190, -26, 410);
    place(state.racers[1], base - 150, -40, 420);
    place(state.racers[3], base - 260, 36, 395);
    place(state.racers[4], base + 330, 30, 380);
    place(state.racers[5], base - 380, -8, 365);
    state.racers[0].shieldTimer = 7;
    state.racers[0].item = 'pepper';
    state.racers[0].coins = 9;
    const bombAt = pointAt(base - 120, 12);
    state.bombs.push({ x: bombAt.x, y: bombAt.y, owner: 0, armTimer: 0, fuse: 12, pulse: 1 });
    const slickAt = pointAt(base + 110, -8);
    state.slicks.push({ x: slickAt.x, y: slickAt.y, owner: 2, armTimer: 0, life: 20 });
    state.raceTime = 121.6;
    state.racers.forEach((r) => { r.lap = 3; });
    showBanner('FINAL LAP!', '', 99);
    const cam = pointAt(base + 40, 0);
    state.cam.x = cam.x; state.cam.y = cam.y; state.cam.zoom = 0.84;
  } else if (kind === 'finish') {
    const base = TOTAL_LAPS * L - 60;
    place(state.racers[0], base, -8, 480);
    place(state.racers[1], base - 170, 34, 440);
    place(state.racers[2], base - 300, -38, 425);
    place(state.racers[3], base - 430, 18, 405);
    place(state.racers[4], base - 560, -20, 390);
    place(state.racers[5], base - 700, 42, 372);
    state.racers[0].boostTimer = 1.4;
    state.racers[0].coins = 11;
    state.raceTime = 168.4;
    state.racers.forEach((r) => { r.lap = 3; });
    showBanner('FINISH!', '1st place', 99);
    spawn(state.racers[0].x, state.racers[0].y - 40, 90, {
      colors: ['#e4572e', '#ffd166', '#2a9d8f', '#ef476f', '#4cc9f0'],
      speed: 240, life: 2.2, size: 11, shape: 'rect', gravity: 260, drag: 0.7,
    });
    // Advance confetti a little so it fills the frame.
    for (let i = 0; i < 26; i++) stepParticles(1 / 60);
    const cam = pointAt(-30, 0);
    state.cam.x = cam.x; state.cam.y = cam.y; state.cam.zoom = 0.82;
  }
  rankRacers(state.racers);
  state.time = 12.5;
}

// --- Main loop ----------------------------------------------------------------------

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (shotMode) dt = 0; // staged poses hold still for the camera
  state.time += dt;

  if (state.bannerTimer > 0 && !shotMode) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0) state.banner = null;
  }

  if (state.mode === 'countdown' && !shotMode) {
    state.countdown -= dt;
    const shown = Math.ceil(state.countdown - 0.6);
    if (shown >= 1 && shown <= 3 && shown !== state.lastCountShown) {
      state.lastCountShown = shown;
      showBanner(String(shown), shown === 3 ? 'Pepper Bay Kart GP' : '', 0.85);
      sfx.countBeep(false);
    }
    if (state.countdown <= 0.6) {
      state.mode = 'racing';
      showBanner('GO!', '', 0.9);
      sfx.countBeep(true);
      for (const r of state.racers) r.lapStart = 0;
    }
    // Racers may rev but not move; camera settles on the grid.
    engine(playerInput().gas ? 0.55 : 0.12, true, false);
  } else if (state.mode === 'racing' && !shotMode) {
    // Two physics substeps keep kart contact stable at low frame rates.
    stepRace(dt / 2);
    stepRace(dt / 2);
  }

  if (!shotMode) {
    stepParticles(dt);
    stepCamera(dt);
  }

  drawWorld(ctx, state);
  if (state.mode !== 'menu') drawHud(ctx, state);
}

resetRace();
if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);
