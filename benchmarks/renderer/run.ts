// Times math-blocks, KaTeX, MathJax SVG and MathJax CHTML in Node and in
// Chromium, writes the results to results/, and prints a summary table. Run
// it with `pnpm bench:renderer` from the repo root, which builds dist/ first.
// README.md describes what's measured and the options.
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { chromium } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { CORPUS, PAGE, SINGLE } from './src/corpus';
import type { BenchmarkPage, Timing } from './src/browser/common';
import type { CreateRenderer, NodeRenderer } from './src/node/renderer';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const fontDir = path.join(repo, 'packages/fonts/subsets/stix-two-math');
const require = createRequire(import.meta.url);

type Lib = 'mb' | 'katex' | 'mjsvg' | 'mjchtml';
const LIBS: readonly Lib[] = ['mb', 'katex', 'mjsvg', 'mjchtml'];
const NAMES: Readonly<Record<string, string>> = {
  'mb typeset': 'math-blocks typeset',
  mb: 'math-blocks',
  katex: 'KaTeX',
  mjsvg: 'MathJax SVG',
  mjchtml: 'MathJax CHTML',
};

export type Summary = {
  readonly median: number;
  readonly p10: number;
  readonly p90: number;
  readonly n: number;
};

/** What a run writes to results/. */
export type Results = {
  readonly meta: {
    readonly date: string;
    readonly commit: string;
    readonly dirty: boolean;
    readonly node: string;
    readonly cpu: string;
    readonly chromium?: string;
    readonly versions: Readonly<Record<string, string>>;
  };
  // Warm medians in ms, by expression, then by renderer.
  readonly nodeWarm?: Readonly<
    Record<string, Readonly<Record<string, number>>>
  >;
  // By renderer, then by measurement.
  readonly nodeCold?: Readonly<
    Record<string, Readonly<Record<string, Summary>>>
  >;
  readonly browser?: Readonly<
    Record<string, Readonly<Record<string, Summary>>>
  >;
};

const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};

const log = (message: string): void => {
  process.stderr.write(`${message}\n`);
};

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const percentile = (values: readonly number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
};

const summarize = (values: readonly number[]): Summary => ({
  median: median(values),
  p10: percentile(values, 0.1),
  p90: percentile(values, 0.9),
  n: values.length,
});

const importRenderer = async (lib: string): Promise<CreateRenderer> => {
  const file = lib.startsWith('mj') ? 'mathjax' : lib;
  const module = (await import(`./dist/node/${file}.mjs`)) as {
    readonly create: CreateRenderer;
  };
  return module.create;
};

const createRenderer = async (lib: string): Promise<NodeRenderer> =>
  (await importRenderer(lib))(fontDir, lib === 'mjsvg' ? 'svg' : 'chtml');

// --- Node, cold: one fresh process per run ---

type ColdRun = {
  readonly import: number;
  readonly setup: number;
  readonly first: number;
  readonly page: number;
};

const COLD_PROCESSES = 12;

// The child process run by runNodeCold.
const coldOne = async (lib: string): Promise<void> => {
  const start = performance.now();
  const create = await importRenderer(lib);
  const imported = performance.now();
  const renderer = await create(fontDir, lib === 'mjsvg' ? 'svg' : 'chtml');
  const ready = performance.now();
  renderer.render([SINGLE]);
  const first = performance.now();
  renderer.render(PAGE);
  const page = performance.now();
  const run: ColdRun = {
    import: imported - start,
    setup: ready - imported,
    first: first - ready,
    page: page - first,
  };
  console.log(JSON.stringify(run));
};

const runNodeCold = (): Record<string, Record<string, Summary>> => {
  const results: Record<string, Record<string, Summary>> = {};
  for (const lib of LIBS) {
    const runs: ColdRun[] = [];
    for (let i = 0; i < COLD_PROCESSES; i++) {
      const child = spawnSync(
        process.execPath,
        ['--no-warnings', '--import', 'tsx', 'run.ts', '--cold-one', lib],
        { cwd: here, encoding: 'utf8' },
      );
      if (child.status !== 0) {
        throw new Error(`The cold run of ${lib} failed:\n${child.stderr}`);
      }
      const lines = child.stdout.trim().split('\n');
      runs.push(JSON.parse(lines[lines.length - 1]) as ColdRun);
    }
    const keys: readonly (keyof ColdRun)[] = [
      'import',
      'setup',
      'first',
      'page',
    ];
    results[lib] = Object.fromEntries(
      keys.map((key) => [key, summarize(runs.map((run) => run[key]))]),
    );
    log(`Node, cold, ${lib}: done`);
  }
  return results;
};

// --- Node, warm: medians of batches after warming up ---

const WARMUP = 20;
const BATCHES = 21;

const timeWarm = (fn: () => unknown): number => {
  for (let i = 0; i < WARMUP; i++) fn();
  const start = performance.now();
  fn();
  const once = performance.now() - start;
  // Each batch takes about 5 ms, so short renders aren't lost in the timer's
  // resolution.
  const perBatch = Math.max(1, Math.round(5 / Math.max(once, 0.001)));
  const samples: number[] = [];
  for (let b = 0; b < BATCHES; b++) {
    const batchStart = performance.now();
    for (let i = 0; i < perBatch; i++) fn();
    samples.push((performance.now() - batchStart) / perBatch);
  }
  return median(samples);
};

const runNodeWarm = async (): Promise<
  Record<string, Record<string, number>>
> => {
  const contenders: Record<string, (texs: readonly string[]) => unknown> = {};
  for (const lib of LIBS) {
    const renderer = await createRenderer(lib);
    if (renderer.typeset) {
      contenders[`${lib} typeset`] = renderer.typeset;
    }
    contenders[lib] = renderer.render;
  }
  const cases: [string, readonly string[]][] = [
    ...CORPUS.map(([name, tex]): [string, readonly string[]] => [name, [tex]]),
    ['page-100', PAGE],
  ];
  const results: Record<string, Record<string, number>> = {};
  for (const [name, texs] of cases) {
    const byRenderer: Record<string, number> = {};
    for (const [lib, render] of Object.entries(contenders)) {
      byRenderer[lib] = timeWarm(() => render(texs));
    }
    results[name] = byRenderer;
    log(`Node, warm, ${name}: done`);
  }
  return results;
};

// --- Chromium ---

const COLD_PAGES = 15;
const WARM_RENDERS = 20;
const EDITS = 50;
const THROTTLED_PAGES = 10;
const THROTTLED_EDITS = 40;
const THROTTLE = 4;

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const serve = (root: string): Promise<http.Server> => {
  const server = http.createServer((request, response) => {
    const url = decodeURIComponent((request.url ?? '/').split('?')[0]);
    const file = path.join(root, url === '/' ? 'index.html' : url);
    if (!file.startsWith(root)) {
      response.writeHead(403).end();
      return;
    }
    fs.readFile(file, (error, body) => {
      if (error) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'content-type':
          CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
      });
      response.end(body);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
};

type Tab = {
  readonly page: Page;
  readonly setup: number;
  readonly close: () => Promise<void>;
};

type Call = 'page' | 'single' | 'edit' | 'clear' | 'startEdit';

// Calls window.LIB in the page. The function runs in the browser, so it can't
// use anything from this file.
const call = (page: Page, name: Call, i = 0): Promise<Timing | undefined> =>
  page.evaluate(
    async ([n, index]): Promise<Timing | undefined> => {
      const lib = (window as unknown as { LIB: BenchmarkPage }).LIB;
      if (n === 'edit') return lib.edit(index);
      if (n === 'page') return lib.page();
      if (n === 'single') return lib.single();
      if (n === 'startEdit') return lib.startEdit().then(() => undefined);
      lib.clear();
      return undefined;
    },
    [name, i] as const,
  );

const paint = async (page: Page, name: Call, i = 0): Promise<number> => {
  const timing = await call(page, name, i);
  if (!timing) throw new Error(`${name} returned no timing`);
  return timing.paint;
};

const runBrowser = async (): Promise<{
  readonly version: string;
  readonly results: Record<string, Record<string, Summary>>;
}> => {
  const root = path.join(here, 'dist/www');
  const server = await serve(root);
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('The server has no port');
  }
  const origin = `http://127.0.0.1:${address.port}`;
  // Without the frame-rate limit, paint times aren't rounded up to whole
  // frames.
  const browser = await chromium.launch({
    args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'],
  });

  const open = async (lib: Lib, throttle?: number): Promise<Tab> => {
    const context: BrowserContext = await browser.newContext();
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(`${origin}/?lib=${lib}`);
    await page.waitForFunction(() => 'LIB' in window);
    const setup = await page.evaluate(() =>
      (window as unknown as { LIB: BenchmarkPage }).LIB.setup(),
    );
    if (throttle) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    }
    const close = async (): Promise<void> => {
      await context.close();
      if (errors.length > 0) {
        throw new Error(`${lib} logged errors:\n${errors.join('\n')}`);
      }
    };
    return { page, setup, close };
  };

  const results: Record<string, Record<string, Summary>> = {};
  for (const lib of LIBS) {
    const times: Record<string, number[]> = {
      setup: [],
      single: [],
      page: [],
      warmPage: [],
      edit: [],
      throttledPage: [],
      throttledEdit: [],
    };
    // Cold: a fresh page each time.
    for (let i = 0; i < COLD_PAGES; i++) {
      const tab = await open(lib);
      times.setup.push(tab.setup);
      times.single.push(await paint(tab.page, 'single'));
      await tab.close();
    }
    for (let i = 0; i < COLD_PAGES; i++) {
      const tab = await open(lib);
      times.page.push(await paint(tab.page, 'page'));
      await tab.close();
    }
    // Warm: the same page again and again, after a few renders to warm up.
    {
      const tab = await open(lib);
      for (let i = 0; i < WARM_RENDERS + 5; i++) {
        await call(tab.page, 'clear');
        const time = await paint(tab.page, 'page');
        if (i >= 5) times.warmPage.push(time);
      }
      await call(tab.page, 'clear');
      await call(tab.page, 'startEdit');
      for (let i = 0; i < EDITS + 10; i++) {
        const time = await paint(tab.page, 'edit', i);
        if (i >= 10) times.edit.push(time);
      }
      await tab.close();
    }
    // Throttled, as a stand-in for a low-end phone.
    for (let i = 0; i < THROTTLED_PAGES; i++) {
      const tab = await open(lib, THROTTLE);
      times.throttledPage.push(await paint(tab.page, 'page'));
      await tab.close();
    }
    {
      const tab = await open(lib, THROTTLE);
      await call(tab.page, 'startEdit');
      for (let i = 0; i < THROTTLED_EDITS + 10; i++) {
        const time = await paint(tab.page, 'edit', i);
        if (i >= 10) times.throttledEdit.push(time);
      }
      await tab.close();
    }
    results[lib] = Object.fromEntries(
      Object.entries(times).map(([key, values]) => [key, summarize(values)]),
    );
    log(`Chromium, ${lib}: done`);
  }
  const version = browser.version();
  await browser.close();
  server.close();
  return { version, results };
};

// --- Reporting ---

const git = (...gitArgs: string[]): string =>
  execFileSync('git', gitArgs, { cwd: repo, encoding: 'utf8' }).trim();

const versionOf = (name: string): string =>
  (require(`${name}/package.json`) as { version: string }).version;

const formatMs = (ms: number): string =>
  ms < 1
    ? `${Math.round(ms * 1000)} µs`
    : ms < 10
      ? `${ms.toFixed(2)} ms`
      : `${ms.toFixed(1)} ms`;

const formatChange = (now: number, before: number | undefined): string =>
  before === undefined
    ? ''
    : ` (${now >= before ? '+' : ''}${(((now - before) / before) * 100).toFixed(0)}%)`;

type Row = Readonly<Record<string, number>> | undefined;

type ByLib = Readonly<Record<string, Readonly<Record<string, Summary>>>>;

const medians = (byLib: ByLib | undefined, key: string): Row =>
  byLib &&
  Object.fromEntries(
    Object.entries(byLib).map(([lib, values]) => [lib, values[key].median]),
  );

const ROWS: readonly (readonly [string, (r: Results) => Row])[] = [
  ['Node: page-100, warm', (r) => r.nodeWarm?.['page-100']],
  ['Node: simple, warm', (r) => r.nodeWarm?.simple],
  ['Node: long (24 terms), warm', (r) => r.nodeWarm?.['long (24 terms)']],
  ['Node: import, cold', (r) => medians(r.nodeCold, 'import')],
  ['Node: setup, cold', (r) => medians(r.nodeCold, 'setup')],
  ['Node: page-100, cold process', (r) => medians(r.nodeCold, 'page')],
  ['Chromium: setup', (r) => medians(r.browser, 'setup')],
  [
    'Chromium: 1 expression, cold, to paint',
    (r) => medians(r.browser, 'single'),
  ],
  ['Chromium: page-100, cold, to paint', (r) => medians(r.browser, 'page')],
  ['Chromium: page-100, warm, to paint', (r) => medians(r.browser, 'warmPage')],
  ['Chromium: edit, to paint', (r) => medians(r.browser, 'edit')],
  [
    'Chromium 4× throttled: page-100, cold',
    (r) => medians(r.browser, 'throttledPage'),
  ],
  ['Chromium 4× throttled: edit', (r) => medians(r.browser, 'throttledEdit')],
];

/** A Markdown table of the main results, with the change from `baseline`. */
export const table = (results: Results, baseline?: Results): string => {
  const columns = ['mb typeset', ...LIBS];
  const header = ['', ...columns.map((lib) => NAMES[lib])];
  const lines = [
    `| ${header.join(' | ')} |`,
    `|${header.map(() => '---').join('|')}|`,
  ];
  for (const [label, get] of ROWS) {
    const now = get(results);
    if (!now) continue;
    const before = baseline ? get(baseline) : undefined;
    const cells = columns.map((lib) =>
      now[lib] === undefined
        ? '–'
        : formatMs(now[lib]) + formatChange(now[lib], before?.[lib]),
    );
    lines.push(`| ${label} | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
};

// --- Main ---

const main = async (): Promise<void> => {
  const only = option('--only');
  const nodeWarm = only === 'browser' ? undefined : await runNodeWarm();
  const nodeCold = only === 'browser' ? undefined : runNodeCold();
  const browser = only === 'node' ? undefined : await runBrowser();
  const cpus = os.cpus();
  const results: Results = {
    meta: {
      date: new Date().toISOString(),
      commit: git('rev-parse', '--short', 'HEAD'),
      dirty: git('status', '--porcelain').length > 0,
      node: process.version,
      cpu: `${cpus[0].model} × ${cpus.length}`,
      chromium: browser?.version,
      versions: {
        react: (
          createRequire(path.join(repo, 'package.json'))(
            'react/package.json',
          ) as { version: string }
        ).version,
        katex: versionOf('katex'),
        mathjax: versionOf('@mathjax/src'),
        mathjaxFont: versionOf('@mathjax/mathjax-newcm-font'),
      },
    },
    nodeWarm,
    nodeCold,
    browser: browser?.results,
  };

  const out =
    option('--out') ??
    path.join(
      here,
      'results',
      `${results.meta.date.slice(0, 10)}-${results.meta.commit}.json`,
    );
  fs.writeFileSync(out, `${JSON.stringify(results, null, 2)}\n`);

  const comparePath = option('--compare');
  const baseline = comparePath
    ? (JSON.parse(fs.readFileSync(comparePath, 'utf8')) as Results)
    : undefined;
  console.log(table(results, baseline));
  log(`\nWrote ${path.relative(process.cwd(), out)}`);
};

if (args[0] === '--cold-one') {
  await coldOne(args[1]);
} else {
  await main();
}
