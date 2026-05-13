import { pointerWithin, rectIntersection, type CollisionDetection } from '@dnd-kit/core';
import type { KanbanColumn } from '@/store/useKanbanColumnsStore';
import type { Task } from '@/store/types';

export type DisplayColumn = { id: Task['status']; label: string; color: string; headerColor: string };

const COLOR_MAP: Record<string, { border: string; header: string }> = {
  'bg-gray-400':   { border: 'border-gray-400/40',   header: 'bg-gray-500/10 text-gray-400' },
  'bg-blue-400':   { border: 'border-blue-400/40',   header: 'bg-blue-500/10 text-blue-400' },
  'bg-indigo-400': { border: 'border-indigo-400/40', header: 'bg-indigo-500/10 text-indigo-400' },
  'bg-purple-400': { border: 'border-purple-400/40', header: 'bg-purple-500/10 text-purple-400' },
  'bg-pink-400':   { border: 'border-pink-400/40',   header: 'bg-pink-500/10 text-pink-400' },
  'bg-red-400':    { border: 'border-red-400/40',    header: 'bg-red-500/10 text-red-400' },
  'bg-orange-400': { border: 'border-orange-400/40', header: 'bg-orange-500/10 text-orange-400' },
  'bg-yellow-400': { border: 'border-yellow-400/40', header: 'bg-yellow-500/10 text-yellow-400' },
  'bg-green-400':  { border: 'border-green-400/40',  header: 'bg-green-500/10 text-green-400' },
  'bg-teal-400':   { border: 'border-teal-400/40',   header: 'bg-teal-500/10 text-teal-400' },
};

export const kanbanCollision: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  const colHit = pointerCollisions.find((c) => (c.id as string).startsWith('col:'));
  if (colHit) return [colHit];
  if (pointerCollisions.length > 0) return pointerCollisions;

  const rectCollisions = rectIntersection(args);
  const colRectHit = rectCollisions.find((c) => (c.id as string).startsWith('col:'));
  if (colRectHit) return [colRectHit];
  return rectCollisions;
};

export function toDisplayColumn(col: KanbanColumn): DisplayColumn {
  const colors = COLOR_MAP[col.color] ?? { border: 'border-border', header: 'bg-muted text-muted-foreground' };
  return {
    id: col.status_key as Task['status'],
    label: col.name,
    color: colors.border,
    headerColor: colors.header,
  };
}
