import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

// Loading CanvasKit and the whole package takes a few seconds, more while the
// other test files run at the same time.
test('exports', { timeout: 20_000 }, async () => {
  // Skia's web build reads CanvasKit when it's imported.
  await LoadSkiaWeb();
  const ReactNativeMath = await import('../index');
  expect(Object.keys(ReactNativeMath).sort()).toEqual([
    'MATH_INPUT_COLORS',
    'MATH_KEYPAD_STYLES',
    'MathInput',
    'MathProvider',
    'MathScrollView',
    'MathView',
    'drawScene',
    'drawSceneOnCanvas',
    'drawSceneToPicture',
    'typesetMath',
    'useMathScene',
    'useScenePicture',
  ]);
});
