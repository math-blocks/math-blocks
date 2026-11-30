import fs from 'node:fs'; import zlib from 'node:zlib';
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f);
  const gz = zlib.gzipSync(b, {level: 9}).length;
  const br = zlib.brotliCompressSync(b, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 11}}).length;
  console.log(`${f.split('/').slice(-2).join('/').padEnd(36)} raw ${String(b.length).padStart(7)}  gz ${String(gz).padStart(6)}  br ${String(br).padStart(6)}`);
}
