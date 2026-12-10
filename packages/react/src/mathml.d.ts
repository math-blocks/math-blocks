// MathML elements for JSX, which React's types don't declare. They're added
// to `React.JSX`, the namespace both @types/react 18 and 19 check JSX
// against (19 has no global `JSX` namespace).
import type * as React from 'react';

type MathmlProps = {
  readonly class?: string;
  readonly id?: string;
  readonly key?: React.Key;
  readonly style?: React.CSSProperties;
  readonly children?: React.ReactNode;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      readonly mrow: MathmlProps;
      readonly mn: MathmlProps;
      readonly mi: MathmlProps;
      readonly mo: MathmlProps & {
        readonly fence?: 'true' | 'false';
        readonly form?: 'prefix' | 'infix' | 'postfix';
      };
      readonly mfrac: MathmlProps; // TODO: restrict to two children
      readonly msup: MathmlProps;
      readonly msub: MathmlProps;
      readonly msubsup: MathmlProps;
      readonly mroot: MathmlProps; // TODO: restrict to two children
      readonly msqrt: MathmlProps;
      readonly mover: MathmlProps & { readonly accent?: 'true' | 'false' };
      readonly munder: MathmlProps;
      readonly munderover: MathmlProps;
      readonly menclose: MathmlProps & { readonly notation?: string };
      readonly mspace: MathmlProps & { readonly width?: string };
      readonly mtext: MathmlProps;
      readonly mtable: MathmlProps;
      readonly mtr: MathmlProps;
      readonly mtd: MathmlProps;
      readonly math: MathmlProps & {
        readonly xmlns: 'http://www.w3.org/1998/Math/MathML';
        readonly display?: 'block' | 'inline';
        readonly ref?: React.Ref<HTMLElement>;
      };
    }
  }
}
