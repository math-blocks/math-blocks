---
'@math-blocks/react': patch
---

Add a `renderMode` prop to `MathEditor`. It defaults to `RenderMode.Dynamic`, as before, which makes every row at least as tall and deep as the cursor so that typing a letter with an ascender or a descender doesn't change the size of the math. `RenderMode.Static` typesets each row only as tall and deep as its contents, as `MathRenderer` does by default.
