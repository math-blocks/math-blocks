---
'@math-blocks/react': patch
---

Add a `fontVariations` prop to `MathRenderer` and `MathEditor`, which draws a variable font at a location, e.g. `{ wght: 600 }`. A new `cssFontSettings` prop (`'off'`, the default, `'read'` or `'observe'`; the `CssFontSettings` type is exported) also takes axes the prop leaves out from CSS `font-variation-settings` where the component is. With `'observe'`, the components notice when it changes, using `style-observer`, which is loaded only once a component asks for it. `MathEditorHandle` gets a `refresh()` method, and the new `refreshFontSettings()` re-reads the CSS for every component that reads it.
