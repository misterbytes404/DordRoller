/**
 * Import Runebit Tempest Runes d20 face PNGs into obs-client/dice/tempest/
 * Uses individual high-res frames (no strip stitch) for sharp OBS display.
 *
 * Usage:
 *   node obs-client/dice/import-tempest-d20.js
 *   node obs-client/dice/import-tempest-d20.js 1024
 *   node obs-client/dice/import-tempest-d20.js "C:\\path\\to\\png_512\\d20"
 */
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, 'tempest');
const frames = 20;
const arg = process.argv[2];

let srcDir;
let sizeLabel = '512';
if (arg && /^\d+$/.test(arg)) {
  sizeLabel = arg;
  srcDir = path.join(
    process.env.USERPROFILE || process.env.HOME || '',
    'Desktop',
    'runebit_tempest_runes_d20_freebie',
    `png_${arg}`,
    'd20'
  );
} else if (arg) {
  srcDir = path.resolve(arg);
  sizeLabel = path.basename(path.dirname(srcDir));
} else {
  srcDir = path.join(
    process.env.USERPROFILE || process.env.HOME || '',
    'Desktop',
    'runebit_tempest_runes_d20_freebie',
    'png_512',
    'd20'
  );
}

if (!fs.existsSync(srcDir)) {
  console.error('Source folder not found:', srcDir);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

const srcRoot = path.resolve(srcDir);
const outRoot = path.resolve(outDir);

function resolveInside(root, target) {
  const resolved = path.resolve(target);
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    console.error('Refusing to use a path outside the allowed folder:', resolved);
    process.exit(1);
  }
  return resolved;
}

for (let i = 1; i <= frames; i++) {
  const name = `d20_${String(i).padStart(2, '0')}.png`;
  const from = resolveInside(srcRoot, path.join(srcRoot, name));
  const to = resolveInside(outRoot, path.join(outRoot, name));
  if (!fs.existsSync(from)) {
    console.error('Missing', from);
    process.exit(1);
  }
  fs.copyFileSync(from, to);
}

// Remove legacy strip if present
const legacyStrip = path.join(outDir, 'd20.sheet.png');
if (fs.existsSync(legacyStrip)) fs.unlinkSync(legacyStrip);

const faceMap = Object.fromEntries(
  Array.from({ length: frames }, (_, i) => [String(i + 1), i])
);
const manifest = {
  layout: 'frames',
  frames,
  fps: 16,
  framePattern: 'd20_{nn}.png',
  framePad: 2,
  frameStart: 1,
  faceMap,
};
fs.writeFileSync(path.join(outDir, 'd20.sheet.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Imported ${frames} faces from ${srcDir} (${sizeLabel}) → ${outDir}`);
