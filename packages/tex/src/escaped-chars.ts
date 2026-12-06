// The chars that are special in TeX, so they're written with a backslash
// before them, e.g. `\&`.  Without it, `&` would split a matrix cell and `%`
// would start a comment.
export const ESCAPED_CHARS: readonly string[] = ['{', '}', '&', '%', '#', '$'];
