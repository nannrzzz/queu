import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BarChart2, Calendar, CheckSquare, Clock } from 'lucide-react';
import { Card } from './ui/card';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { supabase } from '@/lib/supabase';

interface WeeklyDigestWidgetProps {
  onOpen?: () => void;
}

export function WeeklyDigestWidget({ onOpen }: WeeklyDigestWidgetProps) {
  const { meetings } = useMeetingStore();
  const { tasks } = useTaskStore();
  const { user } = useUserStore();
  const [brainDumpCount, setBrainDumpCount] = useState(0);

  const now = useMemo(() => new Date(), []);
  const weekAgo = useMemo(() => new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), [now]);
  const dateRange = `${weekAgo.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

  const meetingsThisWeek = meetings.filter((m) => {
    if (!m.rawStart) return false;
    const d = new Date(m.rawStart);
    return d >= weekAgo && d <= now;
  }).length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const openCount = tasks.filter((t) => t.status !== 'completed').length;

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
  }, [user.id, weekAgo]);

  const stats = [
    { label: 'Meetings', value: meetingsThisWeek, icon: Calendar },
    { label: 'Done', value: completedCount, icon: CheckSquare },
    { label: 'Open', value: openCount, icon: Clock },
    { label: 'Brain Dumps', value: brainDumpCount, icon: BarChart2 },
  ];

  return (
    <Card className="mt-3 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <BarChart2 className="w-5 h-5 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Weekly Digest</p>
            <p className="text-xs text-muted-foreground">{dateRange}</p>
          </div>
        </div>
        {onOpen && (
          <button
            onClick={onOpen}
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            View digest <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-lg border border-border/60 p-2.5 text-center">
            <Icon className="w-4 h-4 text-muted-foreground mx-auto mb-1" />
            <div className="text-lg font-bold text-foreground leading-none">{value}</div>
            <div className="text-[11px] text-muted-foreground mt-1">{label}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
