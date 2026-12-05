// Checks that README.md's package tables match the packages in packages/.
//
// Every package needs a row that links its name to its folder, like
// [`@math-blocks/core`](packages/core), and every packages/ link in the README
// has to point at a package that exists. So adding, renaming or removing a
// package fails CI until the README is updated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');

const packages = fs
  .readdirSync(path.join(root, 'packages'), { withFileTypes: true })
  .filter((entry) =>
    fs.existsSync(path.join(root, 'packages', entry.name, 'package.json')),
  )
  .map((entry) => {
    const pkgJson = path.join(root, 'packages', entry.name, 'package.json');
    const { name } = JSON.parse(fs.readFileSync(pkgJson, 'utf8'));
    return { folder: entry.name, name };
  });

const errors = [];

for (const { folder, name } of packages) {
  const row = `[\`${name}\`](packages/${folder})`;
  if (!readme.includes(row)) {
    errors.push(`README.md has no row for ${name}. Add one that links ${row}`);
  }
}

const folders = new Set(packages.map((pkg) => pkg.folder));
for (const [, folder] of readme.matchAll(/\]\(packages\/([^/)#]+)/g)) {
  if (!folders.has(folder)) {
    errors.push(`README.md links packages/${folder}, which isn't a package`);
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(error);
  process.exit(1);
}
console.log(`README.md lists all ${packages.length} packages.`);
