import { useEffect, useState } from 'react';
import type { Meeting, Task } from '@/store/types';
import { getRelativeAgendaLabel, findNowInsertionIndex, sortByRawStart, toDateStr } from './calendarUtils';
import { MeetingRow, TaskRow } from './AgendaItems';

interface WeekAgendaProps {
  tasksByDate: Record<string, Task[]>;
  meetingsByDate: Record<string, Meeting[]>;
  onMeetingSelect?: (meetingId: string) => void;
}

function NowDivider({ now }: { now: Date }) {
  return (
    <div className="flex items-center gap-2 px-1">
      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
      <span className="flex-1 h-px bg-red-500/40" />
      <span className="text-[10px] font-semibold text-red-500 tracking-wide whitespace-nowrap">
        Now · {now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
      </span>
    </div>
  );
}

export function WeekAgenda({ tasksByDate, meetingsByDate, onMeetingSelect }: WeekAgendaProps) {
  const [now, setNow] = useState(() => new Date());
  const today = now;

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="space-y-3">
      {Array.from({ length: 7 }, (_, i) => {
        const day = new Date(today);
        day.setDate(today.getDate() + i);
        const dateStr = toDateStr(day);
        const meetings = sortByRawStart(meetingsByDate[dateStr] ?? []);
        const tasks = tasksByDate[dateStr] ?? [];
        const hasItems = meetings.length > 0 || tasks.length > 0;
        const showNow = i === 0 && hasItems;
        const insertionIndex = showNow ? findNowInsertionIndex(meetings, now) : 0;

        return (
          <div key={dateStr} className="border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-muted/20 border-b border-border/70">
              <h3 className="text-sm font-semibold text-foreground">{getRelativeAgendaLabel(day, today)}</h3>
            </div>

            <div className="p-3 space-y-2">
              {!hasItems && <p className="text-sm text-muted-foreground/60 text-center py-2">Nothing scheduled.</p>}

              {meetings.length > 0 && (
                <div className="space-y-2">
                  {meetings.slice(0, insertionIndex).map((meeting) => (
                    <MeetingRow key={meeting.id} meeting={meeting} onMeetingSelect={onMeetingSelect} />
                  ))}
                  {showNow && <NowDivider now={now} />}
                  {meetings.slice(insertionIndex).map((meeting) => (
                    <MeetingRow key={meeting.id} meeting={meeting} onMeetingSelect={onMeetingSelect} />
                  ))}
                </div>
              )}

              {showNow && meetings.length === 0 && <NowDivider now={now} />}

              {tasks.length > 0 && (
                <div className="space-y-2">
                  {tasks.map((task) => (
                    <TaskRow key={task.id} task={task} />
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
