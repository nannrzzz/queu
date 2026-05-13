/**
 * TaskProgressCard
 *
 * Shown on the creator's board for shared and delegated tasks.
 * Displays: assignee avatar stack + "X/Y Complete" pill.
 * Click to expand: full assignee list with individual status.
 *
 * Used in: GroupTodoList, KanbanBoard, HomeFeed task rows.
 */

import { useState } from 'react';
import { ChevronDown, ChevronUp, Check, Clock, X, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import type { TaskAssignee } from '@/store/types';

interface TaskProgressCardProps {
  assignees: TaskAssignee[];
  mode: 'shared' | 'delegated';
  /** Whether the current user is the task creator (determines if we show this at all) */
  isCreator: boolean;
}

const STATUS_ICON = {
  completed: <Check className="w-3 h-3 text-green-500" />,
  accepted:  <Clock className="w-3 h-3 text-blue-400" />,
  pending:   <Clock className="w-3 h-3 text-muted-foreground/60" />,
  declined:  <X className="w-3 h-3 text-red-400" />,
};

const STATUS_LABEL = {
  completed: 'Done',
  accepted:  'In progress',
  pending:   'Pending',
  declined:  'Declined',
};

const STATUS_COLOR = {
  completed: 'text-green-600 dark:text-green-400',
  accepted:  'text-blue-500',
  pending:   'text-muted-foreground',
  declined:  'text-red-500',
};

export function TaskProgressCard({ assignees, mode, isCreator }: TaskProgressCardProps) {
  const [expanded, setExpanded] = useState(false);

  if (assignees.length === 0) return null;
  if (mode === 'delegated' && !isCreator) return null;

  const active = assignees.filter((a) => a.status !== 'declined');
  const completed = active.filter((a) => a.status === 'completed').length;
  const total = active.length;
  const allDone = completed === total && total > 0;
  const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="mt-2">
      {/* Summary row — always visible */}
      <button
        onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
        className="flex items-center gap-2 w-full group"
      >
        {/* Avatar stack */}
        <div className="flex items-center -space-x-1.5">
          {active.slice(0, 4).map((a) => (
            <Avatar key={a.id} className="w-5 h-5 border border-card ring-1 ring-background">
              <AvatarImage src={a.avatar} alt={a.name} />
              <AvatarFallback className="text-[8px]">{a.name?.[0] ?? '?'}</AvatarFallback>
            </Avatar>
          ))}
          {active.length > 4 && (
            <div className="w-5 h-5 rounded-full bg-muted border border-card flex items-center justify-center text-[8px] text-muted-foreground font-medium">
              +{active.length - 4}
            </div>
          )}
        </div>

        {/* Progress pill */}
        <Badge
          className={`text-[10px] px-1.5 py-0 font-medium border-0 ${
            allDone
              ? 'bg-green-500/15 text-green-600 dark:text-green-400'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          {completed}/{total} Complete
        </Badge>

        {/* Mode badge */}
        <Badge className="text-[10px] px-1.5 py-0 font-medium border border-border/50 bg-transparent text-muted-foreground/60 flex items-center gap-1">
          <Users className="w-2.5 h-2.5" />
          {mode === 'shared' ? 'Shared' : 'Delegated'}
        </Badge>

        {/* Progress bar */}
        <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${allDone ? 'bg-green-500' : 'bg-primary/50'}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {expanded
          ? <ChevronUp className="w-3 h-3 text-muted-foreground/50 flex-shrink-0" />
          : <ChevronDown className="w-3 h-3 text-muted-foreground/50 flex-shrink-0" />
        }
      </button>

      {/* Expanded assignee list */}
      {expanded && (
        <div className="mt-2 space-y-1 pl-1">
          {assignees.map((a) => (
            <div key={a.id} className="flex items-center gap-2">
              <Avatar className="w-5 h-5 flex-shrink-0">
                <AvatarImage src={a.avatar} alt={a.name} />
                <AvatarFallback className="text-[8px]">{a.name?.[0] ?? '?'}</AvatarFallback>
              </Avatar>
              <span className="text-xs text-foreground/80 flex-1 truncate">{a.name}</span>
              <div className="flex items-center gap-1">
                {STATUS_ICON[a.status]}
                <span className={`text-[10px] ${STATUS_COLOR[a.status]}`}>
                  {STATUS_LABEL[a.status]}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
