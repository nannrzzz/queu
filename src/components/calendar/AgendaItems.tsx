import { AlertCircle, Calendar, CheckSquare } from 'lucide-react';
import { Card } from '../ui/card';
import { getTaskStatusStripe } from '@/lib/cardClassNames';
import { isOverdue } from '@/lib/horizons';
import type { Meeting, Task } from '@/store/types';
import { sortByRawStart } from './calendarUtils';

export function MeetingRow({ meeting, onMeetingSelect }: {
  meeting: Meeting;
  onMeetingSelect?: (meetingId: string) => void;
}) {
  return (
    <Card
      className="p-3 cursor-pointer hover:bg-muted/30 transition-colors border-l-4 border-l-accent-1"
      onClick={() => onMeetingSelect?.(meeting.id)}
    >
      <div className="flex items-start gap-2">
        <Calendar className="w-4 h-4 text-accent-1 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate text-foreground">{meeting.title}</p>
          <p className="text-xs text-muted-foreground">{meeting.time}</p>
        </div>
        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground border-0 flex-shrink-0">
          {meeting.isPast ? 'Debrief' : 'Prep'}
        </span>
      </div>
    </Card>
  );
}

export function TaskRow({ task }: { task: Task }) {
  const overdue = isOverdue(task.dueDate) && task.status !== 'completed';

  return (
    <Card className={`p-3 cursor-pointer hover:bg-muted/30 transition-colors border-l-4 ${getTaskStatusStripe(task)}`}>
      <div className="flex items-start gap-2">
        {overdue ? (
          <AlertCircle className="w-4 h-4 text-destructive flex-shrink-0" />
        ) : (
          <CheckSquare className={`w-4 h-4 flex-shrink-0 ${task.status === 'completed' ? 'text-success' : 'text-muted-foreground/40'}`} />
        )}
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-medium truncate text-foreground ${task.status === 'completed' ? 'line-through text-muted-foreground/60' : ''}`}>
            {task.title}
          </p>
          {task.project ? <p className="text-xs text-muted-foreground">{task.project}</p> : null}
        </div>
        {overdue && <span className="text-[10px] font-semibold text-destructive flex-shrink-0">Overdue</span>}
      </div>
    </Card>
  );
}

export function sortDayMeetings(meetings: Meeting[]) {
  return sortByRawStart(meetings);
}
