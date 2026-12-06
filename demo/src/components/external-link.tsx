import * as React from 'react';

import styles from './demo-page.module.css';

// The usual "opens in a new tab" icon: a box with an arrow leaving it.
export const NewTabIcon: React.FunctionComponent<{
  readonly size?: number;
}> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M15 3h6v6" />
    <path d="M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </svg>
);

type Props = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  'target' | 'rel'
> & {
  readonly href: string;
  readonly iconSize?: number;
  readonly children: React.ReactNode;
};

/**
 * A link that opens in a new tab, with an icon that says so. Screen readers
 * hear "(opens in a new tab)" after the link's text.
 */
const ExternalLink: React.FunctionComponent<Props> = ({
  children,
  iconSize,
  ...props
}) => (
  <a {...props} target="_blank" rel="noopener noreferrer">
    {children}
    <NewTabIcon size={iconSize} />
    <span className={styles.visuallyHidden}> (opens in a new tab)</span>
  </a>
);

export default ExternalLink;
