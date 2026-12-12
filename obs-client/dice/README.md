# OBS Dice Themes (Sprite Packs)

Drop a folder of die art here to add a theme. List the theme name in the GM Overlay Settings dropdown (`KNOWN_DICE_THEMES` in `gm-client`).

## Preferred: per-face PNGs or sprite sheets

When a `{type}.sheet.json` is present, OBS steps through frames during the tumble.

### A) Individual faces (sharpest — recommended for real art)

```text
obs-client/dice/tempest/
  d20_01.png … d20_20.png
  d20.sheet.json
```

```json
{
  "layout": "frames",
  "frames": 20,
  "fps": 16,
  "framePattern": "d20_{nn}.png",
  "framePad": 2,
  "frameStart": 1,
  "faceMap": { "1": 0, "2": 1 }
}
```

### B) Horizontal / grid strip

```json
{
  "layout": "horizontal",
  "frameWidth": 128,
  "frameHeight": 128,
  "frames": 8,
  "fps": 14,
  "image": "d20.sheet.svg"
}
```

| Field | Required | Notes |
|-------|----------|--------|
| `layout` | no | `frames` (per-file), `horizontal`, or `grid` |
| `framePattern` | frames | e.g. `d20_{nn}.png` (`{nn}` zero-padded) |
| `frameFiles` | frames | Or explicit filename list |
| `frameWidth` / `frameHeight` | strip | Pixel size of one frame in the sheet |
| `frames` | yes | Number of frames |
| `fps` | no | Playback rate (default 12) |
| `image` | strip | Filename in the same folder |
| `columns` / `rows` | grid only | Grid dimensions |
| `faceMap` | no | `{ "1": 0, "2": 1, … }` — frame index per face for settle |

On settle, OBS lands on the rolled face via `faceMap`, or frame `face - 1` if omitted.

Regenerate placeholders: `node obs-client/dice/generate-placeholders.js`

## Fallback: single still image

If no `.sheet.json` is found, OBS uses one still file and CSS-spins it:

- `d4.png`, `d6.png`, … `d20.png` (also `.webp`, `.svg`, `.jpg`)

## Overrides

GM Overlay Settings → Roll Effects can upload a **still** image per die type. Uploads override the theme still for that die only; sheets from the theme folder still win when present.

## After adding a theme folder

1. Add the folder name to `KNOWN_DICE_THEMES` in `gm-client/src/modules/overlaySettings.js`
2. Refresh the GM client
3. Overlay Settings → Roll Effects → **Dice Theme** → select it
