import { useState, useEffect, useId } from 'react';
import { Calendar, Clock, AlignLeft, Repeat, Pencil, Video, Briefcase, FolderOpen } from 'lucide-react';
import { useAuth } from '@clerk/clerk-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface DbProject {
  id: string;
  name: string;
  color: string;
}

interface EditMeetingModalProps {
  meetingId: string;
  open: boolean;
  onClose: () => void;
}

const DURATION_OPTIONS = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '1 hr', value: 60 },
  { label: '1.5 hrs', value: 90 },
  { label: '2 hrs', value: 120 },
];

const RECURRENCE_OPTIONS = [
  { label: 'Does not repeat', value: 'none' },
  { label: 'Daily', value: 'daily' },
  { label: 'Weekly', value: 'weekly' },
  { label: 'Biweekly', value: 'biweekly' },
  { label: 'Monthly', value: 'monthly' },
];

export function EditMeetingModal({ meetingId, open, onClose }: EditMeetingModalProps) {
  const { getToken } = useAuth();
  const { getMeeting, updateMeeting } = useMeetingStore();
  const { user } = useUserStore();
  const { workspaces, currentWorkspaceId } = useWorkspaceStore();
  const meeting = getMeeting(meetingId);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [description, setDescription] = useState('');
  const [recurrence, setRecurrence] = useState('none');
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');
  const [zoomMeetingId, setZoomMeetingId] = useState('');
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('_none');
  const [projects, setProjects] = useState<DbProject[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const titleId = useId();

  // Pre-fill from existing meeting when modal opens
  useEffect(() => {
    if (!open || !meeting) return;
    setTitle(meeting.title);
    setDescription(meeting.description ?? '');
    setDurationMinutes(meeting.durationMinutes ?? 60);
    setRecurrence(meeting.recurrence ?? 'none');
    setRecurrenceEndDate(meeting.recurrenceEndDate ?? '');
    setZoomMeetingId(meeting.zoomMeetingId ?? '');
    // Workspace defaults to the meeting's existing workspace, else the active one,
    // else the first available workspace. Empty string => no selection.
    setSelectedWorkspaceId(meeting.workspaceId ?? currentWorkspaceId ?? workspaces[0]?.id ?? '');
    setSelectedProjectId(meeting.projectId ?? '_none');

    // Parse date + time from rawStart (reliable) or fallback to display strings
    if (meeting.rawStart) {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const d = new Date(meeting.rawStart);
      // YYYY-MM-DD in local tz
      const ymd = d.toLocaleDateString('en-CA', { timeZone: tz }); // en-CA gives YYYY-MM-DD
      setDate(ymd);
      // HH:MM in local tz
      const hhmm = d.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
      setTime(hhmm);
    }
  }, [open, meeting?.id, currentWorkspaceId, workspaces]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load projects for the selected workspace. Reset project picker when the
  // user switches workspaces (the previously-picked project belongs to a
  // different workspace and isn't valid anymore).
  useEffect(() => {
    if (!open || !selectedWorkspaceId) {
      setProjects([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from('projects')
        .select('id, name, color')
        .eq('workspace_id', selectedWorkspaceId)
        .eq('status', 'active')
        .order('name');
      if (cancelled) return;
      if (error) {
        console.error('[EditMeetingModal] load projects error:', error);
        setProjects([]);
        return;
      }
      setProjects((data ?? []) as DbProject[]);
      // If the currently-selected project doesn't belong to this workspace,
      // reset it. Keep '_none' as-is.
      if (selectedProjectId !== '_none') {
        const stillValid = (data ?? []).some((p) => (p as DbProject).id === selectedProjectId);
        if (!stillValid) setSelectedProjectId('_none');
      }
    })();
    return () => { cancelled = true; };
  }, [open, selectedWorkspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!meeting) return null;

  const handleSubmit = async () => {
    if (!title.trim() || !date || !time) {
      toast.error('Title, date, and time are required');
      return;
    }
    setSubmitting(true);
    try {
      const clerkToken = await getToken({ template: 'google-calendar' });
      if (!clerkToken) throw new Error('Could not get auth token');

      const projectIdForPayload = selectedProjectId === '_none' ? null : selectedProjectId;
      const res = await fetch('/api/meetings/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          meetingId,
          clerkToken,
          title: title.trim(),
          date,
          time,
          durationMinutes,
          description: description.trim() || undefined,
          workspaceId: selectedWorkspaceId || undefined,
          projectId: projectIdForPayload,
          recurrence: recurrence !== 'none' ? recurrence : 'none',
          recurrenceEndDate: recurrenceEndDate || undefined,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          zoomMeetingId: zoomMeetingId.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Failed to update' }));
        throw new Error((err as { error?: string }).error ?? 'Failed to update meeting');
      }

      const result = await res.json() as { ok: boolean; calendarError?: string };
      if (result.calendarError) {
        console.warn('[EditMeetingModal] Google Calendar update failed:', result.calendarError);
      }

      // Optimistically update local store
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const localDt = new Date(`${date}T${time}:00`);
      const tzOffsetMs = (() => {
        try {
          const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
          }).formatToParts(localDt);
          const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
          const tzDate = new Date(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')));
          return localDt.getTime() - tzDate.getTime();
        } catch { return 0; }
      })();
      const rawStart = new Date(localDt.getTime() - tzOffsetMs).toISOString();

      await updateMeeting(meetingId, {
        title: title.trim(),
        rawStart,
        date: new Date(rawStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz }),
        time: new Date(rawStart).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }),
        durationMinutes,
        description: description.trim() || undefined,
        recurrence: recurrence !== 'none' ? recurrence : undefined,
        recurrenceEndDate: recurrenceEndDate || undefined,
        isPast: new Date(rawStart) < new Date(),
        zoomMeetingId: zoomMeetingId.trim() || undefined,
        workspaceId: selectedWorkspaceId || undefined,
        projectId: projectIdForPayload ?? undefined,
      }, user.id);

      toast.success('Meeting updated');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg bg-background text-foreground flex flex-col max-h-[90dvh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground">
            <Pencil className="w-4 h-4 text-primary" />
            Edit Meeting
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1 overflow-y-auto flex-1 pr-1">
          {/* Title */}
          <div>
            <label htmlFor={titleId} className="text-sm font-medium text-foreground/80 mb-1.5 block">
              Title <span className="text-red-500">*</span>
            </label>
            <Input
              id={titleId}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>

          {/* Date + Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
                <Calendar className="w-3.5 h-3.5" />Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-input-background px-3 py-1 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
                <Clock className="w-3.5 h-3.5" />Time <span className="text-red-500">*</span>
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-input-background px-3 py-1 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
          </div>

          {/* Duration */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">Duration</label>
            <Select value={String(durationMinutes)} onValueChange={(v) => setDurationMinutes(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {DURATION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={String(opt.value)}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Workspace + Project */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
                <Briefcase className="w-3.5 h-3.5" />Workspace
              </label>
              <Select value={selectedWorkspaceId} onValueChange={setSelectedWorkspaceId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select workspace" />
                </SelectTrigger>
                <SelectContent>
                  {workspaces.length === 0 && (
                    <SelectItem value="_empty" disabled>No workspaces yet</SelectItem>
                  )}
                  {workspaces.map((ws) => (
                    <SelectItem key={ws.id} value={ws.id}>
                      <div className="flex items-center gap-2">
                        <div className={`w-2.5 h-2.5 rounded-full ${ws.color}`} />
                        {ws.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
                <FolderOpen className="w-3.5 h-3.5" />Project
                <span className="text-xs text-muted-foreground ml-1">(optional)</span>
              </label>
              <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">None</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      <div className="flex items-center gap-2">
                        <div className={`w-2.5 h-2.5 rounded-full ${p.color}`} />
                        {p.name}
                      </div>
                    </SelectItem>
                  ))}
                  {projects.length === 0 && (
                    <SelectItem value="_empty" disabled>No projects in this workspace</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Recurrence */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
              <Repeat className="w-3.5 h-3.5" />Repeat
            </label>
            <Select value={recurrence} onValueChange={setRecurrence}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {RECURRENCE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {recurrence !== 'none' && (
              <div className="mt-2">
                <label className="text-xs text-muted-foreground mb-1 block">End date (optional)</label>
                <input
                  type="date"
                  value={recurrenceEndDate}
                  onChange={(e) => setRecurrenceEndDate(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-input-background px-3 py-1 text-sm text-foreground shadow-sm"
                />
              </div>
            )}
          </div>

          {/* Zoom Meeting ID */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
              <Video className="w-3.5 h-3.5" />Zoom Meeting ID
              <span className="text-xs text-muted-foreground ml-1">(optional — for transcript fetch)</span>
            </label>
            <Input
              placeholder="e.g. 123 456 7890 or paste join URL"
              value={zoomMeetingId}
              onChange={(e) => {
                // Accept full join URL or bare ID — extract numeric ID if URL pasted
                const val = e.target.value.trim();
                const match = val.match(/\/j\/([0-9]+)/);
                setZoomMeetingId(match ? match[1] : val);
              }}
            />
          </div>

          {/* Description */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
              <AlignLeft className="w-3.5 h-3.5" />Description
              <span className="text-xs text-muted-foreground ml-1">(optional)</span>
            </label>
            <Textarea
              placeholder="Agenda, goals, or context…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <Button
              onClick={() => void handleSubmit()}
              disabled={!title.trim() || !date || !time || submitting}
              className="flex-1"
            >
              {submitting ? 'Saving…' : 'Save Changes'}
            </Button>
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
