---
"@math-blocks/react": minor
---

`MathKeypad` is redesigned. Its keys are rounded squares, its symbols are drawn in the math font from `FontDataContext` (the same font as the editor), and tabs switch between six palettes:

- Operators: arithmetic and relations, such as ±, ≠ and ≤.
- Structures: fraction, square root, nth root, superscript, subscript, parentheses, brackets, braces, absolute value and prime.
- Greek letters.
- Calculus: ∑, ∏, ∫, ∬, ∮, ∂, ∇, ∞, primes and lim.
- Matrices: insert a 2×2 or 3×3 matrix with brackets or parentheses, and add or delete rows and columns next to the cursor, with an icon for each.
- Style: color the selection, remove its color, and cancel or uncancel it, which apps used to build their own buttons for.

Each key and tab has an accessible name and a tooltip, and the arrow keys, Home and End move between tabs. Breaking: most keys are now on a tab other than the first, and the matrix keys no longer show text labels such as "+ bmatrix".

The keypad follows the system's light or dark setting. Set `data-theme="light"` or `data-theme="dark"` on an element around it to override that.
