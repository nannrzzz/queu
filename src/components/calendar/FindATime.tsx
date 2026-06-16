import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { DURATION_OPTIONS, formatTime, getSlotsForDate, toDateStr } from './calendarUtils';

function TimeEdgeInput({
  label,
  hour,
  minute,
  onChange,
}: {
  label: string;
  hour: number;
  minute: number;
  onChange: (hour: number, minute: number) => void;
}) {
  const value = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  return (
    <div className="space-y-1">
      <label className="text-[10px] font-semibold text-muted-foreground uppercase block">{label}</label>
      <input
        type="time"
        value={value}
        step={900}
        onChange={(e) => {
          const [nextHour, nextMinute] = e.target.value.split(':');
          if (!nextHour || !nextMinute) return;
          onChange(Number(nextHour), Number(nextMinute));
        }}
        className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
      />
    </div>
  );
}

interface FindATimeProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date | null;
  meetingsByDate: Record<string, Array<{ time: string; durationMinutes?: number }>>;
}

export function FindATime({ open, onOpenChange, selectedDate, meetingsByDate }: FindATimeProps) {
  const [expandedSlotDay, setExpandedSlotDay] = useState<string | null>(null);

  // defaults to 9:00 AM – 5:00 PM
  const [slotDuration, setSlotDuration] = useState(60);
  const [slotRangeFrom, setSlotRangeFrom] = useState('');
  const [slotRangeTo, setSlotRangeTo] = useState('');
  const [slotWinFromH, setSlotWinFromH] = useState(9);
  const [slotWinFromM, setSlotWinFromM] = useState(0);
  const [slotWinToH, setSlotWinToH] = useState(17);
  const [slotWinToM, setSlotWinToM] = useState(0);

  const winStartMins = slotWinFromH * 60 + slotWinFromM;
  const winEndMins = slotWinToH * 60 + slotWinToM;

  useEffect(() => {
    if (!open) return;
    if (selectedDate && !slotRangeFrom) {
      const dateStr = toDateStr(selectedDate);
      setSlotRangeFrom(dateStr);
      setSlotRangeTo(dateStr);
    }
  }, [open, selectedDate, slotRangeFrom]);

  const slotDays = useMemo(() => {
    const days: string[] = [];
    if (slotRangeFrom && slotRangeTo) {
      const start = new Date(`${slotRangeFrom}T12:00:00`);
      const end = new Date(`${slotRangeTo}T12:00:00`);
      const cap = new Date(start);
      cap.setDate(start.getDate() + 13);
      const endCapped = end > cap ? cap : end;
      for (const d = new Date(start); d <= endCapped; d.setDate(d.getDate() + 1)) {
        days.push(toDateStr(new Date(d)));
      }
    } else if (selectedDate) {
      days.push(toDateStr(selectedDate));
    }

    return days.map((dateStr) => ({
      dateStr,
      label: new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
      slots: getSlotsForDate(dateStr, meetingsByDate, winStartMins, winEndMins, slotDuration),
    }));
  }, [slotRangeFrom, slotRangeTo, selectedDate, meetingsByDate, slotDuration, winStartMins, winEndMins]);

  useEffect(() => {
    const hasExpandedDay = expandedSlotDay ? slotDays.some((day) => day.dateStr === expandedSlotDay) : false;
    if (expandedSlotDay && hasExpandedDay) return;

    const firstAvailableDay = slotDays.find((day) => day.slots.length > 0)?.dateStr ?? null;
    setExpandedSlotDay(firstAvailableDay);
  }, [slotDays, expandedSlotDay]);

  const rangeCapped = useMemo(() => {
    if (!slotRangeFrom || !slotRangeTo) return false;
    const start = new Date(`${slotRangeFrom}T12:00:00`);
    const end = new Date(`${slotRangeTo}T12:00:00`);
    const diffDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
    return diffDays > 14;
  }, [slotRangeFrom, slotRangeTo]);

  const openCreateWithSlot = useCallback((dateStr: string, timeStr: string) => {
    window.dispatchEvent(new CustomEvent('open-create-meeting', {
      detail: { date: dateStr, time: timeStr, duration: slotDuration },
    }));
    onOpenChange(false);
  }, [onOpenChange, slotDuration]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-hidden p-0 sm:max-w-2xl">
        <div className="flex max-h-[80vh] flex-col overflow-hidden p-6">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-xl">
              <Sparkles className="h-4 w-4 text-primary" />
              When am I free?
            </DialogTitle>
            <DialogDescription>
              Open slots in YOUR calendar, based on your synced meetings.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-5 space-y-4 overflow-hidden">
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase block">Meeting Duration</label>
              <Select value={String(slotDuration)} onValueChange={(v) => setSlotDuration(Number(v))}>
                <SelectTrigger className="h-10 text-sm w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DURATION_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase block">Date Range</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={slotRangeFrom}
                  onChange={(e) => {
                    setSlotRangeFrom(e.target.value);
                    setExpandedSlotDay(null);
                  }}
                  className="h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                />
                <input
                  type="date"
                  value={slotRangeTo}
                  onChange={(e) => {
                    setSlotRangeTo(e.target.value);
                    setExpandedSlotDay(null);
                  }}
                  className="h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                />
              </div>
              {rangeCapped && (
                <p className="text-[11px] text-muted-foreground">Limited to 14 days at a time</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <TimeEdgeInput label="From" hour={slotWinFromH} minute={slotWinFromM} onChange={(h, m) => {
                setSlotWinFromH(h);
                setSlotWinFromM(m);
              }} />
              <TimeEdgeInput label="Until" hour={slotWinToH} minute={slotWinToM} onChange={(h, m) => {
                setSlotWinToH(h);
                setSlotWinToM(m);
              }} />
            </div>
          </div>

          <div className="mt-5 flex-1 min-h-0 overflow-y-auto pr-1 space-y-2">
            {slotDays.length === 0 && (
              <p className="text-sm text-muted-foreground/60 text-center py-6">
                {selectedDate ? 'No open slots in that window.' : 'Select a date on the calendar to get started.'}
              </p>
            )}

            {slotDays.map(({ dateStr, label, slots }) => {
              const isOpen = expandedSlotDay === dateStr;
              return (
                <div key={dateStr} className="rounded-lg border border-border overflow-hidden bg-card">
                  <button
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted/40 transition-colors"
                    onClick={() => setExpandedSlotDay(isOpen ? null : dateStr)}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate text-sm font-medium text-foreground">{label}</span>
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        slots.length === 0
                          ? 'bg-destructive/10 text-destructive'
                          : 'bg-success/10 text-success'
                      }`}>
                        {slots.length === 0 ? 'Fully booked' : `${slots.length} open`}
                      </span>
                    </div>
                    {slots.length > 0 && (
                      isOpen
                        ? <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                        : <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                  </button>

                  {isOpen && slots.length > 0 && (
                    <div className="px-3 pb-3 pt-2">
                      <div className="flex flex-wrap gap-2">
                        {slots.map((slot) => {
                          const startLabel = formatTime(Math.floor(slot.startMins / 60), slot.startMins % 60);
                          return (
                            <button
                              key={slot.startMins}
                              onClick={() => openCreateWithSlot(dateStr, slot.timeStr)}
                              className="rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
                              title={slot.label}
                            >
                              {startLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
