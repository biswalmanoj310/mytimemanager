import type { CSSProperties } from 'react';

// Pillar colours follow the app standard: Hard Work blue, Calmness green, Family purple
const PILLAR_STYLES: Record<string, { bg: string; color: string }> = {
  'Hard Work': { bg: '#dbeafe', color: '#1d4ed8' },
  'Calmness': { bg: '#d1fae5', color: '#047857' },
  'Family': { bg: '#ede9fe', color: '#6d28d9' },
};

const chipBase: CSSProperties = {
  display: 'inline-block',
  padding: '1px 8px',
  borderRadius: '999px',
  fontSize: '11px',
  fontWeight: 600,
  lineHeight: '16px',
  whiteSpace: 'nowrap'
};

/** Coloured pillar pill followed by the category in muted text */
export function PillarChip({ pillar, category }: { pillar?: string | null; category?: string | null }) {
  if (!pillar && !category) return null;
  const style = (pillar && PILLAR_STYLES[pillar]) || { bg: '#f1f5f9', color: '#475569' };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
      {pillar && <span style={{ ...chipBase, backgroundColor: style.bg, color: style.color }}>{pillar}</span>}
      {category && <span style={{ fontSize: '12px', color: '#64748b' }}>{category}</span>}
    </span>
  );
}

const toLocalMidnight = (value: string): Date => {
  const [y, m, d] = value.split('T')[0].split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Relative due-date pill: "3d overdue" (red), "Today" (blue), "Tomorrow" / "In 4d" (grey) */
export function DueChip({ dueDate }: { dueDate?: string | null }) {
  if (!dueDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((toLocalMidnight(dueDate).getTime() - today.getTime()) / 86400000);

  let label: string;
  let colors: { bg: string; color: string };
  if (days < 0) {
    label = `${-days}d overdue`;
    colors = { bg: '#fee2e2', color: '#b91c1c' };
  } else if (days === 0) {
    label = 'Today';
    colors = { bg: '#dbeafe', color: '#1d4ed8' };
  } else {
    label = days === 1 ? 'Tomorrow' : `In ${days}d`;
    colors = { bg: '#f1f5f9', color: '#475569' };
  }
  return <span style={{ ...chipBase, fontSize: '10px', backgroundColor: colors.bg, color: colors.color }}>{label}</span>;
}
