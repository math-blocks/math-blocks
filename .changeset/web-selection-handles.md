---
'@math-blocks/react': patch
---

`MathEditor` draws a handle at each end of a selection made with a finger or a pen, and either one can be dragged to move that end, with the loupe showing, as in `@math-blocks/react-native`'s editor. The new `selectionHandleColor` prop sets their color. The editor is now `position: relative`, which a class in `className` can override.
