---
'@math-blocks/opentype': patch
---

WOFF fonts load where `DecompressionStream` is missing, such as on Hermes, the JavaScript engine React Native and Expo Go use. Their tables are inflated with fflate there, which is loaded only on that path (about 2 KB gzipped). Browsers and Node keep using `DecompressionStream`.
