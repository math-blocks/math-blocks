---
'@math-blocks/react-native': patch
---

`MathProvider` makes room for the keypad only once it has slid in, and gives the room back as soon as it starts to slide out, so no black or white band shows between the app and the moving keypad.
