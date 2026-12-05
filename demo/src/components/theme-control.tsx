import * as React from 'react';

import styles from './controls.module.css';

/** A page's theme: the system's setting, or Light or Dark. */
export type Theme = 'system' | 'light' | 'dark';

// Shared by every page that uses useTheme, so a theme picked on one is kept on
// the others.
const THEME_KEY = 'math-blocks-demo-theme';

const readTheme = (): Theme => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
  } catch {
    // Storage can be unavailable, e.g. in a private window.
  }
  return 'system';
};

// Whether the system asks for dark mode, kept up to date as it changes.
const useSystemDark = (): boolean => {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = React.useState(
    () => typeof window !== 'undefined' && window.matchMedia?.(query).matches,
  );
  React.useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) {
      return;
    }
    const onChange = (e: MediaQueryListEvent): void => setDark(e.matches);
    setDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return dark;
};

/**
 * The page's theme, for ThemeControl: the system's setting unless Light or
 * Dark is picked, which is remembered for next time. `dark` is the theme that
 * results. While the page is shown, it's also set on <html> as
 * `data-demo-theme="light"` or `"dark"`, where the page's CSS sets its colors,
 * so that they reach <body> and the document's color scheme too.
 */
export const useTheme = (): {
  readonly theme: Theme;
  readonly setTheme: (theme: Theme) => void;
  readonly systemDark: boolean;
  readonly dark: boolean;
} => {
  const [theme, setThemeState] = React.useState<Theme>(readTheme);
  const systemDark = useSystemDark();
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  const setTheme = (next: Theme): void => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Then it's only kept until the page reloads.
    }
  };
  // A layout effect, so the first paint already has the colors.
  React.useLayoutEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-demo-theme', dark ? 'dark' : 'light');
    return () => html.removeAttribute('data-demo-theme');
  }, [dark]);
  return { theme, setTheme, systemDark, dark };
};

/** System, Light and Dark buttons, for the theme from useTheme. */
const ThemeControl: React.FunctionComponent<{
  readonly theme: Theme;
  readonly systemDark: boolean;
  readonly onChange: (theme: Theme) => void;
}> = ({ theme, systemDark, onChange }) => {
  const systemLabel = `Match system (currently ${systemDark ? 'dark' : 'light'})`;
  return (
    <div
      role="group"
      aria-label="Theme"
      className={`${styles.segmented} ${styles.themeControl}`}
    >
      <button
        type="button"
        aria-label={systemLabel}
        title={systemLabel}
        aria-pressed={theme === 'system'}
        onClick={() => onChange('system')}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Light"
        title="Light"
        aria-pressed={theme === 'light'}
        onClick={() => onChange('light')}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Dark"
        title="Dark"
        aria-pressed={theme === 'dark'}
        onClick={() => onChange('dark')}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
        </svg>
      </button>
    </div>
  );
};

export default ThemeControl;
