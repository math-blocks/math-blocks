---
'@math-blocks/typesetter': patch
---

Export the geometry an editor needs to place the cursor from a tap or click and to keep it in view, without the DOM: `hitTestScene` and `clampToScene` take a point in pixels from the top-left of the drawn scene, and `getScrollLeftToShow`, `getCursorMargin` and the `ScrollView` type work out how far to scroll.
