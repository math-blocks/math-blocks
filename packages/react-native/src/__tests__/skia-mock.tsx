// A stand-in for React Native Skia in the component tests, which run in jsdom,
// where Skia's Canvas can't draw: it needs a native module or CanvasKit. Use
// it with `vi.mock('@shopify/react-native-skia', () => import('./skia-mock'))`.
//
// Each drawing component renders an element named after it, such as
// <sk-rect>, with its number and string props as attributes, so that the tests
// can see what drawScene asked for. The drawing itself is checked in
// draw-scene.test.tsx.
import * as React from 'react';

type Props = { readonly children?: React.ReactNode } & Record<string, unknown>;

const element = (name: string): React.FC<Props> => {
  const Component: React.FC<Props> = ({ children, ...props }) => {
    const attributes = Object.fromEntries(
      Object.entries(props)
        .filter(
          ([, value]) => typeof value === 'number' || typeof value === 'string',
        )
        .map(([key, value]) => [`data-${key.toLowerCase()}`, String(value)]),
    );
    return React.createElement(name, attributes, children);
  };
  Component.displayName = name;
  return Component;
};

export const Canvas = ({
  children,
  style,
}: {
  readonly children?: React.ReactNode;
  readonly style?: { readonly width: number; readonly height: number };
}): React.ReactElement => (
  <div
    data-testid="canvas"
    data-width={style?.width}
    data-height={style?.height}
  >
    {children}
  </div>
);

export const Group = element('sk-group');
export const Path = element('sk-path');
export const Line = element('sk-line');
export const Rect = element('sk-rect');
export const RoundedRect = element('sk-rounded-rect');
export const DashPathEffect = element('sk-dash');
export const Paint = element('sk-paint');
// A picture from the PictureRecorder below, which draws each of the calls
// recorded in it as the element for the same shape, so that the tests see
// what the editor's recorded drawing has in it as they see drawScene's.
type MockPicture = { readonly calls: readonly string[] };

export const Picture = ({
  picture,
}: {
  readonly picture: MockPicture;
}): React.ReactElement => (
  <>{picture.calls.map((name, i) => React.createElement(name, { key: i }))}</>
);
export const drawAsPicture = (): Promise<object> => Promise.resolve({});

export const vec = (
  x: number,
  y: number,
): { readonly x: number; readonly y: number } => ({ x, y });

type PathBuilder = {
  readonly moveTo: () => PathBuilder;
  readonly lineTo: () => PathBuilder;
  readonly cubicTo: () => PathBuilder;
  readonly quadTo: () => PathBuilder;
  readonly close: () => PathBuilder;
  readonly build: () => object;
};

export const PaintStyle = { Fill: 0, Stroke: 1 };
export const StrokeCap = { Butt: 0, Round: 1, Square: 2 };
export const StrokeJoin = { Bevel: 0, Miter: 1, Round: 2 };

const noop = (): void => {};

export const Skia = {
  Paint: (): Record<string, () => void> => new Proxy({}, { get: () => noop }),
  Color: (color: string): string => color,
  XYWHRect: (x: number, y: number, width: number, height: number): object => ({
    x,
    y,
    width,
    height,
  }),
  RRectXY: (rect: object): object => rect,
  PathEffect: { MakeDash: (): object => ({}) },
  PictureRecorder: (): object => {
    const calls: string[] = [];
    const record = (name: string) => (): void => {
      calls.push(name);
    };
    const canvas = {
      save: noop,
      saveLayer: noop,
      restore: noop,
      translate: noop,
      scale: noop,
      drawPath: record('sk-path'),
      drawRect: record('sk-rect'),
      drawRRect: record('sk-rounded-rect'),
      drawLine: record('sk-line'),
    };
    return {
      beginRecording: () => canvas,
      finishRecordingAsPicture: (): MockPicture => ({ calls }),
      dispose: noop,
    };
  },
  PathBuilder: {
    Make: (): PathBuilder => {
      const builder: PathBuilder = {
        moveTo: () => builder,
        lineTo: () => builder,
        cubicTo: () => builder,
        quadTo: () => builder,
        close: () => builder,
        build: () => ({}),
      };
      return builder;
    },
  },
};
