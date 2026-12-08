import type { ReactNode } from 'react';
import type { TreeToggle } from '../hooks/useCollapsedRows';

const INDENT_PX = 20;

/** Task name with a tree indent, an └ marker for sub-tasks, a ▼/▶ expand toggle on parents and an "n open" chip */
export function TreeName({ depth, openChildren = 0, toggle, children }: { depth: number; openChildren?: number; toggle?: TreeToggle; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', paddingLeft: depth * INDENT_PX }}>
      {depth > 0 && <span aria-hidden="true" style={{ color: '#94a3b8', fontWeight: 400 }}>└</span>}
      {toggle && (
        <button
          type="button"
          className={`tree-toggle${toggle.collapsed ? ' tree-toggle--collapsed' : ''}`}
          onClick={(e) => { e.stopPropagation(); toggle.onToggle(); }}
          title={toggle.collapsed ? 'Show sub-tasks' : 'Hide sub-tasks'}
          aria-expanded={!toggle.collapsed}
        >
          {toggle.collapsed ? '▶' : '▼'}
        </button>
      )}
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
      {openChildren > 0 && (
        <span
          title={`${openChildren} open sub-task${openChildren === 1 ? '' : 's'} — finish them to complete this task`}
          style={{
            flexShrink: 0, padding: '0 6px', borderRadius: '10px', fontSize: '10px', fontWeight: 600,
            backgroundColor: '#ede9fe', color: '#6d28d9', whiteSpace: 'nowrap'
          }}
        >
          ▸ {openChildren} open
        </span>
      )}
    </div>
  );
}

/** Read-only row for an ancestor that is not itself in this list (not due / not shown), kept so its sub-tasks keep their context */
export function ContextRow({ depth, name, colSpan, toggle }: { depth: number; name: string; colSpan: number; toggle?: TreeToggle }) {
  return (
    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
      <td style={{ padding: '4px 10px', fontSize: '13px', color: '#64748b', fontStyle: 'italic', fontWeight: 400 }}>
        <TreeName depth={depth} toggle={toggle}>{name}</TreeName>
      </td>
      <td colSpan={colSpan - 1} style={{ padding: '4px 10px', fontSize: '11px', color: '#94a3b8' }}>
        parent task · complete it after its sub-tasks
      </td>
    </tr>
  );
}
