import * as React from 'react';
import { Link } from 'react-router-dom';

import logoUrl from '../../favicon.svg';
import { DEMOS, EXTERNAL_LINKS, GITHUB_URL } from './demos';
import type { DemoRoute } from './demos';
import ExternalLink from './external-link';
import ThemeControl, { useTheme } from './theme-control';
import styles from './demo-page.module.css';

// Whether the page is drawn dark, for content that can't take its colors from
// the page's CSS variables, such as a JSON viewer's theme.
const DarkContext = React.createContext(false);

/** Whether the DemoPage around this component is drawn dark. */
export const useDark = (): boolean => React.useContext(DarkContext);

/** The MathBlocks mark and name, which link to the list of demos. */
const HomeLink: React.FunctionComponent = () => (
  <Link to="/" className={styles.homeLink}>
    <img src={logoUrl} alt="" className={styles.logo} />
    MathBlocks
  </Link>
);

// The demo pages, with the current one marked, and the pages that open in a
// new tab. `onNavigate` closes the menu that holds it on a narrow window.
const TocLinks: React.FunctionComponent<{
  readonly current: DemoRoute;
  readonly onNavigate?: () => void;
}> = ({ current, onNavigate }) => (
  <>
    <ul className={styles.tocList}>
      {DEMOS.map((demo) => (
        <li key={demo.to}>
          <Link
            to={demo.to}
            className={styles.tocLink}
            aria-current={demo.to === current ? 'page' : undefined}
            onClick={onNavigate}
          >
            {demo.label}
          </Link>
        </li>
      ))}
    </ul>
    <div className={styles.tocRule} />
    <ul className={styles.tocList}>
      {EXTERNAL_LINKS.map((link) => (
        <li key={link.href}>
          <ExternalLink
            href={link.href}
            className={`${styles.tocLink} ${styles.tocExternal}`}
            onClick={onNavigate}
          >
            {link.label}
          </ExternalLink>
        </li>
      ))}
    </ul>
  </>
);

// The table of contents on a narrow window: a button in the header that opens
// it as a menu. Escape or a click outside closes it.
const TocMenu: React.FunctionComponent<{ readonly current: DemoRoute }> = ({
  current,
}) => {
  const [open, setOpen] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const menuId = React.useId();

  React.useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className={styles.tocMenu}>
      <button
        ref={button}
        type="button"
        className={styles.tocMenuButton}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((open) => !open)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
        Demos
      </button>
      {open && (
        <nav id={menuId} aria-label="Demos" className={styles.tocPopover}>
          <TocLinks current={current} onNavigate={() => setOpen(false)} />
        </nav>
      )}
    </div>
  );
};

/**
 * A page's content below the header: a column that starts with a heading and
 * a paragraph introducing the page. Cards for its sections can use the
 * `panel` class from demo-page.module.css.
 */
export const DemoContent: React.FunctionComponent<{
  readonly heading: React.ReactNode;
  readonly lede: React.ReactNode;
  readonly children: React.ReactNode;
}> = ({ heading, lede, children }) => (
  <main className={styles.main}>
    <div className={styles.intro}>
      <h2 className={styles.heading}>{heading}</h2>
      <p className={styles.lede}>{lede}</p>
    </div>
    {children}
  </main>
);

// GitHub's mark, from its Octicons (mark-github).
const GitHubIcon: React.FunctionComponent = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 16 16"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
  </svg>
);

type Props = {
  // The page's name, shown in the header. The home page has none.
  readonly title?: string;
  // The route of the page in DEMOS, which the table of contents marks as the
  // current page. Pages without one, such as the editor and the home page,
  // show no table of contents.
  readonly route?: DemoRoute;
  readonly children: React.ReactNode;
};

/**
 * The frame of a demo page: a header with the MathBlocks logo and name, which
 * go back to the list of demos, the page's title and a theme control. Beside
 * the page's content, a table of contents lists the other demo pages; on a
 * narrow window, it folds into a menu in the header. The theme follows the
 * system's setting unless Light or Dark is picked (see useTheme).
 */
const DemoPage: React.FunctionComponent<Props> = ({
  title,
  route,
  children,
}) => {
  const { theme, setTheme, systemDark, dark } = useTheme();
  const content = (
    <DarkContext.Provider value={dark}>{children}</DarkContext.Provider>
  );
  return (
    // data-theme sets MathKeypad's theme to match.
    <div className={styles.page} data-theme={dark ? 'dark' : 'light'}>
      <header className={styles.header}>
        <HomeLink />
        {title && (
          <>
            <div className={styles.headerRule} />
            <h1 className={styles.title}>{title}</h1>
          </>
        )}
        <div className={styles.spacer} />
        {route && <TocMenu current={route} />}
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.githubLink}
          aria-label="MathBlocks on GitHub (opens in a new tab)"
          title="MathBlocks on GitHub"
        >
          <GitHubIcon />
        </a>
        <ThemeControl
          theme={theme}
          systemDark={systemDark}
          onChange={setTheme}
        />
      </header>
      {route ? (
        <div className={styles.body}>
          <nav aria-label="Demos" className={styles.toc}>
            <span className={styles.tocHeading} aria-hidden="true">
              Demos
            </span>
            <TocLinks current={route} />
          </nav>
          <div className={styles.content}>{content}</div>
        </div>
      ) : (
        content
      )}
    </div>
  );
};

export default DemoPage;
