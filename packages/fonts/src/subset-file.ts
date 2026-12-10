// The path of a subset file inside this package. subsetPath and the generated
// React Native entries (native-assets.ts) both build their paths with it, so
// the two can't disagree about where the subsets live.
export const subsetFile = (folder: string, group: string): string =>
  `subsets/${folder}/${group}.woff`;
