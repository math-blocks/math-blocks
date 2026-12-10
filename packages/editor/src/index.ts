import * as builders from './char/builders';
import * as types from './char/types';
import * as util from './char/util';
import * as transforms from './char/transforms';
import * as spacing from './char/spacing';
import { NodeType, AccentType, isAccentType } from './shared-types';

export {
  builders,
  transforms,
  spacing,
  types,
  util,
  NodeType,
  AccentType,
  isAccentType,
};

export { print } from './printer/printer';
export { parse } from './parser/parser';
export type { NamedConstant, ParseOptions } from './parser/parser';
export { getReducer } from './reducer/reducer';
export { charToAction, textToActions } from './reducer/text-to-actions';
export { keyToAction, keyUpToAction } from './reducer/keys';
export type { KeyModifiers } from './reducer/keys';
export { runCommand } from './reducer/commands';
export type { EditorCommand, Reducer } from './reducer/commands';
export { createEditorHandle } from './reducer/editor-handle';
export type {
  EditorHandleCore,
  EditorHandleOptions,
} from './reducer/editor-handle';
export type {
  Path,
  Selection,
  State,
  Action,
  MoveScope,
} from './reducer/types';
// Imported and then exported, rather than with `export * as`: React Native's
// Babel preset can't turn `export * as` into CommonJS, and
// @math-blocks/react-native's Jest tests load this file from source with it.
import * as PathUtils from './reducer/path-utils';
import * as SelectionUtils from './reducer/selection-utils';
import * as HistoryUtils from './reducer/history';
export { PathUtils, SelectionUtils, HistoryUtils };
export type { History } from './reducer/history';

export { serializer } from './token/serializer';
