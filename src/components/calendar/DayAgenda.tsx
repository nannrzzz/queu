import { useEffect, useState } from 'react';
import type { Meeting, Task } from '@/store/types';
import { MeetingRow, TaskRow } from './AgendaItems';
import { findNowInsertionIndex, getRelativeAgendaLabel, isSameDay, sortByRawStart, toDateStr } from './calendarUtils';

interface DayAgendaProps {
  selectedDate: Date | null;
  setSelectedDate: (date: Date) => void;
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

export function DayAgenda({ selectedDate, setSelectedDate, tasksByDate, meetingsByDate, onMeetingSelect }: DayAgendaProps) {
  const [now, setNow] = useState(() => new Date());
  const today = now;
  const activeDate = selectedDate ?? today;
  const dateStr = toDateStr(activeDate);
  const meetings = sortByRawStart(meetingsByDate[dateStr] ?? []);
  const tasks = tasksByDate[dateStr] ?? [];
  const showNow = isSameDay(activeDate, today) && (meetings.length > 0 || tasks.length > 0);
  const insertionIndex = showNow ? findNowInsertionIndex(meetings, now) : 0;

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const shiftDay = (delta: number) => {
    const next = new Date(activeDate);
    next.setDate(activeDate.getDate() + delta);
    setSelectedDate(next);
  };

  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-muted/20 border-b border-border/70">
        <button
          className="text-xs font-semibold px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 transition-colors"
          onClick={() => shiftDay(-1)}
        >
          ← Prev
        </button>
        <button
          className="text-xs font-semibold px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
          onClick={() => setSelectedDate(today)}
        >
          Today
        </button>
        <button
          className="text-xs font-semibold px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 transition-colors"
          onClick={() => shiftDay(1)}
        >
          Next →
        </button>
      </div>

      <div className="px-4 py-3 border-b border-border/70">
        <h3 className="text-sm font-semibold text-foreground">{getRelativeAgendaLabel(activeDate, today)}</h3>
      </div>

      <div className="p-3 space-y-2">
        {meetings.length === 0 && tasks.length === 0 && <p className="text-sm text-muted-foreground/60 text-center py-2">Nothing scheduled.</p>}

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
}
