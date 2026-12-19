---
'@math-blocks/react': patch
---

`MathEditor` and `MathInput` take `keypad="custom"` and `onKeypadRequest` for an app that draws its own on-screen keypad: the phone's keyboard stays closed, and the editor says when the app's keypad should open (a tap of a finger or a pen) and close (Escape, or losing the focus). Keys the editor doesn't use, such as Escape, now reach the page's own listeners instead of being stopped. Adds the `KeypadKind` type.
