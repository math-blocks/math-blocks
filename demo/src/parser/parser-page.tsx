import * as React from 'react';
import ReactJson from '@microlink/react-json-view';

import { MathEditor, MathKeypad, FontDataContext } from '@math-blocks/react';
import { builders, parse } from '@math-blocks/editor';
import type { State } from '@math-blocks/editor';
import type { types } from '@math-blocks/semantic';

import { useFont } from '../shared/fonts';
import DemoPage, { useDark } from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';
import Segmented from '../components/segmented';

import styles from './parser-page.module.css';

const simpleRow = builders.row([
  builders.char('2'),
  builders.char('x'),
  builders.char('+'),
  builders.char('5'),
  builders.char('='),
  builders.char('1'),
  builders.char('0'),
]);

type Tree = 'semantic' | 'editor';

// A tree as collapsible JSON. Each node's `loc` starts collapsed: it's only
// where the node came from in the editor's row.
const TreeView: React.FunctionComponent<{ readonly src: object }> = ({
  src,
}) => {
  const dark = useDark();
  return (
    <ReactJson
      src={src}
      theme={dark ? 'monokai' : 'rjv-default'}
      // The card behind it gives the background.
      style={{ background: 'transparent', overflow: 'auto' }}
      shouldCollapse={(field) => field.name === 'loc'}
      enableClipboard={false}
      showComma={false}
    />
  );
};

const ParserContent: React.FunctionComponent = () => {
  const [tree, setTree] = React.useState<Tree>('semantic');
  const [editTree, setEditTree] = React.useState<State['row']>(simpleRow);
  const [ast, setAst] = React.useState<types.Node>(() => parse(simpleRow));
  const [error, setError] = React.useState<string | null>(null);

  const handleChange = (state: State): void => {
    setEditTree(state.row);
    try {
      setAst(parse(state.row));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main className={pageStyles.main}>
      <div className={pageStyles.intro}>
        <h2 className={pageStyles.heading}>From the editor’s tree to math</h2>
        <p className={pageStyles.lede}>
          The editor keeps math as a tree of characters, fractions, roots and
          other layout. <code>parse</code> from <code>@math-blocks/editor</code>{' '}
          reads that tree as math: a semantic tree of numbers, variables,
          operations and relations that the solver works with. Type in the
          editor to see both trees change.
        </p>
      </div>

      <div className={styles.input}>
        <section
          className={`${pageStyles.card} ${styles.editorCard}`}
          aria-labelledby="input-title"
        >
          <h3 id="input-title" className={pageStyles.kicker}>
            Input
          </h3>
          <MathEditor
            fontSize={48}
            readonly={false}
            row={simpleRow}
            onChange={handleChange}
            className={styles.editor}
          />
        </section>
        <MathKeypad />
      </div>

      <section
        className={`${pageStyles.card} ${styles.treeCard}`}
        aria-labelledby="tree-title"
      >
        <div className={styles.treeHeader}>
          <h3 id="tree-title" className={pageStyles.kicker}>
            Tree
          </h3>
          <Segmented
            label="Show"
            options={[
              { value: 'semantic', label: 'Semantic tree' },
              { value: 'editor', label: 'Editor tree' },
            ]}
            value={tree}
            onChange={setTree}
          />
        </div>
        {tree === 'editor' ? (
          <TreeView src={editTree} />
        ) : error ? (
          <p className={pageStyles.error} role="alert">
            {error}
          </p>
        ) : (
          <TreeView src={ast} />
        )}
      </section>
    </main>
  );
};

const ParserPage: React.FunctionComponent = () => {
  const fontData = useFont('stix-two-math');
  if (!fontData) {
    return null;
  }

  return (
    <FontDataContext.Provider value={fontData}>
      <DemoPage title="Parser" route="/parser">
        <ParserContent />
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default ParserPage;
