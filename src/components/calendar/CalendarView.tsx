import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Calendar, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '../ui/button';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/EmptyState';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useUIStore } from '@/store/useUIStore';
import { DayAgenda } from './DayAgenda';
import { FindATime } from './FindATime';
import { MonthGrid } from './MonthGrid';
import { WeekAgenda } from './WeekAgenda';
import type { Meeting } from '@/store/types';
import { relativeShort } from '@/lib/relativeTime';

interface CalendarViewProps {
  onMeetingSelect?: (meetingId: string) => void;
  onSync?: () => void;
  syncing?: boolean;
  syncError?: string | null;
  lastSynced?: Date | null;
  hasGoogleToken?: boolean;
}

type CalendarMode = 'day' | 'week' | 'month';
const VIEW_KEY = 'queu-calendar-view';

export function CalendarView({ onMeetingSelect, onSync, syncing, syncError, lastSynced, hasGoogleToken }: CalendarViewProps) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<Date | null>(today);
  const [weekAnchor, setWeekAnchor] = useState(today);
  const [view, setView] = useState<CalendarMode>('week');
  const [findOpen, setFindOpen] = useState(false);

  const { tasks: allTasks } = useTaskStore();
  const { meetings: allMeetings } = useMeetingStore();
  const selectedProjectId = useUIStore((s) => s.selectedProjectId);
  const clearProjectFilter = useUIStore((s) => s.clearProjectFilter);

  // Pass 74 — left-rail project filter narrows what's shown without
  // touching either store. null = no filter (all projects). 'unassigned' =
  // items with no project_id. Otherwise exact project_id match.
  const tasks = useMemo(() => {
    if (selectedProjectId === null) return allTasks;
    if (selectedProjectId === 'unassigned') return allTasks.filter((t) => !t.projectId);
    return allTasks.filter((t) => t.projectId === selectedProjectId);
  }, [allTasks, selectedProjectId]);
  const meetings = useMemo(() => {
    if (selectedProjectId === null) return allMeetings;
    if (selectedProjectId === 'unassigned') return allMeetings.filter((m) => !m.projectId);
    return allMeetings.filter((m) => m.projectId === selectedProjectId);
  }, [allMeetings, selectedProjectId]);
  const allEmpty = allTasks.length === 0 && allMeetings.length === 0;
  const filteredEmpty = tasks.length === 0 && meetings.length === 0;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = window.localStorage.getItem(VIEW_KEY);
    if (stored === 'day' || stored === 'week' || stored === 'month') {
      setView(stored);
    } else {
      const isMobile = window.matchMedia('(max-width: 767px)').matches;
      setView(isMobile ? 'day' : 'week');
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(VIEW_KEY, view);
  }, [view]);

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
    const map: Record<string, Meeting[]> = {};
    meetings.forEach((m) => {
      if (!m.rawStart) return;
      const d = m.rawStart.slice(0, 10);
      if (!map[d]) map[d] = [];
      map[d].push(m);
    });
    return map;
  }, [meetings]);

  const allMeetingsByDate = useMemo(() => {
    const map: Record<string, Meeting[]> = {};
    allMeetings.forEach((m) => {
      if (!m.rawStart) return;
      const d = m.rawStart.slice(0, 10);
      if (!map[d]) map[d] = [];
      map[d].push(m);
    });
    return map;
  }, [allMeetings]);

  const prevMonth = () => {
    setSelectedDate(null);
    setViewMonth((month) => {
      if (month === 0) {
        setViewYear((year) => year - 1);
        return 11;
      }
      return month - 1;
    });
  };

  const nextMonth = () => {
    setSelectedDate(null);
    setViewMonth((month) => {
      if (month === 11) {
        setViewYear((year) => year + 1);
        return 0;
      }
      return month + 1;
    });
  };

  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(today);
  };

  const goTodayWeek = () => {
    setWeekAnchor(new Date());
  };

  const prevWeek = () => {
    setWeekAnchor((current) => {
      const prev = new Date(current);
      prev.setDate(current.getDate() - 7);
      return prev;
    });
  };

  const nextWeek = () => {
    setWeekAnchor((current) => {
      const next = new Date(current);
      next.setDate(current.getDate() + 7);
      return next;
    });
  };

  const activeView = view === 'day' ? (
    <DayAgenda
      selectedDate={selectedDate}
      setSelectedDate={setSelectedDate}
      tasksByDate={tasksByDate}
      meetingsByDate={meetingsByDate}
      onMeetingSelect={onMeetingSelect}
    />
  ) : view === 'week' ? (
    <WeekAgenda
      anchor={weekAnchor}
      onPrevWeek={prevWeek}
      onNextWeek={nextWeek}
      onGoToday={goTodayWeek}
      tasksByDate={tasksByDate}
      meetingsByDate={meetingsByDate}
      onMeetingSelect={onMeetingSelect}
    />
  ) : (
    <MonthGrid
      viewYear={viewYear}
      viewMonth={viewMonth}
      selectedDate={selectedDate}
      setSelectedDate={setSelectedDate}
      onPrevMonth={prevMonth}
      onNextMonth={nextMonth}
      onGoToday={goToday}
      tasksByDate={tasksByDate}
      meetingsByDate={meetingsByDate}
      onMeetingSelect={onMeetingSelect}
    />
  );

  const syncPill = hasGoogleToken === true ? (
    <button
      type="button"
      onClick={() => onSync?.()}
      disabled={syncing}
      title={syncError ?? (lastSynced ? `Last synced: ${lastSynced.toLocaleString()}` : 'Never synced')}
      className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5 px-2 py-1 rounded-full hover:bg-muted/50 disabled:opacity-50"
    >
      {syncing ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : syncError ? (
        <AlertCircle className="h-3 w-3 text-destructive" />
      ) : (
        <RefreshCw className="h-3 w-3" />
      )}
      <span>
        {syncing ? 'Syncing…' : syncError ? 'Sync failed' : lastSynced ? `Synced ${relativeShort(lastSynced)}` : 'Never synced'}
      </span>
    </button>
  ) : null;

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-3">
        <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-3">
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Calendar</h1>
          {syncPill}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFindOpen(true)}
            className="h-9 rounded-full px-3"
          >
            <Sparkles className="h-4 w-4" />
            <span>Find a Time</span>
          </Button>
          <Tabs value={view} onValueChange={(value) => setView(value as CalendarMode)}>
            <TabsList className="h-auto">
              <TabsTrigger value="day">Day</TabsTrigger>
              <TabsTrigger value="week">Week</TabsTrigger>
              <TabsTrigger value="month">Month</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {allEmpty ? (
        <Card className="max-w-md mx-auto">
          <EmptyState
            icon={Calendar}
            title="Nothing here yet"
            description="Sync your Google Calendar to see your meetings, or use the + button to add tasks and meetings manually."
            primaryAction={{
              label: 'Sync Google Calendar',
              onClick: () => window.dispatchEvent(new CustomEvent('queu-trigger-calendar-sync')),
            }}
            animation="none"
            className="py-8 px-8"
          />
        </Card>
      ) : filteredEmpty ? (
        <Card className="max-w-md mx-auto">
          <EmptyState
            icon={Calendar}
            title="No items for this filter"
            description="Nothing scheduled for the selected project."
            primaryAction={{
              label: 'Clear filter',
              onClick: clearProjectFilter,
            }}
            animation="none"
            className="py-8 px-8"
          />
        </Card>
      ) : activeView}

      <FindATime
        open={findOpen}
        onOpenChange={setFindOpen}
        selectedDate={selectedDate}
        meetingsByDate={allMeetingsByDate}
      />
    </div>
  );
}
