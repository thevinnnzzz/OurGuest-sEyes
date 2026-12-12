import { APP_THEMES, writeAppTheme } from '../../lib/appearance.js';
import { useAppTheme } from '../../hooks/useAppearance.js';

/**
 * The colour theme picker shown inside the Profile tab.
 *
 * Each card carries its own `data-theme`, so the dots and the card itself are
 * drawn with that preset's tokens — a real preview, not a picture of one. All
 * colours come from CSS variables; no fixed colour class is used here.
 */
export default function ThemeSelector() {
  const activeTheme = useAppTheme();

  return (
    <div className="grid grid-cols-2 gap-2.5">
      {APP_THEMES.map((theme) => {
        const active = theme.id === activeTheme;
        return (
          <button
            key={theme.id}
            type="button"
            data-theme={theme.id}
            onClick={() => writeAppTheme(theme.id)}
            aria-pressed={active}
            aria-label={`${theme.name} — ${theme.suitability}${active ? ' (in use)' : ''}`}
            className="relative flex flex-col gap-2 rounded-2xl border p-3 text-left transition focus:outline-none"
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
              boxShadow: active ? '0 0 0 2px var(--accent-primary)' : '0 4px 16px rgba(0,0,0,0.08)',
            }}
          >
            <span className="flex items-center gap-1.5">
              <span className="oge-swatch oge-swatch-bg" title="Background" />
              <span className="oge-swatch oge-swatch-card" title="Card" />
              <span className="oge-swatch oge-swatch-accent" title="Accent" />
              {active && (
                <span
                  className="ml-auto text-[13px] font-bold leading-none"
                  style={{ color: 'var(--accent-primary)' }}
                  aria-hidden="true"
                >
                  ✓
                </span>
              )}
            </span>

            <span className="font-display text-[13px] font-semibold leading-tight">
              {theme.name}
            </span>

            <span
              className="text-[10px] font-medium uppercase leading-tight tracking-[0.08em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {theme.suitability}
            </span>
          </button>
        );
      })}
    </div>
  );
}
