// OBS Client — Roll Display + Persona-style Health Bars

const ANIMATABLE_DICE = new Set(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);
const SOUND_SLOTS = ['roll', 'reveal', 'nat20', 'nat1'];
const TUMBLE_MS = 2000;
const SETTLE_MS = 300;
const REVEAL_MS = 300;
const DISPLAY_MS = 8000;
const FADE_MS = 500;
const DEFAULT_ROLL_SOUND = 'sounds/DieRoll.mp3';

// --- Roll Audio ---

class RollAudioPlayer {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.enabled = true;
    this.volume = 0.5;
    this.userId = null;
    this.audios = Object.fromEntries(SOUND_SLOTS.map(s => [s, null]));
    this.blobUrls = [];
    this.fallbackRoll = null;
    this._loadFallback();
  }

  _loadFallback() {
    try {
      const audio = new Audio(DEFAULT_ROLL_SOUND);
      audio.addEventListener('canplaythrough', () => { this.fallbackRoll = audio; }, { once: true });
      audio.addEventListener('error', () => { this.fallbackRoll = null; }, { once: true });
      audio.load();
    } catch {
      this.fallbackRoll = null;
    }
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
  }

  setVolume(volume0to100) {
    this.volume = Math.max(0, Math.min(1, (volume0to100 ?? 50) / 100));
    SOUND_SLOTS.forEach(slot => {
      if (this.audios[slot]) this.audios[slot].volume = this.volume;
    });
    if (this.fallbackRoll) this.fallbackRoll.volume = this.volume;
  }

  dispose() {
    this.blobUrls.forEach(url => {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    });
    this.blobUrls = [];
    SOUND_SLOTS.forEach(slot => { this.audios[slot] = null; });
  }

  async loadSounds(userId) {
    this.dispose();
    this.userId = userId || null;
    if (!userId) return;

    await Promise.all(SOUND_SLOTS.map(async (slot) => {
      try {
        const res = await fetch(`${this.baseUrl}/api/sounds/${encodeURIComponent(userId)}/${slot}`);
        if (!res.ok) {
          this.audios[slot] = null;
          return;
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        this.blobUrls.push(url);
        const audio = new Audio(url);
        audio.volume = this.volume;
        this.audios[slot] = audio;
      } catch {
        this.audios[slot] = null;
      }
    }));
  }

  play(slot) {
    if (!this.enabled) return;
    let audio = this.audios[slot];
    if (!audio && slot === 'roll') audio = this.fallbackRoll;
    if (!audio) return;
    try {
      const clone = audio.cloneNode();
      clone.volume = this.volume;
      clone.play().catch(() => {});
    } catch { /* ignore */ }
  }
}

const audioPlayer = new RollAudioPlayer(window.location.origin);

const urlParams = new URLSearchParams(window.location.search);
const roomFromUrl = urlParams.get('room');
const themeFromUrl = urlParams.get('diceTheme') || urlParams.get('theme');
let ROOM_CODE = 'game1';
if (roomFromUrl) {
  ROOM_CODE = roomFromUrl;
  console.log('Room code set from URL:', ROOM_CODE);
}

let roomOwnerId = null;
let rollAnimationEnabled = true;
let rollAnimationPosition = 'center';
let diceTheme = themeFromUrl || 'default';
let lastSoundsVersion = null;
let lastDiceArtVersion = null;
const uploadedDieTypes = new Set();
const DIE_TYPES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
const THEME_EXTS = ['.png', '.webp', '.svg', '.jpg', '.jpeg'];
const DIE_DISPLAY_PX = 200;
const sheetManifestCache = new Map();
/** Absolute base for OBS static assets (works whether page URL is /obs or /obs/). */
const OBS_ASSET_BASE = `${window.location.origin}/obs/`;

function obsAssetUrl(relativePath) {
  return new URL(String(relativePath || '').replace(/^\/+/, ''), OBS_ASSET_BASE).href;
}
let rollSeq = 0;
let rollHideTimeout = null;
let rollFadeTimeout = null;
let rollTumbleTimeout = null;
let rollSettleTimeout = null;
let cancelSheetAnim = null;

const socket = io(window.location.origin);

socket.on('connect', () => {
  console.log('OBS Client connected');
  socket.emit('join_room', ROOM_CODE);
  socket.emit('request_entity_list');
  resolveOwnerId();
});

socket.on('room_joined', (data) => {
  console.log('OBS Client joined room:', data.roomCode, 'owner:', data.ownerId);
  if (data.ownerId) {
    roomOwnerId = data.ownerId;
    audioPlayer.loadSounds(roomOwnerId);
    refreshUploadedDieTypes();
  }
});

async function resolveOwnerId() {
  if (roomOwnerId) return roomOwnerId;
  try {
    const res = await fetch(`${window.location.origin}/api/rooms/code/${encodeURIComponent(ROOM_CODE.toUpperCase())}`);
    if (!res.ok) return null;
    const room = await res.json();
    if (room?.owner_id) {
      roomOwnerId = room.owner_id;
      await audioPlayer.loadSounds(roomOwnerId);
      await refreshUploadedDieTypes();
    }
  } catch (err) {
    console.error('Failed to resolve room owner:', err);
  }
  return roomOwnerId;
}

// ===================== ROLL DISPLAY =====================

socket.on('broadcast_roll', (rollData) => {
  console.log('Roll received:', rollData);
  displayRoll(rollData);
});

function normalizeDiceType(diceType) {
  if (!diceType || typeof diceType !== 'string') return null;
  const lower = diceType.toLowerCase().trim();
  if (ANIMATABLE_DICE.has(lower)) return lower;
  const match = lower.match(/\bd(4|6|8|10|12|20)\b/);
  return match ? `d${match[1]}` : null;
}

function getRollMode(rollData) {
  const mode = rollData?.mode || rollData?.rollMode || rollData?.rollType || 'normal';
  return String(mode).toLowerCase();
}

function detectNat(rollData, diceType) {
  if (diceType !== 'd20') return { isNat20: false, isNat1: false, face: null };
  const mode = getRollMode(rollData);
  const qty = rollData.quantity ?? 1;
  // Only call nat on a single kept d20 face (normal 1d20 or adv/disadv)
  const isSingleKeptFace = qty === 1 || mode === 'advantage' || mode === 'disadvantage';
  if (!isSingleKeptFace) return { isNat20: false, isNat1: false, face: null };
  const face = resolveShownFace(rollData, diceType);
  return { isNat20: face === 20, isNat1: face === 1, face };
}

function safeThemeName(theme) {
  return String(theme || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
}

function themeDieCandidates(theme, diceType) {
  const safeTheme = safeThemeName(theme);
  return THEME_EXTS.map((ext) => obsAssetUrl(`dice/${safeTheme}/${diceType}${ext}`));
}

function resolveDieImageCandidates(diceType) {
  const urls = [];
  if (roomOwnerId && uploadedDieTypes.has(diceType)) {
    urls.push(`${window.location.origin}/api/dice-art/${encodeURIComponent(roomOwnerId)}/${diceType}?v=${lastDiceArtVersion ?? 0}`);
  }
  urls.push(...themeDieCandidates(diceTheme, diceType));
  if (diceTheme !== 'default') {
    urls.push(...themeDieCandidates('default', diceType));
  }
  return urls;
}

function basenameOnly(name) {
  return String(name || '').replace(/^.*[\\/]/, '').replace(/[^a-zA-Z0-9._-]/g, '');
}

function preloadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(url);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

function expandFramePattern(pattern, index1Based, pad) {
  const n = String(index1Based).padStart(pad, '0');
  return String(pattern || '')
    .replace(/\{nn\}/g, n)
    .replace(/\{n\}/g, String(index1Based));
}

function normalizeSheetManifest(raw, theme, diceType) {
  const frameWidth = Math.max(1, Number(raw.frameWidth) || 128);
  const frameHeight = Math.max(1, Number(raw.frameHeight) || 128);
  const frames = Math.max(1, Number(raw.frames) || 1);
  const fps = Math.max(1, Number(raw.fps) || 12);
  const layout = raw.layout === 'grid'
    ? 'grid'
    : (raw.layout === 'frames' || Array.isArray(raw.frameFiles) || raw.framePattern)
      ? 'frames'
      : 'horizontal';
  const columns = Math.max(1, Number(raw.columns) || (layout === 'grid' ? Math.ceil(Math.sqrt(frames)) : frames));
  const rows = Math.max(1, Number(raw.rows) || (layout === 'grid' ? Math.ceil(frames / columns) : 1));
  const imageName = basenameOnly(raw.image) || `${diceType}.sheet.svg`;
  const faceMap = (raw.faceMap && typeof raw.faceMap === 'object') ? raw.faceMap : null;
  const themeName = safeThemeName(theme);

  let frameUrls = null;
  if (layout === 'frames') {
    if (Array.isArray(raw.frameFiles) && raw.frameFiles.length > 0) {
      frameUrls = raw.frameFiles.map((f) => obsAssetUrl(`dice/${themeName}/${basenameOnly(f)}`));
    } else {
      const pattern = raw.framePattern || `${diceType}_{nn}.png`;
      const pad = Math.max(1, Number(raw.framePad) || 2);
      const start = Number.isFinite(Number(raw.frameStart)) ? Number(raw.frameStart) : 1;
      frameUrls = Array.from({ length: frames }, (_, i) => {
        const file = basenameOnly(expandFramePattern(pattern, start + i, pad));
        return obsAssetUrl(`dice/${themeName}/${file}`);
      });
    }
  }

  return {
    layout,
    frameWidth,
    frameHeight,
    frames: frameUrls ? frameUrls.length : frames,
    fps,
    columns,
    rows,
    faceMap,
    frameUrls,
    imageUrl: layout === 'frames' ? null : obsAssetUrl(`dice/${themeName}/${imageName}`),
  };
}

async function loadSheetForDie(diceType) {
  const themes = diceTheme === 'default' ? ['default'] : [diceTheme, 'default'];
  for (const theme of themes) {
    const cacheKey = `${safeThemeName(theme)}:${diceType}`;
    if (sheetManifestCache.has(cacheKey)) {
      const cached = sheetManifestCache.get(cacheKey);
      if (cached) return cached;
      continue;
    }
    const manifestUrl = obsAssetUrl(`dice/${safeThemeName(theme)}/${diceType}.sheet.json`);
    try {
      const res = await fetch(manifestUrl);
      if (!res.ok) {
        console.warn('[OBS dice] sheet manifest missing', manifestUrl, res.status);
        sheetManifestCache.set(cacheKey, null);
        continue;
      }
      const raw = await res.json();
      const sheet = normalizeSheetManifest(raw, theme, diceType);
      if (sheet.layout === 'frames') {
        // Preload all faces so tumble doesn't hitch
        await Promise.all(sheet.frameUrls.map((url) => preloadImage(url)));
        console.log('[OBS dice] using frame pack', theme, diceType, sheet.frames, 'faces');
      } else {
        await preloadImage(sheet.imageUrl);
        console.log('[OBS dice] using sheet', theme, diceType, sheet.imageUrl);
      }
      sheetManifestCache.set(cacheKey, sheet);
      return sheet;
    } catch (err) {
      console.warn('[OBS dice] failed to load sheet', theme, diceType, err);
      sheetManifestCache.set(cacheKey, null);
    }
  }
  return null;
}

function setSheetFrame(el, sheet, frameIndex, displayPx = DIE_DISPLAY_PX) {
  const frames = sheet.frames || 1;
  const i = ((frameIndex % frames) + frames) % frames;

  if (sheet.layout === 'frames' && Array.isArray(sheet.frameUrls)) {
    const url = sheet.frameUrls[i];
    if (el.tagName === 'IMG') {
      if (el.src !== url) el.src = url;
    } else {
      el.style.backgroundImage = `url("${url}")`;
      el.style.backgroundPosition = 'center';
      el.style.backgroundSize = 'contain';
    }
    return;
  }

  if (sheet.layout === 'grid') {
    const cols = sheet.columns || 1;
    const col = i % cols;
    const row = Math.floor(i / cols);
    el.style.backgroundPosition = `-${col * displayPx}px -${row * displayPx}px`;
    return;
  }
  el.style.backgroundPosition = `-${i * displayPx}px 0`;
}

/** Face value shown on the die sprite (advantage/disadvantage uses kept die). */
function resolveShownFace(rollData, diceType) {
  const sides = Number.parseInt(String(diceType || '').slice(1), 10);
  if (!Number.isFinite(sides) || sides < 1) return 1;

  const rolls = Array.isArray(rollData.individualRolls) ? rollData.individualRolls : [];
  const mode = getRollMode(rollData);
  let face = null;

  if (rolls.length > 1 && mode === 'advantage') {
    face = Math.max(...rolls);
  } else if (rolls.length > 1 && mode === 'disadvantage') {
    face = Math.min(...rolls);
  } else if (rolls.length === 1) {
    face = rolls[0];
  } else if (rolls.length > 1 && sides === 20 && typeof rollData.rawResult === 'number') {
    // Adv/disadv payloads set rawResult to the kept face
    face = rollData.rawResult;
  } else if (rolls.length === 0 && typeof rollData.rawResult === 'number') {
    face = rollData.rawResult;
  } else if (rolls.length > 0) {
    face = rolls[0];
  } else if (typeof rollData.rawResult === 'number') {
    face = rollData.rawResult;
  }

  if (typeof face !== 'number' || !Number.isFinite(face)) return 1;
  return Math.max(1, Math.min(sides, Math.round(face)));
}

/**
 * Map a face value to a sheet frame index.
 * Prefer explicit faceMap in the manifest; otherwise assume frame 0 = face 1.
 */
function settleFrameIndex(sheet, face) {
  const frames = sheet.frames || 1;
  if (sheet.faceMap && typeof sheet.faceMap === 'object') {
    const mapped = sheet.faceMap[face] ?? sheet.faceMap[String(face)];
    if (typeof mapped === 'number' && Number.isFinite(mapped)) {
      return ((mapped % frames) + frames) % frames;
    }
  }
  return ((face - 1) % frames + frames) % frames;
}

function createSheetDieElement(sheet, diceType) {
  const displayPx = DIE_DISPLAY_PX;

  // Per-face PNG packs: use <img> so high-res art scales cleanly
  if (sheet.layout === 'frames' && Array.isArray(sheet.frameUrls)) {
    const img = document.createElement('img');
    img.className = 'die-sprite sheet frames';
    img.alt = diceType;
    img.draggable = false;
    img.width = displayPx;
    img.height = displayPx;
    img.src = sheet.frameUrls[0];
    return img;
  }

  const el = document.createElement('div');
  el.className = 'die-sprite sheet';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', diceType);
  el.style.width = `${displayPx}px`;
  el.style.height = `${displayPx}px`;
  el.style.backgroundImage = `url("${sheet.imageUrl}")`;
  el.style.backgroundRepeat = 'no-repeat';
  if (sheet.layout === 'grid') {
    el.style.backgroundSize = `${sheet.columns * displayPx}px ${sheet.rows * displayPx}px`;
  } else {
    el.style.backgroundSize = `${sheet.frames * displayPx}px ${displayPx}px`;
  }
  setSheetFrame(el, sheet, 0, displayPx);
  return el;
}

function startSheetPlayback(el, sheet, durationMs) {
  const fps = Math.max(1, sheet.fps || 12);
  const frameMs = 1000 / fps;
  const start = performance.now();
  let rafId = null;
  let stopped = false;

  const tick = (now) => {
    if (stopped) return;
    const elapsed = now - start;
    const frame = Math.floor(elapsed / frameMs) % sheet.frames;
    setSheetFrame(el, sheet, frame);
    if (elapsed >= durationMs) return;
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    if (rafId != null) cancelAnimationFrame(rafId);
  };
}

function createStillDieElement(diceType) {
  const img = document.createElement('img');
  img.className = 'die-sprite still';
  img.alt = diceType;
  img.draggable = false;

  const candidates = resolveDieImageCandidates(diceType);
  let idx = 0;

  const tryNext = () => {
    if (idx >= candidates.length) {
      img.remove();
      return;
    }
    img.src = candidates[idx++];
  };

  img.addEventListener('error', tryNext);
  tryNext();
  return img;
}

async function refreshUploadedDieTypes() {
  uploadedDieTypes.clear();
  if (!roomOwnerId) return;
  await Promise.all(DIE_TYPES.map(async (type) => {
    try {
      const res = await fetch(
        `${window.location.origin}/api/dice-art/${encodeURIComponent(roomOwnerId)}/${type}`,
        { method: 'HEAD' }
      );
      // Some servers may not support HEAD — fall back to GET range via GET
      if (res.ok) {
        uploadedDieTypes.add(type);
        return;
      }
    } catch { /* try GET below */ }
    try {
      const res = await fetch(
        `${window.location.origin}/api/dice-art/${encodeURIComponent(roomOwnerId)}/${type}`,
        { method: 'GET' }
      );
      if (res.ok) uploadedDieTypes.add(type);
    } catch { /* no upload for this type */ }
  }));
}

function clearDieContainer() {
  const container = document.getElementById('die-animation-container');
  if (container) container.innerHTML = '';
}

function cancelRollTimers() {
  clearTimeout(rollHideTimeout);
  clearTimeout(rollFadeTimeout);
  clearTimeout(rollTumbleTimeout);
  clearTimeout(rollSettleTimeout);
  rollHideTimeout = null;
  rollFadeTimeout = null;
  rollTumbleTimeout = null;
  rollSettleTimeout = null;
  if (cancelSheetAnim) {
    cancelSheetAnim();
    cancelSheetAnim = null;
  }
}

function applyRollPosition(position) {
  const display = document.getElementById('roll-display');
  if (!display) return;
  display.classList.remove(
    'roll-pos-center',
    'roll-pos-top-left',
    'roll-pos-top-right',
    'roll-pos-bottom-left',
    'roll-pos-bottom-right'
  );
  const pos = position || 'center';
  display.classList.add(`roll-pos-${pos}`);
}

function scheduleRollHide(display, seq) {
  rollHideTimeout = setTimeout(() => {
    if (seq !== rollSeq) return;
    display.classList.remove('show');
    display.classList.add('hide');
    rollFadeTimeout = setTimeout(() => {
      if (seq !== rollSeq) return;
      display.classList.add('hidden');
      display.classList.remove('hide');
      clearDieContainer();
    }, FADE_MS);
  }, DISPLAY_MS);
}

function showOutcomeBanner(nat, animateReveal) {
  const outcome = document.getElementById('roll-outcome');
  if (!outcome) return;

  outcome.classList.remove('nat-20', 'nat-1', 'result-reveal', 'hidden');
  if (nat.isNat20) {
    outcome.textContent = 'CRITICAL SUCCESS';
    outcome.classList.add('nat-20');
    if (animateReveal) outcome.classList.add('result-reveal');
  } else if (nat.isNat1) {
    outcome.textContent = 'CRITICAL FAILURE';
    outcome.classList.add('nat-1');
    if (animateReveal) outcome.classList.add('result-reveal');
  } else {
    outcome.textContent = '';
    outcome.classList.add('hidden');
  }
}

function showResult(largeResult, rollDetails, rollData, nat, animateReveal) {
  largeResult.textContent = rollData.result;
  largeResult.classList.remove('nat-20', 'nat-1', 'result-reveal', 'hidden-result');
  if (nat.isNat20) largeResult.classList.add('nat-20');
  if (nat.isNat1) largeResult.classList.add('nat-1');
  if (animateReveal) largeResult.classList.add('result-reveal');

  showOutcomeBanner(nat, animateReveal);

  const modifierText = rollData.modifier !== 0 ? ` + ${rollData.modifier}` : '';
  const qty = rollData.quantity ?? 1;
  const type = rollData.diceType || '?';
  const rolls = Array.isArray(rollData.individualRolls) ? rollData.individualRolls.join(', ') : '';
  rollDetails.textContent = `Rolled ${qty}x ${type}: [${rolls}]${modifierText}`;
  rollDetails.classList.remove('hidden-result');
  if (animateReveal) rollDetails.classList.add('result-reveal');
}

function playRevealSound(nat) {
  if (nat.isNat20) audioPlayer.play('nat20');
  else if (nat.isNat1) audioPlayer.play('nat1');
  else audioPlayer.play('reveal');
}

async function displayRoll(rollData) {
  const seq = ++rollSeq;
  cancelRollTimers();
  clearDieContainer();

  const display = document.getElementById('roll-display');
  const label = display.querySelector('.roll-label');
  const largeResult = document.getElementById('large-result');
  const rollDetails = document.getElementById('roll-details');
  const dieContainer = document.getElementById('die-animation-container');

  applyRollPosition(rollAnimationPosition);

  label.textContent = rollData.label || '';
  largeResult.classList.remove('nat-20', 'nat-1', 'result-reveal');
  rollDetails.classList.remove('result-reveal');
  const outcomeEl = document.getElementById('roll-outcome');
  if (outcomeEl) {
    outcomeEl.textContent = '';
    outcomeEl.classList.add('hidden');
    outcomeEl.classList.remove('nat-20', 'nat-1', 'result-reveal');
  }

  const diceType = normalizeDiceType(rollData.diceType);
  const nat = detectNat(rollData, diceType);
  const useAnimation = rollAnimationEnabled && !!diceType && !!dieContainer;

  display.classList.remove('hidden', 'hide');
  display.classList.add('show');

  audioPlayer.play('roll');

  if (!useAnimation) {
    showResult(largeResult, rollDetails, rollData, nat, false);
    playRevealSound(nat);
    scheduleRollHide(display, seq);
    return;
  }

  largeResult.textContent = '';
  largeResult.classList.add('hidden-result');
  rollDetails.textContent = '';
  rollDetails.classList.add('hidden-result');

  const sheet = await loadSheetForDie(diceType);
  if (seq !== rollSeq) return;

  const shownFace = resolveShownFace(rollData, diceType);

  let die;
  if (sheet) {
    die = createSheetDieElement(sheet, diceType);
    dieContainer.appendChild(die);
    cancelSheetAnim = startSheetPlayback(die, sheet, TUMBLE_MS);
  } else {
    die = createStillDieElement(diceType);
    dieContainer.appendChild(die);
  }

  // Force reflow so CSS motion restarts
  void die.offsetWidth;
  die.classList.add('tumbling');

  rollTumbleTimeout = setTimeout(() => {
    if (seq !== rollSeq) return;
    if (cancelSheetAnim) {
      cancelSheetAnim();
      cancelSheetAnim = null;
    }
    if (sheet && die.classList.contains('sheet')) {
      setSheetFrame(die, sheet, settleFrameIndex(sheet, shownFace));
    }
    die.classList.remove('tumbling');
    die.classList.add('settling');
    playRevealSound(nat);

    rollSettleTimeout = setTimeout(() => {
      if (seq !== rollSeq) return;
      showResult(largeResult, rollDetails, rollData, nat, true);
      scheduleRollHide(display, seq);
    }, SETTLE_MS);
  }, TUMBLE_MS);
}

// ===================== HEALTH BAR SYSTEM =====================

const entities = {};
let overlaySettings = null;

// --- Socket Listeners ---

socket.on('broadcast_entity_list', (entityList) => {
  const currentIds = new Set(Object.keys(entities));
  const newIds = new Set();

  entityList.forEach(e => {
    newIds.add(e.id);
    if (entities[e.id]) {
      entities[e.id].name = e.name;
      entities[e.id].hpMax = e.hpMax;
      if (entities[e.id].hp !== e.hp) {
        entities[e.id].previousHp = entities[e.id].hp;
        entities[e.id].hp = e.hp;
      }
      entities[e.id].type = e.type;
      if (e.playerName) entities[e.id].playerName = e.playerName;
      if (e.authProvider) entities[e.id].authProvider = e.authProvider;
    } else {
      entities[e.id] = {
        name: e.name,
        hp: e.hp,
        hpMax: e.hpMax,
        previousHp: e.hp,
        type: e.type,
        playerName: e.playerName || null,
        authProvider: e.authProvider || null
      };
    }
  });

  currentIds.forEach(id => {
    if (!newIds.has(id)) {
      removeEntityBar(id);
      delete entities[id];
    }
  });

  renderAllBars();
});

socket.on('broadcast_hp_update', (data) => {
  const { id, name, hp, hpMax, type, playerName, authProvider } = data;
  if (entities[id]) {
    entities[id].previousHp = entities[id].hp;
    entities[id].name = name;
    entities[id].hp = hp;
    entities[id].hpMax = hpMax;
    if (playerName) entities[id].playerName = playerName;
    if (authProvider) entities[id].authProvider = authProvider;
  } else {
    entities[id] = { name, hp, hpMax, previousHp: hp, type, playerName: playerName || null, authProvider: authProvider || null };
  }
  renderAllBars();
  animateBar(id);
});

socket.on('overlay_settings_update', (data) => {
  overlaySettings = data.settings || data;
  applySettings();
  renderAllBars();
});

// --- Rendering ---

function renderAllBars() {
  const partyContainer = document.querySelector('#party-group .group-bars');
  const enemyContainer = document.querySelector('#enemy-group .group-bars');
  const overlay = document.getElementById('health-bar-overlay');

  if (!partyContainer || !enemyContainer || !overlay) return;

  if (!overlaySettings || !overlaySettings.enabled) {
    overlay.classList.remove('visible');
    return;
  }
  overlay.classList.add('visible');

  const hidden = new Set(overlaySettings.hiddenEntities || []);

  const allPlayers = Object.entries(entities)
    .filter(([id, e]) => e.type === 'player' && !hidden.has(id));
  const allMonsters = Object.entries(entities)
    .filter(([id, e]) => e.type === 'monster' && !hidden.has(id));

  // Each group can display up to 10 bars independently
  const maxPerGroup = 10;
  const visiblePlayers = allPlayers.slice(0, maxPerGroup);
  const visibleMonsters = allMonsters.slice(0, maxPerGroup);

  document.getElementById('party-group').classList.toggle('has-entities', visiblePlayers.length > 0);
  document.getElementById('enemy-group').classList.toggle('has-entities', visibleMonsters.length > 0);

  syncBars(partyContainer, visiblePlayers);
  syncBars(enemyContainer, visibleMonsters);
}

function syncBars(container, entityEntries) {
  const existingMap = {};
  container.querySelectorAll('.health-bar-entity').forEach(bar => {
    existingMap[bar.dataset.entityId] = bar;
  });

  const newIds = new Set(entityEntries.map(([id]) => id));

  // Remove bars no longer visible
  Object.keys(existingMap).forEach(id => {
    if (!newIds.has(id)) {
      const bar = existingMap[id];
      bar.classList.add('removing');
      setTimeout(() => bar.remove(), 400);
    }
  });

  // Create or update
  entityEntries.forEach(([id, entity]) => {
    let bar = existingMap[id];
    if (!bar) {
      bar = createBarElement(id);
      container.appendChild(bar);
      requestAnimationFrame(() => bar.classList.add('entered'));
    }
    updateBarElement(bar, entity);
  });
}

function createBarElement(id) {
  const bar = document.createElement('div');
  bar.className = 'health-bar-entity';
  bar.dataset.entityId = id;
  bar.innerHTML = `
    <div class="health-bar-name"></div>
    <div class="health-bar-track">
      <div class="health-bar-ghost"></div>
      <div class="health-bar-fill"></div>
      <div class="health-bar-numbers"></div>
    </div>
    <div class="health-bar-player-tag"></div>
  `;
  return bar;
}

function updateBarElement(bar, entity) {
  const hpPct = entity.hpMax > 0 ? Math.max(0, Math.min(100, (entity.hp / entity.hpMax) * 100)) : 0;
  const prevPct = entity.hpMax > 0 ? Math.max(0, Math.min(100, ((entity.previousHp ?? entity.hp) / entity.hpMax) * 100)) : 0;

  const nameEl = bar.querySelector('.health-bar-name');
  const fillEl = bar.querySelector('.health-bar-fill');
  const ghostEl = bar.querySelector('.health-bar-ghost');
  const numbersEl = bar.querySelector('.health-bar-numbers');

  nameEl.textContent = entity.name;
  nameEl.style.display = overlaySettings?.showNames !== false ? '' : 'none';
  nameEl.style.color = entity.type === 'player'
    ? (overlaySettings?.playerNameColor || '#ffffff')
    : (overlaySettings?.monsterNameColor || '#ffffff');

  numbersEl.textContent = `${entity.hp} / ${entity.hpMax}`;
  numbersEl.style.display = overlaySettings?.showHpNumbers !== false ? '' : 'none';

  const color = interpolateColor(hpPct);
  fillEl.style.width = `${hpPct}%`;
  fillEl.style.background = color;
  fillEl.style.boxShadow = `0 0 8px ${color}55`;

  ghostEl.style.width = `${prevPct}%`;
  ghostEl.style.background = overlaySettings?.ghostBarColor || '#f0c760';

  const playerTagEl = bar.querySelector('.health-bar-player-tag');
  if (entity.type === 'player' && entity.playerName) {
    const iconClass = getAuthProviderIcon(entity.authProvider);
    const iconHtml = iconClass ? `<i class="${iconClass} player-tag-icon"></i> ` : '';
    playerTagEl.innerHTML = `${iconHtml}Player: ${escapeHtmlObs(entity.playerName)}`;
    playerTagEl.style.display = overlaySettings?.showNames !== false ? 'block' : 'none';
  } else {
    playerTagEl.style.display = 'none';
  }

  bar.classList.toggle('dead', entity.hp <= 0);
}

function animateBar(id) {
  const bar = document.querySelector(`.health-bar-entity[data-entity-id="${CSS.escape(id)}"]`);
  if (!bar) return;

  const entity = entities[id];
  if (!entity) return;

  const ghostEl = bar.querySelector('.health-bar-ghost');
  const prevPct = entity.hpMax > 0 ? Math.max(0, Math.min(100, ((entity.previousHp ?? entity.hp) / entity.hpMax) * 100)) : 0;
  const hpPct = entity.hpMax > 0 ? Math.max(0, Math.min(100, (entity.hp / entity.hpMax) * 100)) : 0;

  if (entity.previousHp > entity.hp) {
    // Damage: ghost bar holds, then drains
    ghostEl.style.transition = 'none';
    ghostEl.style.width = `${prevPct}%`;
    setTimeout(() => {
      ghostEl.style.transition = 'width 0.8s ease-out';
      ghostEl.style.width = `${hpPct}%`;
      setTimeout(() => { entity.previousHp = entity.hp; }, 900);
    }, 500);
  } else {
    // Healing: sync immediately
    entity.previousHp = entity.hp;
    ghostEl.style.transition = 'width 0.3s ease';
    ghostEl.style.width = `${hpPct}%`;
  }

  bar.classList.add('hp-changed');
  setTimeout(() => bar.classList.remove('hp-changed'), 600);
}

function removeEntityBar(id) {
  const bar = document.querySelector(`.health-bar-entity[data-entity-id="${CSS.escape(id)}"]`);
  if (bar) {
    bar.classList.add('removing');
    setTimeout(() => bar.remove(), 400);
  }
}

// --- Auth Provider Icon Mapping ---

const AUTH_PROVIDER_ICONS = {
  twitch: 'fa-brands fa-twitch',
  discord: 'fa-brands fa-discord',
  google: 'fa-brands fa-google',
  youtube: 'fa-brands fa-youtube'
};

function getAuthProviderIcon(provider) {
  return AUTH_PROVIDER_ICONS[provider] || 'fa-solid fa-user';
}

function escapeHtmlObs(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// --- Color Interpolation ---

function interpolateColor(percent) {
  const primary = overlaySettings?.primaryColor || '#f0a500';
  const low = overlaySettings?.lowHpColor || '#c41e3a';

  if (percent > 50) return primary;
  if (percent > 25) return blendColors(primary, low, (50 - percent) / 25);
  return low;
}

function blendColors(c1, c2, t) {
  const r1 = parseInt(c1.slice(1, 3), 16), g1 = parseInt(c1.slice(3, 5), 16), b1 = parseInt(c1.slice(5, 7), 16);
  const r2 = parseInt(c2.slice(1, 3), 16), g2 = parseInt(c2.slice(3, 5), 16), b2 = parseInt(c2.slice(5, 7), 16);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

// --- Apply Settings ---

function applySettings() {
  if (!overlaySettings) return;

  const overlay = document.getElementById('health-bar-overlay');
  if (!overlay) return;

  overlay.style.opacity = (overlaySettings.opacity ?? 100) / 100;

  const font = overlaySettings.fontFamily || 'Segoe UI';
  const size = overlaySettings.fontSize || 16;
  overlay.style.fontFamily = `'${font}', sans-serif`;
  overlay.style.setProperty('--hb-font-size', `${size}px`);

  // Position classes for each group
  const partyGroup = document.getElementById('party-group');
  const enemyGroup = document.getElementById('enemy-group');

  if (partyGroup) {
    const hadEntities = partyGroup.classList.contains('has-entities');
    partyGroup.className = `health-group pos-${overlaySettings.partyPosition || 'top-left'}`;
    partyGroup.id = 'party-group';
    if (hadEntities) partyGroup.classList.add('has-entities');
  }
  if (enemyGroup) {
    const hadEntities = enemyGroup.classList.contains('has-entities');
    enemyGroup.className = `health-group pos-${overlaySettings.enemyPosition || 'top-right'}`;
    enemyGroup.id = 'enemy-group';
    if (hadEntities) enemyGroup.classList.add('has-entities');
  }

  // Header styling
  const headerColor = overlaySettings.headerColor || '#f0a500';
  const headerFont = overlaySettings.headerFont || 'Segoe UI';
  const headerFontSize = overlaySettings.headerFontSize || 18;
  overlay.style.setProperty('--hb-header-color', headerColor);
  overlay.style.setProperty('--hb-header-font-size', `${headerFontSize}px`);
  document.querySelectorAll('.group-label').forEach(label => {
    label.style.fontFamily = `'${headerFont}', sans-serif`;
  });

  // Roll effects
  rollAnimationEnabled = overlaySettings.rollAnimationEnabled !== false;
  rollAnimationPosition = overlaySettings.rollAnimationPosition || 'center';
  // URL ?diceTheme= overrides room settings (handy for OBS browser-source testing)
  const nextTheme = themeFromUrl || overlaySettings.diceTheme || 'default';
  if (nextTheme !== diceTheme) {
    sheetManifestCache.clear();
  }
  diceTheme = nextTheme;
  console.log('[OBS dice] theme =', diceTheme);
  applyRollPosition(rollAnimationPosition);
  audioPlayer.setEnabled(overlaySettings.rollSoundEnabled !== false);
  audioPlayer.setVolume(overlaySettings.rollSoundVolume ?? 50);

  const soundsVersion = overlaySettings.soundsVersion ?? 0;
  if (lastSoundsVersion === null || soundsVersion !== lastSoundsVersion) {
    lastSoundsVersion = soundsVersion;
    if (roomOwnerId) {
      audioPlayer.loadSounds(roomOwnerId);
    } else {
      resolveOwnerId();
    }
  }

  const diceArtVersion = overlaySettings.diceArtVersion ?? 0;
  if (lastDiceArtVersion === null || diceArtVersion !== lastDiceArtVersion) {
    lastDiceArtVersion = diceArtVersion;
    if (roomOwnerId) {
      refreshUploadedDieTypes();
    } else {
      resolveOwnerId();
    }
  }

  // Player tag styling
  const playerTagFont = overlaySettings.playerTagFont || 'Segoe UI';
  const playerTagFontSize = overlaySettings.playerTagFontSize || 12;
  const playerTagColor = overlaySettings.playerTagColor || '#aaaaaa';
  overlay.style.setProperty('--hb-player-tag-font-size', `${playerTagFontSize}px`);
  overlay.style.setProperty('--hb-player-tag-color', playerTagColor);
  document.querySelectorAll('.health-bar-player-tag').forEach(tag => {
    tag.style.fontFamily = `'${playerTagFont}', sans-serif`;
  });
}
