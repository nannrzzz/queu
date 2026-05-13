import { MoveRight, X } from 'lucide-react';
import type { DisplayColumn } from './kanbanCollision';
import type { Task } from '@/store/types';

export function BulkActionBar({
  count,
  columns,
  onMove,
  onDelete,
  onClear,
}: {
  count: number;
  columns: DisplayColumn[];
  onMove: (status: Task['status']) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-primary/10 border border-primary/20 rounded-lg mb-3">
      <span className="text-sm font-medium text-primary whitespace-nowrap w-24 flex-shrink-0">
        {count} selected
      </span>
      <div className="flex-1 flex items-center justify-center gap-1.5 flex-wrap">
        <span className="text-xs text-muted-foreground flex items-center gap-1 mr-1">
          <MoveRight className="w-3.5 h-3.5" /> Move to:
        </span>
        {columns.map((col) => (
          <button
            key={col.id}
            onClick={() => onMove(col.id)}
            className="px-2.5 py-1 text-xs rounded-full bg-muted hover:bg-muted/70 border border-border transition-colors"
          >
            {col.label}
          </button>
        ))}
        <button
          onClick={onDelete}
          className="px-2.5 py-1 text-xs rounded-full bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20 transition-colors ml-2"
        >
          Delete
        </button>
      </div>
      <button
        onClick={onClear}
        className="p-1 text-muted-foreground/60 hover:text-muted-foreground transition-colors flex-shrink-0 w-24 flex justify-end"
        title="Clear selection"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
