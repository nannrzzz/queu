import { useState } from 'react';
import { FolderOpen, ChevronDown, ChevronRight, CheckSquare } from 'lucide-react';
import { Card } from '../ui/card';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { toast } from 'sonner';
import { DbProject, formatMeetingWhen } from './projectUtils';

interface UnassignedPanelProps {
  projects: DbProject[];
  onMeetingSelect: (id: string) => void;
}

export function UnassignedPanel({ projects, onMeetingSelect }: UnassignedPanelProps) {
  const [open, setOpen] = useState(false);
  const { meetings, assignProject } = useMeetingStore();
  const { tasks } = useTaskStore();
  const { user } = useUserStore();

  const unassignedMeetings = meetings.filter((m) => !m.projectId);
  const unassignedTasks = tasks.filter((t) => !t.projectId && !t.project && !t.meetingId);

  if (unassignedMeetings.length === 0 && unassignedTasks.length === 0) return null;

  return (
    <Card className="overflow-hidden border-dashed border-border/70">
      <button
        className="w-full flex items-center gap-4 p-5 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen((o) => !o)}
      >
        <div className="w-10 h-10 bg-muted rounded-lg flex items-center justify-center flex-shrink-0">
          <FolderOpen className="w-5 h-5 text-muted-foreground/60" />
        </div>
        <div className="flex-1">
          <span className="font-semibold text-muted-foreground">Unassigned</span>
          <div className="flex items-center gap-4 mt-0.5 text-xs text-muted-foreground/60">
            <span>{unassignedMeetings.length} meeting{unassignedMeetings.length !== 1 ? 's' : ''}</span>
            <span>{unassignedTasks.length} task{unassignedTasks.length !== 1 ? 's' : ''}</span>
          </div>
        </div>
        {open ? <ChevronDown className="w-5 h-5 text-muted-foreground/60" /> : <ChevronRight className="w-5 h-5 text-muted-foreground/60" />}
      </button>

      {open && (
        <div className="border-t border-border/50 p-5 space-y-3">
          {unassignedMeetings.map((m) => (
            <div key={m.id} className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/50">
              <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onMeetingSelect(m.id)}>
                <p className="font-medium text-sm text-foreground truncate">{m.title}</p>
                <p className="text-xs text-muted-foreground">{formatMeetingWhen(m.date, m.time)}</p>
              </div>
              {projects.length > 0 && (
                <select
                  className="text-xs border border-border rounded px-2 py-1 text-muted-foreground bg-card flex-shrink-0"
                  defaultValue=""
                  onChange={async (e) => {
                    const pid = e.target.value;
                    if (!pid) return;
                    await assignProject(m.id, pid, user.id);
                    toast.success('Meeting assigned');
                  }}
                >
                  <option value="" disabled>Assign project…</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
          {unassignedTasks.map((t) => (
            <div key={t.id} className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/50">
              <CheckSquare className="w-4 h-4 text-muted-foreground/60 flex-shrink-0" />
              <p className="text-sm text-foreground/80 truncate">{t.title}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
