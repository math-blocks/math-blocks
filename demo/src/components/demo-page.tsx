import * as React from 'react';
import { Link } from 'react-router-dom';

import Chevron from './chevron';
import ThemeControl, { useTheme } from './theme-control';
import styles from './demo-page.module.css';

// Whether the page is drawn dark, for content that can't take its colors from
// the page's CSS variables, such as a JSON viewer's theme.
const DarkContext = React.createContext(false);

/** Whether the DemoPage around this component is drawn dark. */
export const useDark = (): boolean => React.useContext(DarkContext);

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

type Props = {
  // The page's name, shown in the header.
  readonly title: string;
  // Links to related demo pages, at the right of the header.
  readonly links?: readonly { readonly to: string; readonly label: string }[];
  readonly children: React.ReactNode;
};

/**
 * The frame of a demo page: a header with a link back to the list of demos,
 * the page's title, links to related pages and a theme control, above the
 * page's content. The theme follows the system's setting unless Light or Dark
 * is picked (see useTheme).
 */
const DemoPage: React.FunctionComponent<Props> = ({
  title,
  links = [],
  children,
}) => {
  const { theme, setTheme, systemDark, dark } = useTheme();
  return (
    // data-theme sets MathKeypad's theme to match.
    <div className={styles.page} data-theme={dark ? 'dark' : 'light'}>
      <header className={styles.header}>
        <Link to="/" className={styles.back}>
          <Chevron direction="left" />
          All demos
        </Link>
        <div className={styles.headerRule} />
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.spacer} />
        {links.map((link) => (
          <Link key={link.to} to={link.to} className={styles.headerLink}>
            {link.label}
          </Link>
        ))}
        <ThemeControl
          theme={theme}
          systemDark={systemDark}
          onChange={setTheme}
        />
      </header>
      <DarkContext.Provider value={dark}>{children}</DarkContext.Provider>
    </div>
  );
};

export default DemoPage;
