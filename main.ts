// Stormglass hand-in program (Node 22, standard library only).
//
// The playable game is the static site in game/. This program mirrors
// game/ and screenshots/ into the output directory and writes the
// dossier with the vendored library, so what is judged is byte-for-byte
// what was flown and photographed.
//
// Local check:  MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   (http://localhost:8080)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps follow the scorer's: at most four screenshots of 256 KiB, a
// bounded game tree, and a dossier budget that keeps the outline legible.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function mirror(name: string): void {
  const from = join(root, name);
  if (!existsSync(from)) throw new Error(`stormglass: missing ${name}/ beside main.ts`);
  mkdirSync(join(output, name), { recursive: true });
  cpSync(from, join(output, name), { recursive: true });
}

// Only the contents are mirrored; the output directory itself is never
// removed (in the grader it is a mount point on a read-only filesystem).
mkdirSync(output, { recursive: true });
mirror('game');
mirror('screenshots');

try {
  const dossier = buildDossier(output, caps);
  writeFileSync(join(output, 'dossier.json'), dossier);
  console.log(`stormglass: dossier.json written (${dossier.length} bytes)`);
} catch (err) {
  console.error(`stormglass: dossier refused: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
