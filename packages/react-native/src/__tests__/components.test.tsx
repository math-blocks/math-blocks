/**
 * @vitest-environment jsdom
 */
// A placeholder for the component tests, which check that React Native
// components run here: `react-native` is aliased to react-native-web (see
// vitest.config.js), React Testing Library renders them into jsdom, and Skia is
// mocked, since its Canvas needs a native module or CanvasKit.
import * as React from 'react';
import { Text, View } from 'react-native';
import { render, screen } from '@testing-library/react';

vi.mock('@shopify/react-native-skia', () => ({
  // Draws nothing, but keeps the canvas in the tree so tests can find it.
  Canvas: ({
    children,
    testID,
  }: {
    children?: React.ReactNode;
    testID?: string;
  }) => <div data-testid={testID}>{children}</div>,
  Rect: () => null,
}));

// Imported after the mock is set up (vi.mock is hoisted above imports anyway).
const { Canvas, Rect } = await import('@shopify/react-native-skia');

const Placeholder = (): React.ReactElement => (
  <View accessibilityLabel="math">
    <Text>x+1</Text>
    <Canvas testID="canvas">
      <Rect x={0} y={0} width={10} height={10} color="red" />
    </Canvas>
  </View>
);

test('renders React Native components with a mocked Skia canvas', () => {
  render(<Placeholder />);
  expect(screen.getByText('x+1')).toBeInTheDocument();
  expect(screen.getByLabelText('math')).toContainElement(
    screen.getByTestId('canvas'),
  );
  expect(React.version).toMatch(/^19\./);
});
