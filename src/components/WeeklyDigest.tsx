import { useState, useEffect } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Calendar, CheckSquare, Clock, AlertCircle, BarChart2 } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { supabase } from '@/lib/supabase';

interface WeeklyDigestProps {
  onBack: () => void;
  onMeetingSelect: (meetingId: string) => void;
}

export function WeeklyDigest({ onBack, onMeetingSelect }: WeeklyDigestProps) {
  const { meetings } = useMeetingStore();
  const { tasks } = useTaskStore();
  const { user } = useUserStore();
  const [brainDumpCount, setBrainDumpCount] = useState(0);

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    meetings: false,
    completed: false,
    open: false,
    overdue: false,
  });

  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const dateRange = `${weekAgo.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

  const meetingsThisWeek = meetings.filter((m) => {
    if (!m.rawStart) return false;
    const d = new Date(m.rawStart);
    return d >= weekAgo && d <= now;
  });

  const completedTasks = tasks.filter((t) => t.status === 'completed');

  const openTasks = tasks.filter((t) => t.status !== 'completed');
  const openByPriority = {
    high: openTasks.filter((t) => t.priority === 'high').length,
    medium: openTasks.filter((t) => t.priority === 'medium').length,
    low: openTasks.filter((t) => t.priority === 'low').length,
  };

  const todayStr = now.toISOString().slice(0, 10);
  const overdueTasks = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (!t.dueDate || t.dueDate === 'No due date') return false;
    if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
    return t.dueDate.slice(0, 10) < todayStr;
  });

  useEffect(() => {
    if (overdueTasks.length > 0) {
      setOpenSections((s) => ({ ...s, overdue: true }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overdueTasks.length]);

  useEffect(() => {
    async function loadBrainDumps() {
      const { count } = await supabase
        .from('brain_dump_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .gte('created_at', weekAgo.toISOString());
      setBrainDumpCount(count ?? 0);
    }
    void loadBrainDumps();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const toggleSection = (key: string) => {
    setOpenSections((s) => ({ ...s, [key]: !s[key] }));
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={onBack} className="rounded-full w-9 h-9 p-0">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Weekly Digest</h1>
          <p className="text-sm text-muted-foreground">{dateRange}</p>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Meetings', value: meetingsThisWeek.length, icon: Calendar },
          { label: 'Tasks Done', value: completedTasks.length, icon: CheckSquare },
          { label: 'Open Tasks', value: openTasks.length, icon: Clock },
          { label: 'Brain Dumps', value: brainDumpCount, icon: BarChart2 },
        ].map(({ label, value, icon: Icon }) => (
          <Card key={label} className="p-4 text-center">
            <Icon className="w-5 h-5 text-muted-foreground mx-auto mb-2" />
            <div className="text-2xl font-bold text-foreground">{value}</div>
            <div className="text-xs text-muted-foreground mt-1">{label}</div>
          </Card>
        ))}
      </div>

      {/* Expandable sections */}
      <div className="space-y-3">
        {/* Overdue Tasks — open by default if any */}
        <DigestSection
          title="Overdue Tasks"
          count={overdueTasks.length}
          open={openSections.overdue}
          onToggle={() => toggleSection('overdue')}
          variant={overdueTasks.length > 0 ? 'danger' : undefined}
        >
          {overdueTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No overdue tasks.</p>
          ) : (
            <ul className="space-y-2">
              {overdueTasks.map((t) => (
                <li key={t.id} className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="font-medium">{t.title}</span>
                    {t.dueDate && (
                      <span className="ml-2 text-xs opacity-70">due {t.dueDate.slice(0, 10)}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DigestSection>

        {/* Meetings this week */}
        <DigestSection
          title="Meetings This Week"
          count={meetingsThisWeek.length}
          open={openSections.meetings}
          onToggle={() => toggleSection('meetings')}
        >
          {meetingsThisWeek.length === 0 ? (
            <p className="text-sm text-muted-foreground">No meetings this week.</p>
          ) : (
            <ul className="space-y-2">
              {meetingsThisWeek.map((m) => (
                <li key={m.id}>
                  <button
                    className="text-sm text-left hover:text-primary transition-colors"
                    onClick={() => onMeetingSelect(m.id)}
                  >
                    <span className="font-medium">{m.title}</span>
                    {m.rawStart && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {new Date(m.rawStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DigestSection>

        {/* Tasks completed */}
        <DigestSection
          title="Tasks Completed"
          count={completedTasks.length}
          open={openSections.completed}
          onToggle={() => toggleSection('completed')}
        >
          {completedTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tasks completed yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {completedTasks.map((t) => (
                <li key={t.id} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <CheckSquare className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500" />
                  {t.title}
                </li>
              ))}
            </ul>
          )}
        </DigestSection>

        {/* Open tasks */}
        <DigestSection
          title="Open Tasks"
          count={openTasks.length}
          open={openSections.open}
          onToggle={() => toggleSection('open')}
        >
          <div className="flex gap-4 mb-3">
            <span className="text-sm font-medium text-red-500">{openByPriority.high} high</span>
            <span className="text-sm font-medium text-yellow-500">{openByPriority.medium} medium</span>
            <span className="text-sm font-medium text-green-500">{openByPriority.low} low</span>
          </div>
          {openTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">All clear!</p>
          ) : (
            <ul className="space-y-1.5">
              {openTasks.map((t) => (
                <li key={t.id} className="flex items-start gap-2 text-sm text-foreground">
                  <Badge
                    variant="outline"
                    className={`text-xs flex-shrink-0 mt-0.5 ${
                      t.priority === 'high'
                        ? 'border-red-400 text-red-500'
                        : t.priority === 'medium'
                        ? 'border-yellow-400 text-yellow-500'
                        : 'border-green-400 text-green-500'
                    }`}
                  >
                    {t.priority}
                  </Badge>
                  {t.title}
                </li>
              ))}
            </ul>
          )}
        </DigestSection>
      </div>
    </div>
  );
}

// ─── Section helper ────────────────────────────────────────────────────────────

interface DigestSectionProps {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  variant?: 'danger';
  children: React.ReactNode;
}

function DigestSection({ title, count, open, onToggle, variant, children }: DigestSectionProps) {
  const isDanger = variant === 'danger' && count > 0;
  return (
    <Card className={`overflow-hidden ${isDanger ? 'border-red-500/30' : ''}`}>
      <button
        className="w-full flex items-center justify-between p-4 text-left hover:bg-muted/30 transition-colors"
        onClick={onToggle}
      >
        <div className="flex items-center gap-2">
          <span className={`font-medium ${isDanger ? 'text-red-600 dark:text-red-400' : 'text-foreground'}`}>
            {title}
          </span>
          <Badge
            variant="secondary"
            className={`text-xs ${isDanger ? 'bg-red-500/15 text-red-600 dark:text-red-400' : ''}`}
          >
            {count}
          </Badge>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        )}
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </Card>
  );
}
