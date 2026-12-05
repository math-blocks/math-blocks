// Changelog formatter for `changeset version`, set as `changelog` in
// .changeset/config.json.
//
// It's the default formatter (@changesets/cli/changelog) except for the
// "Updated dependencies" block, which lists the updated packages without the
// commit SHAs of the changesets that bumped them. The default writes one
// `- Updated dependencies [<sha>]` line per changeset, which repeats the same
// SHA when one commit adds changesets for several packages.
import defaultChangelog from '@changesets/cli/changelog';

/** @type {import('@changesets/types').ChangelogFunctions['getDependencyReleaseLine']} */
function getDependencyReleaseLine(_changesets, dependenciesUpdated) {
  if (dependenciesUpdated.length === 0) return Promise.resolve('');
  return Promise.resolve(
    [
      '- Updated dependencies',
      ...dependenciesUpdated.map(
        (dependency) => `  - ${dependency.name}@${dependency.newVersion}`,
      ),
    ].join('\n'),
  );
}

export default {
  getReleaseLine: defaultChangelog.getReleaseLine,
  getDependencyReleaseLine,
};
