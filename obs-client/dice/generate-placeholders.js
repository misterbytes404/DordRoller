/**
 * One-shot generator for default theme sprite-sheet placeholders.
 * One frame per face so settle can land on the rolled value.
 * Run: node obs-client/dice/generate-placeholders.js
 */
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'default');
const dies = [
  { type: 'd4', sides: 4, hue: 25 },
  { type: 'd6', sides: 6, hue: 40 },
  { type: 'd8', sides: 8, hue: 55 },
  { type: 'd10', sides: 10, hue: 200 },
  { type: 'd12', sides: 12, hue: 280 },
  { type: 'd20', sides: 20, hue: 35 },
];
const FW = 128;
const FH = 128;

function hsl(h, s, l) {
  return `hsl(${h},${s}%,${l}%)`;
}

for (const die of dies) {
  const frames = [];
  for (let i = 0; i < die.sides; i++) {
    const x = i * FW;
    const face = i + 1;
    const rot = (i * 360) / die.sides;
    const c1 = hsl(die.hue + i * 6, 55, 22);
    const c2 = hsl(die.hue + i * 6, 50, 12);
    const accent = hsl(die.hue + 20, 85, 55);
    const fontSize = face >= 10 ? 32 : 36;
    frames.push(`
    <g transform="translate(${x},0)">
      <defs>
        <linearGradient id="g${die.type}${i}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
      </defs>
      <rect width="${FW}" height="${FH}" fill="transparent"/>
      <g transform="translate(64,64) rotate(${rot})">
        <rect x="-42" y="-42" width="84" height="84" rx="12" fill="url(#g${die.type}${i})" stroke="${accent}" stroke-width="4"/>
        <text x="0" y="10" text-anchor="middle" font-family="Impact, Arial Black, sans-serif" font-size="${fontSize}" fill="${accent}" transform="rotate(${-rot})">${face}</text>
      </g>
      <text x="8" y="18" font-family="Arial, sans-serif" font-size="11" fill="${accent}" opacity="0.7">${die.type.toUpperCase()}</text>
    </g>`);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FW * die.sides}" height="${FH}" viewBox="0 0 ${FW * die.sides} ${FH}">${frames.join('')}
</svg>
`;
  fs.writeFileSync(path.join(dir, `${die.type}.sheet.svg`), svg);

  const manifest = {
    layout: 'horizontal',
    frameWidth: FW,
    frameHeight: FH,
    frames: die.sides,
    fps: 16,
    image: `${die.type}.sheet.svg`,
    faceMap: Object.fromEntries(
      Array.from({ length: die.sides }, (_, i) => [String(i + 1), i])
    ),
  };
  fs.writeFileSync(path.join(dir, `${die.type}.sheet.json`), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log('wrote', die.type, `(${die.sides} faces)`);
}
