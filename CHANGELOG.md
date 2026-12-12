# Changelog

All notable changes to Dord Roller will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added

- **OBS Sprite Dice Engine** — Replaces CSS 3D polyhedra with image-driven die sprites
  - **Sprite sheets** (preferred): `{type}.sheet.png` + `{type}.sheet.json` — OBS steps through frames (~2s)
  - Built-in `default` theme placeholder strips (one frame per face) for d4–d20; tumble then settles on the rolled face
  - Fallback: single still image per die + CSS spin if no sheet manifest is present
  - Optional account-scoped custom still uploads (d4–d20) from GM Overlay Settings
  - Theme sheets win when present; uploads override theme stills only

- **Tempest Runes d20 theme** — Local import of Runebit freebie face PNGs (`obs-client/dice/tempest/`); per-face `layout: "frames"` for sharp high-res art. Import with `node obs-client/dice/import-tempest-d20.js` or `… 1024`

### How to add die art

1. **Sprite sheet pack (recommended)**  
   In `obs-client/dice/default/` (or a new theme folder), add for each die:
   - `d20.sheet.png` (horizontal strip or grid)
   - `d20.sheet.json` with `frameWidth`, `frameHeight`, `frames`, `fps`, and `image`  
   See [`obs-client/dice/README.md`](obs-client/dice/README.md) for the full manifest schema.  
   Placeholder sheets are already present — replace them when you have real art.

2. **Still images only**  
   `d4.png` … `d20.png` (no `.sheet.json`) → CSS spin fallback.

3. **Named theme**  
   - Create `obs-client/dice/mybrand/` with sheet (or still) files  
   - Add `{ value: 'mybrand', label: 'My Brand' }` to `KNOWN_DICE_THEMES` in  
     `gm-client/src/modules/overlaySettings.js`  
   - GM → Overlay Settings → Roll Effects → **Dice Theme**

4. **Per-account still overrides**  
   Overlay Settings → Roll Effects → upload per die type (auth required).

**Art tips:** transparent PNG/WebP; numbers on frames optional — the overlay shows the roll total underneath.

---


## [1.3.0] - 2026-07-22

### Added

- **OBS Dice Tumble Animation** — BG3-inspired CSS 3D dice on the stream overlay
  - Distinct stylized shapes for d4, d6, d8, d10, d12, and d20 (no face numbers)
  - ~2s multi-axis tumble, short settle bounce, then result reveal beneath the die
  - Non-standard rolls (damage formulas, etc.) skip the 3D die and show the result immediately
  - Rapid re-rolls cancel the previous animation and timers cleanly
  - Configurable overlay position: center or any of the four corners
  - GM toggle to disable animation and keep the instant result display

- **Nat 20 / Nat 1 Result Styling on OBS** — Overlay now applies the existing gold/red result treatments
  - Detects the kept d20 face (including advantage / disadvantage)
  - Plays the matching custom sound slot when available (`nat20` / `nat1`)

### Changed

- **Roll Effects settings** — Animation enable/position joined the existing sound controls in the GM Overlay panel

---

## [1.2.3] - 2026-06-24

### Added

- **Multi-Slot OBS Roll Audio** — Overlay loads account sounds for roll, reveal, nat20, and nat1
  - Fetches audio from `/api/sounds/:userId/:slot` after resolving the room owner
  - Plays roll on receive; reveal (or nat special) after the tumble / on instant display
  - Falls back to bundled `sounds/DieRoll.mp3` for the roll slot when no custom file is uploaded
  - Silent no-op for missing reveal/nat slots — no console errors
  - Reloads when the GM bumps sound uploads (`soundsVersion` in overlay settings)

### Fixed

- **OBS join handshake** — Client now listens for `room_joined` (was incorrectly waiting on `joined_room`)
  - Join payload includes `ownerId` so OBS can load the GM’s custom sounds
  - REST fallback via `GET /api/rooms/code/:code` if the socket payload has no owner yet

---

## [1.2.2] - 2026-05-19

### Added

- **Custom Sound Uploads (GM)** — Roll Effects section in Overlay Settings
  - Four slots: Roll, Reveal, Nat 20, Nat 1
  - Upload (mp3/ogg/wav, max 1MB) and clear per slot
  - Status shows current filename or “No file”
  - Uploads are account-scoped and reusable across rooms
  - Requires authentication (Twitch SSO)

### Changed

- **Overlay settings persistence** — Room and account-default `allowedKeys` now include roll animation / sound effect fields for upcoming OBS work

---

## [1.2.1] - 2026-04-14

### Added

- **User Sounds API** — Store custom roll audio in PostgreSQL (BYTEA) for Railway-safe persistence
  - `user_sounds` table keyed by `(user_id, slot)` with slots: `roll`, `reveal`, `nat20`, `nat1`
  - `POST /api/sounds/:slot` — upload/replace (authenticated, multer memory storage)
  - `GET /api/sounds/me` — list current user’s uploaded slots (no binary payload)
  - `GET /api/sounds/:userId/:slot` — public stream for the OBS browser source
  - `DELETE /api/sounds/:slot` — remove a slot (authenticated)
  - MIME whitelist + 1MB size limit; ownership always taken from the session user

### Security

- Sound stream endpoint re-validates stored MIME types and sets `X-Content-Type-Options: nosniff`
- Slot and userId path params validated against allowlists before DB lookup

---

## [1.2.0] - 2026-03-30

### Added

- **Action Builder** — Guided form to build properly formatted actions & reactions that generate roll buttons
  - Available on both the Add Monster form and inline Edit form
  - Attack type selector: Melee/Ranged Weapon, Melee/Ranged Spell, Saving Throw, or Other
  - Contextual fields: to-hit bonus + reach/range for attacks, DC + ability for saves
  - Multiple damage entries with dice expression and damage type
  - Auto-calculates average damage from dice notation
  - Generated text follows the standard D&D format the roll panel parser recognizes
  - Editing or adding actions clears the cached attack data so roll buttons always regenerate

- **Custom Monster Library** — GMs can save monsters to their account for reuse across rooms
  - Save button (bookmark icon) on every monster card in the tracker
  - Saved monsters appear in search results with a star icon and "(Custom)" tag
  - Quick-add custom monsters to the current encounter with one click
  - Delete custom monsters from the library directly in search results
  - Account-scoped — monsters are private to the GM who created them
  - Requires authentication (Twitch SSO)

- **Roll Sound Effect** — Plays a dice roll sound on the OBS overlay when any roll is received
  - Preloads `sounds/DieRoll.mp3` with silent fallback if file is missing
  - Supports rapid-fire rolls (overlapping audio via cloned nodes)
  - GM toggle: Enable/disable roll sound from Overlay Settings panel
  - GM slider: Adjustable volume (0–100%) from Overlay Settings panel
  - Settings persist to database and sync in real-time via WebSocket

- **Save / Load Overlay Defaults** — GMs can save overlay settings as account-level defaults
  - "Save as Default" button stores current settings (minus entity visibility) to the GM's account
  - "Load Saved Settings" button applies saved defaults to the current room
  - Enables quick overlay setup when creating new rooms
  - Requires authentication (Twitch SSO)
  - Settings persist to database and sync in real-time via WebSocket

- **Health Bar Overlay** — Persona-inspired JRPG health bars on the OBS overlay (designed for **1920×1080**)
  - Grouped display: Party and Enemies with separate configurable corner positions
  - Group headers ("PARTY" / "ENEMIES") with configurable font, size, and color
  - Smooth bar animations: sliding fill, ghost bar trail on damage, heal effects
  - Death state: greyscale + dimmed bars for entities at 0 HP
  - Max 10 bars per group (party and enemies tracked independently)
  - Per-entity visibility toggles from GM panel
  - Manual sync button to refresh overlay state from current monster cards and connected players

- **Player Tag Display** — Shows the player's identity under their health bar on the OBS overlay
  - Displays "Player: {TwitchName}" beneath each player's health bar
  - Service icon before the tag (Twitch logo for Twitch users, generic user icon as fallback)
  - Future-proofed icon mapping for Discord, Google, and YouTube auth providers
  - Full typography controls: independent font family, font size (8–24px), and color
  - Respects Show Names toggle — hides when names are hidden

- **GM Overlay Settings Panel** — Full overlay customization from the GM toolbar
  - Enable/disable overlay, name labels, and HP numbers
  - Typography section: independent bar font/size, header font/size, and player tag font/size (6 font options each)
  - Colors section: primary bar, low HP, ghost bar, header text, monster names, player names, player tag
  - Layout section: visual position picker for party and enemy groups (4 corners)
  - Visible Entities section: toggle individual monsters/players on the overlay
  - Sync Overlay button: bulk-pushes current monster and player state to the backend
  - All settings persist to database (JSONB) and sync in real-time via WebSocket

- **Monster Roll Buttons** — Expandable roll panel on each monster card for quick dice rolls
  - Toggle button reveals/hides roll panel with smooth animation
  - **Initiative Roll** — d20 + Dex modifier with editable modifier input
  - **Ability Checks** — Roll any of the 6 ability checks with auto-calculated modifiers
  - **Saving Throws** — All 6 saves with proficiency highlighting (gold border for proficient saves)
  - **Attack Rolls** — Auto-parsed from bestiary actions (e.g., "Scimitar +4 to hit")
  - **Damage Rolls** — Parsed damage dice from action text (e.g., "1d6 + 2 slashing")
  - All modifiers are editable in the card before rolling
  - Rolls broadcast to room (OBS overlay + connected clients)
  - Responsive layout scales properly with 3+ monsters per row

- **Duplicate Monster Button** — Create copies of existing monster cards
  - Click duplicate icon to clone any monster
  - Automatically appends "#2", "#3", etc. to copied monster names
  - Duplicates start at full HP
  - Useful for quickly adding multiple of the same creature (e.g., 4 goblins)

- **Dev Branch & Branch Protection** — Set up development workflow for experimental features
  - Created `dev` branch for testing experimental features (e.g., custom assets)
  - Configured GitHub branch protection rules on `main`:
    - Require pull request before merging
    - Restrict updates to repository admin only
    - Block force pushes and deletions
  - Production (Railway) remains isolated — only deploys from `main`

### Fixed

- **Monster Card Edit Button** — Edit mode now properly activates when clicking Edit button
  - Fixed ID type mismatch (hex string IDs no longer incorrectly converted to numbers)
  - Fixed event listener targeting when clicking button icons
- **Roll Panel Responsive Layout** — Roll panels now scale properly in narrow cards
  - Reduced padding and font sizes for compact display
  - Grid columns auto-fit based on available width
  - Attack rows wrap correctly on smaller cards

### Security

- **Dependency Security Patch** — Updated backend dependencies to resolve 7 HIGH-severity vulnerabilities
  - `socket.io` 4.8.1 → 4.8.3 (fixes `socket.io-parser` resource exhaustion — CVE-2026-33151)
  - `express` transitive deps updated (fixes `qs` resource exhaustion — CVE-2025-15284, CVE-2026-2391)
  - `path-to-regexp` ReDoS fix (CVE-2026-4867)
  - `brace-expansion` infinite loop fix (CVE-2026-33750)
  - `minimatch` ReDoS + algorithmic complexity fixes (CVE-2026-26996, CVE-2026-27903)
  - Additional updates: `cors` 2.8.5→2.8.6, `dotenv` 17.2.3→17.3.1, `pg` 8.16.3→8.20.0, `validator` 13.15.23→13.15.26, `nodemon` 3.1.11→3.1.14

---

## [1.1.0] - 2025-12-13

### Added

- **Custom Action Field** — When selecting "Other" from the Action dropdown in the dice roller, a text input appears allowing GMs to enter a custom action label (e.g., "Counterspell Check", "Wild Magic Surge") that displays on the OBS overlay
- **Dev/Prod Environment Setup** — Improved local development workflow
  - Vite proxy configuration forwards `/auth`, `/api`, and `/socket.io` requests to backend
  - Conditional base paths (`/` in dev, `/gm/` or `/player/` in production)
  - New `pnpm dev` command starts backend and GM client together
  - New `pnpm dev:all` command starts all three (backend, GM, and Player clients)
  - Hot module reloading works seamlessly with backend authentication

---

## [1.0.0] - 2025-12-12

🚀 **First Production Deployment on Railway**

### Added

- **Railway Deployment** — First production deployment on Railway platform
  - PostgreSQL database for persistent storage
  - Twitch OAuth authentication
  - Auto-deploy from GitHub main branch
- **Production URL Handling** — Dynamic base URLs work in both dev and production
  - Socket.io connections use `window.location.origin`
  - API calls use relative paths
  - Vite base paths configured for `/gm/` and `/player/`
- **Privacy Enhancement** — Removed email collection from Twitch OAuth
  - No longer requests `user:read:email` scope
  - Email not stored in database for Twitch users
- **Room Name Display (Player Client)** — Shows room name and code in a header bar after joining
- **URL Auto-Join (Player Client)** — Players can join rooms via `?room=CODE` parameter (matches GM client behavior)
- **Account Page Room Links** — Clicking a room from the account dropdown auto-joins with URL parameter

- **Docker Support** — Containerized deployment for easy self-hosting
  - Multi-stage Dockerfile builds all clients and bundles with backend
  - Single container serves everything (backend + GM/Player/OBS clients)
  - Docker Compose configuration with PostgreSQL included
  - Health check endpoint (`/api/health`) for container orchestration
  - Works on local, VPS, Railway, Render, Fly.io
- **Deployment Documentation** — Comprehensive guides for all platforms
  - Docker Compose (one-command deployment)
  - Railway (cloud PaaS with auto-deploy)
  - VPS deployment (with and without Docker)
  - Local development setup
  - Incompatible platform warnings (shared hosting)
- **Shorter Client URLs** — Cleaner paths for production
  - `/gm` instead of `/gm-client`
  - `/player` instead of `/player-client`
  - `/obs` instead of `/obs-client`
  - Legacy paths redirect automatically
- **User Authentication System** — Secure login with multiple providers
  - **Local accounts**: Username/password with OWASP-compliant requirements
  - **Twitch OAuth**: SSO login via Twitch account
  - Password hashing with bcrypt (12 salt rounds)
  - Account lockout after 5 failed attempts (15-minute cooldown)
  - Rate limiting on auth endpoints (10 attempts per 15 minutes)
  - JWT-based session management (7-day expiry)
  - Feature flag (`AUTH_ENABLED`) to enable/disable auth
- **User Accounts & Rooms** — Database-backed user and room management
  - Users table with Twitch ID, username, display name, avatar
  - Room naming with custom names (GM can update)
  - Room membership tracking with roles (GM vs Player)
  - Join/leave rooms by code
- **Landing Page** — Client selection portal
  - Choose between GM Client and Player Client
  - DarkLord color theme (amber/gold aesthetic)
  - Credits page with contributor sections
- **Monster Database Persistence** — Monsters saved to PostgreSQL
  - Monsters tied to rooms (deleted when room is deleted)
  - Full CRUD operations via REST API
  - Debounced HP saving (500ms) for combat efficiency
  - Quick Add button for rapid bestiary monster addition
- **GM Roll Log Widget** — Real-time feed of player rolls in GM client
  - Scrollable log showing player name, roll type, result, and timestamp
  - XSS-safe DOM rendering (Snyk security compliant)
  - Clear log button
  - Side-by-side layout with dice roller
- **HP Slider/Progress Bar** — Visual HP tracking in player client
  - Gradient color bar (green → yellow → red based on HP %)
  - Interactive slider for quick HP adjustment
  - Syncs with HP input fields
- **Magic Weapon Bonus** — "+X" bonus field in weapons table
  - Supports +1/+2/+3 magic weapons
  - Auto-adds to attack rolls
- **Live HP/AC Sync** — Automatic server sync on HP/AC changes
  - 300ms debounced sync to prevent spam
- **Character Sheet Export/Import** (Partial)
  - Export button with confirmation modal
  - Import from JSON file
  - Warning message before export
- **localStorage Persistence** — Character sheet saves locally
  - Auto-loads on page refresh
  - `populateFormFromCharacterSheet()` restores form state
- **Player Quick Roll Buttons** — d20 icons in character sheet for one-click rolls
  - Roll buttons for all 6 ability checks
  - Roll buttons for all 6 saving throws
  - Roll buttons for all 18 skills
  - Auto-calculates modifier from character sheet
  - Broadcasts to room (GM + OBS overlay)
  - Visual feedback with nat 20/nat 1 highlighting
- **Combat Dice Roller** — Full attack and damage roll system
  - Initiative roll button with auto Dex modifier
  - Weapon attack rolls (d20 + ability mod + proficiency)
  - Weapon ability selector (STR/DEX) for finesse weapons
  - **Damage Roll Modal** with advanced options:
    - Configurable base dice (count, type d4-d12, modifier)
    - Additional dice for sneak attack, divine smite, etc.
    - Critical hit toggle (doubles all dice)
    - Live roll preview showing full dice notation
    - Auto-parses damage notation from weapon field (e.g., "2d6+3")
- **Spell Combat Rolls** — Spell attack and damage system
  - Spell attack roll button (d20 + spell attack bonus)
  - Spell damage dice field with roll button
  - Uses same damage modal for flexibility
- **Floating Roll Toast** — Pop-up notification for roll results
  - Fixed position (top-right) visible without scrolling
  - Slide-in animation with auto-dismiss after 5-6 seconds
  - Nat 20/nat 1 visual highlighting (green/red glow)
  - Shows individual dice rolls for damage
  - Manual close button
- Font Awesome 6.5.1 integration for dice icons
- New `player_roll` socket event for player-initiated rolls
- **PostgreSQL Database Integration** — Server-side character persistence
  - PostgreSQL connection pool with SSL for production
  - Schema: `players`, `character_sheets` (JSONB), `rooms`, `room_players`
  - REST API endpoints:
    - `POST /api/players` - Create/get player
    - `GET /api/players/:id/sheets` - Get player's sheets
    - `POST /api/sheets` - Create character sheet
    - `GET /api/sheets/:id` - Get sheet by ID
    - `PUT /api/sheets/:id` - Update sheet
    - `DELETE /api/sheets/:id` - Delete sheet
  - Packages added: `pg`, `dotenv`
  - Environment configuration with `.env` file
  - Auto-creates database schema on startup

### Changed

- Weapons section converted from simple inputs to full table
- Roll buttons use light text color (#e0e0e0) matching dark theme
- GM client layout redesigned — dice roller and roll log side-by-side
- Backend migrated from SQLite to PostgreSQL for Railway deployment

### Fixed

- **Save & Sync button** — Now saves to PostgreSQL with visual feedback
- **Character sheet persistence** — Works across sessions via database
- **Player room persistence** — Fixed `Room.addPlayer()` → `Room.addMember()` method call
- **Character sheet save errors** — Added null-safe DOM element access throughout:
  - `loadCharacterSheet()` — No longer crashes on missing elements
  - `saveCharacterSheet()` — Uses helper functions for safe value retrieval
  - Form submit handler — Reuses null-safe save logic
- **Player tracking** — Now uses authenticated user ID instead of separate players table
- **Character sheet export/import** — Both features now fully functional
- **10-second save timeout** — Prevents infinite spinner on save operations
- **XSS Security Vulnerabilities** — Fixed multiple DOM-based XSS issues identified by Snyk:
  - Added `escapeHtml()` sanitization to monster tracker card rendering
  - Added `escapeHtml()` and `sanitizeAvatarUrl()` helpers to player client
  - Avatar URLs now whitelist-validated (Twitch, Gravatar, GitHub, Discord only)
  - Room names/codes escaped in profile modal
  - Socket IDs escaped in data attributes

### Removed

- **Roll Request Feature** — Removed from player client (GM client no longer has this capability)
  - Removed `#roll-section` UI with "Waiting for roll request..." display
  - Removed `assign_roll` socket handler and execute button
  - Removed `RollRequest` export from shared/events.js
  - Room info bar moved to character sheet section
- Deprecated `/api/players` endpoint (player tracking now uses auth system)

---

## [0.3.0] - 2025-12-06

### Added

- **Player Character Sheet** — Full D&D 5e interactive character sheet
  - Basic info section (name, class, level, race, alignment, XP)
  - Ability scores with automatic modifier calculations
  - Saving throws with proficiency tracking
  - All 18 skills with proficiency and expertise support
  - Combat stats (AC, HP, initiative, speed, hit dice)
  - Armor and weapons tracking (3 weapon slots)
  - Spellcasting section with:
    - Spellcasting class and ability display
    - Cantrips (8 slots)
    - Prepared spells organized by level (1st-9th)
    - Spell slots tracking (total/expended)
  - Equipment, features, and feats tabs
- Proficiency bonus auto-calculation based on level
- Initiative auto-calculation from Dexterity modifier

### Changed

- Player client UI restructured with two-column layout
- Saving throws repositioned to right column (between Abilities and Skills)

---

## [0.2.0] - 2025-11-20

### Added

- **GM Monster Tracker** — Search and track D&D 5e monsters
  - Bestiary search with monster data from 5etools JSON
  - HP bars with damage/heal controls
  - Monster stat display (AC, HP, speed, abilities)
- Room-based session management
  - Unique 6-character room codes
  - Players join via room codes
  - Auto-cleanup of empty rooms

### Fixed

- Monster type parsing for some bestiary entries (partial)

---

## [0.1.0] - 2025-11-15

### Added

- **GM Dice Roller** — Core dice rolling functionality
  - Roll d4, d6, d8, d10, d12, d20 with quantity (1-20)
  - Advantage and Disadvantage roll modes
  - Custom labels/actions for rolls
  - Modifier support
- **OBS Client** — Stream overlay browser source
  - Real-time dice roll display
  - WebSocket connection to backend
- **Backend Server** — Node.js/Express/Socket.io
  - Room creation and joining
  - Real-time roll broadcasting
  - Health check endpoint
- Basic project structure with shared utilities

---

## Version History

| Version | Date | Milestone |
|---------|------|-----------|
| 0.4.0 | TBD | User Auth & Docker Deployment |
| 0.3.0 | 2025-12-06 | Player Character Sheet |
| 0.2.0 | 2025-11-20 | GM Monster Tracker |
| 0.1.0 | 2025-11-15 | Initial Release — GM Dice Roller |

