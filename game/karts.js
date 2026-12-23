// The six racers and how a kart moves. Player and AI share one physics
// step: the AI simply produces the same steering/throttle inputs a human
// would, aimed at a point up the racing line.

import { ROAD_HALF, SAMPLES, TRACK_LENGTH, gridSlot, lateralOf, nearestIndex, pointAt } from './track.js';
import { applyHit } from './items.js';

export const RACER_DEFS = [
  { name: 'You',        color: '#e4572e', accent: '#ffd166', helmet: '#fff3d6', skill: 1.00 },
  { name: 'Marina',     color: '#118ab2', accent: '#caf0f8', helmet: '#e0fbfc', skill: 0.985 },
  { name: 'Captain Fig',color: '#6a4c93', accent: '#f2c6de', helmet: '#ffe5ec', skill: 0.972 },
  { name: 'Pepita',     color: '#2a9d8f', accent: '#e9f5db', helmet: '#fefae0', skill: 0.958 },
  { name: 'Old Salty',  color: '#bc6c25', accent: '#fefae0', helmet: '#faedcd', skill: 0.945 },
  { name: 'Noodle',     color: '#ef476f', accent: '#ffe5ec', helmet: '#fff0f3', skill: 0.932 },
];

const BASE_TOP_SPEED = 430;      // world units per second on asphalt
const ACCEL = 300;
const BRAKE = 460;
const REVERSE_TOP = 130;
const TURN_RATE = 2.55;          // radians per second at full lock

export function makeRacers() {
  return RACER_DEFS.map((def, i) => {
    const slot = gridSlot(i);
    return {
      id: i,
      def,
      isPlayer: i === 0,
      x: slot.x, y: slot.y,
      vx: 0, vy: 0,
      angle: slot.angle,
      steerVis: 0,
      sampleIndex: nearestIndex(slot.x, slot.y, 0, SAMPLES.length).index,
      progress: -70 - Math.floor(i / 2) * 86,
      lap: 1,
      position: i + 1,
      coins: 0,
      item: null,
      itemRollTimer: 0,
      boostTimer: 0,
      shieldTimer: 0,
      spinTimer: 0,
      spinDir: 1,
      graceTimer: 0,
      drifting: false,
      driftDir: 0,
      driftCharge: 0,
      offRoad: false,
      finished: false,
      finishTime: null,
      bestLap: null,
      lapStart: 0,
      aiOffset: (i - 2.5) * 22,
      aiWobble: i * 1.7,
      aiItemTimer: 0,
      skid: [],
    };
  });
}

export function speedOf(r) {
  return Math.hypot(r.vx, r.vy);
}

function topSpeed(r, difficulty) {
  let top = BASE_TOP_SPEED + Math.min(10, r.coins) * 3.2;
  if (!r.isPlayer) top *= r.def.skill * [0.90, 0.985, 1.045][difficulty];
  if (r.boostTimer > 0) top *= 1.42;
  if (r.offRoad) top *= 0.52;
  return top;
}

// input: { gas, brake, steer (-1..1), drift }
export function stepKart(r, input, dt, difficulty) {
  const fx = Math.cos(r.angle), fy = Math.sin(r.angle);
  const forwardSpeed = r.vx * fx + r.vy * fy;
  const top = topSpeed(r, difficulty);

  r.boostTimer = Math.max(0, r.boostTimer - dt);
  r.shieldTimer = Math.max(0, r.shieldTimer - dt);
  r.graceTimer = Math.max(0, r.graceTimer - dt);

  if (r.spinTimer > 0) {
    r.spinTimer -= dt;
    r.angle += r.spinDir * 9.5 * dt * Math.min(1, r.spinTimer);
    r.vx *= Math.pow(0.12, dt);
    r.vy *= Math.pow(0.12, dt);
    r.drifting = false;
    r.driftCharge = 0;
  } else {
    // Steering bites harder as speed builds, then eases off at the top end.
    const speed01 = Math.min(1, Math.abs(forwardSpeed) / BASE_TOP_SPEED);
    const authority = TURN_RATE * (0.35 + 0.85 * speed01) *
      (forwardSpeed < -4 ? -1 : 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 &&
      forwardSpeed > BASE_TOP_SPEED * 0.42;
    if (wantDrift && !r.drifting) {
      r.drifting = true;
      r.driftDir = Math.sign(input.steer);
      r.driftCharge = 0;
    }
    if (r.drifting) {
      if (!input.drift || forwardSpeed < BASE_TOP_SPEED * 0.3) {
        // Releasing a charged drift pays out in boost.
        if (r.driftCharge > 1.15) r.boostTimer = Math.max(r.boostTimer, 1.25);
        else if (r.driftCharge > 0.55) r.boostTimer = Math.max(r.boostTimer, 0.7);
        r.drifting = false;
        r.driftCharge = 0;
      } else {
        r.driftCharge += dt * (0.75 + Math.abs(input.steer) * 0.5);
        r.angle += (r.driftDir * 1.55 + input.steer * 0.75) * dt *
          (0.55 + speed01 * 0.6);
      }
    }
    if (!r.drifting) r.angle += input.steer * authority * dt;
    r.steerVis += ((r.drifting ? r.driftDir : input.steer) - r.steerVis) *
      Math.min(1, dt * 10);

    // Throttle along the nose; boost shoves even without the pedal.
    let thrust = 0;
    if (input.gas) thrust += ACCEL;
    if (r.boostTimer > 0) thrust += ACCEL * 1.15;
    if (input.brake) {
      thrust -= forwardSpeed > 12 ? BRAKE : ACCEL * 0.55;
    }
    r.vx += Math.cos(r.angle) * thrust * dt;
    r.vy += Math.sin(r.angle) * thrust * dt;
  }

  // Grip: kill sideways velocity, less of it while drifting, which is what
  // makes the kart slide wide and then snap straight on release.
  const nfx = Math.cos(r.angle), nfy = Math.sin(r.angle);
  const fwd = r.vx * nfx + r.vy * nfy;
  const lat = -r.vx * nfy + r.vy * nfx;
  const grip = r.drifting ? 2.1 : 9.5;
  const latKept = lat * Math.exp(-grip * dt);
  let fwdKept = fwd;
  if (fwdKept > top) fwdKept = Math.max(top, fwdKept - 340 * dt);
  if (fwdKept < -REVERSE_TOP) fwdKept = -REVERSE_TOP;
  const drag = r.offRoad ? 0.55 : 0.16;
  fwdKept *= Math.exp(-drag * dt * (input.gas || r.boostTimer > 0 ? 0.25 : 1));
  r.vx = nfx * fwdKept - nfy * latKept;
  r.vy = nfy * fwdKept + nfx * latKept;

  r.x += r.vx * dt;
  r.y += r.vy * dt;

  // Where are we on the loop? Progress only ever moves by the shortest
  // wrap-around step, so crossing the line is just another sample.
  const near = nearestIndex(r.x, r.y, r.sampleIndex, 70);
  const prevS = SAMPLES[r.sampleIndex].s;
  const nowS = SAMPLES[near.index].s;
  let delta = nowS - prevS;
  if (delta > TRACK_LENGTH / 2) delta -= TRACK_LENGTH;
  if (delta < -TRACK_LENGTH / 2) delta += TRACK_LENGTH;
  r.progress += delta;
  r.sampleIndex = near.index;
  r.offRoad = near.dist > ROAD_HALF + 6;
  r.lateral = lateralOf(r.x, r.y, near.index);

  // Skid marks while the rear steps out.
  if ((r.drifting || Math.abs(lat) > 150) && speedOf(r) > 160) {
    r.skid.push({ x: r.x, y: r.y, angle: r.angle, life: 4.5 });
    if (r.skid.length > 140) r.skid.shift();
  }
  for (const mark of r.skid) mark.life -= dt;
  r.skid = r.skid.filter((m) => m.life > 0);
}

// Rubber-banding keeps the pack honest: far behind the player the AI finds
// a little pace, far ahead it cruises. `gap` is progress minus the player's.
export function aiInput(r, racers, difficulty, time, dt) {
  const player = racers[0];
  const gap = r.progress - player.progress;
  const lookAhead = 150 + speedOf(r) * 0.55;
  r.aiWobble += dt * 0.35;
  const offset = Math.max(-58, Math.min(58,
    r.aiOffset + Math.sin(r.aiWobble) * 34));
  const target = pointAt(r.progress + lookAhead, offset);
  const want = Math.atan2(target.y - r.y, target.x - r.x);
  let diff = want - r.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  // Corner speed from how sharply the centerline bends up ahead.
  const ahead = pointAt(r.progress + 260, 0);
  const here = pointAt(r.progress + 40, 0);
  let bend = ahead.angle - here.angle;
  while (bend > Math.PI) bend -= Math.PI * 2;
  while (bend < -Math.PI) bend += Math.PI * 2;
  const cornerCap = BASE_TOP_SPEED * r.def.skill *
    [0.90, 0.985, 1.045][difficulty] *
    (1 - Math.min(0.42, Math.abs(bend) * 0.85));
  const band = Math.max(-0.045, Math.min(0.075, -gap / 26000));
  const targetSpeed = cornerCap * (1 + band) * (r.boostTimer > 0 ? 1.4 : 1);

  const speed = speedOf(r);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  return {
    gas: speed < targetSpeed,
    brake: speed > targetSpeed * 1.16 && Math.abs(diff) > 0.35,
    steer,
    drift: Math.abs(bend) > 0.62 && speed > BASE_TOP_SPEED * 0.55 &&
      Math.sign(steer) === Math.sign(bend),
    time,
  };
}

// Kart-on-kart: soft circles, momentum shared, nobody gets launched.
export function collideKarts(racers, onBump) {
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i], b = racers[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 46;
      if (d === 0 || d >= min) continue;
      const push = (min - d) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        const impulse = -rel * 0.62;
        a.vx -= ux * impulse; a.vy -= uy * impulse;
        b.vx += ux * impulse; b.vy += uy * impulse;
        if (onBump && (a.isPlayer || b.isPlayer) && -rel > 90) onBump();
      }
    }
  }
}

// Rank by total progress; finished racers keep their finishing order.
export function rankRacers(racers) {
  const sorted = [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((r, i) => { r.position = i + 1; });
  return sorted;
}

export { applyHit };
