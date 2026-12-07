/**
 * Groups items, such as rules, by the types of node they apply to, so that
 * only the items for a node's type are tried at that node.
 *
 * @param items The items, in the order to try them.
 * @param typesOf The node types an item applies to, or `undefined` if it
 *   applies to nodes of every type.
 * @returns A function that gives the items for a node type, in the order
 *   `items` lists them. Items that apply to every type are in every list,
 *   including the list for a type no item names.
 */
export const indexByNodeType = <T>(
  items: readonly T[],
  typesOf: (item: T) => readonly string[] | undefined,
): ((type: string) => readonly T[]) => {
  const anyType = items.filter((item) => typesOf(item) === undefined);
  const byType = new Map<string, readonly T[]>();
  for (const type of new Set(items.flatMap((item) => typesOf(item) ?? []))) {
    byType.set(
      type,
      items.filter((item) => {
        const types = typesOf(item);
        return types === undefined || types.includes(type);
      }),
    );
  }
  return (type) => byType.get(type) ?? anyType;
};
