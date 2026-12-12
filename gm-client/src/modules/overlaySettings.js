// Overlay Settings — GM controls for OBS health bar overlay
import DOMPurify from 'dompurify';

const API_URL = `${window.location.origin}/api`;

const DEFAULTS = {
  enabled: false,
  showNames: true,
  showHpNumbers: true,
  partyPosition: 'top-left',
  enemyPosition: 'top-right',
  opacity: 100,
  fontFamily: 'Segoe UI',
  fontSize: 16,
  primaryColor: '#f0a500',
  lowHpColor: '#c41e3a',
  ghostBarColor: '#f0c760',
  headerColor: '#f0a500',
  headerFont: 'Segoe UI',
  headerFontSize: 18,
  monsterNameColor: '#ffffff',
  playerNameColor: '#ffffff',
  playerTagFont: 'Segoe UI',
  playerTagFontSize: 12,
  playerTagColor: '#aaaaaa',
  rollSoundEnabled: true,
  rollSoundVolume: 50,
  rollAnimationEnabled: true,
  rollAnimationPosition: 'center',
  soundsVersion: 0,
  diceTheme: 'tempest',
  diceArtVersion: 0,
  hiddenEntities: []
};

/** Theme folder names under obs-client/dice/ — add new packs here after dropping files */
const KNOWN_DICE_THEMES = [
  { value: 'default', label: 'Default (placeholders)' },
  { value: 'tempest', label: 'Tempest Runes (d20)' }
];

const DIE_ART_TYPES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];

const FONT_OPTIONS = [
  { value: 'Segoe UI', label: 'Segoe UI', style: "font-family: 'Segoe UI', sans-serif" },
  { value: 'Press Start 2P', label: 'Press Start 2P', style: "font-family: 'Press Start 2P', cursive; font-size: 0.7em" },
  { value: 'Rajdhani', label: 'Rajdhani', style: "font-family: 'Rajdhani', sans-serif" },
  { value: 'Oswald', label: 'Oswald', style: "font-family: 'Oswald', sans-serif" },
  { value: 'Bebas Neue', label: 'Bebas Neue', style: "font-family: 'Bebas Neue', cursive" },
  { value: 'Cinzel', label: 'Cinzel', style: "font-family: 'Cinzel', serif" }
];

export class OverlaySettings {
  constructor(socket, getRoomCode, getMonsters) {
    this.socket = socket;
    this.getRoomCode = getRoomCode;
    this.getMonsters = getMonsters || (() => []);
    this.roomId = null;
    this.settings = { ...DEFAULTS, hiddenEntities: [...DEFAULTS.hiddenEntities] };
    this.saveTimer = null;
    this.entities = [];
    this.init();
  }

  init() {
    this.buildPanel();
    this.setupToolbarToggle();
    this.setupEntityListListener();
  }

  setRoomId(roomId) {
    this.roomId = roomId;
    if (roomId) {
      this.loadFromDatabase();
    } else {
      this.settings = { ...DEFAULTS, hiddenEntities: [...DEFAULTS.hiddenEntities] };
      this.entities = [];
      this.updateControls();
      this.renderEntityList();
    }
  }

  async loadFromDatabase() {
    if (!this.roomId) return;
    try {
      const response = await fetch(`${API_URL}/rooms/${this.roomId}/overlay-settings`, {
        credentials: 'include'
      });
      if (response.ok) {
        const dbSettings = await response.json();
        this.settings = {
          ...DEFAULTS,
          ...dbSettings,
          hiddenEntities: Array.isArray(dbSettings.hiddenEntities) ? [...dbSettings.hiddenEntities] : []
        };
      }
    } catch (error) {
      console.error('Failed to load overlay settings:', error);
    }
    this.updateControls();
    this.emitSettings();
    document.dispatchEvent(new CustomEvent('monster-bar-visibility'));
  }

  async saveToDatabase() {
    if (!this.roomId) return;
    try {
      await fetch(`${API_URL}/rooms/${this.roomId}/overlay-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(this.settings)
      });
    } catch (error) {
      console.error('Failed to save overlay settings:', error);
    }
  }

  emitSettings() {
    if (this.socket && this.getRoomCode) {
      const roomCode = this.getRoomCode();
      if (roomCode) {
        this.socket.emit('overlay_settings_update', {
          roomCode,
          settings: this.settings
        });
      }
    }
  }

  onSettingChanged() {
    this.updateHealthBarsButton();
    this.emitSettings();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveToDatabase(), 500);
  }

  setupEntityListListener() {
    if (!this.socket) return;
    this.socket.on('broadcast_entity_list', (entities) => {
      this.entities = entities || [];
      this.renderEntityList();
    });
    this.socket.on('broadcast_hp_update', (entity) => {
      const idx = this.entities.findIndex(e => e.id === entity.id);
      if (idx >= 0) {
        this.entities[idx] = { ...this.entities[idx], ...entity };
      } else {
        this.entities.push(entity);
      }
      this.renderEntityList();
    });
  }

  setupToolbarToggle() {
    const btn = document.getElementById('overlay-settings-btn');
    const dropdown = document.getElementById('overlay-settings-dropdown');
    if (!btn || !dropdown) return;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = dropdown.classList.contains('open');
      document.querySelectorAll('.toolbar-dropdown.open').forEach(d => d.classList.remove('open'));
      document.querySelectorAll('.toolbar-btn.active').forEach(b => b.classList.remove('active'));
      if (!isOpen) {
        dropdown.classList.add('open');
        btn.classList.add('active');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#overlay-settings-toolbar-item')) {
        dropdown.classList.remove('open');
        btn.classList.remove('active');
      }
    });

    const healthBtn = document.getElementById('health-bars-btn');
    if (healthBtn) {
      healthBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleHealthBars();
      });
    }
    this.updateHealthBarsButton();
  }

  toggleHealthBars() {
    this.settings.enabled = !this.settings.enabled;
    this.updateControls();
    this.onSettingChanged();
    if (this.settings.enabled) this.syncOverlay();
  }

  isMonsterBarHidden(id) {
    return (this.settings.hiddenEntities || []).map(String).includes(String(id));
  }

  toggleMonsterBar(id) {
    const key = String(id);
    if (!Array.isArray(this.settings.hiddenEntities)) this.settings.hiddenEntities = [];
    const hiddenIds = this.settings.hiddenEntities.map(String);
    const idx = hiddenIds.indexOf(key);
    if (idx >= 0) {
      this.settings.hiddenEntities.splice(idx, 1);
    } else {
      this.settings.hiddenEntities.push(key);
    }
    this.renderEntityList();
    this.onSettingChanged();
    document.dispatchEvent(new CustomEvent('monster-bar-visibility'));
    return this.isMonsterBarHidden(key);
  }

  updateHealthBarsButton() {
    const healthBtn = document.getElementById('health-bars-btn');
    if (!healthBtn) return;
    const on = !!this.settings.enabled;
    healthBtn.classList.toggle('toolbar-btn-on', on);
    healthBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    healthBtn.title = on
      ? 'Health bars are showing on the overlay'
      : 'Health bars are hidden on the overlay';
  }

  buildPanel() {
    const panel = document.getElementById('overlay-settings-panel');
    if (!panel) return;

    panel.innerHTML = `
      <div class="overlay-settings-grid">
        <!-- Toggles -->
        <div class="settings-group">
          <h4><i class="fa-solid fa-toggle-on"></i> Display</h4>
          <div class="setting-row">
            <label for="overlay-enabled">Enable Health Bars</label>
            <label class="toggle-switch">
              <input type="checkbox" id="overlay-enabled">
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="setting-row">
            <label for="overlay-show-names">Show Names</label>
            <label class="toggle-switch">
              <input type="checkbox" id="overlay-show-names" checked>
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="setting-row">
            <label for="overlay-show-hp">Show HP Numbers</label>
            <label class="toggle-switch">
              <input type="checkbox" id="overlay-show-hp" checked>
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>

        <!-- Layout — Position Pickers -->
        <div class="settings-group">
          <h4><i class="fa-solid fa-arrows-up-down-left-right"></i> Layout</h4>
          <div class="setting-row">
            <label>Party Position</label>
            <div class="position-picker" id="party-position-picker">
              <div class="position-rect">
                <button type="button" class="position-dot" data-value="top-left" title="Top Left"></button>
                <button type="button" class="position-dot" data-value="top-right" title="Top Right"></button>
                <button type="button" class="position-dot" data-value="bottom-left" title="Bottom Left"></button>
                <button type="button" class="position-dot" data-value="bottom-right" title="Bottom Right"></button>
              </div>
            </div>
          </div>
          <div class="setting-row">
            <label>Enemy Position</label>
            <div class="position-picker" id="enemy-position-picker">
              <div class="position-rect">
                <button type="button" class="position-dot" data-value="top-left" title="Top Left"></button>
                <button type="button" class="position-dot" data-value="top-right" title="Top Right"></button>
                <button type="button" class="position-dot" data-value="bottom-left" title="Bottom Left"></button>
                <button type="button" class="position-dot" data-value="bottom-right" title="Bottom Right"></button>
              </div>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-opacity">Opacity: <span id="overlay-opacity-value">100%</span></label>
            <input type="range" id="overlay-opacity" min="10" max="100" value="100" step="5">
          </div>
        </div>

        <!-- Typography -->
        <div class="settings-group">
          <h4><i class="fa-solid fa-font"></i> Typography</h4>
          <div class="setting-row setting-row-stacked">
            <label for="overlay-font-family">Bar Font</label>
            <select id="overlay-font-family">
              ${FONT_OPTIONS.map(f =>
                `<option value="${f.value}" style="${f.style}">${f.label}</option>`
              ).join('')}
            </select>
            <div class="font-preview" id="overlay-font-preview">
              <span>Goblin King — HP 45/120</span>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-font-size">Bar Size: <span id="overlay-font-size-value">16px</span></label>
            <input type="range" id="overlay-font-size" min="12" max="32" value="16" step="1">
          </div>
          <div class="setting-row setting-row-stacked">
            <label for="overlay-header-font">Header Font</label>
            <select id="overlay-header-font">
              ${FONT_OPTIONS.map(f =>
                `<option value="${f.value}" style="${f.style}">${f.label}</option>`
              ).join('')}
            </select>
          </div>
          <div class="setting-row">
            <label for="overlay-header-font-size">Header Size: <span id="overlay-header-font-size-label">18px</span></label>
            <input type="range" id="overlay-header-font-size" min="10" max="48" step="1" value="18">
          </div>
          <div class="setting-row setting-row-stacked">
            <label for="overlay-player-tag-font">Player Tag Font</label>
            <select id="overlay-player-tag-font">
              ${FONT_OPTIONS.map(f =>
                `<option value="${f.value}" style="${f.style}">${f.label}</option>`
              ).join('')}
            </select>
          </div>
          <div class="setting-row">
            <label for="overlay-player-tag-font-size">Player Tag Size: <span id="overlay-player-tag-font-size-label">12px</span></label>
            <input type="range" id="overlay-player-tag-font-size" min="8" max="24" step="1" value="12">
          </div>
        </div>

        <!-- Colors -->
        <div class="settings-group">
          <h4><i class="fa-solid fa-palette"></i> Colors</h4>
          <div class="setting-row">
            <label for="overlay-primary-color">Primary Bar</label>
            <div class="color-picker-wrapper">
              <input type="color" id="overlay-primary-color" value="#f0a500">
              <span class="color-hex" id="overlay-primary-color-hex">#f0a500</span>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-low-hp-color">Low HP</label>
            <div class="color-picker-wrapper">
              <input type="color" id="overlay-low-hp-color" value="#c41e3a">
              <span class="color-hex" id="overlay-low-hp-color-hex">#c41e3a</span>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-ghost-color">Ghost Bar</label>
            <div class="color-picker-wrapper">
              <input type="color" id="overlay-ghost-color" value="#f0c760">
              <span class="color-hex" id="overlay-ghost-color-hex">#f0c760</span>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-header-color">Header Text</label>
            <div class="color-picker-wrapper">
              <input type="color" id="overlay-header-color" value="#f0a500">
              <span class="color-hex" id="overlay-header-color-hex">#f0a500</span>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-monster-name-color">Monster Names</label>
            <div class="color-picker-wrapper">
              <input type="color" id="overlay-monster-name-color" value="#ffffff">
              <span class="color-hex" id="overlay-monster-name-color-hex">#ffffff</span>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-player-name-color">Player Names</label>
            <div class="color-picker-wrapper">
              <input type="color" id="overlay-player-name-color" value="#ffffff">
              <span class="color-hex" id="overlay-player-name-color-hex">#ffffff</span>
            </div>
          </div>
          <div class="setting-row">
            <label for="overlay-player-tag-color">Player Tag</label>
            <div class="color-picker-wrapper">
              <input type="color" id="overlay-player-tag-color" value="#aaaaaa">
              <span class="color-hex" id="overlay-player-tag-color-hex">#aaaaaa</span>
            </div>
          </div>
        </div>

        <!-- Roll Effects -->
        <div class="settings-group">
          <h4><i class="fa-solid fa-dice-d20"></i> Roll Effects</h4>
          <div class="setting-row">
            <label for="overlay-roll-animation">Roll Animation</label>
            <label class="toggle-switch">
              <input type="checkbox" id="overlay-roll-animation" checked>
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="setting-row">
            <label for="overlay-roll-sound">Enable Roll Sound</label>
            <label class="toggle-switch">
              <input type="checkbox" id="overlay-roll-sound" checked>
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="setting-row">
            <label for="overlay-roll-volume">Volume: <span id="overlay-roll-volume-value">50%</span></label>
            <input type="range" id="overlay-roll-volume" min="0" max="100" value="50" step="5">
          </div>
          <div class="setting-row setting-row-stacked">
            <label for="overlay-roll-position">Animation Position</label>
            <select id="overlay-roll-position">
              <option value="center">Center</option>
              <option value="top-left">Top Left</option>
              <option value="top-right">Top Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="bottom-right">Bottom Right</option>
            </select>
          </div>
          <div class="setting-row setting-row-stacked">
            <label for="overlay-dice-theme">Dice Theme</label>
            <select id="overlay-dice-theme">
              ${KNOWN_DICE_THEMES.map(t =>
                `<option value="${t.value}">${t.label}</option>`
              ).join('')}
            </select>
          </div>
          <div class="sound-upload-list" id="sound-upload-list">
            ${['roll', 'reveal', 'nat20', 'nat1'].map(slot => {
              const labels = { roll: 'Roll Sound', reveal: 'Reveal Sound', nat20: 'Nat 20 Sound', nat1: 'Nat 1 Sound' };
              return `
              <div class="sound-upload-row" data-slot="${slot}">
                <div class="sound-upload-meta">
                  <span class="sound-upload-label">${labels[slot]}</span>
                  <span class="sound-upload-status" id="sound-status-${slot}">No file</span>
                </div>
                <div class="sound-upload-actions">
                  <input type="file" id="sound-file-${slot}" accept="audio/mpeg,audio/ogg,audio/wav,audio/*" hidden>
                  <button type="button" class="overlay-action-btn sound-upload-btn" data-slot="${slot}" title="Upload">
                    <i class="fa-solid fa-upload"></i>
                  </button>
                  <button type="button" class="overlay-action-btn sound-clear-btn" data-slot="${slot}" title="Clear" disabled>
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </div>
              </div>`;
            }).join('')}
          </div>
          <div class="sound-upload-list" id="dice-art-upload-list">
            <p class="entity-list-empty" style="margin: 8px 0 4px;">Custom die art (overrides theme)</p>
            ${DIE_ART_TYPES.map(dieType => `
              <div class="sound-upload-row" data-die-type="${dieType}">
                <div class="sound-upload-meta">
                  <span class="sound-upload-label">${dieType.toUpperCase()}</span>
                  <span class="sound-upload-status" id="dice-art-status-${dieType}">No file</span>
                </div>
                <div class="sound-upload-actions">
                  <input type="file" id="dice-art-file-${dieType}" accept="image/png,image/webp,image/jpeg,image/svg+xml,image/*" hidden>
                  <button type="button" class="overlay-action-btn dice-art-upload-btn" data-die-type="${dieType}" title="Upload">
                    <i class="fa-solid fa-upload"></i>
                  </button>
                  <button type="button" class="overlay-action-btn dice-art-clear-btn" data-die-type="${dieType}" title="Clear" disabled>
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </div>
              </div>`).join('')}
          </div>
        </div>

        <!-- Visible Entities -->
        <div class="settings-group">
          <h4><i class="fa-solid fa-eye"></i> Visible Entities</h4>
          <div id="entity-list-container" class="entity-list-container">
            <p class="entity-list-empty">No entities in room yet</p>
          </div>
        </div>

        <!-- Save / Load / Sync -->
        <div class="settings-group">
          <div class="settings-button-row">
            <button id="overlay-save-defaults-btn" class="overlay-action-btn" type="button" title="Save current settings as your account default">
              <i class="fa-solid fa-floppy-disk"></i> Save as Default
            </button>
            <button id="overlay-load-defaults-btn" class="overlay-action-btn" type="button" title="Load your saved default settings into this room">
              <i class="fa-solid fa-download"></i> Load Saved Settings
            </button>
          </div>
          <button id="overlay-sync-btn" class="overlay-sync-btn" type="button">
            <i class="fa-solid fa-arrows-rotate"></i> Sync Overlay
          </button>
        </div>
      </div>
    `;

    this.bindControls();
  }

  bindControls() {
    this.bindToggle('overlay-enabled', 'enabled');
    this.bindToggle('overlay-show-names', 'showNames');
    this.bindToggle('overlay-show-hp', 'showHpNumbers');

    this.bindPositionPicker('party-position-picker', 'partyPosition');
    this.bindPositionPicker('enemy-position-picker', 'enemyPosition');

    this.bindRange('overlay-opacity', 'opacity', (v) => {
      document.getElementById('overlay-opacity-value').textContent = `${v}%`;
    });

    const fontSelect = document.getElementById('overlay-font-family');
    if (fontSelect) {
      fontSelect.addEventListener('change', () => {
        this.settings.fontFamily = fontSelect.value;
        this.updateFontPreview();
        this.onSettingChanged();
      });
    }

    this.bindRange('overlay-font-size', 'fontSize', (v) => {
      document.getElementById('overlay-font-size-value').textContent = `${v}px`;
      this.updateFontPreview();
    });

    this.bindColor('overlay-primary-color', 'primaryColor', 'overlay-primary-color-hex');
    this.bindColor('overlay-low-hp-color', 'lowHpColor', 'overlay-low-hp-color-hex');
    this.bindColor('overlay-ghost-color', 'ghostBarColor', 'overlay-ghost-color-hex');
    this.bindColor('overlay-header-color', 'headerColor', 'overlay-header-color-hex');
    this.bindColor('overlay-monster-name-color', 'monsterNameColor', 'overlay-monster-name-color-hex');
    this.bindColor('overlay-player-name-color', 'playerNameColor', 'overlay-player-name-color-hex');
    this.bindColor('overlay-player-tag-color', 'playerTagColor', 'overlay-player-tag-color-hex');

    const headerFontSelect = document.getElementById('overlay-header-font');
    if (headerFontSelect) {
      headerFontSelect.addEventListener('change', () => {
        this.settings.headerFont = headerFontSelect.value;
        this.onSettingChanged();
      });
    }

    this.bindRange('overlay-header-font-size', 'headerFontSize', (v) => {
      document.getElementById('overlay-header-font-size-label').textContent = `${v}px`;
    });

    const playerTagFontSelect = document.getElementById('overlay-player-tag-font');
    if (playerTagFontSelect) {
      playerTagFontSelect.addEventListener('change', () => {
        this.settings.playerTagFont = playerTagFontSelect.value;
        this.onSettingChanged();
      });
    }

    this.bindRange('overlay-player-tag-font-size', 'playerTagFontSize', (v) => {
      document.getElementById('overlay-player-tag-font-size-label').textContent = `${v}px`;
    });

    this.bindToggle('overlay-roll-animation', 'rollAnimationEnabled');
    this.bindToggle('overlay-roll-sound', 'rollSoundEnabled');
    this.bindRange('overlay-roll-volume', 'rollSoundVolume', (v) => {
      document.getElementById('overlay-roll-volume-value').textContent = `${v}%`;
    });

    const rollPosition = document.getElementById('overlay-roll-position');
    if (rollPosition) {
      rollPosition.addEventListener('change', () => {
        this.settings.rollAnimationPosition = rollPosition.value;
        this.onSettingChanged();
      });
    }

    const diceTheme = document.getElementById('overlay-dice-theme');
    if (diceTheme) {
      diceTheme.addEventListener('change', () => {
        this.settings.diceTheme = diceTheme.value;
        this.onSettingChanged();
      });
    }

    this.bindSoundUploads();
    this.loadSoundStatuses();
    this.bindDiceArtUploads();
    this.loadDiceArtStatuses();

    const syncBtn = document.getElementById('overlay-sync-btn');
    if (syncBtn) {
      syncBtn.addEventListener('click', () => this.syncOverlay());
    }

    const saveDefaultsBtn = document.getElementById('overlay-save-defaults-btn');
    if (saveDefaultsBtn) {
      saveDefaultsBtn.addEventListener('click', () => this.saveDefaults());
    }

    const loadDefaultsBtn = document.getElementById('overlay-load-defaults-btn');
    if (loadDefaultsBtn) {
      loadDefaultsBtn.addEventListener('click', () => this.loadDefaults());
    }
  }

  async saveDefaults() {
    const btn = document.getElementById('overlay-save-defaults-btn');
    try {
      if (btn) btn.disabled = true;
      const { hiddenEntities, ...settingsToSave } = this.settings;
      const response = await fetch(`${API_URL}/users/me/overlay-defaults`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(settingsToSave)
      });
      if (response.ok) {
        if (btn) {
          btn.innerHTML = '<i class="fa-solid fa-check"></i> Saved!';
          setTimeout(() => { btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save as Default'; }, 2000);
        }
      } else if (response.status === 401) {
        alert('You must be logged in to save defaults.');
      } else {
        alert('Failed to save defaults.');
      }
    } catch (error) {
      console.error('Error saving overlay defaults:', error);
      alert('Failed to save defaults.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async loadDefaults() {
    const btn = document.getElementById('overlay-load-defaults-btn');
    try {
      if (btn) btn.disabled = true;
      const response = await fetch(`${API_URL}/users/me/overlay-defaults`, {
        credentials: 'include'
      });
      if (response.ok) {
        const defaults = await response.json();
        this.settings = {
          ...DEFAULTS,
          ...defaults,
          hiddenEntities: [...(this.settings.hiddenEntities || [])]
        };
        this.updateControls();
        this.onSettingChanged();
        if (btn) {
          btn.innerHTML = '<i class="fa-solid fa-check"></i> Loaded!';
          setTimeout(() => { btn.innerHTML = '<i class="fa-solid fa-download"></i> Load Saved Settings'; }, 2000);
        }
      } else if (response.status === 404) {
        alert('No saved defaults found. Save your current settings first.');
      } else if (response.status === 401) {
        alert('You must be logged in to load defaults.');
      } else {
        alert('Failed to load defaults.');
      }
    } catch (error) {
      console.error('Error loading overlay defaults:', error);
      alert('Failed to load defaults.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  syncOverlay() {
    const roomCode = this.getRoomCode();
    if (!this.socket || !roomCode) return;

    const monsters = this.getMonsters().map(m => ({
      id: m.id,
      name: m.name,
      hp: m.hp,
      hpMax: m.hpMax
    }));

    this.socket.emit('sync_entity_list', { roomCode, monsters });
    this.emitSettings();
  }

  bindSoundUploads() {
    document.querySelectorAll('.sound-upload-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const slot = btn.dataset.slot;
        const input = document.getElementById(`sound-file-${slot}`);
        if (input) input.click();
      });
    });

    document.querySelectorAll('.sound-clear-btn').forEach(btn => {
      btn.addEventListener('click', () => this.clearSound(btn.dataset.slot));
    });

    ['roll', 'reveal', 'nat20', 'nat1'].forEach(slot => {
      const input = document.getElementById(`sound-file-${slot}`);
      if (!input) return;
      input.addEventListener('change', () => {
        if (input.files?.[0]) {
          this.uploadSound(slot, input.files[0]);
          input.value = '';
        }
      });
    });
  }

  async loadSoundStatuses() {
    try {
      const response = await fetch(`${API_URL}/sounds/me`, { credentials: 'include' });
      if (!response.ok) return;
      const sounds = await response.json();
      const bySlot = Object.fromEntries((sounds || []).map(s => [s.slot, s]));
      ['roll', 'reveal', 'nat20', 'nat1'].forEach(slot => {
        this.updateSoundStatus(slot, bySlot[slot] || null);
      });
    } catch (error) {
      console.error('Failed to load sound statuses:', error);
    }
  }

  updateSoundStatus(slot, info) {
    const statusEl = document.getElementById(`sound-status-${slot}`);
    const clearBtn = document.querySelector(`.sound-clear-btn[data-slot="${slot}"]`);
    if (statusEl) {
      statusEl.textContent = info?.original_filename || 'No file';
      statusEl.classList.toggle('has-file', !!info);
    }
    if (clearBtn) clearBtn.disabled = !info;
  }

  bumpSoundsVersion() {
    this.settings.soundsVersion = (this.settings.soundsVersion || 0) + 1;
    this.onSettingChanged();
  }

  async uploadSound(slot, file) {
    const statusEl = document.getElementById(`sound-status-${slot}`);
    if (statusEl) statusEl.textContent = 'Uploading…';
    try {
      const form = new FormData();
      form.append('sound', file);
      const response = await fetch(`${API_URL}/sounds/${slot}`, {
        method: 'POST',
        credentials: 'include',
        body: form
      });
      if (response.status === 401) {
        alert('You must be logged in to upload sounds.');
        this.updateSoundStatus(slot, null);
        return;
      }
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        alert(err.error || 'Failed to upload sound.');
        await this.loadSoundStatuses();
        return;
      }
      const data = await response.json();
      this.updateSoundStatus(slot, data);
      this.bumpSoundsVersion();
    } catch (error) {
      console.error('Error uploading sound:', error);
      alert('Failed to upload sound.');
      await this.loadSoundStatuses();
    }
  }

  async clearSound(slot) {
    try {
      const response = await fetch(`${API_URL}/sounds/${slot}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (response.status === 401) {
        alert('You must be logged in to clear sounds.');
        return;
      }
      if (!response.ok && response.status !== 404) {
        alert('Failed to clear sound.');
        return;
      }
      this.updateSoundStatus(slot, null);
      this.bumpSoundsVersion();
    } catch (error) {
      console.error('Error clearing sound:', error);
      alert('Failed to clear sound.');
    }
  }

  bindDiceArtUploads() {
    document.querySelectorAll('.dice-art-upload-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const dieType = btn.dataset.dieType;
        const input = document.getElementById(`dice-art-file-${dieType}`);
        if (input) input.click();
      });
    });

    document.querySelectorAll('.dice-art-clear-btn').forEach(btn => {
      btn.addEventListener('click', () => this.clearDiceArt(btn.dataset.dieType));
    });

    DIE_ART_TYPES.forEach(dieType => {
      const input = document.getElementById(`dice-art-file-${dieType}`);
      if (!input) return;
      input.addEventListener('change', () => {
        if (input.files?.[0]) {
          this.uploadDiceArt(dieType, input.files[0]);
          input.value = '';
        }
      });
    });
  }

  async loadDiceArtStatuses() {
    try {
      const response = await fetch(`${API_URL}/dice-art/me`, { credentials: 'include' });
      if (!response.ok) return;
      const arts = await response.json();
      const byType = Object.fromEntries((arts || []).map(a => [a.die_type, a]));
      DIE_ART_TYPES.forEach(dieType => {
        this.updateDiceArtStatus(dieType, byType[dieType] || null);
      });
    } catch (error) {
      console.error('Failed to load dice art statuses:', error);
    }
  }

  updateDiceArtStatus(dieType, info) {
    const statusEl = document.getElementById(`dice-art-status-${dieType}`);
    const clearBtn = document.querySelector(`.dice-art-clear-btn[data-die-type="${dieType}"]`);
    if (statusEl) {
      statusEl.textContent = info?.original_filename || 'No file';
      statusEl.classList.toggle('has-file', !!info);
    }
    if (clearBtn) clearBtn.disabled = !info;
  }

  bumpDiceArtVersion() {
    this.settings.diceArtVersion = (this.settings.diceArtVersion || 0) + 1;
    this.onSettingChanged();
  }

  async uploadDiceArt(dieType, file) {
    const statusEl = document.getElementById(`dice-art-status-${dieType}`);
    if (statusEl) statusEl.textContent = 'Uploading…';
    try {
      const form = new FormData();
      form.append('image', file);
      const response = await fetch(`${API_URL}/dice-art/${dieType}`, {
        method: 'POST',
        credentials: 'include',
        body: form
      });
      if (response.status === 401) {
        alert('You must be logged in to upload die art.');
        this.updateDiceArtStatus(dieType, null);
        return;
      }
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        alert(err.error || 'Failed to upload die art.');
        await this.loadDiceArtStatuses();
        return;
      }
      const data = await response.json();
      this.updateDiceArtStatus(dieType, data);
      this.bumpDiceArtVersion();
    } catch (error) {
      console.error('Error uploading dice art:', error);
      alert('Failed to upload die art.');
      await this.loadDiceArtStatuses();
    }
  }

  async clearDiceArt(dieType) {
    try {
      const response = await fetch(`${API_URL}/dice-art/${dieType}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (response.status === 401) {
        alert('You must be logged in to clear die art.');
        return;
      }
      if (!response.ok && response.status !== 404) {
        alert('Failed to clear die art.');
        return;
      }
      this.updateDiceArtStatus(dieType, null);
      this.bumpDiceArtVersion();
    } catch (error) {
      console.error('Error clearing dice art:', error);
      alert('Failed to clear die art.');
    }
  }

  bindPositionPicker(pickerId, settingsKey) {
    const picker = document.getElementById(pickerId);
    if (!picker) return;
    picker.querySelectorAll('.position-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        picker.querySelectorAll('.position-dot').forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        this.settings[settingsKey] = dot.dataset.value;
        this.onSettingChanged();
      });
    });
  }

  bindToggle(id, key) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', () => {
      this.settings[key] = el.checked;
      this.onSettingChanged();
      if (key === 'enabled' && el.checked) this.syncOverlay();
    });
  }

  bindRange(id, key, onInput) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      this.settings[key] = Number(el.value);
      if (onInput) onInput(el.value);
      this.onSettingChanged();
    });
  }

  bindColor(id, key, hexId) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      this.settings[key] = el.value;
      const hexEl = document.getElementById(hexId);
      if (hexEl) hexEl.textContent = el.value;
      this.onSettingChanged();
    });
  }

  renderEntityList() {
    const container = document.getElementById('entity-list-container');
    if (!container) return;

    if (this.entities.length === 0) {
      container.innerHTML = '<p class="entity-list-empty">No entities in room yet</p>';
      return;
    }

    const players = this.entities.filter(e => e.type === 'player');
    const monsters = this.entities.filter(e => e.type === 'monster');
    const hiddenSet = new Set(this.settings.hiddenEntities || []);

    let html = '';
    if (players.length > 0) {
      html += '<div class="entity-group-label">Party</div>';
      players.forEach(e => {
        const isVisible = !hiddenSet.has(e.id);
        html += `
          <div class="entity-toggle-row">
            <span class="entity-toggle-name">${this.escapeHtml(e.name)}</span>
            <span class="entity-toggle-hp">${e.hp}/${e.hpMax}</span>
            <button type="button" class="entity-visibility-btn ${isVisible ? 'visible' : 'hidden'}"
              data-entity-id="${this.escapeAttr(e.id)}" title="${isVisible ? 'Hide' : 'Show'}">
              <i class="fa-solid ${isVisible ? 'fa-eye' : 'fa-eye-slash'}"></i>
            </button>
          </div>`;
      });
    }
    if (monsters.length > 0) {
      html += '<div class="entity-group-label">Enemies</div>';
      monsters.forEach(e => {
        const isVisible = !hiddenSet.has(e.id);
        html += `
          <div class="entity-toggle-row">
            <span class="entity-toggle-name">${this.escapeHtml(e.name)}</span>
            <span class="entity-toggle-hp">${e.hp}/${e.hpMax}</span>
            <button type="button" class="entity-visibility-btn ${isVisible ? 'visible' : 'hidden'}"
              data-entity-id="${this.escapeAttr(e.id)}" title="${isVisible ? 'Hide' : 'Show'}">
              <i class="fa-solid ${isVisible ? 'fa-eye' : 'fa-eye-slash'}"></i>
            </button>
          </div>`;
      });
    }

    container.innerHTML = DOMPurify.sanitize(html);

    container.querySelectorAll('.entity-visibility-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.toggleMonsterBar(btn.dataset.entityId);
      });
    });
  }

  escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  escapeAttr(str) {
    return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  updateFontPreview() {
    const preview = document.getElementById('overlay-font-preview');
    if (preview) {
      preview.style.fontFamily = `'${this.settings.fontFamily}', sans-serif`;
      preview.style.fontSize = `${this.settings.fontSize}px`;
    }
  }

  updateControls() {
    const s = this.settings;

    const setChecked = (id, val) => { const el = document.getElementById(id); if (el) el.checked = val; };
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

    setChecked('overlay-enabled', s.enabled);
    this.updateHealthBarsButton();
    setChecked('overlay-show-names', s.showNames);
    setChecked('overlay-show-hp', s.showHpNumbers);
    setVal('overlay-opacity', s.opacity);
    setVal('overlay-font-family', s.fontFamily);
    setVal('overlay-font-size', s.fontSize);
    setVal('overlay-primary-color', s.primaryColor);
    setVal('overlay-low-hp-color', s.lowHpColor);
    setVal('overlay-ghost-color', s.ghostBarColor);
    setVal('overlay-header-color', s.headerColor);
    setVal('overlay-monster-name-color', s.monsterNameColor);
    setVal('overlay-player-name-color', s.playerNameColor);
    setVal('overlay-header-font', s.headerFont);
    setVal('overlay-header-font-size', s.headerFontSize);
    setVal('overlay-player-tag-font', s.playerTagFont);
    setVal('overlay-player-tag-font-size', s.playerTagFontSize);
    setVal('overlay-player-tag-color', s.playerTagColor);
    setChecked('overlay-roll-animation', s.rollAnimationEnabled !== false);
    setChecked('overlay-roll-sound', s.rollSoundEnabled);
    setVal('overlay-roll-volume', s.rollSoundVolume);
    setVal('overlay-roll-position', s.rollAnimationPosition || 'center');
    setVal('overlay-dice-theme', s.diceTheme || 'default');
    const rollVolLabel = document.getElementById('overlay-roll-volume-value');
    if (rollVolLabel) rollVolLabel.textContent = `${s.rollSoundVolume}%`;

    const headerSizeLabel = document.getElementById('overlay-header-font-size-label');
    if (headerSizeLabel) headerSizeLabel.textContent = `${s.headerFontSize}px`;

    this.updatePositionPicker('party-position-picker', s.partyPosition);
    this.updatePositionPicker('enemy-position-picker', s.enemyPosition);

    const opacityLabel = document.getElementById('overlay-opacity-value');
    if (opacityLabel) opacityLabel.textContent = `${s.opacity}%`;
    const fontSizeLabel = document.getElementById('overlay-font-size-value');
    if (fontSizeLabel) fontSizeLabel.textContent = `${s.fontSize}px`;
    const primaryHex = document.getElementById('overlay-primary-color-hex');
    if (primaryHex) primaryHex.textContent = s.primaryColor;
    const lowHpHex = document.getElementById('overlay-low-hp-color-hex');
    if (lowHpHex) lowHpHex.textContent = s.lowHpColor;
    const ghostHex = document.getElementById('overlay-ghost-color-hex');
    if (ghostHex) ghostHex.textContent = s.ghostBarColor;
    const headerHex = document.getElementById('overlay-header-color-hex');
    if (headerHex) headerHex.textContent = s.headerColor;
    const monsterNameHex = document.getElementById('overlay-monster-name-color-hex');
    if (monsterNameHex) monsterNameHex.textContent = s.monsterNameColor;
    const playerNameHex = document.getElementById('overlay-player-name-color-hex');
    if (playerNameHex) playerNameHex.textContent = s.playerNameColor;
    const playerTagHex = document.getElementById('overlay-player-tag-color-hex');
    if (playerTagHex) playerTagHex.textContent = s.playerTagColor;
    const playerTagSizeLabel = document.getElementById('overlay-player-tag-font-size-label');
    if (playerTagSizeLabel) playerTagSizeLabel.textContent = `${s.playerTagFontSize}px`;

    this.updateFontPreview();
    this.renderEntityList();
  }

  updatePositionPicker(pickerId, value) {
    const picker = document.getElementById(pickerId);
    if (!picker) return;
    picker.querySelectorAll('.position-dot').forEach(d => {
      d.classList.toggle('active', d.dataset.value === value);
    });
  }
}
