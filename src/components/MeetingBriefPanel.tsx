import { useEffect, useMemo, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { ai } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { Json } from '@/lib/database';
import { useMeetingStore } from '@/store/useMeetingStore';
import type { Meeting, MeetingBrief } from '@/store/types';

interface MeetingBriefPanelProps {
  meetingId: string;
  meeting: Meeting;
  workspaceId: string;
  userId: string;
}

interface WorkspaceMemberRow {
  id: string;
  user_id: string | null;
  name: string;
  email: string | null;
}

interface PastMeetingRow {
  id: string;
  title: string;
  raw_start: string | null;
  attendees: unknown;
  debrief_summary?: string | null;
}

interface NoteRow {
  title: string;
  content: string;
  type: string;
}

interface ProjectRow {
  name: string;
  description: string | null;
}

interface TaskRow {
  title: string;
  due_date: string | null;
  assignee_user_id: string | null;
}

const EMPTY_BRIEF: MeetingBrief = {
  keyContext: [],
  openLoops: [],
  attendeeFocus: [],
  suggestedAgenda: [],
};

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function isFreshBrief(iso?: string | null): boolean {
  if (!iso) return false;
  const ageMs = Date.now() - new Date(iso).getTime();
  return ageMs >= 0 && ageMs < 24 * 60 * 60 * 1000;
}

function attendeeKeys(attendees: unknown): string[] {
  if (!Array.isArray(attendees)) return [];
  const keys = attendees.flatMap((entry) => {
    if (typeof entry === 'string') return [normalizeToken(entry)];
    if (!entry || typeof entry !== 'object') return [];
    const obj = entry as Record<string, unknown>;
    return [obj.name, obj.email, obj.id]
      .filter((value): value is string => typeof value === 'string')
      .map(normalizeToken);
  });
  return Array.from(new Set(keys.filter(Boolean)));
}

function currentAttendeeKeys(meeting: Meeting): string[] {
  return attendeeKeys(meeting.attendees).concat(
    meeting.attendees.map((attendee) => normalizeToken(attendee.name))
  );
}

function formatGeneratedAge(iso?: string | null): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 0) return 'just now';
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function sanitizeBrief(input: unknown): MeetingBrief {
  if (!input || typeof input !== 'object') return EMPTY_BRIEF;
  const value = input as Partial<MeetingBrief>;
  return {
    keyContext: Array.isArray(value.keyContext) ? value.keyContext.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [],
    openLoops: Array.isArray(value.openLoops) ? value.openLoops.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [],
    attendeeFocus: Array.isArray(value.attendeeFocus)
      ? value.attendeeFocus
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const row = item as { name?: unknown; focus?: unknown };
            const name = typeof row.name === 'string' ? row.name.trim() : '';
            const focus = typeof row.focus === 'string' ? row.focus.trim() : '';
            return name && focus ? { name, focus } : null;
          })
          .filter((item): item is { name: string; focus: string } => Boolean(item))
      : [],
    suggestedAgenda: Array.isArray(value.suggestedAgenda) ? value.suggestedAgenda.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [],
  };
}

function bulletLines(items: string[]) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground italic">No relevant items found.</p>;
  }

  return (
    <div className="space-y-1">
      {items.map((item, index) => (
        <div key={`${item}-${index}`} className="text-sm text-foreground leading-relaxed pl-1">
          • {item}
        </div>
      ))}
    </div>
  );
}

function sectionTitle(label: string) {
  return <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">{label}</div>;
}

export function MeetingBriefPanel({ meetingId, meeting, workspaceId, userId }: MeetingBriefPanelProps) {
  const [brief, setBrief] = useState<MeetingBrief | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  void userId;

  const cachedBrief = useMemo(() => {
    if (!isFreshBrief(meeting.briefGeneratedAt) || !meeting.briefData) return null;
    return meeting.briefData;
  }, [meeting.briefData, meeting.briefGeneratedAt]);

  useEffect(() => {
    if (cachedBrief) {
      setBrief(cachedBrief);
      setGeneratedAt(meeting.briefGeneratedAt ?? null);
      return;
    }
    setBrief(null);
    setGeneratedAt(null);
  }, [cachedBrief, meeting.briefGeneratedAt]);

  const buildBrief = async () => {
    setLoading(true);
    try {
      const attendeeNames = currentAttendeeKeys(meeting);
      const normalizedAttendeeNames = new Set(attendeeNames);

      const todayIso = new Date();
      todayIso.setHours(0, 0, 0, 0);

      const [membersRes, meetingsRes, projectRes] = await Promise.all([
        supabase
          .from('workspace_members')
          .select('id, user_id, name, email')
          .eq('workspace_id', workspaceId)
          .eq('status', 'active'),
        supabase
          .from('meetings')
          .select('*')
          .eq('workspace_id', workspaceId)
          .lt('raw_start', todayIso.toISOString())
          .order('raw_start', { ascending: false })
          .limit(20),
        meeting.projectId
          ? supabase.from('projects').select('name, description').eq('id', meeting.projectId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (membersRes.error) throw membersRes.error;
      if (meetingsRes.error) throw meetingsRes.error;
      if (projectRes && 'error' in projectRes && projectRes.error) throw projectRes.error;

      const members = (membersRes.data ?? []) as WorkspaceMemberRow[];
      const memberNameByUserId = new Map(
        members
          .filter((member): member is WorkspaceMemberRow & { user_id: string } => Boolean(member.user_id))
          .map((member) => [member.user_id, member.name])
      );
      const matchedMembers = members.filter((member) => {
        const memberKeys = [member.name, member.email ?? '', member.user_id ?? '']
          .filter(Boolean)
          .map(normalizeToken);
        return memberKeys.some((key) => normalizedAttendeeNames.has(key));
      });
      const assigneeUserIds = Array.from(new Set(matchedMembers.map((member) => member.user_id).filter((id): id is string => Boolean(id))));

      const pastMeetings = ((meetingsRes.data ?? []) as PastMeetingRow[])
        .filter((row) => {
          const rowKeys = attendeeKeys(row.attendees);
          return rowKeys.some((key) => normalizedAttendeeNames.has(key));
        })
        .slice(0, 2);

      const pastMeetingPayload = await Promise.all(
        pastMeetings.map(async (row) => {
          const { data: notesData, error: notesError } = await supabase
            .from('notes')
            .select('title, content, type')
            .eq('meeting_id', row.id)
            .order('created_at', { ascending: true });

          if (notesError) throw notesError;

          const notes = (notesData ?? []) as NoteRow[];
          const notesText = notes
            .map((note) => [note.title, note.content].filter(Boolean).join(': '))
            .filter(Boolean)
            .join('\n');

          const debrief = typeof row.debrief_summary === 'string' && row.debrief_summary.trim().length > 0
            ? row.debrief_summary.trim()
            : undefined;

          return {
            title: row.title,
            date: row.raw_start ?? '',
            notes: notesText || undefined,
            debrief,
          };
        })
      );

      const openTasksRes = assigneeUserIds.length > 0
        ? await supabase
            .from('tasks')
            .select('title, due_date, assignee_user_id')
            .eq('workspace_id', workspaceId)
            .in('assignee_user_id', assigneeUserIds)
            .neq('status', 'completed')
            .order('updated_at', { ascending: false })
            .limit(10)
        : { data: [], error: null };

      if (openTasksRes.error) throw openTasksRes.error;

      const projectContext = projectRes && 'data' in projectRes && projectRes.data
        ? `${(projectRes.data as ProjectRow).name}${(projectRes.data as ProjectRow).description ? ` — ${(projectRes.data as ProjectRow).description}` : ''}`
        : undefined;

      const { brief: result } = await ai.brief({
        meetingTitle: meeting.title,
        meetingDate: meeting.rawStart ?? meeting.date,
        attendees: meeting.attendees.map((attendee) => ({ name: attendee.name })),
        pastMeetings: pastMeetingPayload,
        openTasks: ((openTasksRes.data ?? []) as TaskRow[]).map((task) => ({
          title: task.title,
          assignee: task.assignee_user_id ? memberNameByUserId.get(task.assignee_user_id) : undefined,
          dueDate: task.due_date ?? undefined,
        })),
        projectContext,
      });

      const normalized = sanitizeBrief(result);
      const now = new Date().toISOString();

      await supabase
        .from('meetings')
        .update({ brief_data: normalized as unknown as Json, brief_generated_at: now })
        .eq('id', meetingId);

      useMeetingStore.getState().updateMeetingLocal(meetingId, {
        briefData: normalized,
        briefGeneratedAt: now,
      });

      setBrief(normalized);
      setGeneratedAt(now);
    } catch (err) {
      console.error('[MeetingBriefPanel] generate brief failed:', err);
      toast.error('Failed to generate smart brief');
      setBrief(null);
      setGeneratedAt(null);
    } finally {
      setLoading(false);
    }
  };

  if (!meeting) return null;

  if (loading) {
    return (
      <Card className="mx-4 mt-4 p-4 bg-card rounded-xl shadow-sm">
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Building your brief… (~10s)
        </div>
      </Card>
    );
  }

  if (!brief) {
    return (
      <Card className="mx-4 mt-4 p-4 bg-card rounded-xl shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="font-medium text-foreground">Smart Brief</span>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Auto-generated dossier with context from past meetings, open tasks, and attendees.
        </p>
        <Button onClick={() => void buildBrief()} className="rounded-full">
          <Sparkles className="w-4 h-4 mr-2" />Generate Smart Brief
        </Button>
      </Card>
    );
  }

  return (
    <Card className="mx-4 mt-4 p-4 bg-card rounded-xl shadow-sm space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="font-medium text-foreground">Smart Brief</span>
        </div>
        <span className="text-xs text-muted-foreground">Generated {formatGeneratedAge(generatedAt)}</span>
      </div>

      <div>
        {sectionTitle('Key Context')}
        {bulletLines(brief.keyContext)}
      </div>

      <div>
        {sectionTitle('Open Loops')}
        {bulletLines(brief.openLoops)}
      </div>

      <div>
        {sectionTitle('Attendee Focus')}
        {brief.attendeeFocus.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">No relevant items found.</p>
        ) : (
          <div className="space-y-1">
            {brief.attendeeFocus.map((item, index) => (
              <div key={`${item.name}-${index}`} className="text-sm">
                <span className="font-medium">{item.name}</span> —{' '}
                <span className="text-muted-foreground">{item.focus}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        {sectionTitle('Suggested Agenda')}
        {brief.suggestedAgenda.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">No relevant items found.</p>
        ) : (
          <div className="space-y-1">
            {brief.suggestedAgenda.map((item, index) => (
              <div key={`${item}-${index}`} className="text-sm text-foreground leading-relaxed pl-1">
                {index + 1}. {item}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="pt-1">
        <Button variant="ghost" size="sm" onClick={() => void buildBrief()} className="px-0">
          <Sparkles className="w-4 h-4 mr-2" />Regenerate
        </Button>
      </div>
    </Card>
  );
}
