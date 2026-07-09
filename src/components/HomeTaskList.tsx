import { useMemo } from 'react';
import { Check } from 'lucide-react';

import type { Task } from '@/store/types';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';

interface HomeTaskListProps {
  tasks: Task[];
  onOpenTask: (task: Task) => void;
  onViewAll: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseIsoDateOnly(value: string): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.slice(0, 10));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const local = new Date(year, month, day);
  return Number.isNaN(local.getTime()) ? null : local;
}

function startOfTodayLocal(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function dueSortKey(task: Task): number {
  const due = parseIsoDateOnly(task.dueDate);
  if (!due) return Number.POSITIVE_INFINITY;
  return due.getTime();
}

function priorityRank(task: Task): number {
  if (task.priority === 'high') return 0;
  if (task.priority === 'medium') return 1;
  return 2;
}

function dueLabel(dueDate: string): string {
  const due = parseIsoDateOnly(dueDate);
  if (!due) return '';

  const today = startOfTodayLocal();
  const tomorrow = new Date(today.getTime() + DAY_MS);

  if (due.getTime() < today.getTime()) return 'Overdue';
  if (due.getTime() === today.getTime()) return 'Today';
  if (due.getTime() === tomorrow.getTime()) return 'Tomorrow';

  const daysAhead = Math.round((due.getTime() - today.getTime()) / DAY_MS);
  if (daysAhead <= 6) {
    return due.toLocaleDateString(undefined, { weekday: 'short' });
  }
  return due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function HomeTaskList({ tasks, onOpenTask, onViewAll }: HomeTaskListProps) {
  const { toggleTaskStatus } = useTaskStore();
  const { user } = useUserStore();

  const sorted = useMemo(() => {
    return tasks
      .filter((task) => task.status === 'not-started' || task.status === 'in-progress')
      .sort((a, b) => {
        const dueA = dueSortKey(a);
        const dueB = dueSortKey(b);
        if (dueA !== dueB) return dueA < dueB ? -1 : 1;

        const priorityDiff = priorityRank(a) - priorityRank(b);
        if (priorityDiff !== 0) return priorityDiff;

        return a.title.localeCompare(b.title);
      });
  }, [tasks]);

  const shown = sorted.slice(0, 8);
  const hiddenCount = sorted.length - shown.length;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      {shown.length === 0 ? (
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
          You&apos;re all caught up — nothing to work on.
        </div>
      ) : (
        <div className="space-y-2.5">
          {shown.map((task, index) => {
            const label = dueLabel(task.dueDate);
            const isOverdue = label === 'Overdue';
            const isToday = label === 'Today';
            const isNext = index === 0;

            return (
              <div
                key={task.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenTask(task)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpenTask(task);
                  }
                }}
                className={[
                  'group flex cursor-pointer items-start gap-3 rounded-xl border bg-background px-3 py-3 transition-colors duration-200 hover:bg-muted/60',
                  isNext
                    ? 'border-primary/40 ring-1 ring-primary/30'
                    : 'border-border',
                ].join(' ')}
              >
                <button
                  type="button"
                  aria-label="Complete task"
                  onClick={(event) => {
                    event.stopPropagation();
                    void toggleTaskStatus(task.id, user?.id);
                  }}
                  className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors duration-200 hover:border-primary/60 hover:text-primary"
                >
                  <Check className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />
                </button>

                <div className="mt-0.5 w-5 shrink-0 text-center text-xs text-muted-foreground">
                  {index + 1}
                </div>

                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm ${isNext ? 'font-semibold text-foreground' : 'font-medium text-foreground'}`}>
                    {task.title}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {label ? (
                      <span
                        className={[
                          'inline-flex items-center rounded-full px-2 py-0.5 text-xs',
                          isOverdue
                            ? 'bg-destructive/10 text-destructive'
                            : isToday
                              ? 'bg-muted text-foreground'
                              : 'bg-muted text-muted-foreground',
                        ].join(' ')}
                      >
                        {label}
                      </span>
                    ) : null}
                    {task.priority === 'high' ? (
                      <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                        ▲ High
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={onViewAll}
              className="w-full rounded-xl border border-dashed border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors duration-200 hover:bg-muted/40 hover:text-foreground"
            >
              +{hiddenCount} more in All Tasks {'\u2192'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
