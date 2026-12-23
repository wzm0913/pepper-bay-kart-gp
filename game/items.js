// Item boxes hand out four harbour-flavoured tools. What you get depends on
// where you are running: leaders mostly draw defence, the back of the pack
// draws speed. Using an item is resolved here; main.js owns the world state
// (bombs and slicks on the road) and passes it in.

export const ITEMS = {
  chili: {
    name: 'Chili Rocket',
    blurb: 'A mouthful of pure boost.',
    color: '#e4572e',
    glyph: '🌶',
  },
  bubble: {
    name: 'Bubble Shield',
    blurb: 'One free mistake, gift-wrapped.',
    color: '#4cc9f0',
    glyph: '🫧',
  },
  pepper: {
    name: 'Pepper Pot',
    blurb: 'Drop it behind you. Boom.',
    color: '#9b2226',
    glyph: '💣',
  },
  coconut: {
    name: 'Coconut Oil',
    blurb: 'A slick little surprise.',
    color: '#f4e1c1',
    glyph: '🥥',
  },
};

const TABLES = [
  // position 1..2: defend the lead
  [['bubble', 0.42], ['coconut', 0.30], ['pepper', 0.18], ['chili', 0.10]],
  // position 3..4: a bit of everything
  [['chili', 0.34], ['bubble', 0.24], ['pepper', 0.24], ['coconut', 0.18]],
  // position 5..6: speed, please
  [['chili', 0.55], ['pepper', 0.20], ['bubble', 0.15], ['coconut', 0.10]],
];

export function rollItem(position, rand = Math.random) {
  const table = TABLES[position <= 2 ? 0 : position <= 4 ? 1 : 2];
  let roll = rand();
  for (const [id, weight] of table) {
    if (roll < weight) return id;
    roll -= weight;
  }
  return 'chili';
}

// Apply `racer.item`. Returns a short event tag main.js turns into sound
// and particles, or null when there was nothing to use.
export function useItem(racer, world) {
  const id = racer.item;
  if (!id || racer.spinTimer > 0 || racer.finished) return null;
  racer.item = null;
  const back = {
    x: racer.x - Math.cos(racer.angle) * 44,
    y: racer.y - Math.sin(racer.angle) * 44,
  };
  switch (id) {
    case 'chili':
      racer.boostTimer = Math.max(racer.boostTimer, 1.6);
      return 'boost';
    case 'bubble':
      racer.shieldTimer = 9;
      return 'shield';
    case 'pepper':
      world.bombs.push({
        x: back.x, y: back.y, owner: racer.id,
        armTimer: 0.7, fuse: 14, pulse: 0,
      });
      return 'bomb';
    case 'coconut':
      world.slicks.push({
        x: back.x, y: back.y, owner: racer.id,
        armTimer: 0.7, life: 22,
      });
      return 'slick';
    default:
      return null;
  }
}

// A hit lands unless a bubble is up. Returns 'blocked' | 'spun' | null.
export function applyHit(racer) {
  if (racer.finished || racer.spinTimer > 0 || racer.graceTimer > 0) return null;
  if (racer.shieldTimer > 0) {
    racer.shieldTimer = 0;
    racer.graceTimer = 1.2;
    return 'blocked';
  }
  racer.spinTimer = 1.5;
  racer.spinDir = racer.id % 2 === 0 ? 1 : -1;
  racer.boostTimer = 0;
  racer.driftCharge = 0;
  racer.coins = Math.max(0, racer.coins - 3);
  return 'spun';
}
