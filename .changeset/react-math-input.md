---
'@math-blocks/react': patch
---

Add `MathInput`, a `MathEditor` packaged as a form input. It has a placeholder (text or any React node, with `aria-placeholder`), three sizes, three variants (outlined, filled and underlined), a focus ring, disabled, read-only and invalid states, an inline mode for a blank in a sentence, and a click on the box outside the math focuses the editor at the nearer end. It can be restyled with `--math-input-*` CSS variables, state data attributes, named parts (`data-scope="math-input"` and `data-part`) with `classNames`, or `unstyled`. `MathEditor` takes new `aria-label`, `aria-labelledby`, `aria-describedby`, `aria-placeholder`, `aria-invalid` and `aria-disabled` props for its textbox, and sets `aria-readonly` when it's read-only.
