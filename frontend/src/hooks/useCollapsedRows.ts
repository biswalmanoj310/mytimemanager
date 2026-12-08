import { useCallback, useState } from 'react';

export interface TreeToggle {
  collapsed: boolean;
  onToggle: () => void;
}

/** Remembers which parent rows are collapsed (per `scope`) in localStorage; everything starts expanded */
export function useCollapsedRows(scope: string) {
  const storageKey = `collapsedTaskRows:${scope}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem(storageKey) || '[]'));
    } catch {
      return new Set<string>();
    }
  });

  const isCollapsed = useCallback((key: string) => collapsed.has(key), [collapsed]);

  const toggle = useCallback((key: string) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      localStorage.setItem(storageKey, JSON.stringify(Array.from(next)));
      return next;
    });
  }, [storageKey]);

  /** Props for TreeName's `toggle`; undefined for rows without sub-tasks */
  const toggleFor = (key: string, childCount: number): TreeToggle | undefined =>
    childCount > 0 ? { collapsed: collapsed.has(key), onToggle: () => toggle(key) } : undefined;

  return { isCollapsed, toggleFor };
}
