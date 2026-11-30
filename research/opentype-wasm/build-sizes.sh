#!/usr/bin/env bash
# Builds each wasm variant, runs wasm-opt -Oz, and prints raw/gzip/brotli.
# Usage: WASM_OPT=/path/to/wasm-opt ./build-sizes.sh
set -euo pipefail
cd "$(dirname "$0")"
WASM_OPT=${WASM_OPT:-wasm-opt}
OUT=out; mkdir -p $OUT
build() { # crate name features
  local crate=$1 name=$2 feats=$3 lib
  lib=$(echo "$crate" | tr - _)
  (cd "$crate" && cargo build -q --release --target wasm32-unknown-unknown --no-default-features ${feats:+--features "$feats"})
  cp "$crate/target/wasm32-unknown-unknown/release/$lib.wasm" "$OUT/$name.wasm"
  $WASM_OPT -Oz --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-multivalue --enable-reference-types --strip-debug --strip-producers "$OUT/$name.wasm" -o "$OUT/$name.opt.wasm"
}
for v in "base:" "talc:talc" "bump:bump" "gsub:gsub" "vars:vars" "full:gsub,vars" "full-talc:gsub,vars,talc" "full-bump:gsub,vars,bump"; do
  build proxy-ttf-parser "ttfp-${v%%:*}" "${v#*:}"
done
if [ -d port-slice ]; then
  for v in "base:" "talc:talc" "bump:bump" "corefloat-bump:corefloat,bump"; do build port-slice "port-${v%%:*}" "${v#*:}"; done
fi
node size.mjs $OUT/*.wasm

# wasm-bindgen variant of port-slice: keep target_features for wasm-bindgen,
# then strip with wasm-opt. Glue is measured minified.
E=${ESBUILD:-esbuild}
(cd port-slice && CARGO_PROFILE_RELEASE_STRIP=none cargo build -q --release --target wasm32-unknown-unknown --features bindgen,talc)
for t in web bundler; do
  rm -rf $OUT/bg-$t
  wasm-bindgen --target $t --out-dir $OUT/bg-$t --out-name port port-slice/target/wasm32-unknown-unknown/release/port_slice.wasm
  $WASM_OPT -Oz --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-multivalue --enable-reference-types --strip-debug --strip-producers $OUT/bg-$t/port_bg.wasm -o $OUT/bg-$t/port_bg.opt.wasm
  for js in $OUT/bg-$t/port.js $OUT/bg-$t/port_bg.js; do
    [ -f $js ] && $E $js --minify --format=esm --log-level=error --outfile=${js%.js}.min.js
  done
done
$E js/raw-wrapper.mjs --minify --format=esm --log-level=error --outfile=$OUT/raw-wrapper.min.js
echo "--- bindgen vs raw glue"
node size.mjs $OUT/bg-web/port_bg.opt.wasm $OUT/bg-web/port.min.js $OUT/bg-bundler/port_bg.opt.wasm $OUT/bg-bundler/port.min.js $OUT/bg-bundler/port_bg.min.js $OUT/raw-wrapper.min.js
