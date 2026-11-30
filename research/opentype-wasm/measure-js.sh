#!/usr/bin/env bash
# JS baselines: minified (esbuild) + gzip -9 + brotli q11, for the whole
# package and for what typical consumers import after tree-shaking.
# Run from the repo root after `pnpm install && pnpm build`.
# Set PR_TREE to a checkout with #1046 and #1047 merged for the
# "with PRs" / "full scope" rows.
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel); cd "$ROOT"
E=$(ls -d node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild | head -1)
OUT=research/opentype-wasm/out/js; mkdir -p $OUT
DIST=$ROOT/packages/opentype/dist/index.js
$E $DIST --minify --format=esm --outfile=$OUT/dist.min.js --log-level=error
mk() { echo "$2" > $OUT/entry-$1.mjs; $E $OUT/entry-$1.mjs --bundle --minify --format=esm --outfile=$OUT/consumer-$1.min.js --log-level=error --alias:@math-blocks/opentype=$DIST; }
mk parse 'export { parse, getFontData } from "@math-blocks/opentype";'
mk loader 'export { loadFontSubsets, fromBaseUrl, getFontData, parse } from "@math-blocks/opentype";'
mk typesetter 'export { glyphGroupsForText, GlyphNotFoundError } from "@math-blocks/opentype";'
$E research/opentype-wasm/js/slice-entry.ts --bundle --minify --format=esm --outfile=$OUT/slice.min.js --log-level=error
FILES="$DIST $OUT/dist.min.js $OUT/consumer-*.min.js $OUT/slice.min.js"
if [ -n "${PR_TREE:-}" ]; then
  P=$PR_TREE/packages/opentype/src
  printf "export * from '$P/index.ts';\nexport * from '$P/tables/gsub.ts';\nexport * from '$P/math-variations.ts';\n" > $OUT/e-prs.ts
  printf "export * from '$P/variations.ts';\nexport * from '$P/glyph-variations.ts';\nexport * from '$P/tables/fvar.ts';\nexport * from '$P/tables/avar.ts';\nexport * from '$P/tables/gvar.ts';\n" > $OUT/vars.ts
  cat $OUT/e-prs.ts $OUT/vars.ts > $OUT/e-full.ts
  (echo "export { parse } from '$P/parser.ts';"; tail -n +2 $OUT/e-prs.ts; cat $OUT/vars.ts) > $OUT/e-portable.ts
  for e in prs full portable; do $E $OUT/e-$e.ts --bundle --minify --format=esm --outfile=$OUT/with-$e.min.js --log-level=error; done
  FILES="$FILES $OUT/with-*.min.js"
fi
node research/opentype-wasm/size.mjs $FILES
