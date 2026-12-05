// The demo pages that the home page and the side table of contents list, in
// order. Pages that aren't listed here, such as the editor, are reached from
// links that open them in a new tab (see EXTERNAL_LINKS).

// Each demo's route. A new demo needs its route here, which makes the home
// page's previews, keyed by route, fail to compile until it has one too.
export type DemoRoute =
  | '/math-fields'
  | '/math-renderer'
  | '/fonts'
  | '/editor-api'
  | '/parser'
  | '/solver';

export type Demo = {
  readonly to: DemoRoute;
  readonly label: string;
  // A sentence about the page, for its card on the home page.
  readonly description: string;
};

export const DEMOS: readonly Demo[] = [
  {
    to: '/math-fields',
    label: 'Math fields',
    description:
      'The editor as a form input: sizes, styles, states, placeholders, and blanks inside a sentence.',
  },
  {
    to: '/math-renderer',
    label: 'Math renderer',
    description:
      'Math for reading: in running text, as numbered equations, and in worked solutions.',
  },
  {
    to: '/fonts',
    label: 'Fonts and typography',
    description:
      'The math fonts we support, and the OpenType features the typesetter uses with them.',
  },
  {
    to: '/editor-api',
    label: 'Driving the editor from code',
    description:
      'Insert, move and style math through the editor’s handle, one step at a time.',
  },
  {
    to: '/parser',
    label: 'Parser',
    description:
      'See the editor’s tree and the parsed semantic tree change as you type.',
  },
  {
    to: '/solver',
    label: 'Solver',
    description:
      'Step-by-step solutions for linear and quadratic equations, systems, and factoring.',
  },
];

export type ExternalLink = {
  readonly href: string;
  readonly label: string;
};

// The API docs are deployed next to the demo, in docs/ (see
// .github/workflows/deploy.yml).
export const DOCS_URL = `${import.meta.env.BASE_URL}docs/`;

// The editor gets the whole window, so it has no table of contents and opens
// in a new tab, as the API docs do.
export const EDITOR_LINK: ExternalLink = {
  href: '#/editor',
  label: 'Editor playground',
};
export const DOCS_LINK: ExternalLink = {
  href: DOCS_URL,
  label: 'API documentation',
};

// The project's repository, linked from the header of every demo page.
export const GITHUB_URL = 'https://github.com/math-blocks/math-blocks';

export const EXTERNAL_LINKS: readonly ExternalLink[] = [EDITOR_LINK, DOCS_LINK];
