import type { Task } from '@/store/types';

export type TaskSort = 'default' | 'due-date' | 'priority' | 'recently-updated' | 'recently-created';

const hasIsoDate = (d?: string | null) => Boolean(d && /^\d{4}-\d{2}-\d{2}/.test(d));

/** Sort a copy; never mutate input. Mirrors AllTasksView list semantics exactly. */
export function sortTasksBy(tasks: Task[], sortBy: TaskSort): Task[] {
  const copy = [...tasks];
  switch (sortBy) {
    case 'due-date':
      return copy.sort((a, b) => {
        if (!hasIsoDate(a.dueDate) && !hasIsoDate(b.dueDate)) return 0;
        if (!hasIsoDate(a.dueDate)) return 1;
        if (!hasIsoDate(b.dueDate)) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      });
    case 'priority': {
      const rank: Record<Task['priority'], number> = { high: 0, medium: 1, low: 2 };
      return copy.sort((a, b) => {
        const diff = rank[a.priority] - rank[b.priority];
        if (diff !== 0) return diff;
        if (!hasIsoDate(a.dueDate) && !hasIsoDate(b.dueDate)) return 0;
        if (!hasIsoDate(a.dueDate)) return 1;
        if (!hasIsoDate(b.dueDate)) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      });
    }
    case 'recently-updated':
      return copy.sort((a, b) => {
        if (!a.updatedAt && !b.updatedAt) return 0;
        if (!a.updatedAt) return 1;
        if (!b.updatedAt) return -1;
        return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
      });
    case 'recently-created':
    case 'default':
    default:
      return copy.sort((a, b) => {
        const ac = a.status === 'completed' ? 1 : 0;
        const bc = b.status === 'completed' ? 1 : 0;
        return ac - bc;
      });
  }
}
