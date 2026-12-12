import { useSyncExternalStore } from 'react';
import {
  readAppTheme,
  readNoteFont,
  APP_THEMES,
  NOTE_FONTS,
  DEFAULT_APP_THEME,
  DEFAULT_NOTE_FONT,
} from '../lib/appearance.js';

/**
 * The appearance store lives in src/lib/appearance.js. These hooks subscribe to
 * it, so every component that shows a colour or a font updates in the same
 * render as the tap that changed it.
 */
function subscribe(callback) {
  window.addEventListener('oge-appearance', callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener('oge-appearance', callback);
    window.removeEventListener('storage', callback);
  };
}

/** Id of the active theme, e.g. "evening-reception". */
export function useAppTheme() {
  return useSyncExternalStore(subscribe, readAppTheme, () => DEFAULT_APP_THEME);
}

/** Id of the active note-card font. */
export function useNoteFont() {
  return useSyncExternalStore(subscribe, readNoteFont, () => DEFAULT_NOTE_FONT);
}

/** The full theme object (name, suitability, blurb) for the active theme. */
export function useAppThemeObject() {
  const themeId = useAppTheme();
  return APP_THEMES.find((theme) => theme.id === themeId) ?? APP_THEMES[0];
}

/** The full font object for the active note font. */
export function useNoteFontObject() {
  const fontId = useNoteFont();
  return NOTE_FONTS.find((font) => font.id === fontId) ?? NOTE_FONTS[0];
}
