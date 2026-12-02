import * as React from 'react';
import { Link } from 'react-router-dom';

import Chevron from './chevron';
import ThemeControl, { useTheme } from './theme-control';
import styles from './demo-page.module.css';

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
      {children}
    </div>
  );
};

export default DemoPage;
