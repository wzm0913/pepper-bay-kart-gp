// Pepper Bay Kart GP — make.fun hand-in entrypoint.
//
// The platform runs this file and expects a self-contained bundle:
// the playable game, its screenshots, and a dossier.json describing
// them. So: pick the output folder, stage the static assets into
// it, then let the vendor kit validate everything against the
// platform caps and produce the dossier bytes we write out.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

// Size limits handed to the kit builder.
const bundleCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Env override wins, then a CLI argument, then a plain ./out.
const destination = resolve(
  process.env.MAKEFUN_OUTPUT_DIR || process.argv[2] || 'out',
);

// Assets live next to this file, wherever it is invoked from.
const sourceRoot = import.meta.dirname;

mkdirSync(destination, { recursive: true });

// Stage game/ and screenshots/ into the bundle, unless the caller
// pointed the output straight at the source tree itself.
if (destination !== resolve(sourceRoot)) {
  for (const folder of ['game', 'screenshots']) {
    cpSync(join(sourceRoot, folder), join(destination, folder), {
      recursive: true,
    });
  }
}

// Build (and validate) the dossier, then persist it in the bundle.
const dossierBytes = buildDossier(destination, bundleCaps);
writeFileSync(join(destination, 'dossier.json'), dossierBytes);
