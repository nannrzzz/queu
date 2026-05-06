import { Calendar, FolderOpen, User } from 'lucide-react';
import type { ResolvedTaskInput } from '@/lib/parseSmartTaskInput';

interface SmartTaskChipsProps {
  resolved: ResolvedTaskInput;
}

export function SmartTaskChips({ resolved }: SmartTaskChipsProps) {
  const hasAny = !!(resolved.dueDate || resolved.assigneeMatch || resolved.projectMatch);
  const showHint = !!(resolved.dueDate || resolved.assigneeId || resolved.projectId);
  if (!hasAny) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {resolved.dueDateLabel && (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs">
          <Calendar className="w-3 h-3" />
          {resolved.dueDateLabel}
        </span>
      )}

      {resolved.assigneeMatch && (
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${resolved.assigneeId ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'}`}>
          <User className="w-3 h-3" />
          {resolved.assigneeId ? `@${resolved.assigneeName}` : `@${resolved.assigneeMatch} (no match)`}
        </span>
      )}

      {resolved.projectMatch && (
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${resolved.projectId ? 'bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400' : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'}`}>
          <FolderOpen className="w-3 h-3" />
          {resolved.projectId ? `#${resolved.projectName}` : `#${resolved.projectMatch} (no match)`}
        </span>
      )}

      {showHint && <span className="text-[10px] text-muted-foreground self-center">auto-filled below</span>}
    </div>
  );
}
