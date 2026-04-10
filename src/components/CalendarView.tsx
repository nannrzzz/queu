import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Calendar, CheckSquare, Clock, AlertCircle } from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { isOverdue } from '@/lib/horizons';

interface CalendarViewProps {
  onMeetingSelect?: (meetingId: string) => void;
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay(); // 0=Sun
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CalendarView({ onMeetingSelect }: CalendarViewProps) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<Date | null>(today);

  const { tasks } = useTaskStore();
  const { meetings } = useMeetingStore();

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);

  // Map tasks to their due dates for dot indicators
  const tasksByDate = useMemo(() => {
    const map: Record<string, typeof tasks> = {};
    tasks.forEach((t) => {
      if (!t.dueDate || t.dueDate === 'No due date') return;
      const d = t.dueDate.slice(0, 10);
      if (!map[d]) map[d] = [];
      map[d].push(t);
    });
    return map;
  }, [tasks]);

  // Map meetings to their start dates
  const meetingsByDate = useMemo(() => {
    const map: Record<string, typeof meetings> = {};
    meetings.forEach((m) => {
      if (!m.rawStart) return;
      const d = m.rawStart.slice(0, 10);
      if (!map[d]) map[d] = [];
      map[d].push(m);
    });
    return map;
  }, [meetings]);

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear(viewYear - 1); setViewMonth(11); }
    else setViewMonth(viewMonth - 1);
    setSelectedDate(null);
  };

  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear(viewYear + 1); setViewMonth(0); }
    else setViewMonth(viewMonth + 1);
    setSelectedDate(null);
  };

  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(today);
  };

  // Build grid cells: leading blanks + day cells
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  // Pad to full weeks
  while (cells.length % 7 !== 0) cells.push(null);

  // Items for selected date panel
  const selectedStr = selectedDate
    ? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`
    : null;

  const selectedTasks = selectedStr ? (tasksByDate[selectedStr] ?? []) : [];
  const selectedMeetings = selectedStr ? (meetingsByDate[selectedStr] ?? []) : [];

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Calendar</h1>
        <button
          onClick={goToday}
          className="text-xs font-semibold px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
        >
          Today
        </button>
      </div>

      {/* Month nav */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={prevMonth}
          className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-semibold text-foreground">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </h2>
        <button
          onClick={nextMonth}
          className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Day labels */}
      <div className="grid grid-cols-7 mb-1">
        {DAY_LABELS.map((d) => (
          <div key={d} className="text-center text-[10px] font-semibold text-muted-foreground uppercase py-1">
            {d}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-0.5 mb-6">
        {cells.map((day, i) => {
          if (day === null) {
            return <div key={`blank-${i}`} className="aspect-square" />;
          }

          const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const dayDate = new Date(viewYear, viewMonth, day);
          const isToday = isSameDay(dayDate, today);
          const isSelected = selectedDate ? isSameDay(dayDate, selectedDate) : false;
          const dayTasks = tasksByDate[dateStr] ?? [];
          const dayMeetings = meetingsByDate[dateStr] ?? [];
          const hasOverdue = dayTasks.some((t) => isOverdue(t.dueDate) && t.status !== 'completed');

          return (
            <button
              key={dateStr}
              onClick={() => setSelectedDate(dayDate)}
              className={`aspect-square flex flex-col items-center justify-start pt-1.5 rounded-lg transition-colors relative
                ${isSelected ? 'bg-primary text-primary-foreground shadow-sm' : isToday ? 'bg-primary/10 text-primary' : 'hover:bg-muted text-foreground'}`}
            >
              <span className={`text-xs font-semibold leading-none ${isSelected ? 'text-primary-foreground' : ''}`}>
                {day}
              </span>
              {/* Dot indicators */}
              {(dayTasks.length > 0 || dayMeetings.length > 0) && (
                <div className="flex gap-0.5 mt-1 flex-wrap justify-center px-0.5">
                  {dayMeetings.length > 0 && (
                    <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : 'bg-blue-400'}`} />
                  )}
                  {dayTasks.length > 0 && (
                    <span className={`w-1.5 h-1.5 rounded-full ${
                      isSelected ? 'bg-primary-foreground/70' : hasOverdue ? 'bg-red-400' : 'bg-emerald-400'
                    }`} />
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected date detail panel */}
      {selectedDate && (
        <div>
          <h3 className="text-sm font-semibold text-foreground mb-3">
            {selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </h3>

          {selectedTasks.length === 0 && selectedMeetings.length === 0 && (
            <p className="text-sm text-muted-foreground/60 text-center py-6">Nothing scheduled.</p>
          )}

          {/* Meetings */}
          {selectedMeetings.length > 0 && (
            <div className="mb-4 space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Meetings</p>
              {selectedMeetings.map((m) => (
                <Card
                  key={m.id}
                  className="p-3 cursor-pointer hover:shadow-sm transition-shadow"
                  onClick={() => onMeetingSelect?.(m.id)}
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-400 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{m.title}</p>
                      <p className="text-xs text-muted-foreground">{m.time}</p>
                    </div>
                    <Badge className="text-xs bg-blue-100 text-blue-700 border-0 flex-shrink-0">
                      {m.isPast ? 'Debrief' : 'Prep'}
                    </Badge>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Tasks */}
          {selectedTasks.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Tasks Due</p>
              {selectedTasks.map((t) => {
                const overdue = isOverdue(t.dueDate) && t.status !== 'completed';
                return (
                  <Card key={t.id} className={`p-3 border-l-4 ${
                    t.priority === 'high' ? 'border-l-red-500' :
                    t.priority === 'medium' ? 'border-l-yellow-500' : 'border-l-green-500'
                  }`}>
                    <div className="flex items-center gap-2">
                      {overdue
                        ? <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                        : <CheckSquare className={`w-4 h-4 flex-shrink-0 ${t.status === 'completed' ? 'text-emerald-500' : 'text-muted-foreground/40'}`} />
                      }
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium truncate ${t.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}>
                          {t.title}
                        </p>
                        {t.project && (
                          <p className="text-[10px] text-primary/70 font-medium">{t.project}</p>
                        )}
                      </div>
                      {overdue && (
                        <span className="text-[10px] font-semibold text-red-500 flex-shrink-0">Overdue</span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center gap-4 mt-6 pt-4 border-t border-border">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-blue-400" />
          Meeting
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          Task
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-red-400" />
          Overdue
        </div>
      </div>
    </div>
  );
}
