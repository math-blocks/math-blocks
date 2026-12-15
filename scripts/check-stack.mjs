// Checks that pushing a commit to a branch won't close the open PRs based on
// that branch.
//
// GitHub marks a PR as merged, and closes it, as soon as its base branch
// contains its head commit. In a stack (main ← A ← B ← C), pushing B's branch
// with C's commits in it closes C, and a closed PR can't be reopened. Run this
// before pushing a branch that other PRs are based on:
//
//   pnpm check-stack <branch> [<commit>]
//
// <commit> defaults to HEAD. Needs `gh` signed in, and fetches the heads of
// the PRs it checks from origin.
import { execFileSync } from 'node:child_process';

const run = (cmd, args) =>
  execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

const succeeds = (cmd, args) => {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

const [branch, commit = 'HEAD'] = process.argv.slice(2);
if (!branch) {
  console.error('Usage: pnpm check-stack <branch> [<commit>]');
  process.exit(2);
}

const remote = run('git', ['remote', 'get-url', 'origin']);
const match = remote.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/);
if (!match) {
  console.error(`Can't tell the GitHub repository from origin (${remote})`);
  process.exit(2);
}
const repo = match[1];
const sha = run('git', ['rev-parse', '--verify', `${commit}^{commit}`]);

const pulls = JSON.parse(
  run('gh', [
    'api',
    `repos/${repo}/pulls?state=open&per_page=100&base=${encodeURIComponent(branch)}`,
  ]),
);

const errors = [];
for (const pull of pulls) {
  const head = pull.head.sha;
  if (!succeeds('git', ['cat-file', '-e', `${head}^{commit}`])) {
    run('git', ['fetch', '--quiet', 'origin', `refs/pull/${pull.number}/head`]);
  }
  if (succeeds('git', ['merge-base', '--is-ancestor', head, sha])) {
    errors.push(
      `#${pull.number} (${pull.head.ref}) is based on ${branch}, and ${commit} already contains its head ${head.slice(0, 7)}. Pushing it would close #${pull.number} as merged.`,
    );
  }
}

if (errors.length > 0) {
  for (const error of errors) {
    console.error(error);
  }
  process.exit(1);
}
console.log(
  `${commit} can go to ${branch}: none of its ${pulls.length} open PRs would close.`,
);
