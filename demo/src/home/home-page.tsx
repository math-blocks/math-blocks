import * as React from 'react';
import { Link } from 'react-router-dom';

import { FontDataContext, MathEditor, MathRenderer } from '@math-blocks/react';
import { builders as b } from '@math-blocks/editor';
import { MathStyle } from '@math-blocks/typesetter';

import { useFont } from '../shared/fonts';
import DemoPage from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';
import { DEMOS, DOCS_LINK, EDITOR_LINK } from '../components/demos';
import type { DemoRoute } from '../components/demos';
import ExternalLink from '../components/external-link';
import {
  baselSum,
  chars,
  parabolaArea,
  quadraticFormula,
} from '../shared/sample-math';

import styles from './home-page.module.css';

// Math drawn in a preview, at the preview's size.
const PreviewMath: React.FunctionComponent<{
  readonly row: ReturnType<typeof quadraticFormula>;
  readonly fontSize?: number;
}> = ({ row, fontSize = 22 }) => (
  <MathRenderer
    row={row}
    fontSize={fontSize}
    mathStyle={MathStyle.Display}
    aria-hidden
  />
);

// Pennstander Math, loaded only for the fonts preview.
const PennstanderMath: React.FunctionComponent<{
  readonly children: React.ReactNode;
}> = ({ children }) => {
  const fontData = useFont('pennstander-math');
  return fontData ? (
    <FontDataContext.Provider value={fontData}>
      {children}
    </FontDataContext.Provider>
  ) : null;
};

// A small picture of each demo page, for its card. They're decorative: the
// card's title and description say what the page is.
const PREVIEWS: Record<DemoRoute, () => React.ReactNode> = {
  '/math-fields': () => (
    <div className={styles.fieldsPreview}>
      <span className={`${styles.fakeField} ${styles.fakeFieldFocused}`}>
        <PreviewMath row={b.row(chars('x=−2,−3'))} fontSize={19} />
      </span>
      <span className={styles.fakeField}>
        <span className={styles.placeholder}>Enter an expression</span>
      </span>
    </div>
  ),
  '/math-renderer': () => <PreviewMath row={baselSum()} fontSize={22} />,
  '/fonts': () => (
    <div className={styles.fontsPreview}>
      <PreviewMath row={parabolaArea()} fontSize={22} />
      <PennstanderMath>
        <PreviewMath row={parabolaArea()} fontSize={22} />
      </PennstanderMath>
    </div>
  ),
  '/editor-api': () => (
    <pre className={styles.codePreview}>
      <span>
        <span className={styles.codeMuted}>editor.</span>insert(
        <span className={styles.codeString}>&apos;x=&apos;</span>)
      </span>
      <span>
        <span className={styles.codeMuted}>editor.</span>run(
        <span className={styles.codeString}>&apos;moveToEnd&apos;</span>)
      </span>
      <span>
        <span className={styles.codeMuted}>editor.</span>getState()
      </span>
    </pre>
  ),
  '/parser': () => (
    <div className={styles.parserPreview}>
      <PreviewMath row={b.row(chars('2x+5=10'))} fontSize={22} />
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={styles.arrow}
      >
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </svg>
      <svg width="110" height="86" viewBox="0 0 110 86" className={styles.tree}>
        <path
          className={styles.treeEdge}
          d="M55 16 30 40M55 16 80 40M30 52 14 70M30 52 46 70"
        />
        {[
          { x: 34, y: 4, w: 42, label: 'Equals', root: true },
          { x: 14, y: 38, w: 32, label: 'Add' },
          { x: 66, y: 38, w: 28, label: '10' },
          { x: 0, y: 66, w: 28, label: '2x' },
          { x: 32, y: 66, w: 28, label: '5' },
        ].map((node) => (
          <g
            key={node.label}
            className={node.root ? styles.treeRoot : styles.treeNode}
          >
            <rect x={node.x} y={node.y} width={node.w} height={16} rx={4} />
            <text x={node.x + node.w / 2} y={node.y + 11} textAnchor="middle">
              {node.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  ),
  '/auto-solver': () => (
    <div className={styles.solverPreview}>
      <PreviewMath row={b.row(chars('2x+6=10'))} fontSize={19} />
      <PreviewMath row={b.row(chars('2x=4'))} fontSize={19} />
      <span className={styles.solverAnswer}>
        <PreviewMath row={b.row(chars('x=2'))} fontSize={19} />
      </span>
    </div>
  ),
};

const HomeContent: React.FunctionComponent = () => {
  const formula = React.useMemo(() => quadraticFormula(), []);
  return (
    <main className={styles.main}>
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.heroTitle}>
            Math you can edit, read and solve, in the browser
          </h1>
          <p className={styles.heroLede}>
            MathBlocks is a set of packages for math on the web: a structural
            editor, a typesetter that uses OpenType math fonts, a parser, and a
            step-by-step solver. These demos show each one at work.
          </p>
          <div className={styles.heroActions}>
            <ExternalLink
              href={EDITOR_LINK.href}
              className={styles.primaryLink}
              iconSize={15}
            >
              Open the editor
            </ExternalLink>
            <ExternalLink
              href={DOCS_LINK.href}
              className={styles.secondaryLink}
              iconSize={15}
            >
              {DOCS_LINK.label}
            </ExternalLink>
          </div>
        </div>
        <div className={`${pageStyles.card} ${styles.tryIt}`}>
          <span className={pageStyles.kicker}>Try it</span>
          <MathEditor
            row={formula}
            readonly={false}
            fontSize={30}
            className={styles.tryItEditor}
          />
          <span className={styles.tryItNote}>
            Type, or use the arrow keys to move around the formula.
          </span>
        </div>
      </section>

      <section className={styles.demos} aria-labelledby="demos-title">
        <h2 id="demos-title" className={styles.demosTitle}>
          Demos
        </h2>
        <ul className={styles.grid}>
          {DEMOS.map((demo) => (
            <li key={demo.to}>
              <Link
                to={demo.to}
                className={`${pageStyles.card} ${styles.demo}`}
              >
                <div className={styles.preview} aria-hidden="true">
                  {PREVIEWS[demo.to]()}
                </div>
                <div className={styles.demoText}>
                  <h3 className={styles.demoTitle}>{demo.label}</h3>
                  <p className={styles.demoDescription}>{demo.description}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
};

/**
 * The list of demos: what MathBlocks is, a link to the editor and the API docs,
 * which open in a new tab, and a card for each demo page.
 */
const HomePage: React.FunctionComponent = () => {
  const fontData = useFont('stix-two-math');
  if (!fontData) {
    return null;
  }
  return (
    <FontDataContext.Provider value={fontData}>
      <DemoPage>
        <HomeContent />
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default HomePage;
