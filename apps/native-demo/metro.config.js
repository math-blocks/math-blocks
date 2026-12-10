// @ts-check
// Metro reads its config with require(), so this file is CommonJS.
/* oxlint-disable typescript/no-var-requires */
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const root = path.resolve(__dirname, '../..');

const config = getDefaultConfig(__dirname);

// The font subsets in @math-blocks/fonts are loaded as assets.
config.resolver.assetExts.push('woff');

// Like the root demo, use each package's source, so that changes to the
// typesetter show up without a build. Their package.json files point at
// dist/, which only exists after `pnpm build`. @math-blocks/fonts/native/*
// is plain JavaScript, so it resolves through the package's exports.
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const match = /^@math-blocks\/([a-z-]+)$/.exec(moduleName);
  if (match && match[1] !== 'native-demo') {
    return {
      type: 'sourceFile',
      filePath: path.join(root, 'packages', match[1], 'src/index.ts'),
    };
  }
  if (moduleName === '@math-blocks/react-native/expo') {
    return {
      type: 'sourceFile',
      filePath: path.join(root, 'packages/react-native/src/expo.ts'),
    };
  }
  return resolveRequest
    ? resolveRequest(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
