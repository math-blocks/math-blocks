---
'@math-blocks/react-native': patch
---

On the web, `MathView` and `MathInput` draw their math on the CPU into a plain `<canvas>`, rather than into a Skia `Canvas` with a WebGL context of its own. A page can now have more than the 16 or so pieces of math that browsers have WebGL contexts for. iOS and Android still draw on the GPU.
