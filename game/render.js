// All drawing. The world is painted back to front: bay water, sand island,
// asphalt ribbon with kerbs, scenery, pickups, then karts with shadows.
// The HUD is drawn on the same canvas so screenshots show the real game.

import { BOOST_PADS, COINS, ITEM_ROWS, ROAD_HALF, SAMPLES, TRACK_LENGTH, pointAt } from './track.js';
import { ITEMS } from './items.js';
import { speedOf } from './karts.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

function ribbon(ctx, halfWidth, fill) {
  ctx.beginPath();
  for (let i = 0; i < SAMPLES.length; i++) {
    const s = SAMPLES[i];
    const x = s.x + s.nx * halfWidth, y = s.y + s.ny * halfWidth;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  for (let i = SAMPLES.length - 1; i >= 0; i--) {
    const s = SAMPLES[i];
    const x = s.x - s.nx * halfWidth, y = s.y - s.ny * halfWidth;
    if (i === SAMPLES.length - 1) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill('evenodd');
}

function strokeCenterline(ctx, width, style, dash = null) {
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES.length; i++) {
    const s = SAMPLES[i % SAMPLES.length];
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.setLineDash(dash || []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWater(ctx, cam, time) {
  const grad = ctx.createLinearGradient(0, cam.y - 700, 0, cam.y + 700);
  grad.addColorStop(0, '#2fb3c8');
  grad.addColorStop(0.55, '#1d93b4');
  grad.addColorStop(1, '#14708f');
  ctx.fillStyle = grad;
  ctx.fillRect(cam.x - 1100, cam.y - 800, 2200, 1600);
  // Drifting wavelets on a coarse grid, offset by time.
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const step = 150;
  const x0 = Math.floor((cam.x - 1000) / step) * step;
  const y0 = Math.floor((cam.y - 750) / step) * step;
  for (let gx = x0; gx < cam.x + 1000; gx += step) {
    for (let gy = y0; gy < cam.y + 750; gy += step) {
      const wob = Math.sin(time * 0.9 + gx * 0.01 + gy * 0.013) * 14;
      ctx.beginPath();
      ctx.arc(gx + wob, gy + ((gx * 7 + gy * 3) % 40), 26, Math.PI * 1.12, Math.PI * 1.62);
      ctx.stroke();
    }
  }
}

function drawTrack(ctx, time) {
  // Foam edge, sand island, grassy verge, asphalt.
  ribbon(ctx, ROAD_HALF + 150, 'rgba(255,255,255,0.35)');
  ribbon(ctx, ROAD_HALF + 128, '#f2d492');
  ribbon(ctx, ROAD_HALF + 96, '#f7e3ac');
  ribbon(ctx, ROAD_HALF + 34, '#57a773');
  ribbon(ctx, ROAD_HALF + 16, '#40916c');
  ribbon(ctx, ROAD_HALF, '#3d4451');
  ribbon(ctx, ROAD_HALF - 10, '#454e5c');

  // Kerbs: alternating red and white dashes hugging both edges.
  for (const side of [-1, 1]) {
    for (let i = 0; i < SAMPLES.length; i += 8) {
      const a = SAMPLES[i], b = SAMPLES[(i + 8) % SAMPLES.length];
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * side * (ROAD_HALF + 3), a.y + a.ny * side * (ROAD_HALF + 3));
      ctx.lineTo(b.x + b.nx * side * (ROAD_HALF + 3), b.y + b.ny * side * (ROAD_HALF + 3));
      ctx.lineTo(b.x + b.nx * side * (ROAD_HALF + 17), b.y + b.ny * side * (ROAD_HALF + 17));
      ctx.lineTo(a.x + a.nx * side * (ROAD_HALF + 17), a.y + a.ny * side * (ROAD_HALF + 17));
      ctx.closePath();
      ctx.fillStyle = (i / 8) % 2 === 0 ? '#d64541' : '#f8f4ec';
      ctx.fill();
    }
  }

  strokeCenterline(ctx, 5, 'rgba(255,241,205,0.75)', [34, 30]);

  // Boost pads: chevrons that pulse toward the racing direction.
  for (const pad of BOOST_PADS) {
    const p = pointAt(pad.s, pad.lateral);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const pulse = 0.72 + Math.sin(time * 6 + pad.s) * 0.28;
    ctx.fillStyle = `rgba(255,138,61,${0.35 + pulse * 0.4})`;
    roundRect(ctx, -52, -58, 104, 116, 14);
    ctx.fill();
    ctx.fillStyle = `rgba(255,209,102,${pulse})`;
    for (let i = 0; i < 3; i++) {
      const x = -34 + i * 30;
      ctx.beginPath();
      ctx.moveTo(x, -40);
      ctx.lineTo(x + 22, 0);
      ctx.lineTo(x, 40);
      ctx.lineTo(x + 12, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawStartLine(ctx);
}

function drawStartLine(ctx) {
  const p = pointAt(0, 0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const rows = 3, cols = 12, cell = (ROAD_HALF * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8f4ec' : '#22252b';
      ctx.fillRect(-cell * 0.9 + r * cell * 0.62, -ROAD_HALF + c * cell, cell * 0.62, cell);
    }
  }
  // Gantry posts and banner.
  ctx.fillStyle = '#264653';
  ctx.fillRect(-14, -ROAD_HALF - 64, 20, 44);
  ctx.fillRect(-14, ROAD_HALF + 20, 20, 44);
  const grad = ctx.createLinearGradient(0, -ROAD_HALF - 30, 0, ROAD_HALF + 30);
  grad.addColorStop(0, '#e4572e');
  grad.addColorStop(0.5, '#f4842c');
  grad.addColorStop(1, '#e4572e');
  ctx.fillStyle = grad;
  roundRect(ctx, -16, -ROAD_HALF - 34, 30, (ROAD_HALF + 34) * 2, 10);
  ctx.fill();
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#fff7e8';
  ctx.font = '900 27px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PEPPER BAY KART GP', 0, 1);
  ctx.restore();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const UMBRELLA_COLORS = ['#e4572e', '#118ab2', '#ef476f', '#2a9d8f', '#f4a261'];
const STALL_COLORS = ['#d64541', '#f4842c', '#2a9d8f', '#6a4c93'];

function drawSceneryItem(ctx, item, time) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.rotate(item.rot);
  ctx.scale(item.scale, item.scale);
  // Soft shadow first, offset from the sun.
  ctx.fillStyle = 'rgba(20,50,60,0.20)';
  ctx.beginPath();
  ctx.ellipse(10, 14, 30, 12, 0.4, 0, Math.PI * 2);
  ctx.fill();
  switch (item.kind) {
    case 'palm': {
      ctx.strokeStyle = '#8a5a33';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(8, -14, 20, -20);
      ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + Math.sin(time + item.x) * 0.05;
        ctx.strokeStyle = i % 2 ? '#2d8a4e' : '#37a95c';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(20, -20);
        ctx.quadraticCurveTo(
          20 + Math.cos(a) * 30, -20 + Math.sin(a) * 30 - 8,
          20 + Math.cos(a) * 52, -20 + Math.sin(a) * 52 + 10);
        ctx.stroke();
      }
      ctx.fillStyle = '#6f4e2e';
      ctx.beginPath(); ctx.arc(16, -16, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(26, -14, 5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'umbrella': {
      const color = UMBRELLA_COLORS[Math.floor(item.hue * UMBRELLA_COLORS.length)];
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? '#fff7e8' : color;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 40, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#264653';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'stall': {
      const color = STALL_COLORS[Math.floor(item.hue * STALL_COLORS.length)];
      ctx.fillStyle = '#a9713f';
      roundRect(ctx, -34, -22, 68, 44, 5); ctx.fill();
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#fff7e8' : color;
        ctx.fillRect(-38 + i * 15.2, -30, 15.2, 26);
      }
      // Pepper crates out front.
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = ['#d64541', '#f4842c', '#2a9d8f'][i];
        ctx.beginPath(); ctx.arc(-20 + i * 20, 16, 8, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'rock': {
      ctx.fillStyle = '#8d99ae';
      ctx.beginPath();
      ctx.moveTo(-30, 14); ctx.lineTo(-14, -18); ctx.lineTo(10, -26);
      ctx.lineTo(32, -4); ctx.lineTo(26, 16);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(-14, -18); ctx.lineTo(10, -26); ctx.lineTo(14, -6); ctx.lineTo(-4, -2);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'flowers': {
      const colors = ['#ef476f', '#ffd166', '#f4842c', '#ffffff'];
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4, r = 8 + (i % 5) * 7;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r * 0.8, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'crate': {
      ctx.fillStyle = '#b07d45';
      roundRect(ctx, -24, -24, 48, 48, 4); ctx.fill();
      ctx.strokeStyle = '#7c5527';
      ctx.lineWidth = 4;
      ctx.strokeRect(-24, -24, 48, 48);
      ctx.beginPath();
      ctx.moveTo(-24, -24); ctx.lineTo(24, 24);
      ctx.moveTo(24, -24); ctx.lineTo(-24, 24);
      ctx.stroke();
      break;
    }
    case 'lamp': {
      ctx.strokeStyle = '#264653';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -22); ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(0, -28, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#264653';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -28, 9, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'boat': {
      ctx.fillStyle = UMBRELLA_COLORS[Math.floor(item.hue * UMBRELLA_COLORS.length)];
      ctx.beginPath();
      ctx.moveTo(-52, 0); ctx.lineTo(40, -16); ctx.lineTo(58, 0); ctx.lineTo(40, 16);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff7e8';
      ctx.beginPath();
      ctx.moveTo(-6, 0); ctx.lineTo(30, 0); ctx.lineTo(-6, -44);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(-34, 0); ctx.lineTo(-10, -30);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'lighthouse': {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? '#f8f4ec' : '#d64541';
        ctx.beginPath();
        ctx.arc(0, 0, 46 - i * 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#264653';
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

export function drawWorld(ctx, state) {
  const { cam, time } = state;
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  drawWater(ctx, cam, time);
  drawTrack(ctx, time);

  const visible = (x, y, pad = 160) =>
    Math.abs(x - cam.x) < VIEW_W / cam.zoom / 2 + pad &&
    Math.abs(y - cam.y) < VIEW_H / cam.zoom / 2 + pad;

  for (const item of state.scenery) {
    if (visible(item.x, item.y)) drawSceneryItem(ctx, item, time);
  }

  // Skid marks under everything that moves.
  ctx.lineCap = 'round';
  for (const r of state.racers) {
    for (const mark of r.skid) {
      ctx.strokeStyle = `rgba(18,20,24,${Math.min(0.5, mark.life * 0.16)})`;
      ctx.lineWidth = 7;
      const nx = -Math.sin(mark.angle), ny = Math.cos(mark.angle);
      for (const side of [-13, 13]) {
        ctx.beginPath();
        ctx.moveTo(mark.x + nx * side - Math.cos(mark.angle) * 8,
          mark.y + ny * side - Math.sin(mark.angle) * 8);
        ctx.lineTo(mark.x + nx * side + Math.cos(mark.angle) * 8,
          mark.y + ny * side + Math.sin(mark.angle) * 8);
        ctx.stroke();
      }
    }
  }

  // Golden peppercorns.
  for (const coin of COINS) {
    if (coin.taken || !visible(coin.x, coin.y, 60)) continue;
    const bob = Math.sin(time * 3.4 + coin.phase) * 3;
    const squash = Math.abs(Math.cos(time * 2.6 + coin.phase)) * 0.75 + 0.25;
    ctx.save();
    ctx.translate(coin.x, coin.y + bob);
    ctx.scale(squash, 1);
    ctx.fillStyle = '#f6bd2f';
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath(); ctx.arc(-3, -3, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b97e10';
    ctx.font = '900 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', 0, 1);
    ctx.restore();
  }

  // Item boxes: floating crates with a chili on every face.
  for (const box of state.itemBoxes) {
    if (!box.active || !visible(box.x, box.y, 80)) continue;
    const bob = Math.sin(time * 2.8 + box.phase) * 5;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.rotate(Math.sin(time * 1.7 + box.phase) * 0.16);
    ctx.fillStyle = 'rgba(20,50,60,0.25)';
    ctx.beginPath(); ctx.ellipse(4, 26 - bob, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
    const grad = ctx.createLinearGradient(-24, -24, 24, 24);
    grad.addColorStop(0, '#ffe8a3');
    grad.addColorStop(0.5, '#ffb703');
    grad.addColorStop(1, '#fb8500');
    ctx.fillStyle = grad;
    roundRect(ctx, -24, -24, 48, 48, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    roundRect(ctx, -24, -24, 48, 48, 10);
    ctx.stroke();
    drawItemIcon(ctx, 'chili', 0, 0, 34);
    ctx.restore();
  }

  // Coconut-oil slicks.
  for (const slick of state.slicks) {
    ctx.save();
    ctx.translate(slick.x, slick.y);
    ctx.fillStyle = 'rgba(38,32,24,0.72)';
    ctx.beginPath(); ctx.ellipse(0, 0, 34, 24, slick.x % 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-9, -6, 15, 7, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Pepper pots, ticking.
  for (const bomb of state.bombs) {
    const pulse = 1 + Math.sin(time * 10 + bomb.pulse) * 0.1;
    ctx.save();
    ctx.translate(bomb.x, bomb.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath(); ctx.arc(0, 2, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a4e69';
    ctx.beginPath(); ctx.arc(-6, -4, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5a33';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(2, -16);
    ctx.quadraticCurveTo(10, -28, 20, -26);
    ctx.stroke();
    ctx.fillStyle = Math.sin(time * 14) > 0 ? '#ffd166' : '#f4842c';
    ctx.beginPath(); ctx.arc(21, -26, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Particles (smoke, sparks, confetti, splash).
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Karts sorted so lower ones overlap higher ones.
  const order = [...state.racers].sort((a, b) => a.y - b.y);
  for (const r of order) drawKart(ctx, r, time);

  // Floating name tags for the AI, and a marker over the player.
  ctx.font = '700 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  for (const r of state.racers) {
    if (r.isPlayer) {
      const bob = Math.sin(time * 5) * 4;
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y - 52 + bob);
      ctx.lineTo(r.x - 11, r.y - 72 + bob);
      ctx.lineTo(r.x + 11, r.y - 72 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (visible(r.x, r.y, 80)) {
      ctx.fillStyle = 'rgba(6,34,52,0.55)';
      const w = ctx.measureText(r.def.name).width + 16;
      roundRect(ctx, r.x - w / 2, r.y - 66, w, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#fff7e8';
      ctx.fillText(r.def.name, r.x, r.y - 50);
    }
  }

  ctx.restore();
}

function drawKart(ctx, r, time) {
  ctx.save();
  ctx.translate(r.x, r.y);
  // Shadow.
  ctx.fillStyle = 'rgba(15,35,45,0.32)';
  ctx.beginPath();
  ctx.ellipse(5, 12, 34, 20, r.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(r.angle);

  const speed = speedOf(r);
  // Boost flames.
  if (r.boostTimer > 0 && speed > 60) {
    const flicker = 0.75 + Math.sin(time * 42 + r.id * 3) * 0.35;
    for (const side of [-11, 11]) {
      const grad = ctx.createLinearGradient(-26, side, -26 - 58 * flicker, side);
      grad.addColorStop(0, 'rgba(255,240,180,0.95)');
      grad.addColorStop(0.4, 'rgba(255,138,61,0.9)');
      grad.addColorStop(1, 'rgba(228,87,46,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-24, side - 7);
      ctx.lineTo(-26 - 58 * flicker, side);
      ctx.lineTo(-24, side + 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Wheels (front pair steers).
  ctx.fillStyle = '#1d1f24';
  for (const [wx, wy, front] of [[20, -21, 1], [20, 21, 1], [-20, -22, 0], [-20, 22, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(r.steerVis * 0.45);
    roundRect(ctx, -11, -7, 22, 14, 5);
    ctx.fill();
    ctx.fillStyle = '#454e5c';
    roundRect(ctx, -7, -4, 14, 8, 3);
    ctx.fill();
    ctx.fillStyle = '#1d1f24';
    ctx.restore();
  }

  // Body: nose cone, side pods, seat, spoiler.
  const body = ctx.createLinearGradient(0, -24, 0, 24);
  body.addColorStop(0, r.def.color);
  body.addColorStop(0.5, shade(r.def.color, 26));
  body.addColorStop(1, r.def.color);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(38, 0);
  ctx.quadraticCurveTo(34, -15, 14, -17);
  ctx.lineTo(-8, -21);
  ctx.quadraticCurveTo(-30, -22, -30, -10);
  ctx.lineTo(-30, 10);
  ctx.quadraticCurveTo(-30, 22, -8, 21);
  ctx.lineTo(14, 17);
  ctx.quadraticCurveTo(34, 15, 38, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Racing stripe and number roundel.
  ctx.fillStyle = r.def.accent;
  ctx.fillRect(8, -4.5, 27, 9);
  ctx.beginPath(); ctx.arc(16, 0, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#fff7e8';
  ctx.fill();
  ctx.fillStyle = '#264653';
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(r.id + 1), 16, 0.5);

  // Spoiler.
  ctx.fillStyle = shade(r.def.color, -34);
  roundRect(ctx, -40, -24, 10, 48, 4);
  ctx.fill();
  ctx.fillStyle = r.def.accent;
  ctx.fillRect(-40, -24, 10, 7);
  ctx.fillRect(-40, 17, 10, 7);

  // Driver: shoulders, helmet, visor.
  ctx.fillStyle = shade(r.def.color, -18);
  ctx.beginPath(); ctx.ellipse(-8, 0, 13, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.def.helmet;
  ctx.beginPath(); ctx.arc(-6, 0, 11.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = r.def.color;
  ctx.beginPath(); ctx.arc(-6, 0, 11.5, -0.7, 0.7); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#17303c';
  ctx.beginPath(); ctx.ellipse(1.5, 0, 5.5, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(3, -3, 2, 3.4, 0.4, 0, Math.PI * 2); ctx.fill();

  ctx.restore();

  // Bubble shield.
  if (r.shieldTimer > 0) {
    const wobble = 1 + Math.sin(time * 6 + r.id) * 0.045;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.scale(wobble, wobble);
    const grad = ctx.createRadialGradient(-14, -16, 8, 0, 0, 52);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.75, 'rgba(76,201,240,0.14)');
    grad.addColorStop(1, 'rgba(76,201,240,0.42)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(202,240,248,0.8)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 44, Math.PI * 1.05, Math.PI * 1.42); ctx.stroke();
    ctx.restore();
  }

  // Spin stars.
  if (r.spinTimer > 0) {
    ctx.save();
    ctx.translate(r.x, r.y - 34);
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + (i / 3) * Math.PI * 2;
      drawStar(ctx, Math.cos(a) * 22, Math.sin(a) * 8, 8, '#ffd166');
    }
    ctx.restore();
  }
}

function drawStar(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Vector item icons, drawn the same on every machine (no emoji font needed).
export function drawItemIcon(ctx, id, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const u = size / 34;
  ctx.scale(u, u);
  if (id === 'chili') {
    // Curved red pepper with a green stalk.
    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.moveTo(-4, -13);
    ctx.quadraticCurveTo(14, -10, 13, 4);
    ctx.quadraticCurveTo(12, 16, -2, 19);
    ctx.quadraticCurveTo(6, 8, 3, -2);
    ctx.quadraticCurveTo(0, -10, -4, -13);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, -6);
    ctx.quadraticCurveTo(9, 2, 5, 10);
    ctx.stroke();
    ctx.fillStyle = '#2d8a4e';
    ctx.beginPath();
    ctx.ellipse(-5, -14, 8, 4.5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2d8a4e';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-8, -15);
    ctx.quadraticCurveTo(-13, -21, -8, -24);
    ctx.stroke();
  } else if (id === 'bubble') {
    const grad = ctx.createRadialGradient(-6, -7, 3, 0, 0, 17);
    grad.addColorStop(0, 'rgba(255,255,255,0.25)');
    grad.addColorStop(0.8, 'rgba(76,201,240,0.30)');
    grad.addColorStop(1, 'rgba(76,201,240,0.65)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#caf0f8';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 12.5, Math.PI * 1.05, Math.PI * 1.45); ctx.stroke();
    drawStar(ctx, 6, 7, 5, '#ffffff');
  } else if (id === 'pepper') {
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath(); ctx.arc(0, 4, 14.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a4e69';
    ctx.beginPath(); ctx.arc(-5, -1, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5a33';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(1, -9);
    ctx.quadraticCurveTo(7, -18, 15, -16);
    ctx.stroke();
    drawStar(ctx, 16, -16, 6, '#ffd166');
  } else if (id === 'coconut') {
    ctx.fillStyle = '#7c5527';
    ctx.beginPath(); ctx.arc(0, 2, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a9713f';
    ctx.beginPath(); ctx.arc(-4, -3, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3319';
    for (const [dx, dy] of [[-5, -6], [4, -7], [0, 1]]) {
      ctx.beginPath(); ctx.arc(dx, dy, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(38,32,24,0.55)';
    ctx.beginPath(); ctx.ellipse(2, 17, 15, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((n >> 16) + amt), g = clamp(((n >> 8) & 0xff) + amt), b = clamp((n & 0xff) + amt);
  return `rgb(${r},${g},${b})`;
}

// --- HUD -------------------------------------------------------------------

function formatTime(seconds) {
  if (seconds == null || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function drawHud(ctx, state) {
  const player = state.racers[0];
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // Position + lap, top left.
  panel(ctx, 18, 16, 214, 96);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'italic 900 46px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(ordinal(player.position), 34, 72);
  ctx.fillStyle = '#fff7e8';
  ctx.font = '800 19px "Trebuchet MS", sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`, 134, 52);
  ctx.fillStyle = '#bcd9e4';
  ctx.font = '700 15px "Trebuchet MS", sans-serif';
  ctx.fillText(formatTime(state.raceTime), 134, 78);
  if (player.bestLap) ctx.fillText(`best ${formatTime(player.bestLap)}`, 34, 100);

  // Standings, top right.
  const sorted = [...state.racers].sort((a, b) => a.position - b.position);
  panel(ctx, VIEW_W - 218, 16, 200, 34 + sorted.length * 27);
  ctx.font = '800 15px "Trebuchet MS", sans-serif';
  sorted.forEach((r, i) => {
    const y = 48 + i * 27;
    ctx.fillStyle = r.isPlayer ? '#ffd166' : '#eaf6fa';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}`, VIEW_W - 200, y);
    ctx.fillStyle = r.def.color;
    ctx.beginPath(); ctx.arc(VIEW_W - 176, y - 5, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = r.isPlayer ? '#ffd166' : '#eaf6fa';
    ctx.fillText(r.def.name, VIEW_W - 162, y);
    if (r.finished) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#8be0a4';
      ctx.fillText('FIN', VIEW_W - 30, y);
    }
  });

  // Item slot, bottom left.
  panel(ctx, 18, VIEW_H - 118, 104, 100);
  ctx.textAlign = 'center';
  if (player.itemRollTimer > 0) {
    const ids = Object.keys(ITEMS);
    const flicker = ids[Math.floor(state.time * 14) % ids.length];
    drawItemIcon(ctx, flicker, 70, VIEW_H - 68, 52);
    ctx.fillStyle = '#bcd9e4';
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.fillText('ROLLING…', 70, VIEW_H - 28);
  } else if (player.item) {
    drawItemIcon(ctx, player.item, 70, VIEW_H - 68, 52);
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 12.5px "Trebuchet MS", sans-serif';
    ctx.fillText(ITEMS[player.item].name.toUpperCase(), 70, VIEW_H - 28);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '900 34px "Trebuchet MS", sans-serif';
    ctx.fillText('?', 70, VIEW_H - 52);
    ctx.fillStyle = '#bcd9e4';
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.fillText('NO ITEM', 70, VIEW_H - 28);
  }
  // Peppercorn count beside the slot.
  ctx.fillStyle = '#f6bd2f';
  ctx.beginPath(); ctx.arc(146, VIEW_H - 96, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff7e8';
  ctx.font = '900 19px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`× ${player.coins}`, 162, VIEW_H - 89);

  // Speed + drift meter, bottom right.
  const kmh = Math.round(speedOf(player) * 0.32);
  panel(ctx, VIEW_W - 218, VIEW_H - 118, 200, 100);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff7e8';
  ctx.font = 'italic 900 44px "Trebuchet MS", sans-serif';
  ctx.fillText(String(kmh), VIEW_W - 84, VIEW_H - 58);
  ctx.fillStyle = '#bcd9e4';
  ctx.font = '800 14px "Trebuchet MS", sans-serif';
  ctx.fillText('km/h', VIEW_W - 36, VIEW_H - 58);
  // Drift charge bar.
  const charge = Math.min(1, player.driftCharge / 1.15);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, VIEW_W - 198, VIEW_H - 42, 160, 12, 6);
  ctx.fill();
  if (charge > 0 || player.boostTimer > 0) {
    ctx.fillStyle = player.boostTimer > 0 ? '#ff8a3d'
      : charge >= 1 ? '#ffd166' : charge > 0.48 ? '#4cc9f0' : '#8be0a4';
    roundRect(ctx, VIEW_W - 198, VIEW_H - 42,
      160 * (player.boostTimer > 0 ? 1 : charge), 12, 6);
    ctx.fill();
  }
  ctx.fillStyle = '#bcd9e4';
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(player.boostTimer > 0 ? 'BOOST!' : 'DRIFT', VIEW_W - 198, VIEW_H - 50);

  drawMinimap(ctx, state);

  // Centre banner (countdown numbers, FINAL LAP, wrong way…).
  if (state.banner) {
    const { text, sub, scale } = state.banner;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H * 0.34);
    ctx.scale(scale || 1, scale || 1);
    ctx.textAlign = 'center';
    ctx.font = 'italic 900 84px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(6,34,52,0.75)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = '#ffd166';
    ctx.fillText(text, 0, 0);
    if (sub) {
      ctx.font = '800 24px "Trebuchet MS", sans-serif';
      ctx.lineWidth = 7;
      ctx.strokeText(sub, 0, 42);
      ctx.fillStyle = '#fff7e8';
      ctx.fillText(sub, 0, 42);
    }
    ctx.restore();
  }

  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(6,34,52,0.80)';
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, h, 16);
  ctx.stroke();
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1] || `${n}th`;
}

// Minimap: the loop outline with a dot per kart, player ringed in gold.
let minimapPath = null;
function drawMinimap(ctx, state) {
  const w = 196, h = 150, x = VIEW_W - w - 18, y = VIEW_H - h - 132;
  panel(ctx, x, y, w, h);
  if (!minimapPath) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of SAMPLES) {
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
    const scale = Math.min((w - 28) / (maxX - minX), (h - 28) / (maxY - minY));
    minimapPath = {
      scale,
      ox: x + w / 2 - ((minX + maxX) / 2) * scale,
      oy: y + h / 2 - ((minY + maxY) / 2) * scale,
    };
  }
  const { scale, ox, oy } = minimapPath;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES.length; i += 6) {
    const s = SAMPLES[i % SAMPLES.length];
    const px = ox + s.x * scale, py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(255,247,232,0.85)';
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#3d4451';
  ctx.stroke();
  // Start tick.
  const start = pointAt(0, 0);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(ox + start.x * scale - 3, oy + start.y * scale - 3, 6, 6);
  for (const r of state.racers) {
    ctx.fillStyle = r.def.color;
    ctx.beginPath();
    ctx.arc(ox + r.x * scale, oy + r.y * scale, r.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (r.isPlayer) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  }
}

export { formatTime, ordinal, TRACK_LENGTH };
