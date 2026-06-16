import { useEffect, useState } from 'react';
import type { Meeting, Task } from '@/store/types';
import { findNowInsertionIndex, getRelativeAgendaLabel, isSameDay, sortByRawStart, toDateStr } from './calendarUtils';
import { MeetingRow, TaskRow } from './AgendaItems';

interface WeekAgendaProps {
  anchor: Date;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onGoToday: () => void;
  tasksByDate: Record<string, Task[]>;
  meetingsByDate: Record<string, Meeting[]>;
  onMeetingSelect?: (meetingId: string) => void;
}

function NowDivider({ now }: { now: Date }) {
  return (
    <div className="flex items-center gap-2 px-1">
      <span className="w-1.5 h-1.5 rounded-full bg-destructive" />
      <span className="flex-1 h-px bg-destructive/40" />
      <span className="text-[10px] font-semibold text-destructive tracking-wide whitespace-nowrap">
        Now · {now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
      </span>
    </div>
  );
}

export function WeekAgenda({
  anchor,
  onPrevWeek,
  onNextWeek,
  onGoToday,
  tasksByDate,
  meetingsByDate,
  onMeetingSelect,
}: WeekAgendaProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const weekStart = new Date(anchor);
  const weekEnd = new Date(anchor);
  weekEnd.setDate(anchor.getDate() + 6);
  const weekRangeLabel = `${weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

  return (
    <div className="space-y-3">
      <div className="border border-border rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-muted/20 border-b border-border/70">
          <button
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 transition-colors"
            onClick={onPrevWeek}
          >
            ← Prev
          </button>
          <button
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
            onClick={onGoToday}
          >
            Today
          </button>
          <button
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 transition-colors"
            onClick={onNextWeek}
          >
            Next →
          </button>
        </div>
        <p className="px-4 py-2 text-xs font-semibold text-muted-foreground text-center">{weekRangeLabel}</p>
      </div>

      {Array.from({ length: 7 }, (_, i) => {
        const day = new Date(anchor);
        day.setDate(anchor.getDate() + i);
        const dateStr = toDateStr(day);
        const meetings = sortByRawStart(meetingsByDate[dateStr] ?? []);
        const tasks = tasksByDate[dateStr] ?? [];
        const hasItems = meetings.length > 0 || tasks.length > 0;
        const showNow = isSameDay(day, now) && hasItems;
        const insertionIndex = showNow ? findNowInsertionIndex(meetings, now) : 0;

        return (
          <div key={dateStr} className="border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-muted/20 border-b border-border/70">
              <h3 className="text-sm font-semibold text-foreground">{getRelativeAgendaLabel(day, now)}</h3>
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
