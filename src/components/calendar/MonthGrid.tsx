import { useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { MONTH_NAMES, DAY_LABELS, getDaysInMonth, getFirstDayOfMonth, getWeekBounds, isSameDay, sortByRawStart, toDateStr } from './calendarUtils';
import { MeetingRow, TaskRow } from './AgendaItems';
import type { Meeting, Task } from '@/store/types';
import { isOverdue } from '@/lib/horizons';
import { useEventLabel } from '@/hooks/useEventLabel';

interface MonthGridProps {
  viewYear: number;
  viewMonth: number;
  selectedDate: Date | null;
  setSelectedDate: (date: Date | null) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToday: () => void;
  tasksByDate: Record<string, Task[]>;
  meetingsByDate: Record<string, Meeting[]>;
  onMeetingSelect?: (meetingId: string) => void;
}

export function MonthGrid({
  viewYear,
  viewMonth,
  selectedDate,
  setSelectedDate,
  onPrevMonth,
  onNextMonth,
  onGoToday,
  tasksByDate,
  meetingsByDate,
  onMeetingSelect,
}: MonthGridProps) {
  const [now, setNow] = useState(() => new Date());
  const today = now;
  const { singular: eventSingular } = useEventLabel();
  const [weekExpanded, setWeekExpanded] = useState(false);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);

  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedStr = selectedDate ? toDateStr(selectedDate) : null;
  const selectedTasks = selectedStr ? (tasksByDate[selectedStr] ?? []) : [];
  const selectedMeetings = selectedStr ? sortByRawStart(meetingsByDate[selectedStr] ?? []) : [];

  const weekBounds = selectedDate ? getWeekBounds(selectedDate) : null;
  const weekTotal = (() => {
    if (!weekBounds) return 0;
    const { start, end } = weekBounds;
    let total = 0;
    Object.entries(tasksByDate).forEach(([dateStr, items]) => {
      const d = new Date(dateStr + 'T12:00:00');
      if (d >= start && d <= end && dateStr !== selectedStr) total += items.length;
    });
    Object.entries(meetingsByDate).forEach(([dateStr, items]) => {
      const d = new Date(dateStr + 'T12:00:00');
      if (d >= start && d <= end && dateStr !== selectedStr) total += items.length;
    });
    return total;
  })();

  const titleClasses = (isSelected: boolean, isToday: boolean) =>
    isSelected
      ? 'bg-primary-foreground/15 text-primary-foreground'
      : isToday
        ? 'bg-accent-1/15 text-accent-1'
        : 'bg-accent text-accent-foreground';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[auto,1fr,auto] items-center gap-2">
        <button onClick={onPrevMonth} className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-semibold text-foreground text-center">{MONTH_NAMES[viewMonth]} {viewYear}</h2>
        <div className="flex items-center gap-2 justify-self-end">
          <button
            onClick={onGoToday}
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
          >
            Today
          </button>
          <button onClick={onNextMonth} className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 mb-1">
        {DAY_LABELS.map((d) => (
          <div key={d} className="text-center text-[10px] font-semibold text-muted-foreground uppercase py-1">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((day, i) => {
          if (day === null) return <div key={`blank-${i}`} className="min-h-[88px] md:min-h-[96px]" />;

          const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const dayDate = new Date(viewYear, viewMonth, day);
          const isToday = isSameDay(dayDate, today);
          const isSelected = selectedDate ? isSameDay(dayDate, selectedDate) : false;
          const dayTasks = tasksByDate[dateStr] ?? [];
          const dayMeetings = sortByRawStart(meetingsByDate[dateStr] ?? []);
          const hasOverdue = dayTasks.some((t) => isOverdue(t.dueDate) && t.status !== 'completed');
          const visibleMeetings = dayMeetings.slice(0, 2);
          const extraMeetings = Math.max(0, dayMeetings.length - visibleMeetings.length);
          const pillClass = titleClasses(isSelected, isToday);

          const inSameWeek = selectedDate ? (() => {
            const { start, end } = getWeekBounds(selectedDate);
            return dayDate >= start && dayDate <= end;
          })() : false;

          return (
            <button
              key={dateStr}
              onClick={() => { setSelectedDate(dayDate); setWeekExpanded(false); }}
              className={`relative min-h-[88px] md:min-h-[96px] flex flex-col items-start justify-start pt-1.5 px-1.5 rounded-lg transition-colors
                ${isSelected ? 'bg-primary text-primary-foreground shadow-sm'
                  : isToday ? 'bg-primary/10 text-primary'
                  : inSameWeek ? 'bg-muted/60 text-foreground'
                  : 'hover:bg-muted text-foreground'}`}
            >
              <span className={`text-xs font-semibold leading-none ${isSelected ? 'text-primary-foreground' : isToday ? 'text-primary' : ''}`}>{day}</span>

              <div className="absolute top-1.5 right-1.5 hidden md:block">
                {dayTasks.length > 0 && (
                  <span className={`w-1.5 h-1.5 rounded-full block ${isSelected ? 'bg-primary-foreground/70' : hasOverdue ? 'bg-destructive' : 'bg-success'}`} />
                )}
              </div>

              <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 md:hidden">
                {dayMeetings.length > 0 && <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : 'bg-accent-1'}`} />}
                {dayTasks.length > 0 && <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : hasOverdue ? 'bg-destructive' : 'bg-success'}`} />}
              </div>

              <div className="hidden md:block mt-1 space-y-0.5 w-full">
                {visibleMeetings.map((meeting) => (
                  <div
                    key={meeting.id}
                    className={`text-[10px] leading-tight truncate px-1 rounded ${pillClass}`}
                  >
                    {meeting.title}
                  </div>
                ))}
                {extraMeetings > 0 && (
                  <div className={`text-[10px] px-1 ${isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>
                    +{extraMeetings} more
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {selectedDate && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground">
            {selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </h3>

          {selectedTasks.length === 0 && selectedMeetings.length === 0 && (
            <p className="text-sm text-muted-foreground/60 text-center py-4">Nothing scheduled.</p>
          )}

          {selectedMeetings.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{eventSingular}s</p>
              {selectedMeetings.map((meeting) => (
                <MeetingRow key={meeting.id} meeting={meeting} onMeetingSelect={onMeetingSelect} />
              ))}
            </div>
          )}

          {selectedTasks.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Tasks Due</p>
              {selectedTasks.map((task) => (
                <TaskRow key={task.id} task={task} />
              ))}
            </div>
          )}

          <div className="border border-border rounded-xl overflow-hidden">
            <button
              className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors"
              onClick={() => setWeekExpanded((e) => !e)}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">Other days this week</span>
                <span className="text-xs font-medium text-muted-foreground">({weekBounds?.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – {weekBounds?.end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})</span>
                {weekTotal > 0 && (
                  <span className="text-[10px] bg-primary/10 text-primary font-semibold px-1.5 py-0.5 rounded-full">
                    {weekTotal} item{weekTotal !== 1 ? 's' : ''}
                  </span>
                )}
              </div>
              {weekExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
            </button>
            {weekExpanded && (
              <div className="px-4 py-3 space-y-3">
                {weekTotal === 0 && <p className="text-sm text-muted-foreground/60 text-center py-2">Nothing else this week.</p>}
                {Array.from({ length: 7 }, (_, i) => {
                  const d = new Date(weekBounds!.start);
                  d.setDate(weekBounds!.start.getDate() + i);
                  const dStr = toDateStr(d);
                  const dTasks = tasksByDate[dStr] ?? [];
                  const dMeetings = sortByRawStart(meetingsByDate[dStr] ?? []);
                  if (dTasks.length === 0 && dMeetings.length === 0) return null;
                  if (dStr === selectedStr) return null;
                  return (
                    <div key={dStr}>
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1.5">
                        {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                      </p>
                      <div className="space-y-2">
                        {dMeetings.map((meeting) => (
                          <MeetingRow key={meeting.id} meeting={meeting} onMeetingSelect={onMeetingSelect} />
                        ))}
                        {dTasks.map((task) => (
                          <TaskRow key={task.id} task={task} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

        </div>
      )}
    </div>
  );
}
