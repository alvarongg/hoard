import type { LocationNode } from "../types/location";

export interface LocationOption {
  id: string;
  label: string;
  depth: number;
}

/** Depth-first flat list of every node, with its full path as label. */
export function flattenLocations(
  nodes: LocationNode[],
  prefix = "",
  depth = 0,
): LocationOption[] {
  return nodes.flatMap((node) => {
    const label = prefix ? `${prefix} > ${node.name}` : node.name;
    return [
      { id: node.id, label, depth },
      ...flattenLocations(node.children, label, depth + 1),
    ];
  });
}

/** Ids of a node and everything below it (to hide invalid move targets). */
export function descendantIds(nodes: LocationNode[], id: string): Set<string> {
  const result = new Set<string>();
  const collect = (node: LocationNode) => {
    result.add(node.id);
    node.children.forEach(collect);
  };
  const find = (list: LocationNode[]): LocationNode | undefined => {
    for (const node of list) {
      if (node.id === id) return node;
      const hit = find(node.children);
      if (hit) return hit;
    }
    return undefined;
  };
  const start = find(nodes);
  if (start) collect(start);
  return result;
}

/** Splits a "?l=a,b&i=c" style query value into ids. */
export function parseIdList(value: string | null): string[] {
  return (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}
