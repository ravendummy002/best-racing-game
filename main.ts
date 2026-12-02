// Ember Circuit — the hand-in program (Node 22, standard library only). It copies
// game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun
// library (vendor/makefun-game.ts). Two runs must write the same bytes.
//
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the others refuse
// an entry the scorer would refuse (more than 4 screenshots or one over 256 KiB;
// more than 993 files in game/ or 48 MiB of game files, in all, or a path under
// game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

/**
 * Every refusal buildDossier would make of the output directory, one line each.
 * buildDossier stops at the first refusal it meets; this walks the same trees
 * and lists them all, so a local run shows everything to fix at once.
 */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');

  // game/: plain files and directories only, within the count, byte and path caps.
  try {
    const stats = lstatSync(gameDir);
    if (!stats.isDirectory()) found.push('dossier: game/ is missing or not a directory');
  } catch {
    found.push('dossier: game/ is missing or not a directory');
  }
  if (found.length === 0) {
    let entries = 0;
    let totalBytes = 0;
    let indexBytes = -1;
    const stack: string[] = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      let listing;
      try {
        listing = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
      } catch {
        found.push(`dossier: game/${rel} cannot be read`);
        continue;
      }
      for (const entry of listing) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        if (Buffer.byteLength(path) > GAME_PATH_MAX_BYTES) {
          found.push(`dossier cap: game/${path} is a path of ${n(Buffer.byteLength(path))} bytes (max ${n(GAME_PATH_MAX_BYTES)})`);
        }
        entries += 1;
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) stack.push(path);
        else if (st.isFile()) {
          totalBytes += st.size;
          if (path === 'index.html') indexBytes = st.size;
        } else {
          found.push(`dossier: game/${path} is a symbolic link or special file`);
        }
      }
    }
    if (entries > (caps.game_max_files ?? 993)) {
      found.push(`dossier cap: game/ has ${n(entries)} files and directories (max ${n(caps.game_max_files ?? 993)})`);
    }
    if (totalBytes > (caps.game_max_bytes ?? 50331648)) {
      found.push(`dossier cap: game/'s files come to ${n(totalBytes)} bytes (max ${n(caps.game_max_bytes ?? 50331648)})`);
    }
    if (indexBytes === -1) found.push('dossier: game/index.html is missing');
    else if (indexBytes > INDEX_HTML_MAX_BYTES) {
      found.push(`dossier cap: game/index.html is ${n(indexBytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  // screenshots/: 1 to 4 PNG or JPEG files, each within the byte cap.
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  try {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) {
      found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    }
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      if (lstatSync(join(shotsDir, name)).size > maxShotBytes) {
        found.push(`dossier cap: screenshots/${name} is over ${n(maxShotBytes)} bytes`);
      }
    }
  } catch {
    found.push('dossier: screenshots/ is missing or not a directory');
  }

  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
