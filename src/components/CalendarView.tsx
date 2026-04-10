import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Calendar, CheckSquare, Clock, AlertCircle, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useEventLabel } from '@/hooks/useEventLabel';
import { isOverdue } from '@/lib/horizons';

interface CalendarViewProps {
  onMeetingSelect?: (meetingId: string) => void;
}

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

// Get Monday of the week containing `date`
function getWeekBounds(date: Date): { start: Date; end: Date } {
  const day = date.getDay(); // 0=Sun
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

// Parse a display time string like "10:30 AM" into total minutes since midnight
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

// Available hours window (configurable later via preferences)
const WORK_START = 8 * 60;  // 8:00 AM in minutes
const WORK_END   = 18 * 60; // 6:00 PM in minutes

export function CalendarView({ onMeetingSelect }: CalendarViewProps) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<Date | null>(today);
  const [weekExpanded, setWeekExpanded] = useState(false);
  const [slotDuration, setSlotDuration] = useState(60);
  const [slotsExpanded, setSlotsExpanded] = useState(false);
  // Find a Time filters
  const [slotDateOverride, setSlotDateOverride] = useState<string>(''); // YYYY-MM-DD, empty = use selectedDate
  const [slotDayPart, setSlotDayPart] = useState<'any' | 'morning' | 'afternoon' | 'evening'>('any');
  const [slotTimeFrom, setSlotTimeFrom] = useState(''); // HH:MM
  const [slotTimeTo, setSlotTimeTo] = useState('');   // HH:MM

  const { tasks } = useTaskStore();
  const { meetings } = useMeetingStore();
  const { singular: eventSingular } = useEventLabel();

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);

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

  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedStr = selectedDate ? toDateStr(selectedDate) : null;
  const selectedTasks = selectedStr ? (tasksByDate[selectedStr] ?? []) : [];
  const selectedMeetings = selectedStr ? (meetingsByDate[selectedStr] ?? []) : [];

  // ─── Week of selected date ───────────────────────────────────────────────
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

  // ─── Find a Time: open slots with filters ──────────────────────────────
  const { slotDateStr, slotDisplayDate } = useMemo(() => {
    if (slotDateOverride) {
      const d = new Date(slotDateOverride + 'T12:00:00');
      return {
        slotDateStr: slotDateOverride,
        slotDisplayDate: d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
      };
    }
    return {
      slotDateStr: selectedStr ?? '',
      slotDisplayDate: selectedDate
        ? selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
        : '',
    };
  }, [slotDateOverride, selectedStr, selectedDate]);

  const openSlots = useMemo(() => {
    if (!slotDateStr) return [];

    // Determine window based on day-part filter
    const DAY_PART_RANGES: Record<string, [number, number]> = {
      any:       [WORK_START, WORK_END],
      morning:   [6 * 60,  12 * 60],
      afternoon: [12 * 60, 17 * 60],
      evening:   [17 * 60, 21 * 60],
    };
    let [winStart, winEnd] = DAY_PART_RANGES[slotDayPart] ?? [WORK_START, WORK_END];

    // Override with manual time range if provided
    if (slotTimeFrom) { const m = parseTimeToMinutes(slotTimeFrom.replace(':', ' ') + ' AM'); if (m !== null) winStart = m; else { const t = slotTimeFrom.split(':'); winStart = parseInt(t[0]) * 60 + parseInt(t[1] ?? '0'); } }
    if (slotTimeTo)   { const m = parseTimeToMinutes(slotTimeTo.replace(':', ' ') + ' AM');   if (m !== null) winEnd   = m; else { const t = slotTimeTo.split(':');   winEnd   = parseInt(t[0]) * 60 + parseInt(t[1] ?? '0'); } }
    // Simpler: just parse HH:MM directly
    if (slotTimeFrom) { const [h, m] = slotTimeFrom.split(':').map(Number); winStart = h * 60 + (m ?? 0); }
    if (slotTimeTo)   { const [h, m] = slotTimeTo.split(':').map(Number);   winEnd   = h * 60 + (m ?? 0); }

    // Build busy intervals from meetings on the target date
    const busy: Array<{ start: number; end: number }> = [];
    (meetingsByDate[slotDateStr] ?? []).forEach((m) => {
      if (!m.time) return;
      const startMins = parseTimeToMinutes(m.time);
      if (startMins === null) return;
      busy.push({ start: startMins, end: startMins + 60 });
    });
    busy.sort((a, b) => a.start - b.start);

    const slots: Array<{ startMins: number; label: string; dateStr: string; timeStr: string }> = [];
    let cursor = winStart;

    for (const b of busy) {
      if (cursor + slotDuration <= b.start) {
        for (let s = cursor; s + slotDuration <= Math.min(b.start, winEnd); s += 30) {
          const h = Math.floor(s / 60); const m = s % 60;
          slots.push({ startMins: s, label: `${formatTime(h, m)} – ${formatTime(Math.floor((s + slotDuration) / 60), (s + slotDuration) % 60)}`, dateStr: slotDateStr, timeStr: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` });
        }
      }
      cursor = Math.max(cursor, b.end);
    }
    for (let s = cursor; s + slotDuration <= winEnd; s += 30) {
      const h = Math.floor(s / 60); const m = s % 60;
      slots.push({ startMins: s, label: `${formatTime(h, m)} – ${formatTime(Math.floor((s + slotDuration) / 60), (s + slotDuration) % 60)}`, dateStr: slotDateStr, timeStr: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` });
    }

    return slots.slice(0, 12);
  }, [slotDateStr, meetingsByDate, slotDuration, slotDayPart, slotTimeFrom, slotTimeTo]);

  const openCreateWithSlot = (dateStr: string, timeStr: string) => {
    // Pass the slot to CreateMeetingModal via a custom event
    window.dispatchEvent(new CustomEvent('open-create-meeting', {
      detail: { date: dateStr, time: timeStr, duration: slotDuration },
    }));
  };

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
          const isToday = isSameDay(dayDate, today);
          const isSelected = selectedDate ? isSameDay(dayDate, selectedDate) : false;
          const dayTasks = tasksByDate[dateStr] ?? [];
          const dayMeetings = meetingsByDate[dateStr] ?? [];
          const hasOverdue = dayTasks.some((t) => isOverdue(t.dueDate) && t.status !== 'completed');

          // Highlight days in same week as selected
          const inSameWeek = selectedDate ? (() => {
            const { start, end } = getWeekBounds(selectedDate);
            return dayDate >= start && dayDate <= end;
          })() : false;

          return (
            <button
              key={dateStr}
              onClick={() => { setSelectedDate(dayDate); setWeekExpanded(false); setSlotsExpanded(false); }}
              className={`aspect-square flex flex-col items-center justify-start pt-1.5 rounded-lg transition-colors relative
                ${isSelected
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : isToday
                  ? 'bg-primary/10 text-primary'
                  : inSameWeek
                  ? 'bg-muted/60 text-foreground'
                  : 'hover:bg-muted text-foreground'}`}
            >
              <span className={`text-xs font-semibold leading-none ${isSelected ? 'text-primary-foreground' : ''}`}>{day}</span>
              {(dayTasks.length > 0 || dayMeetings.length > 0) && (
                <div className="flex gap-0.5 mt-1 flex-wrap justify-center px-0.5">
                  {dayMeetings.length > 0 && (
                    <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : 'bg-blue-400'}`} />
                  )}
                  {dayTasks.length > 0 && (
                    <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary-foreground/70' : hasOverdue ? 'bg-red-400' : 'bg-emerald-400'}`} />
                  )}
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

          {/* Meetings this day */}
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

          {/* Tasks this day */}
          {selectedTasks.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Tasks Due</p>
              {selectedTasks.map((t) => {
                const overdue = isOverdue(t.dueDate) && t.status !== 'completed';
                return (
                  <Card key={t.id} className={`p-3 border-l-4 ${t.priority === 'high' ? 'border-l-red-500' : t.priority === 'medium' ? 'border-l-yellow-500' : 'border-l-green-500'}`}>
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

          {/* ─── Week of section ─────────────────────────────────────────── */}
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
                    {weekTotal === 0 && (
                      <p className="text-sm text-muted-foreground/60 text-center py-2">Nothing else this week.</p>
                    )}

                    {/* Group by day */}
                    {Array.from({ length: 7 }, (_, i) => {
                      const d = new Date(start);
                      d.setDate(start.getDate() + i);
                      const dStr = toDateStr(d);
                      const dTasks = (tasksByDate[dStr] ?? []);
                      const dMeetings = (meetingsByDate[dStr] ?? []);
                      if (dTasks.length === 0 && dMeetings.length === 0) return null;
                      // Skip the selected day (already shown above)
                      if (dStr === selectedStr) return null;

                      return (
                        <div key={dStr}>
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1.5">
                            {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                          </p>
                          <div className="space-y-1.5 pl-2 border-l-2 border-border">
                            {dMeetings.map((m) => (
                              <button
                                key={m.id}
                                className="w-full text-left flex items-center gap-2 text-xs hover:text-primary transition-colors"
                                onClick={() => onMeetingSelect?.(m.id)}
                              >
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

          {/* ─── Find a Time ─────────────────────────────────────────────── */}
          <div className="border border-border rounded-xl overflow-hidden">
            <button
              className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors"
              onClick={() => setSlotsExpanded((e) => !e)}
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-semibold text-foreground">Find a Time</span>
                <span className="text-[10px] text-muted-foreground/60">open slots for a new {eventSingular.toLowerCase()}</span>
              </div>
              {slotsExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
            </button>

            {slotsExpanded && (
              <div className="px-4 py-3 space-y-3">
                {/* Date label — which date are we finding time for? */}
                <div className="flex items-center gap-2 py-1.5 px-2 bg-primary/5 border border-primary/20 rounded-lg">
                  <Calendar className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                  <span className="text-xs font-semibold text-primary">{slotDisplayDate || 'Select a date on the calendar'}</span>
                </div>

                {/* Filter row */}
                <div className="grid grid-cols-2 gap-2">
                  {/* Duration */}
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 block">Duration</label>
                    <Select value={String(slotDuration)} onValueChange={(v) => setSlotDuration(Number(v))}>
                      <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DURATION_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Day part */}
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 block">Time of day</label>
                    <Select value={slotDayPart} onValueChange={(v) => setSlotDayPart(v as typeof slotDayPart)}>
                      <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any time</SelectItem>
                        <SelectItem value="morning">Morning (6 AM–12 PM)</SelectItem>
                        <SelectItem value="afternoon">Afternoon (12–5 PM)</SelectItem>
                        <SelectItem value="evening">Evening (5–9 PM)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Date override */}
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 block">Date (optional)</label>
                    <input
                      type="date"
                      value={slotDateOverride}
                      onChange={(e) => setSlotDateOverride(e.target.value)}
                      className="w-full h-7 text-xs border border-border rounded-md px-2 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                    />
                  </div>

                  {/* Time range */}
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 block">Custom window</label>
                    <div className="flex items-center gap-1">
                      <input type="time" value={slotTimeFrom} onChange={(e) => setSlotTimeFrom(e.target.value)}
                        className="flex-1 h-7 text-xs border border-border rounded-md px-1.5 bg-background text-foreground focus:outline-none" />
                      <span className="text-[10px] text-muted-foreground">–</span>
                      <input type="time" value={slotTimeTo} onChange={(e) => setSlotTimeTo(e.target.value)}
                        className="flex-1 h-7 text-xs border border-border rounded-md px-1.5 bg-background text-foreground focus:outline-none" />
                    </div>
                  </div>
                </div>

                {openSlots.length === 0 && (
                  <p className="text-sm text-muted-foreground/60 text-center py-2">No open slots matching your filters.</p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  {openSlots.map((slot) => (
                    <button
                      key={slot.startMins}
                      onClick={() => openCreateWithSlot(slot.dateStr, slot.timeStr)}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card hover:border-primary/50 hover:bg-primary/5 transition-colors text-left"
                    >
                      <Clock className="w-3.5 h-3.5 text-primary/60 flex-shrink-0" />
                      <span className="text-xs font-medium text-foreground">{slot.label}</span>
                    </button>
                  ))}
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
