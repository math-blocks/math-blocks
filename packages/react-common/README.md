# @math-blocks/react-common

React context and hooks that
[`@math-blocks/react`](../react) and
[`@math-blocks/react-native`](../react-native) share. They use React, but not
the DOM or React Native, and work with React 18 and 19.

Most apps don't need this package directly: `@math-blocks/react` re-exports
`FontDataContext`.

## Exports

- `FontDataContext` and `useFontData`: the font the components render with.
- `useMissingGlyphs`: reports characters the font can't draw to an
  `onMissingGlyph` callback, once each, after render.
- `useEditorState`: an editor's state and undo history, and the handle that
  changes them (`apply`, `run`, `insert`, `getState`, `canUndo`, `canRedo`).
  It starts over when the `row` it's given changes.
