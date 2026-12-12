/**
 * Guest look-and-feel preferences that live in the browser, not on the server.
 *
 * Two independent settings:
 *   1. APP_THEME  — the colour palette for the whole app. The palette itself is
 *                   defined as CSS custom properties in src/index.css, keyed by
 *                   [data-theme="…"]. This module only names the presets and
 *                   keeps the saved choice in localStorage.
 *   2. NOTE_FONT  — the handwriting used when a note card is drawn.
 *
 * A saved value is always checked against the option list, so a stray, tampered
 * or older value falls back to the default instead of breaking the layout.
 */

const APP_THEME_KEY = 'oge_app_theme';
const NOTE_FONT_KEY = 'oge_note_font';

/**
 * The five presets. Each id matches a `[data-theme="id"]` token block in
 * src/index.css, which maps: --bg-primary, --bg-card, --text-primary,
 * --text-secondary, --accent-primary, --border-subtle (+ on-accent, highlight).
 */
export const APP_THEMES = [
  {
    id: 'classic-wedding',
    name: 'Classic Wedding',
    suitability: 'Indoor ceremonies & banquet halls',
    blurb: 'Ivory and champagne with soft sage surfaces, espresso text and warm gold.',
  },
  {
    id: 'garden-daytime',
    name: 'Garden & Daytime',
    suitability: 'Outdoor weddings in bright daylight',
    blurb: 'Warm cream, olive and emerald with terracotta highlights for sunlight.',
  },
  {
    id: 'evening-reception',
    name: 'Evening Reception',
    suitability: 'Evening receptions & low-light venues',
    blurb: 'Deep charcoal and midnight slate with amber and antique brass.',
  },
  {
    id: 'milestone-family',
    name: 'Milestone & Family',
    suitability: 'Anniversaries & family gatherings',
    blurb: 'Warm parchment, navy and burnt sienna with mustard gold.',
  },
  {
    id: 'modern-editorial',
    name: 'Modern Editorial',
    suitability: 'Modern venues with a minimal style',
    blurb: 'Crisp off-white, warm stone cards and matte black for high contrast.',
  },
];
export const DEFAULT_APP_THEME = 'classic-wedding';

/** Saved ids from the earlier four-preset version, so a guest keeps a look. */
const LEGACY_THEME_IDS = {
  'classic-sepia': 'classic-wedding',
  'ivory-rose': 'classic-wedding',
  'emerald-film': 'garden-daytime',
  'midnight-noir': 'evening-reception',
};

export const NOTE_FONTS = [
  {
    id: 'classic-cursive',
    name: 'Classic Cursive',
    blurb: 'A flowing script in a fine nib — clean, legible handwriting.',
    family: '"Great Vibes", "Segoe Script", cursive',
    weight: 400,
    style: 'normal',
    sizeScale: 1.35,
    lineHeight: 1.55,
  },
  {
    id: 'vintage-typewriter',
    name: 'Vintage Typewriter',
    blurb: 'An ink-ribbon typewriter face — monospaced and economical.',
    family: '"Special Elite", "Courier New", monospace',
    weight: 400,
    style: 'normal',
    sizeScale: 0.74,
    lineHeight: 1.7,
  },
  {
    id: 'romantic-calligraphy',
    name: 'Romantic Calligraphy',
    blurb: 'A graceful copperplate script with sweeping capitals.',
    family: '"Pinyon Script", "Great Vibes", cursive',
    weight: 400,
    style: 'normal',
    sizeScale: 1.5,
    lineHeight: 1.75,
  },
];
export const DEFAULT_NOTE_FONT = 'classic-cursive';

const FONT_BY_ID = Object.fromEntries(NOTE_FONTS.map((f) => [f.id, f]));
const THEME_BY_ID = Object.fromEntries(APP_THEMES.map((t) => [t.id, t]));

function read(key, fallback, allowedMap) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const id = typeof parsed === 'string' ? parsed : parsed?.id;
    let value = typeof id === 'string' ? id : fallback;
    if (value in LEGACY_THEME_IDS) value = LEGACY_THEME_IDS[value];
    return value in allowedMap ? value : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ id: value }));
  } catch {
    /* private mode or quota — the in-memory value still drives this visit */
  }
}

/* ------------------------------------------------------------------ *
 * In-memory mirrors: synchronous reads, one broadcast per change.
 * ------------------------------------------------------------------ */

let appThemeCache = DEFAULT_APP_THEME;
let noteFontCache = DEFAULT_NOTE_FONT;

function refreshFromStorage() {
  appThemeCache = read(APP_THEME_KEY, DEFAULT_APP_THEME, THEME_BY_ID);
  noteFontCache = read(NOTE_FONT_KEY, DEFAULT_NOTE_FONT, FONT_BY_ID);
}

if (typeof window !== 'undefined') {
  refreshFromStorage();
}

function broadcast() {
  try {
    window.dispatchEvent(new Event('oge-appearance'));
  } catch {
    /* best effort */
  }
}

export function readAppTheme() {
  return appThemeCache;
}
export function readNoteFont() {
  return noteFontCache;
}

/** Save the colour theme. Returns true when the value was accepted. */
export function writeAppTheme(id) {
  const next = LEGACY_THEME_IDS[id] || id;
  if (!(next in THEME_BY_ID)) return false;
  appThemeCache = next;
  write(APP_THEME_KEY, next);
  broadcast();
  return true;
}

export function writeNoteFont(id) {
  if (!(id in FONT_BY_ID)) return false;
  noteFontCache = id;
  write(NOTE_FONT_KEY, id);
  broadcast();
  return true;
}

/** Applies the saved theme to <html data-theme>, the root of the token scope. */
export function applyAppTheme(id = appThemeCache) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', id);
}
