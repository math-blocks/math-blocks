---
'@math-blocks/react': patch
---

Add a `fontVariations` prop to `MathRenderer` and `MathEditor`, which draws a variable font at a location, e.g. `{ wght: 600 }`. Axes the prop leaves out are read from CSS `font-variation-settings` where the component is, and the components notice when it changes. `MathEditorHandle` gets a `refresh()` method, and the new `refreshFontSettings()` re-reads the CSS for every component on the page.
