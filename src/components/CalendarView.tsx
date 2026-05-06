import { useState, useMemo, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Calendar, CheckSquare, Clock, AlertCircle, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useEventLabel } from '@/hooks/useEventLabel';
import { getTaskStatusStripe, getTaskPriorityBorder } from '@/lib/cardClassNames';
import { isOverdue } from '@/lib/horizons';

interface CalendarViewProps {
  onMeetingSelect?: (meetingId: string) => void;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

function toDateStr(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getWeekBounds(date: Date): { start: Date; end: Date } {
  const day = date.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(date);
  mon.setDate(date.getDate() + diffToMon);
  mon.setHours(0, 0, 0, 0);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  sun.setHours(23, 59, 59, 999);
  return { start: mon, end: sun };
}

function formatTime(hour: number, minute: number) {
  const ampm = hour < 12 ? 'AM' : 'PM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const m = minute === 0 ? '' : `:${String(minute).padStart(2, '0')}`;
  return `${h}${m} ${ampm}`;
}

function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr) return null;
  const match = timeStr.match(/(\d+):?(\d*)\s*(AM|PM)/i);
  if (!match) return null;
  let h = parseInt(match[1]);
  const m = parseInt(match[2] || '0');
  const ampm = match[3].toUpperCase();
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return h * 60 + m;
}

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAY_LABELS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

const DURATION_OPTIONS = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '1 hr', value: 60 },
  { label: '1.5 hrs', value: 90 },
  { label: '2 hrs', value: 120 },
];

// Hours 6 AM – 10 PM
const HOURS = Array.from({ length: 17 }, (_, i) => i + 6);
const MINUTES = [0, 15, 30, 45];

// ─── Slot generator ───────────────────────────────────────────────────────────

type Slot = { startMins: number; label: string; timeStr: string };

function getSlotsForDate(
  dateStr: string,
  meetingsByDate: Record<string, { time: string }[]>,
  winStartMins: number,
  winEndMins: number,
  dur: number
): Slot[] {
  const busy: Array<{ start: number; end: number }> = [];
  (meetingsByDate[dateStr] ?? []).forEach((m) => {
    const startMins = parseTimeToMinutes(m.time);
    if (startMins !== null) busy.push({ start: startMins, end: startMins + 60 });
  });
  busy.sort((a, b) => a.start - b.start);

  const slots: Slot[] = [];
  let cursor = winStartMins;

  for (const b of busy) {
    if (cursor + dur <= b.start) {
      for (let s = cursor; s + dur <= Math.min(b.start, winEndMins); s += 15) {
        const h = Math.floor(s / 60); const mn = s % 60;
        slots.push({
          startMins: s,
          label: `${formatTime(h, mn)} – ${formatTime(Math.floor((s + dur) / 60), (s + dur) % 60)}`,
          timeStr: `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}`,
        });
      }
    }
    cursor = Math.max(cursor, b.end);
  }
  for (let s = cursor; s + dur <= winEndMins; s += 15) {
    const h = Math.floor(s / 60); const mn = s % 60;
    slots.push({
      startMins: s,
      label: `${formatTime(h, mn)} – ${formatTime(Math.floor((s + dur) / 60), (s + dur) % 60)}`,
      timeStr: `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}`,
    });
  }
  return slots;
}

// ─── Hour/Minute picker component ─────────────────────────────────────────────

function TimePicker({
  hour, minute, onHourChange, onMinuteChange, label,
}: {
  hour: number; minute: number;
  onHourChange: (h: number) => void;
  onMinuteChange: (m: number) => void;
  label: string;
}) {
  return (
    <div>
      <label className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 block">{label}</label>
      <div className="flex items-center gap-1">
        <Select value={String(hour)} onValueChange={(v) => onHourChange(Number(v))}>
          <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
          <SelectContent>
            {HOURS.map((h) => (
              <SelectItem key={h} value={String(h)}>{formatTime(h, 0)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-[10px] text-muted-foreground">:</span>
        <Select value={String(minute)} onValueChange={(v) => onMinuteChange(Number(v))}>
          <SelectTrigger className="h-7 text-xs w-16"><SelectValue /></SelectTrigger>
          <SelectContent>
            {MINUTES.map((m) => (
              <SelectItem key={m} value={String(m)}>{String(m).padStart(2, '0')}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function CalendarView({ onMeetingSelect }: CalendarViewProps) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<Date | null>(today);
  const [weekExpanded, setWeekExpanded] = useState(false);
  const [slotsExpanded, setSlotsExpanded] = useState(false);
  const [expandedSlotDay, setExpandedSlotDay] = useState<string | null>(null);

  // Find a Time state — defaults to 9:00 AM – 5:00 PM
  const [slotDuration, setSlotDuration] = useState(60);
  const [slotRangeFrom, setSlotRangeFrom] = useState('');
  const [slotRangeTo,   setSlotRangeTo]   = useState('');
  const [slotWinFromH,  setSlotWinFromH]  = useState(9);
  const [slotWinFromM,  setSlotWinFromM]  = useState(0);
  const [slotWinToH,    setSlotWinToH]    = useState(17);
  const [slotWinToM,    setSlotWinToM]    = useState(0);

  const { tasks } = useTaskStore();
  const { meetings } = useMeetingStore();
  const { singular: eventSingular } = useEventLabel();

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);

  // ─── Date maps ───────────────────────────────────────────────────────────────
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

  // ─── Navigation ──────────────────────────────────────────────────────────────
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

  // ─── Grid ────────────────────────────────────────────────────────────────────
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedStr = selectedDate ? toDateStr(selectedDate) : null;
  const selectedTasks    = selectedStr ? (tasksByDate[selectedStr]    ?? []) : [];
  const selectedMeetings = selectedStr ? (meetingsByDate[selectedStr] ?? []) : [];

  // ─── Week items ───────────────────────────────────────────────────────────────
  const weekItems = useMemo(() => {
    if (!selectedDate) return { tasks: [], meetings: [] };
    const { start, end } = getWeekBounds(selectedDate);
    const wTasks: typeof tasks = [];
    const wMeetings: typeof meetings = [];
    tasks.forEach((t) => {
      if (!t.dueDate || t.dueDate === 'No due date') return;
      const d = new Date(t.dueDate);
      if (d >= start && d <= end && t.dueDate.slice(0, 10) !== selectedStr) wTasks.push(t);
    });
    meetings.forEach((m) => {
      if (!m.rawStart) return;
      const d = new Date(m.rawStart);
      if (d >= start && d <= end && m.rawStart.slice(0, 10) !== selectedStr) wMeetings.push(m);
    });
    return { tasks: wTasks, meetings: wMeetings };
  }, [selectedDate, tasks, meetings, selectedStr]);

  const weekTotal = weekItems.tasks.length + weekItems.meetings.length;

  // ─── Find a Time: day list ───────────────────────────────────────────────────
  const winStartMins = slotWinFromH * 60 + slotWinFromM;
  const winEndMins   = slotWinToH   * 60 + slotWinToM;

  const slotDays = useMemo(() => {
    const days: string[] = [];
    if (slotRangeFrom && slotRangeTo) {
      const start = new Date(slotRangeFrom + 'T12:00:00');
      const end   = new Date(slotRangeTo   + 'T12:00:00');
      // cap at 14 days
      const cap = new Date(start); cap.setDate(start.getDate() + 13);
      const endCapped = end > cap ? cap : end;
      for (const d = new Date(start); d <= endCapped; d.setDate(d.getDate() + 1)) {
        days.push(toDateStr(new Date(d)));
      }
    } else if (selectedStr) {
      days.push(selectedStr);
    }
    return days.map((dateStr) => ({
      dateStr,
      label: new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
      slots: getSlotsForDate(dateStr, meetingsByDate as Record<string, { time: string }[]>, winStartMins, winEndMins, slotDuration),
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotRangeFrom, slotRangeTo, selectedStr, meetingsByDate, slotDuration, winStartMins, winEndMins]);

  const openCreateWithSlot = useCallback((dateStr: string, timeStr: string) => {
    window.dispatchEvent(new CustomEvent('open-create-meeting', {
      detail: { date: dateStr, time: timeStr, duration: slotDuration },
    }));
  }, [slotDuration]);

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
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
        <button onClick={prevMonth} className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-semibold text-foreground">{MONTH_NAMES[viewMonth]} {viewYear}</h2>
        <button onClick={nextMonth} className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Day labels */}
      <div className="grid grid-cols-7 mb-1">
        {DAY_LABELS.map((d) => (
          <div key={d} className="text-center text-[10px] font-semibold text-muted-foreground uppercase py-1">{d}</div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-0.5 mb-6">
        {cells.map((day, i) => {
          if (day === null) return <div key={`blank-${i}`} className="aspect-square" />;

          const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const dayDate = new Date(viewYear, viewMonth, day);
          const isToday    = isSameDay(dayDate, today);
          const isSelected = selectedDate ? isSameDay(dayDate, selectedDate) : false;
          const dayTasks    = tasksByDate[dateStr]    ?? [];
          const dayMeetings = meetingsByDate[dateStr] ?? [];
          const hasOverdue  = dayTasks.some((t) => isOverdue(t.dueDate) && t.status !== 'completed');

          const inSameWeek = selectedDate ? (() => {
            const { start, end } = getWeekBounds(selectedDate);
            return dayDate >= start && dayDate <= end;
          })() : false;

          return (
            <button
              key={dateStr}
              onClick={() => { setSelectedDate(dayDate); setWeekExpanded(false); setSlotsExpanded(false); }}
              className={`aspect-square flex flex-col items-center justify-start pt-1.5 rounded-lg transition-colors
                ${isSelected ? 'bg-primary text-primary-foreground shadow-sm'
                  : isToday ? 'bg-primary/10 text-primary'
                  : inSameWeek ? 'bg-muted/60 text-foreground'
                  : 'hover:bg-muted text-foreground'}`}
            >
              <span className={`text-xs font-semibold leading-none ${isSelected ? 'text-primary-foreground' : ''}`}>{day}</span>
              {(dayTasks.length > 0 || dayMeetings.length > 0) && (
                <div className="flex gap-0.5 mt-1 flex-wrap justify-center px-0.5">
                  {dayMeetings.length > 0 && <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : 'bg-blue-400'}`} />}
                  {dayTasks.length > 0    && <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : hasOverdue ? 'bg-red-400' : 'bg-emerald-400'}`} />}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected date panel */}
      {selectedDate && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground">
            {selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </h3>

          {selectedTasks.length === 0 && selectedMeetings.length === 0 && (
            <p className="text-sm text-muted-foreground/60 text-center py-4">Nothing scheduled.</p>
          )}

          {/* Meetings */}
          {selectedMeetings.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{eventSingular}s</p>
              {selectedMeetings.map((m) => (
                <Card key={m.id} className="p-3 cursor-pointer hover:shadow-sm transition-shadow" onClick={() => onMeetingSelect?.(m.id)}>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-400 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{m.title}</p>
                      <p className="text-xs text-muted-foreground">{m.time}</p>
                    </div>
                    <Badge className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-0 flex-shrink-0">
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
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Tasks Due</p>
              {selectedTasks.map((t) => {
                const overdue = isOverdue(t.dueDate) && t.status !== 'completed';
                return (
                  <Card key={t.id} className={`p-3 border-l-4 ${getTaskStatusStripe(t)} ${getTaskPriorityBorder(t.priority)}`}>
                    <div className="flex items-center gap-2">
                      {overdue ? <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" /> : <CheckSquare className={`w-4 h-4 flex-shrink-0 ${t.status === 'completed' ? 'text-emerald-500' : 'text-muted-foreground/40'}`} />}
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium truncate ${t.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}>{t.title}</p>
                        {t.project && <p className="text-[10px] text-primary/70 font-medium">{t.project}</p>}
                      </div>
                      {overdue && <span className="text-[10px] font-semibold text-red-500 flex-shrink-0">Overdue</span>}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Week of section */}
          {(() => {
            const { start } = getWeekBounds(selectedDate);
            const monLabel = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            const sunDate = new Date(start); sunDate.setDate(start.getDate() + 6);
            const sunLabel = sunDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            return (
              <div className="border border-border rounded-xl overflow-hidden">
                <button
                  className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors"
                  onClick={() => setWeekExpanded((e) => !e)}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">Week of {monLabel} – {sunLabel}</span>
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
                      const d = new Date(start); d.setDate(start.getDate() + i);
                      const dStr = toDateStr(d);
                      const dTasks    = tasksByDate[dStr]    ?? [];
                      const dMeetings = meetingsByDate[dStr] ?? [];
                      if (dTasks.length === 0 && dMeetings.length === 0) return null;
                      if (dStr === selectedStr) return null;
                      return (
                        <div key={dStr}>
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1.5">
                            {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                          </p>
                          <div className="space-y-1.5 pl-2 border-l-2 border-border">
                            {dMeetings.map((m) => (
                              <button key={m.id} className="w-full text-left flex items-center gap-2 text-xs hover:text-primary transition-colors" onClick={() => onMeetingSelect?.(m.id)}>
                                <Calendar className="w-3 h-3 text-blue-400 flex-shrink-0" />
                                <span className="truncate">{m.title}</span>
                                <span className="text-muted-foreground/60 flex-shrink-0">{m.time}</span>
                              </button>
                            ))}
                            {dTasks.map((t) => (
                              <div key={t.id} className="flex items-center gap-2 text-xs">
                                <CheckSquare className={`w-3 h-3 flex-shrink-0 ${t.status === 'completed' ? 'text-emerald-500' : isOverdue(t.dueDate) ? 'text-red-400' : 'text-muted-foreground/40'}`} />
                                <span className={`truncate ${t.status === 'completed' ? 'line-through text-muted-foreground/50' : ''}`}>{t.title}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ─── Find a Time ─────────────────────────────────────────────────── */}
          <div className="border border-border rounded-xl overflow-hidden">
            <button
              className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors"
              onClick={() => setSlotsExpanded((e) => !e)}
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-semibold text-foreground">Find a Time</span>
                <span className="text-[10px] text-muted-foreground/60">find open slots for a new {eventSingular.toLowerCase()}</span>
              </div>
              {slotsExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
            </button>

            {slotsExpanded && (
              <div className="px-4 py-4 space-y-4">

                {/* ── Controls ───────────────────────────────────────────── */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                  {/* Duration */}
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 block">Meeting Duration</label>
                    <Select value={String(slotDuration)} onValueChange={(v) => setSlotDuration(Number(v))}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DURATION_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Date range */}
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 block">Date Range</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="date"
                        value={slotRangeFrom}
                        onChange={(e) => { setSlotRangeFrom(e.target.value); setExpandedSlotDay(null); }}
                        className="flex-1 h-8 text-xs border border-border rounded-md px-2 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                      />
                      <span className="text-[10px] text-muted-foreground">–</span>
                      <input
                        type="date"
                        value={slotRangeTo}
                        onChange={(e) => { setSlotRangeTo(e.target.value); setExpandedSlotDay(null); }}
                        className="flex-1 h-8 text-xs border border-border rounded-md px-2 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                      />
                    </div>
                    {!slotRangeFrom && !slotRangeTo && selectedDate && (
                      <p className="text-[10px] text-muted-foreground/60 mt-1">Showing slots for {selectedDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</p>
                    )}
                  </div>

                  {/* Available hours from */}
                  <TimePicker
                    label="Available from"
                    hour={slotWinFromH} minute={slotWinFromM}
                    onHourChange={setSlotWinFromH}
                    onMinuteChange={setSlotWinFromM}
                  />

                  {/* Available hours to */}
                  <TimePicker
                    label="Available until"
                    hour={slotWinToH} minute={slotWinToM}
                    onHourChange={setSlotWinToH}
                    onMinuteChange={setSlotWinToM}
                  />
                </div>

                {/* ── Day cards ──────────────────────────────────────────── */}
                <div className="space-y-2">
                  {slotDays.length === 0 && (
                    <p className="text-sm text-muted-foreground/60 text-center py-3">
                      {selectedDate ? 'No open slots in that window.' : 'Select a date on the calendar to get started.'}
                    </p>
                  )}

                  {slotDays.map(({ dateStr, label, slots }) => {
                    const isOpen = expandedSlotDay === dateStr;
                    return (
                      <div key={dateStr} className="border border-border rounded-lg overflow-hidden">
                        <button
                          className="w-full flex items-center justify-between px-3 py-2.5 bg-card hover:bg-muted/40 transition-colors"
                          onClick={() => setExpandedSlotDay(isOpen ? null : dateStr)}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-foreground">{label}</span>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                              slots.length === 0
                                ? 'bg-red-500/10 text-red-500'
                                : 'bg-emerald-500/10 text-emerald-600'
                            }`}>
                              {slots.length === 0 ? 'Fully booked' : `${slots.length} open`}
                            </span>
                          </div>
                          {slots.length > 0 && (
                            isOpen
                              ? <ChevronUp className="w-4 h-4 text-muted-foreground" />
                              : <ChevronDown className="w-4 h-4 text-muted-foreground" />
                          )}
                        </button>

                        {isOpen && slots.length > 0 && (() => {
                          // Group slots by hour
                          const byHour = new Map<number, Slot[]>();
                          slots.forEach((s) => {
                            const h = Math.floor(s.startMins / 60);
                            if (!byHour.has(h)) byHour.set(h, []);
                            byHour.get(h)!.push(s);
                          });
                          return (
                            <div className="px-3 pb-3 pt-2 space-y-2.5">
                              {Array.from(byHour.entries()).map(([hour, hourSlots]) => (
                                <div key={hour} className="flex items-center gap-2 flex-wrap">
                                  {/* Hour label */}
                                  <span className="text-xs font-semibold text-muted-foreground w-14 flex-shrink-0">
                                    {formatTime(hour, 0)}
                                  </span>
                                  {/* Minute pills */}
                                  <div className="flex flex-wrap gap-1.5">
                                    {hourSlots.map((slot) => {
                                      const mins = slot.startMins % 60;
                                      return (
                                        <button
                                          key={slot.startMins}
                                          onClick={() => openCreateWithSlot(dateStr, slot.timeStr)}
                                          className="px-2.5 py-1 rounded-full text-xs font-medium border border-border bg-muted/40 hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors"
                                          title={slot.label}
                                        >
                                          :{String(mins).padStart(2, '0')}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center gap-4 mt-6 pt-4 border-t border-border">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-blue-400" />{eventSingular}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />Task
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-red-400" />Overdue
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-muted-foreground/30" />Same week
        </div>
      </div>
    </div>
  );
}
