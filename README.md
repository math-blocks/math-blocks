# math-blocks

[![CI](https://github.com/math-blocks/math-blocks/actions/workflows/nodejs.yml/badge.svg)](https://github.com/math-blocks/math-blocks/actions/workflows/nodejs.yml)
[![codecov](https://codecov.io/gh/math-blocks/math-blocks/graph/badge.svg)](https://codecov.io/gh/math-blocks/math-blocks)

Libraries and React components for building interactive math applications: a
structural math editor, a typesetter that renders with OpenType MATH fonts, and
a step-by-step solver and grader for algebra.

**[Live demo](https://math-blocks.github.io/math-blocks/)** ·
**[API docs](https://math-blocks.github.io/math-blocks/docs/)** ·
**[Design docs](design/README.md)**

## Packages

Each package's README covers it in more detail.

### Editing and rendering

| Package                                          | Description                                                      |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| [`@math-blocks/react`](packages/react)           | React components for rendering and editing math. Start here.     |
| [`@math-blocks/editor`](packages/editor)         | Framework-independent editor model and operations.               |
| [`@math-blocks/typesetter`](packages/typesetter) | Lays out editor trees as renderer-agnostic scene graphs.         |
| [`@math-blocks/opentype`](packages/opentype)     | Parses OpenType fonts that have a MATH table, and loads subsets. |
| [`@math-blocks/fonts`](packages/fonts)           | Math font subsets (WOFF) that `@math-blocks/react` renders with. |
| [`@math-blocks/tex`](packages/tex)               | Converts between TeX and editor trees.                           |

### Math semantics

| Package                                      | Description                                                 |
| -------------------------------------------- | ----------------------------------------------------------- |
| [`@math-blocks/semantic`](packages/semantic) | Semantic AST for math expressions and equations.            |
| [`@math-blocks/solver`](packages/solver)     | Simplifies expressions and solves equations, showing steps. |
| [`@math-blocks/grader`](packages/grader)     | Checks whether a step a student writes is valid.            |

### Shared

| Package                                  | Description                                         |
| ---------------------------------------- | --------------------------------------------------- |
| [`@math-blocks/core`](packages/core)     | Utility functions and types shared by the packages. |
| [`@math-blocks/parser`](packages/parser) | `parserFactory` for building TDOP/Pratt parsers.    |

## Getting started

```sh
npm install @math-blocks/react @math-blocks/opentype @math-blocks/fonts @math-blocks/tex
```

Copy `node_modules/@math-blocks/fonts/subsets/` to a folder your app serves,
such as `public/fonts/` (the [fonts README](packages/fonts/README.md) lists
other options). Then load a font and render an editor:

```tsx
import { fromBaseUrl, getFontData, loadFontSubsets } from '@math-blocks/opentype';
import { FontDataContext, MathEditor } from '@math-blocks/react';
import { parse } from '@math-blocks/tex';
import '@math-blocks/react/index.css';

const font = await loadFontSubsets(['base'], fromBaseUrl('/fonts/stix-two-math'));
const fontData = getFontData(font, 'stix-two-math');

export function App() {
  return (
    <FontDataContext.Provider value={fontData}>
      <MathEditor row={parse('\\frac{x}{2}+1=5')} readonly={false} />
    </FontDataContext.Provider>
  );
}
```

## Development

You need Node 24 and pnpm 10. With [mise](https://mise.jdx.dev),
`mise install` sets up both.

```sh
pnpm install
pnpm start
```

`pnpm start` serves the demo at http://localhost:5173.

| Script                      | What it does                            |
| --------------------------- | --------------------------------------- |
| `pnpm test`                 | Runs the unit tests (Vitest).           |
| `pnpm e2e`                  | Runs the end-to-end tests (Playwright). |
| `pnpm typecheck`            | Typechecks every package with `tsc -b`. |
| `pnpm lint` / `pnpm format` | Lints with oxlint / formats with oxfmt. |
| `pnpm build`                | Builds the packages with tsdown.        |
| `pnpm build-docs`           | Generates the API docs with TypeDoc.    |

## Releasing

Releases are managed with [changesets](https://github.com/changesets/changesets).
Add a changeset (`pnpm changeset`) to a PR that changes what a package exports.
Merging to `main` opens or updates a release PR, and merging that PR publishes
the packages to npm.

## License

MIT
