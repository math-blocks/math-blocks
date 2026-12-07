---
'@math-blocks/react': patch
---

Add a `cancelColor` prop to `MathEditor`, `MathRenderer` and `MathInput`, which draws every cancel strike in one colour, so that a strike over coloured math can stand out from it. Without it, a strike takes the colour of the math it crosses.
