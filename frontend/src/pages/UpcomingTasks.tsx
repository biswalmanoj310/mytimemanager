/**
 * Upcoming Tasks Tab — agenda view
 * One flat list of every dated, open one-off task (project, goal, misc, important), grouped by when it is due:
 * Overdue → Today → Tomorrow → This Week → Next Week → This Month → Next Month → This Year → Next Year.
 * Each task appears in exactly one section; "Move to" changes its due date so it lands in another section.
 * Excludes repeating tasks (daily/weekly/monthly/quarterly/yearly), dream tasks, habits, and challenges
 */

import { useState, useEffect, useMemo } from 'react';
import type { CSSProperties } from 'react';
import { api } from '../services/api';
import { useTaskContext } from '../contexts/TaskContext';
import DeferredDateInput from '../components/DeferredDateInput';
import RowOrderResetButton from '../components/RowOrderResetButton';
import { useCustomRowOrder } from '../hooks/useCustomRowOrder';

type TaskKind = 'project' | 'goal' | 'misc' | 'important';
type TaskSource = 'task' | 'project_task' | 'misc_item';

interface UpcomingTask {
  id: number;
  source: TaskSource;
  kind: TaskKind;
  name: string;
  description?: string;
  due_date: string;
  priority?: number | string;
  category_name?: string;
  frequency?: string;
  allocated_minutes?: number;
  task_type?: string;
  project_name?: string;
  goal_name?: string;
  group_name?: string;
  created_at?: string;
  days_old: number;
  postpone_count: number;
}

interface AgeDistribution {
  le7: number;
  le15: number;
  le30: number;
  le60: number;
  le90: number;
  gt90: number;
}

interface UpcomingResponse {
  tasks: UpcomingTask[];
  age_distribution: AgeDistribution;
  longest_tasks: UpcomingTask[];
}

type BucketKey =
  | 'overdue' | 'today' | 'tomorrow' | 'this_week' | 'next_week'
  | 'this_month' | 'next_month' | 'this_year' | 'next_year' | 'later';

interface BucketDef {
  key: BucketKey;
  label: string;
  icon: string;
  color: string;
  end: string | null; // last day (YYYY-MM-DD) that belongs to the bucket; null = no upper bound
}

const KIND_META: Record<TaskKind, { icon: string; label: string; bg: string; color: string }> = {
  project:   { icon: '📂', label: 'Project',   bg: '#dbeafe', color: '#1d4ed8' },
  goal:      { icon: '🎯', label: 'Goal',      bg: '#ede9fe', color: '#6d28d9' },
  misc:      { icon: '📁', label: 'Misc',      bg: '#d1fae5', color: '#047857' },
  important: { icon: '⭐', label: 'Important', bg: '#fef3c7', color: '#b45309' },
};

const pad = (n: number) => String(n).padStart(2, '0');
const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const ymdToDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const dueYmd = (t: UpcomingTask) => t.due_date.split('T')[0];

// Weeks run Sunday–Saturday, matching the backend
function buildBuckets(now: Date): BucketDef[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekEnd = addDays(today, 6 - today.getDay());
  return [
    { key: 'overdue',    label: 'Overdue',    icon: '🔥', color: '#dc2626', end: toYmd(addDays(today, -1)) },
    { key: 'today',      label: 'Today',      icon: '📍', color: '#2563eb', end: toYmd(today) },
    { key: 'tomorrow',   label: 'Tomorrow',   icon: '➡️', color: '#0891b2', end: toYmd(addDays(today, 1)) },
    { key: 'this_week',  label: 'This Week',  icon: '🗓️', color: '#7c3aed', end: toYmd(weekEnd) },
    { key: 'next_week',  label: 'Next Week',  icon: '📆', color: '#9333ea', end: toYmd(addDays(weekEnd, 7)) },
    { key: 'this_month', label: 'This Month', icon: '🗓️', color: '#059669', end: toYmd(new Date(today.getFullYear(), today.getMonth() + 1, 0)) },
    { key: 'next_month', label: 'Next Month', icon: '📅', color: '#d97706', end: toYmd(new Date(today.getFullYear(), today.getMonth() + 2, 0)) },
    { key: 'this_year',  label: 'This Year',  icon: '🎯', color: '#475569', end: toYmd(new Date(today.getFullYear(), 11, 31)) },
    { key: 'next_year',  label: 'Next Year',  icon: '🔭', color: '#64748b', end: toYmd(new Date(today.getFullYear() + 1, 11, 31)) },
    { key: 'later',      label: 'Later',      icon: '🌅', color: '#94a3b8', end: null },
  ];
}

// First bucket whose end date is on/after the due date; the order of buckets is the priority order
function bucketOf(ymd: string, buckets: BucketDef[]): BucketKey {
  for (const b of buckets) {
    if (b.end === null || ymd <= b.end) return b.key;
  }
  return 'later';
}

const WEEKDAY_FMT: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
const formatDay = (ymd: string) => ymdToDate(ymd).toLocaleDateString('en-US', WEEKDAY_FMT);

const taskEndpoint = (t: UpcomingTask) =>
  t.source === 'project_task' ? `/api/projects/tasks/${t.id}`
    : t.source === 'misc_item' ? `/api/misc-tasks/tasks/${t.id}`
    : `/api/tasks/${t.id}`;

const detailOf = (t: UpcomingTask): string => {
  switch (t.kind) {
    case 'project': return t.project_name || '';
    case 'goal': return [t.goal_name, t.project_name].filter(Boolean).join(' › ');
    case 'misc': return t.group_name || t.category_name || '';
    default: return t.category_name || '';
  }
};

type AgendaRow = UpcomingTask & { uid: string };

export default function UpcomingTasks() {
  const { refreshAll } = useTaskContext();
  const rowOrder = useCustomRowOrder('upcoming:agenda');
  const [data, setData] = useState<UpcomingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [collapsed, setCollapsed] = useState<Set<BucketKey>>(new Set());
  const [ageFilter, setAgeFilter] = useState<string | null>(null);
  const [showLongestWaiting, setShowLongestWaiting] = useState(false);
  const [subtaskModal, setSubtaskModal] = useState<{
    visible: boolean;
    parentTaskId: number | null;
    parentTaskName: string;
  }>({ visible: false, parentTaskId: null, parentTaskName: '' });
  const [subtaskName, setSubtaskName] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      // Spinner only on first load; later refreshes update in place so open date pickers survive
      if (!data) setLoading(true);
      const response = await api.get<UpcomingResponse>('/api/upcoming-tasks/', { params: { view: 'agenda' } });
      setData(response);
    } catch (error) {
      console.error('Error loading upcoming tasks:', error);
    } finally {
      setLoading(false);
    }
  };

  const buckets = useMemo(() => buildBuckets(new Date()), [data]);

  const filterByAge = (tasks: UpcomingTask[]): UpcomingTask[] => {
    if (!ageFilter) return tasks;
    return tasks.filter(t => {
      const d = t.days_old || 0;
      if (ageFilter === 'le7')  return d <= 7;
      if (ageFilter === 'le15') return d > 7 && d <= 15;
      if (ageFilter === 'le30') return d > 15 && d <= 30;
      if (ageFilter === 'le60') return d > 30 && d <= 60;
      if (ageFilter === 'le90') return d > 60 && d <= 90;
      if (ageFilter === 'gt90') return d > 90;
      return true;
    });
  };

  const grouped = useMemo(() => {
    const map = new Map<BucketKey, AgendaRow[]>(buckets.map(b => [b.key, []]));
    for (const t of filterByAge(data?.tasks ?? [])) {
      map.get(bucketOf(dueYmd(t), buckets))!.push({ ...t, uid: `${t.source}:${t.id}` });
    }
    return map;
  }, [data, buckets, ageFilter]);

  // Moving a task sets its due date to the last day of the target section. A section is only offered
  // when that day really falls inside it (e.g. no "This Week" on a Saturday, as today/tomorrow come first).
  const moveTargets = useMemo(
    () => buckets
      .filter(b => b.key !== 'overdue' && b.key !== 'later' && b.end && bucketOf(b.end, buckets) === b.key)
      .map(b => ({ key: b.key, label: b.label, icon: b.icon, date: b.end as string })),
    [buckets]
  );

  const toggleSection = (key: BucketKey) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const updateDueDate = async (task: UpcomingTask, newDate: string) => {
    if (!newDate) return;
    try {
      await api.put(taskEndpoint(task), { due_date: newDate });
      await loadData();
      await refreshAll();
    } catch (error) {
      console.error('Error updating task due date:', error);
      alert('Failed to update due date');
    }
  };

  const handleDeleteTask = async (task: UpcomingTask) => {
    if (!confirm(`Are you sure you want to delete "${task.name}"?`)) return;
    try {
      await api.delete(taskEndpoint(task));
      await loadData();
      await refreshAll();
    } catch (error) {
      console.error('Error deleting task:', error);
      alert('Failed to delete task');
    }
  };

  const handleCompleteTask = async (task: UpcomingTask) => {
    try {
      if (task.source === 'misc_item') {
        await api.put(taskEndpoint(task), { is_completed: true });
      } else {
        await api.post(`${taskEndpoint(task)}/complete`);
      }
      await loadData();
      await refreshAll();
    } catch (error) {
      console.error('Error completing task:', error);
      alert('Failed to complete task');
    }
  };

  const handleEditTask = (row: AgendaRow) => {
    setEditingUid(row.uid);
    setEditName(row.name);
    setEditDueDate(dueYmd(row));
  };

  const handleCancelEdit = () => {
    setEditingUid(null);
    setEditName('');
    setEditDueDate('');
  };

  const handleSaveEdit = async (row: AgendaRow) => {
    try {
      await api.put(taskEndpoint(row), { name: editName, due_date: editDueDate });
      handleCancelEdit();
      await loadData();
      await refreshAll();
    } catch (error) {
      console.error('Error updating task:', error);
      alert('Failed to update task');
    }
  };

  const handleCreateSubtask = async () => {
    if (!subtaskName.trim() || !subtaskModal.parentTaskId) return;
    try {
      // Clone pillar/category from the parent
      const parent = await api.get<any>(`/api/tasks/${subtaskModal.parentTaskId}`);
      await api.post('/api/tasks/', {
        name: subtaskName.trim(),
        pillar_id: parent.pillar_id,
        category_id: parent.category_id,
        follow_up_frequency: parent.follow_up_frequency || 'one_time',
        allocated_minutes: 30,
        parent_task_id: subtaskModal.parentTaskId
      });
      setSubtaskModal({ visible: false, parentTaskId: null, parentTaskName: '' });
      setSubtaskName('');
      await loadData();
      await refreshAll();
    } catch (err) {
      console.error('Error creating sub-task:', err);
      alert('Failed to create sub-task');
    }
  };

  const getAgeBadgeStyle = (daysOld: number): { label: string; bg: string; color: string } => {
    if (daysOld <= 7)  return { label: `${daysOld}d`, bg: '#dcfce7', color: '#15803d' };
    if (daysOld <= 15) return { label: `${daysOld}d`, bg: '#fef9c3', color: '#854d0e' };
    if (daysOld <= 30) return { label: `${daysOld}d`, bg: '#fef3c7', color: '#92400e' };
    if (daysOld <= 60) return { label: `${daysOld}d`, bg: '#ffedd5', color: '#c2410c' };
    if (daysOld <= 90) return { label: `${daysOld}d`, bg: '#fee2e2', color: '#b91c1c' };
    return { label: `${daysOld}d`, bg: '#fce7f3', color: '#be185d' };
  };

  const getAgeRowBg = (daysOld: number, isOverdue: boolean): string => {
    if (isOverdue) return '#fef2f2';
    if (daysOld > 90) return '#fff0f5';
    if (daysOld > 60) return '#fff7f0';
    return '#fff';
  };

  const actionButton = (bg: string): CSSProperties => ({
    padding: '4px 10px',
    fontSize: '11px',
    backgroundColor: bg,
    color: 'white',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
    fontWeight: '600'
  });

  const renderSection = (bucket: BucketDef) => {
    const rows = grouped.get(bucket.key) ?? [];
    if (rows.length === 0) return null;

    const sorted = rowOrder.applyOrderBy(
      [...rows].sort((a, b) => dueYmd(a).localeCompare(dueYmd(b)) || a.name.localeCompare(b.name)),
      r => r.uid,
      bucket.key
    );
    const visibleIds = sorted.map(r => ({ id: r.uid }));
    const isOpen = !collapsed.has(bucket.key);
    const isOverdueSection = bucket.key === 'overdue';
    const subtitle =
      bucket.key === 'today' || bucket.key === 'tomorrow' ? formatDay(bucket.end!)
        : isOverdueSection || bucket.key === 'later' || !bucket.end ? ''
        : `through ${formatDay(bucket.end)}`;
    const thStyle = (width?: string, align: 'left' | 'center' = 'left', last = false): CSSProperties => ({
      padding: '8px 12px',
      textAlign: align,
      fontWeight: '600',
      fontSize: '12px',
      color: bucket.color,
      width,
      borderRight: last ? undefined : `1px solid ${bucket.color}55`
    });

    return (
      <div key={bucket.key} id={`agenda-${bucket.key}`} style={{ marginBottom: '18px', scrollMarginTop: '80px' }}>
        <div
          onClick={() => toggleSection(bucket.key)}
          style={{
            background: `linear-gradient(135deg, ${bucket.color} 0%, ${bucket.color}dd 100%)`,
            padding: '8px 16px',
            borderRadius: '8px',
            marginBottom: isOpen ? '8px' : 0,
            boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
            cursor: 'pointer',
            userSelect: 'none',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <span style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            <span style={{ fontSize: '16px', fontWeight: 600 }}>{bucket.icon} {bucket.label} ({rows.length})</span>
            {subtitle && <span style={{ fontSize: '12px', opacity: 0.9 }}>{subtitle}</span>}
          </span>
          <span style={{ fontSize: '13px' }}>{isOpen ? '▼' : '▶'}</span>
        </div>

        {isOpen && (
          <div className="cmp-wrap" style={{ overflowX: 'auto' }}>
            <table className="cmp-table" style={{ width: '100%' }}>
              <thead>
                <tr style={{ backgroundColor: `${bucket.color}15`, borderBottom: `2px solid ${bucket.color}` }}>
                  <th style={thStyle()}>Task Name</th>
                  <th style={thStyle('220px')}>Type / Category</th>
                  <th style={thStyle('140px', 'center')}>Target Date</th>
                  <th style={thStyle('64px', 'center')}>Age</th>
                  <th style={thStyle('250px', 'center', true)}>Action</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map(task => {
                  const isOverdue = isOverdueSection;
                  const isEditing = editingUid === task.uid;
                  const daysOld = task.days_old || 0;
                  const rowBg = getAgeRowBg(daysOld, isOverdue);
                  const rowHover = isOverdue ? '#fee2e2' : daysOld > 90 ? '#ffe4ef' : '#f1f5f9';
                  const ageBadge = getAgeBadgeStyle(daysOld);
                  const kind = KIND_META[task.kind];
                  const detail = detailOf(task);
                  const currentBucket = bucket.key;

                  return (
                    <tr
                      key={task.uid}
                      style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: rowBg, transition: 'background-color 0.15s ease' }}
                      onMouseEnter={(e) => e.currentTarget.style.backgroundColor = rowHover}
                      onMouseLeave={(e) => e.currentTarget.style.backgroundColor = rowBg}
                      {...rowOrder.rowProps(task.uid, visibleIds, bucket.key)}
                    >
                      <td style={{ padding: '8px 12px', fontSize: '14px', fontWeight: 600, color: '#1e293b', borderRight: '1px solid #e2e8f0', background: 'inherit' }}>
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            style={{ width: '100%', padding: '4px 8px', fontSize: '14px', border: '1px solid #cbd5e1', borderRadius: '4px', fontWeight: 600 }}
                            autoFocus
                          />
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <span>{task.name}</span>
                            {(task.postpone_count || 0) > 0 && (
                              <span style={{ fontSize: '10px', color: task.postpone_count >= 3 ? '#be185d' : '#6b7280', fontWeight: 'normal' }}>
                                {task.postpone_count >= 3
                                  ? `⚠️ Postponed ${task.postpone_count}× — needs attention`
                                  : `↩ Postponed ${task.postpone_count}×`}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px 12px', fontSize: '13px', color: '#64748b', borderRight: '1px solid #e2e8f0', background: 'inherit' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'flex-start' }}>
                          <span style={{
                            padding: '1px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 700,
                            backgroundColor: kind.bg, color: kind.color, whiteSpace: 'nowrap'
                          }}>
                            {kind.icon} {kind.label}
                          </span>
                          {detail && <span style={{ fontSize: '12px' }}>{detail}</span>}
                        </div>
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'center', borderRight: '1px solid #e2e8f0', background: 'inherit' }}>
                        {isEditing ? (
                          <input
                            type="date"
                            value={editDueDate}
                            onChange={(e) => setEditDueDate(e.target.value)}
                            style={{ padding: '4px 8px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px' }}
                          />
                        ) : (
                          <DeferredDateInput
                            value={dueYmd(task)}
                            onChange={(e) => updateDueDate(task, e.target.value)}
                            style={{
                              border: '1px solid #cbd5e1',
                              padding: '4px 8px',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              fontSize: '12px',
                              backgroundColor: isOverdue ? '#fee2e2' : '#fff',
                              color: isOverdue ? '#dc2626' : '#475569'
                            }}
                            title="Click to change due date"
                          />
                        )}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'center', borderRight: '1px solid #e2e8f0', background: 'inherit' }}>
                        <span style={{
                          display: 'inline-block', padding: '2px 7px', borderRadius: '12px', fontSize: '11px', fontWeight: 600,
                          backgroundColor: ageBadge.bg, color: ageBadge.color, whiteSpace: 'nowrap'
                        }}>
                          {ageBadge.label}
                        </span>
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'center', background: 'inherit' }}>
                        {isEditing ? (
                          <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                            <button onClick={() => handleSaveEdit(task)} style={actionButton('#10b981')}>💾 Save</button>
                            <button onClick={handleCancelEdit} style={actionButton('#6b7280')}>❌ Cancel</button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '4px', justifyContent: 'center', alignItems: 'center' }}>
                            <select
                              value=""
                              onChange={(e) => {
                                const target = moveTargets.find(m => m.key === e.target.value);
                                if (target) updateDueDate(task, target.date);
                              }}
                              title="Move to another section (sets the due date to the last day of it)"
                              style={{ width: '100px', padding: '3px 2px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', backgroundColor: '#fff', color: '#334155', cursor: 'pointer' }}
                            >
                              <option value="">↔ Move to…</option>
                              {moveTargets.filter(m => m.key !== currentBucket).map(m => (
                                <option key={m.key} value={m.key}>{m.icon} {m.label} · {formatDay(m.date)}</option>
                              ))}
                            </select>
                            <button onClick={() => handleEditTask(task)} style={actionButton('#3b82f6')} title="Edit task name and date">✏️</button>
                            <button onClick={() => handleCompleteTask(task)} style={actionButton('#10b981')} title="Mark as complete">✅</button>
                            <button onClick={() => handleDeleteTask(task)} style={actionButton('#ef4444')} title="Delete task">🗑️</button>
                            {task.postpone_count >= 3 && task.source === 'task' && (
                              <button
                                onClick={() => setSubtaskModal({ visible: true, parentTaskId: task.id, parentTaskName: task.name })}
                                style={actionButton('#7c3aed')}
                                title="This task has been postponed 3+ times. Break it into smaller sub-tasks!"
                              >
                                🔀
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>Loading upcoming tasks...</div>;
  }

  if (!data) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>No data available</div>;
  }

  const totalTasks = data.tasks.length;
  const shownTasks = Array.from(grouped.values()).reduce((n, rows) => n + rows.length, 0);
  const nonEmptyBuckets = buckets.filter(b => (grouped.get(b.key)?.length ?? 0) > 0);

  return (
    <div style={{ padding: 0 }}>
      <div style={{ marginBottom: '10px', padding: '8px', backgroundColor: '#f9fafb', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: '#1f2937' }}>📅 Upcoming Tasks</h2>
            <p style={{ margin: '2px 0 0 0', fontSize: '13px', color: '#6b7280' }}>
              Agenda • {ageFilter ? `${shownTasks} of ${totalTasks}` : totalTasks} tasks
            </p>
          </div>
          {totalTasks > 0 && data.age_distribution && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#6b7280', whiteSpace: 'nowrap' }}>🕰️ Filter by age:</span>
              {([
                { key: 'le7',  label: '≤ 7 days',   bg: '#dcfce7', border: '#86efac', color: '#15803d' },
                { key: 'le15', label: '8–15 days',  bg: '#fef9c3', border: '#fde047', color: '#854d0e' },
                { key: 'le30', label: '16–30 days', bg: '#fef3c7', border: '#fcd34d', color: '#92400e' },
                { key: 'le60', label: '31–60 days', bg: '#ffedd5', border: '#fdba74', color: '#c2410c' },
                { key: 'le90', label: '61–90 days', bg: '#fee2e2', border: '#fca5a5', color: '#b91c1c' },
                { key: 'gt90', label: '> 90 days',  bg: '#fce7f3', border: '#f9a8d4', color: '#be185d' },
              ] as const).map(({ key, label, bg, border, color }) => {
                const count = data.age_distribution[key] || 0;
                const isActive = ageFilter === key;
                return (
                  <button
                    key={key}
                    onClick={() => setAgeFilter(isActive ? null : key)}
                    disabled={count === 0}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '8px',
                      border: `2px solid ${isActive ? color : border}`,
                      backgroundColor: isActive ? color : bg,
                      color: isActive ? '#fff' : color,
                      cursor: count === 0 ? 'default' : 'pointer',
                      opacity: count === 0 ? 0.35 : 1,
                      fontWeight: 600,
                      fontSize: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '1px',
                      minWidth: '58px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span style={{ fontSize: '15px', fontWeight: 700, lineHeight: 1 }}>{count}</span>
                    <span style={{ fontSize: '10px', fontWeight: 500, lineHeight: 1 }}>{label}</span>
                  </button>
                );
              })}
              {ageFilter && (
                <button
                  onClick={() => setAgeFilter(null)}
                  style={{ fontSize: '11px', padding: '3px 8px', backgroundColor: '#6b7280', color: 'white', border: 'none', borderRadius: '12px', cursor: 'pointer' }}
                >✕ Clear</button>
              )}
            </div>
          )}
        </div>

        {/* Jump chips: one per non-empty section */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          {nonEmptyBuckets.map(b => (
            <button
              key={b.key}
              onClick={() => {
                setCollapsed(prev => { const next = new Set(prev); next.delete(b.key); return next; });
                document.getElementById(`agenda-${b.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              style={{
                padding: '5px 12px', fontSize: '12px', fontWeight: 600, borderRadius: '14px',
                border: `1px solid ${b.color}`, backgroundColor: '#fff', color: b.color, cursor: 'pointer'
              }}
            >
              {b.icon} {b.label} ({grouped.get(b.key)!.length})
            </button>
          ))}

          <RowOrderResetButton visible={rowOrder.isCustom} onReset={rowOrder.reset} defaultLabel="Target date" />

          {data.longest_tasks && data.longest_tasks.length > 0 && (
            <button
              onClick={() => setShowLongestWaiting(v => !v)}
              style={{
                marginLeft: 'auto',
                padding: '6px 14px',
                fontSize: '12px',
                backgroundColor: showLongestWaiting ? '#ea580c' : '#fff7f0',
                color: showLongestWaiting ? '#fff' : '#9a3412',
                border: '1px solid #fed7aa',
                borderRadius: '6px',
                cursor: 'pointer',
                fontWeight: 600,
                whiteSpace: 'nowrap'
              }}
            >
              ⏳ Longest Waiting — Top {data.longest_tasks.length} {showLongestWaiting ? '▲' : '▼'}
            </button>
          )}
        </div>
      </div>

      {data.longest_tasks && data.longest_tasks.length > 0 && showLongestWaiting && (
        <div style={{ marginBottom: '20px', padding: '16px', backgroundColor: '#fff7f0', borderRadius: '10px', border: '1px solid #fed7aa', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#9a3412' }}>
              ⏳ Longest Waiting — Top {data.longest_tasks.length} Oldest Tasks
            </h4>
            <button
              onClick={() => setShowLongestWaiting(false)}
              style={{ fontSize: '11px', padding: '3px 8px', backgroundColor: '#9a3412', color: 'white', border: 'none', borderRadius: '12px', cursor: 'pointer' }}
            >✕ Close</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {data.longest_tasks.map((task, idx) => {
              const badge = getAgeBadgeStyle(task.days_old || 0);
              return (
                <div key={`${task.source}-${task.id}`} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', backgroundColor: '#fff', borderRadius: '6px', border: '1px solid #fed7aa' }}>
                  <span style={{
                    width: '22px', height: '22px', borderRadius: '50%', backgroundColor: '#ea580c', color: 'white',
                    fontSize: '11px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                  }}>{idx + 1}</span>
                  <span style={{ flex: 1, fontSize: '13px', fontWeight: 600, color: '#1e293b' }}>{task.name}</span>
                  <span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 700, backgroundColor: badge.bg, color: badge.color, whiteSpace: 'nowrap' }}>
                    {badge.label} old
                  </span>
                  {(task.postpone_count || 0) > 0 && (
                    <span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600, backgroundColor: '#f3e8ff', color: '#7c3aed', whiteSpace: 'nowrap' }}>
                      ↩ {task.postpone_count}×
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {shownTasks === 0 && (
        <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#f9fafb', borderRadius: '8px', border: '2px dashed #d1d5db' }}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>🎉</div>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: 600, color: '#374151' }}>No Upcoming Tasks</h3>
          <p style={{ margin: 0, fontSize: '14px', color: '#6b7280' }}>
            {ageFilter ? 'No tasks match this age filter.' : 'All caught up! No dated tasks are waiting.'}
          </p>
        </div>
      )}

      {buckets.map(renderSection)}

      {subtaskModal.visible && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: '#fff', borderRadius: '12px', padding: '28px', width: '440px', maxWidth: '95vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', color: '#1e293b', fontWeight: 700 }}>🔀 Break it Down</h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#64748b' }}>
              <strong>"{subtaskModal.parentTaskName}"</strong> has been postponed multiple times.
              Creating a focused sub-task can help you make progress!
            </p>
            <label style={{ fontSize: '13px', fontWeight: 600, color: '#374151', display: 'block', marginBottom: '6px' }}>Sub-task name</label>
            <input
              type="text"
              value={subtaskName}
              onChange={(e) => setSubtaskName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateSubtask()}
              placeholder="e.g. 'Research options for first 30 minutes'"
              autoFocus
              style={{ width: '100%', padding: '10px 12px', fontSize: '14px', border: '2px solid #e2e8f0', borderRadius: '8px', outline: 'none', boxSizing: 'border-box', marginBottom: '20px' }}
            />
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setSubtaskModal({ visible: false, parentTaskId: null, parentTaskName: '' });
                  setSubtaskName('');
                }}
                style={{ padding: '8px 18px', fontSize: '13px', backgroundColor: '#f1f5f9', color: '#374151', border: '1px solid #e2e8f0', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                onClick={handleCreateSubtask}
                disabled={!subtaskName.trim()}
                style={{
                  padding: '8px 18px', fontSize: '13px',
                  backgroundColor: subtaskName.trim() ? '#7c3aed' : '#c4b5fd',
                  color: 'white', border: 'none', borderRadius: '8px',
                  cursor: subtaskName.trim() ? 'pointer' : 'not-allowed', fontWeight: 600
                }}
              >
                ✨ Create Sub-task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
