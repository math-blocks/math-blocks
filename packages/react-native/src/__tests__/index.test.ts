import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

test('exports', async () => {
  // Skia's web build reads CanvasKit when it's imported.
  await LoadSkiaWeb();
  const ReactNativeMath = await import('../index');
  expect(Object.keys(ReactNativeMath).sort()).toEqual([
    'MATH_INPUT_COLORS',
    'MATH_KEYPAD_STYLES',
    'MathEditor',
    'MathInput',
    'MathKeypadProvider',
    'MathKeypadScrollView',
    'MathRenderer',
    'drawScene',
  ]);
});
