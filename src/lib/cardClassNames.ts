import type { Task } from '@/store/types';
import { isOverdue } from './horizons';

export function isDueToday(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  const today = new Date();
  return d.getFullYear() === today.getFullYear()
    && d.getMonth() === today.getMonth()
    && d.getDate() === today.getDate();
}

export function getTaskStatusStripe(task: Pick<Task, 'status' | 'dueDate'>): string {
  if (task.status === 'completed') return 'border-l-[6px] border-l-emerald-500';
  if (isOverdue(task.dueDate)) return 'border-l-[6px] border-l-red-500';
  if (task.status === 'in-progress') return 'border-l-[6px] border-l-blue-500';
  if (isDueToday(task.dueDate)) return 'border-l-[6px] border-l-amber-500';
  return 'border-l-[6px] border-l-muted-foreground/30';
}

export function getTaskPriorityBorder(priority: Task['priority']): string {
  if (priority === 'high') return 'ring-[1.5px] ring-inset ring-red-500/60';
  if (priority === 'medium') return 'ring-[1.5px] ring-inset ring-yellow-500/50';
  return ''; // low priority gets no extra ring (default border from Card is enough)
}

export interface MeetingStripeInput {
  rawStart?: string;
  isPast?: boolean;
}

export function getMeetingStripe(meeting: MeetingStripeInput): string {
  if (meeting.isPast) return 'border-l-[6px] border-l-muted-foreground/30';
  if (!meeting.rawStart) return 'border-l-[6px] border-l-blue-500';
  const start = new Date(meeting.rawStart).getTime();
  const now = Date.now();
  const diffMin = (start - now) / 60000;
  if (diffMin >= -5 && diffMin <= 5) return 'border-l-[6px] border-l-red-500';
  if (diffMin > 5 && diffMin <= 30) return 'border-l-[6px] border-l-amber-500';
  if (diffMin < -5) return 'border-l-[6px] border-l-muted-foreground/30';
  return 'border-l-[6px] border-l-blue-500';
}
