/**
 * Turns a flat, already-ordered list of tasks into a depth-first tree for table rendering.
 * Ancestors that are not in the list (e.g. a parent that is not due today) are added as
 * "context" rows so a sub-task never looks like a top-level task.
 */

export interface TreeNodeLike {
  id: number;
  name: string;
  parent_task_id?: number | null;
  is_completed?: boolean;
  is_active?: boolean;
}

export interface TreeRow<T> {
  id: number;
  name: string;
  depth: number;
  /** Direct sub-tasks present in this tree (shown or context) */
  childCount: number;
  /** Open (not completed, not NA) direct sub-tasks — the parent cannot be completed while > 0 */
  openChildren: number;
  /** True for an ancestor added only for context; `task` is null then */
  isContext: boolean;
  task: T | null;
}

export const isOpenTask = (t: TreeNodeLike): boolean => !t.is_completed && t.is_active !== false;

export function countOpenChildren(parentId: number, universe: TreeNodeLike[]): number {
  return universe.filter(t => t.parent_task_id === parentId && isOpenTask(t)).length;
}

/**
 * @param ordered  tasks to show, already in the desired order (sibling order follows it)
 * @param universe every task that may be an ancestor or sibling (used for context rows and open-sub-task counts)
 */
export function buildTaskTree<T extends TreeNodeLike>(ordered: T[], universe: TreeNodeLike[] = []): TreeRow<T>[] {
  const lookup = new Map<number, TreeNodeLike>();
  universe.forEach(u => lookup.set(u.id, u));
  ordered.forEach(t => lookup.set(t.id, t));
  const shown = new Map<number, T>(ordered.map(t => [t.id, t]));

  // rank = position of the first shown task in the subtree, so a context ancestor sorts with its descendants
  const rank = new Map<number, number>();
  const included = new Set<number>();
  ordered.forEach((task, index) => {
    const seen = new Set<number>();
    let cur: TreeNodeLike | undefined = task;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      included.add(cur.id);
      const prev = rank.get(cur.id);
      if (prev === undefined || index < prev) rank.set(cur.id, index);
      cur = cur.parent_task_id != null ? lookup.get(cur.parent_task_id) : undefined;
    }
  });

  const children = new Map<number, number[]>();
  const roots: number[] = [];
  included.forEach(id => {
    const parentId = lookup.get(id)?.parent_task_id;
    if (parentId != null && included.has(parentId)) {
      const list = children.get(parentId) ?? [];
      list.push(id);
      children.set(parentId, list);
    } else {
      roots.push(id);
    }
  });

  const openCounts = new Map<number, number>();
  lookup.forEach(t => {
    if (t.parent_task_id != null && isOpenTask(t)) {
      openCounts.set(t.parent_task_id, (openCounts.get(t.parent_task_id) ?? 0) + 1);
    }
  });

  const byRank = (a: number, b: number) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0);
  const rows: TreeRow<T>[] = [];
  const visited = new Set<number>();

  const walk = (id: number, depth: number) => {
    if (visited.has(id)) return;
    visited.add(id);
    const node = lookup.get(id);
    if (!node) return;
    const task = shown.get(id) ?? null;
    rows.push({
      id,
      name: node.name,
      depth,
      childCount: children.get(id)?.length ?? 0,
      openChildren: openCounts.get(id) ?? 0,
      isContext: task === null,
      task
    });
    (children.get(id) ?? []).sort(byRank).forEach(childId => walk(childId, depth + 1));
  };

  roots.sort(byRank).forEach(id => walk(id, 0));
  // Defensive: a parent cycle would leave nodes without a root
  included.forEach(id => walk(id, 0));
  return rows;
}

/** Drops the rows hidden under a collapsed parent (rows are in depth-first order) */
export function hideCollapsed<T>(rows: TreeRow<T>[], isCollapsed: (row: TreeRow<T>) => boolean): TreeRow<T>[] {
  const visible: TreeRow<T>[] = [];
  let hiddenBelowDepth: number | null = null;
  for (const row of rows) {
    if (hiddenBelowDepth !== null) {
      if (row.depth > hiddenBelowDepth) continue;
      hiddenBelowDepth = null;
    }
    visible.push(row);
    if (row.childCount > 0 && isCollapsed(row)) hiddenBelowDepth = row.depth;
  }
  return visible;
}
