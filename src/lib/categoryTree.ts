import type { CatalogCategory, CatalogItem } from "../services/coreCommerceApi";

export type AdminCatalogMode = "all" | "quick" | "general" | "farmer";

export interface CategoryTreeNode {
  category: CatalogCategory;
  parentId: string | null;
  depth: number;
  children: CategoryTreeNode[];
  directItems: CatalogItem[];
  directItemCount: number;
  totalItemCount: number;
  descendantCount: number;
}

export interface CategoryTreeIndex {
  byId: Map<string, CatalogCategory>;
  nodeById: Map<string, CategoryTreeNode>;
  roots: CategoryTreeNode[];
  childrenByParent: Map<string, CatalogCategory[]>;
  orderedNodes: CategoryTreeNode[];
  maxDepth: number;
  hasHierarchy: boolean;
  ancestorsOf: (categoryId: string) => CatalogCategory[];
  descendantIdsOf: (categoryId: string) => Set<string>;
}

export function sortCatalogCategories<T extends CatalogCategory>(rows: T[]): T[] {
  return [...rows].sort((left, right) => {
    const leftSerial =
      Number(left.serial_number || 0) > 0
        ? Number(left.serial_number)
        : Number.MAX_SAFE_INTEGER;
    const rightSerial =
      Number(right.serial_number || 0) > 0
        ? Number(right.serial_number)
        : Number.MAX_SAFE_INTEGER;
    if (leftSerial !== rightSerial) return leftSerial - rightSerial;

    const leftOrder = Number(left.sort_order || 0);
    const rightOrder = Number(right.sort_order || 0);
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;

    return String(left.name || "").localeCompare(String(right.name || ""));
  });
}

export function categoryAdminMode(
  category: CatalogCategory,
  byId?: Map<string, CatalogCategory>,
): "quick" | "general" | "farmer" {
  let current: CatalogCategory | undefined = category;
  const visited = new Set<string>();

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if ((current as CatalogCategory & { catalogue_channel?: string }).catalogue_channel === "farmer") {
      return "farmer";
    }
    if (current.delivery_type === "instant_delivery") {
      return "quick";
    }
    if (current.delivery_type === "one_day_delivery") {
      return "general";
    }
    current = current.parent_id && byId ? byId.get(current.parent_id) : undefined;
  }

  return "general";
}

export function buildCategoryTree(
  categories: CatalogCategory[],
  modeFilter: AdminCatalogMode = "all",
  fullReferenceCategories?: CatalogCategory[],
): CategoryTreeIndex {
  const allById = new Map((fullReferenceCategories || categories).map((c) => [c.id, c]));
  const sortedInput = sortCatalogCategories(categories).filter((cat) =>
    modeFilter === "all" ? true : categoryAdminMode(cat, allById) === modeFilter,
  );

  const byId = new Map(sortedInput.map((cat) => [cat.id, cat]));
  const childrenByParent = new Map<string, CatalogCategory[]>();
  const rawRoots: CatalogCategory[] = [];

  for (const cat of sortedInput) {
    const pid = cat.parent_id ? String(cat.parent_id) : "";
    if (pid && pid !== cat.id && byId.has(pid)) {
      const list = childrenByParent.get(pid) || [];
      list.push(cat);
      childrenByParent.set(pid, list);
    } else {
      rawRoots.push(cat);
    }
  }

  const nodeById = new Map<string, CategoryTreeNode>();
  const orderedNodes: CategoryTreeNode[] = [];
  let maxDepth = 0;
  let hasHierarchy = false;

  const visit = (
    cat: CatalogCategory,
    depth: number,
    parentId: string | null,
    activePath: Set<string>,
  ): CategoryTreeNode => {
    if (depth > maxDepth) maxDepth = depth;
    if (depth > 0) hasHierarchy = true;

    const directItems = Array.isArray(cat.items) ? cat.items : [];
    const nextPath = new Set(activePath);
    nextPath.add(cat.id);

    const childRows = sortCatalogCategories(childrenByParent.get(cat.id) || []).filter(
      (child) => !nextPath.has(child.id),
    );

    const node: CategoryTreeNode = {
      category: cat,
      parentId,
      depth,
      children: [],
      directItems,
      directItemCount: directItems.length,
      totalItemCount: directItems.length,
      descendantCount: 0,
    };

    nodeById.set(cat.id, node);
    orderedNodes.push(node);

    node.children = childRows.map((child) => visit(child, depth + 1, cat.id, nextPath));
    for (const childNode of node.children) {
      node.totalItemCount += childNode.totalItemCount;
      node.descendantCount += 1 + childNode.descendantCount;
    }

    return node;
  };

  const roots = sortCatalogCategories(rawRoots).map((root) =>
    visit(root, 0, null, new Set<string>()),
  );

  function ancestorsOf(categoryId: string): CatalogCategory[] {
    const chain: CatalogCategory[] = [];
    const seen = new Set<string>();
    let current = byId.get(categoryId) || allById.get(categoryId);

    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      chain.unshift(current);
      const pid = current.parent_id ? String(current.parent_id) : "";
      current = pid ? byId.get(pid) || allById.get(pid) : undefined;
    }

    return chain;
  }

  function descendantIdsOf(categoryId: string): Set<string> {
    const result = new Set<string>();
    const walk = (id: string) => {
      const children = childrenByParent.get(id) || [];
      for (const child of children) {
        if (result.has(child.id) || child.id === categoryId) continue;
        result.add(child.id);
        walk(child.id);
      }
    };
    walk(categoryId);
    return result;
  }

  return {
    byId,
    nodeById,
    roots,
    childrenByParent,
    orderedNodes,
    maxDepth,
    hasHierarchy,
    ancestorsOf,
    descendantIdsOf,
  };
}

export function collectCategoryIdsInSubtree(node: CategoryTreeNode): string[] {
  const ids = [node.category.id];
  for (const child of node.children) {
    ids.push(...collectCategoryIdsInSubtree(child));
  }
  return ids;
}
