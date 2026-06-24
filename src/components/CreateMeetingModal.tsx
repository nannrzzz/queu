import { useState, useEffect } from 'react';
import { X, UserPlus, Calendar, Clock, AlignLeft, Users, Repeat, Briefcase, FolderOpen, Tag } from 'lucide-react';
import { useAuth } from '@clerk/clerk-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Avatar, AvatarFallback } from './ui/avatar';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/api';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { MEETING_TEMPLATES, type MeetingTemplate } from './MeetingTemplates';

interface UserTemplate {
  id: string;
  name: string;
  icon: string;
  description: string;
  default_duration: number;
  questions: string[];
}

interface Attendee {
  email: string;
  name: string;
}

interface CreateMeetingModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (meetingId: string) => void;
  prefill?: { date?: string; time?: string; duration?: number };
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

export function CreateMeetingModal({ open, onClose, onCreated, prefill }: CreateMeetingModalProps) {
  const { getToken } = useAuth();
  const getFreshToken = useGetFreshClerkToken();
  const { user } = useUserStore();
  const { currentWorkspaceId, workspaces } = useWorkspaceStore();

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => prefill?.date ?? new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState(() => prefill?.time ?? '');
  const [durationMinutes, setDurationMinutes] = useState(() => prefill?.duration ?? 60);
  const [description, setDescription] = useState('');
  const [attendeeEmail, setAttendeeEmail] = useState('');
  const [attendeeName, setAttendeeName] = useState('');
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<MeetingTemplate | null>(null);
  const [userTemplates, setUserTemplates] = useState<UserTemplate[]>([]);
  const [recurrence, setRecurrence] = useState('none');
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');

  // Workspace / Project / Category
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('');
  interface DbProject { id: string; name: string; color: string; }
  interface DbCategory { id: string; name: string; color: string; }
  const [projects, setProjects] = useState<DbProject[]>([]);
  const [categories, setCategories] = useState<DbCategory[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  // Initialise selected workspace when modal opens + load user templates
  useEffect(() => {
    if (!open) return;
    setSelectedWorkspaceId(currentWorkspaceId || workspaces[0]?.id || '');
    // Load user's custom templates
    if (user.id) {
      supabase
        .from('user_templates')
        .select('id, name, icon, description, default_duration, questions')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .then(({ data }) => { setUserTemplates((data ?? []) as UserTemplate[]); });
    }
  }, [open, currentWorkspaceId, workspaces, user.id]);

  // Load projects + categories whenever workspace selection changes
  useEffect(() => {
    if (!selectedWorkspaceId) { setProjects([]); setCategories([]); return; }
    Promise.all([
      supabase.from('projects').select('id, name, color').eq('workspace_id', selectedWorkspaceId).eq('status', 'active').order('name'),
      supabase.from('categories').select('id, name, color').eq('workspace_id', selectedWorkspaceId).order('name'),
    ]).then(([projRes, catRes]) => {
      setProjects((projRes.data ?? []) as DbProject[]);
      setCategories((catRes.data ?? []) as DbCategory[]);
    });
    // Reset dependent selections when workspace switches
    setSelectedProjectId('');
    setSelectedCategoryId('');
  }, [selectedWorkspaceId]);

  // Workspace members for quick-add
  interface WorkspaceMember { id: string; name: string; email: string; }
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMember[]>([]);

  useEffect(() => {
    if (!open) return;
    const wsId = selectedWorkspaceId || currentWorkspaceId || '';
    if (!wsId) return;
    supabase
      .from('workspace_members')
      .select('id, name, email')
      .eq('workspace_id', wsId)
      .eq('status', 'active')
      .then(({ data }) => {
        setWorkspaceMembers((data ?? []) as WorkspaceMember[]);
      });
  }, [open, selectedWorkspaceId, currentWorkspaceId]);

  const reset = () => {
    setTitle('');
    setDate(prefill?.date ?? new Date().toISOString().slice(0, 10));
    setTime(prefill?.time ?? '');
    setDurationMinutes(60);
    setDescription('');
    setAttendeeEmail('');
    setAttendeeName('');
    setAttendees([]);
    setSelectedTemplate(null);
    setRecurrence('none');
    setRecurrenceEndDate('');
    setSelectedProjectId('');
    setSelectedCategoryId('');
    setSelectedWorkspaceId(currentWorkspaceId || workspaces[0]?.id || '');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSelectTemplate = (template: MeetingTemplate) => {
    setSelectedTemplate(template);
    setDurationMinutes(template.defaultDuration);
  };

  const handleClearTemplate = () => {
    setSelectedTemplate(null);
    setDurationMinutes(60);
  };

  const addAttendee = () => {
    const email = attendeeEmail.trim();
    if (!email || !email.includes('@')) return;
    if (attendees.some((a) => a.email === email)) {
      setAttendeeEmail('');
      setAttendeeName('');
      return;
    }
    setAttendees((prev) => [...prev, { email, name: attendeeName.trim() || email.split('@')[0] }]);
    setAttendeeEmail('');
    setAttendeeName('');
  };

  const removeAttendee = (email: string) => {
    setAttendees((prev) => prev.filter((a) => a.email !== email));
  };

  const handleSubmit = async () => {
    if (!title.trim() || !date || !time) {
      toast.error('Title, date, and time are required');
      return;
    }

    setSubmitting(true);
    try {
      const clerkToken = await getToken({ template: 'google-calendar' });
      if (!clerkToken) throw new Error('Could not get auth token');

      const workspaceId = selectedWorkspaceId || currentWorkspaceId || workspaces[0]?.id || '';
      if (!workspaceId) {
        throw new Error('Please select a workspace');
      }

      const createRes = await fetch('/api/meetings/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          date,
          time,
          durationMinutes,
          description: description.trim() || undefined,
          attendees,
          workspaceId,
          projectId: selectedProjectId || undefined,
          categoryId: selectedCategoryId || undefined,
          clerkToken,
          recurrence: recurrence !== 'none' ? recurrence : undefined,
          recurrenceEndDate: recurrenceEndDate || undefined,
          templateId: selectedTemplate?.id,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });

      if (!createRes.ok) {
        const err = await createRes.json().catch(() => ({ error: 'Failed to create meeting' }));
        throw new Error((err as { error?: string }).error ?? 'Failed to create meeting');
      }

      const created = await createRes.json() as { meetingId: string; calendarError?: string };
      const { meetingId } = created;

      if (created.calendarError) {
        console.warn('[CreateMeeting] Google Calendar push failed:', created.calendarError);
      }

      toast.success('Meeting created');
      void logActivity({ workspaceId, eventType: 'meeting_added', entityTitle: title.trim() });

      // Pre-populate questions from template
      if (selectedTemplate) {
        try {
          const token = await getFreshToken();
          const headers = new Headers({ 'Content-Type': 'application/json' });
          if (token) headers.set('Authorization', `Bearer ${token}`);
          await fetch('/api/meetings/pre-populate', {
            method: 'POST',
            headers,
            body: JSON.stringify({ meetingId, questions: selectedTemplate.questions }),
          });
        } catch (prepErr) {
          console.error('[CreateMeeting] Pre-populate failed:', prepErr);
        }
      }

      // Send invites if there are attendees
      if (attendees.length > 0) {
        try {
          const token = await getFreshToken();
          const headers = new Headers({ 'Content-Type': 'application/json' });
          if (token) headers.set('Authorization', `Bearer ${token}`);
          const dateLabel = new Date(`${date}T${time}:00`).toLocaleDateString('en-US', {
            weekday: 'long', month: 'long', day: 'numeric',
          });
          const timeLabel = new Date(`${date}T${time}:00`).toLocaleTimeString('en-US', {
            hour: 'numeric', minute: '2-digit',
          });

          await fetch('/api/meetings/invite', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              meetingId,
              invitees: attendees,
              invitedBy: user.id,
              inviterName: user.name,
              meetingTitle: title.trim(),
              meetingDate: dateLabel,
              meetingTime: timeLabel,
            }),
          });
          toast.success(`Invites sent to ${attendees.length} ${attendees.length === 1 ? 'person' : 'people'}`);
        } catch (inviteErr) {
          console.error('[CreateMeeting] Invite send failed:', inviteErr);
          toast.error('Meeting created, but some invites failed to send');
        }
      }

      reset();
      onCreated?.(meetingId);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-lg bg-background text-foreground flex flex-col max-h-[90dvh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground">
            <Calendar className="w-4 h-4 text-primary" />
            Create Meeting
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1 overflow-y-auto flex-1 pr-1">
          {/* Templates */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">
              Start from a template <span className="text-xs text-muted-foreground">(optional)</span>
            </label>
            {/* User custom templates — shown first if any exist */}
            {userTemplates.length > 0 && (
              <div className="mb-2">
                <p className="text-xs text-muted-foreground/60 mb-1.5">Your templates</p>
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                  {userTemplates.map((tpl) => {
                    const asTemplate: MeetingTemplate = {
                      id: tpl.id, name: tpl.name, icon: tpl.icon,
                      description: tpl.description, defaultDuration: tpl.default_duration,
                      questions: tpl.questions,
                    };
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => selectedTemplate?.id === tpl.id ? handleClearTemplate() : handleSelectTemplate(asTemplate)}
                        className={`flex-shrink-0 flex flex-col items-center gap-1 px-3 py-2 rounded-lg border text-xs transition-colors ${
                          selectedTemplate?.id === tpl.id
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-primary/30 bg-primary/5 text-foreground/80 hover:border-primary/50 hover:bg-primary/10'
                        }`}
                        title={tpl.description}
                      >
                        <span className="text-base leading-none">{tpl.icon}</span>
                        <span className="font-medium whitespace-nowrap">{tpl.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Built-in templates */}
            {userTemplates.length > 0 && <p className="text-xs text-muted-foreground/60 mb-1.5">Built-in templates</p>}
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
              {MEETING_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => selectedTemplate?.id === tpl.id ? handleClearTemplate() : handleSelectTemplate(tpl)}
                  className={`flex-shrink-0 flex flex-col items-center gap-1 px-3 py-2 rounded-lg border text-xs transition-colors ${
                    selectedTemplate?.id === tpl.id
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-muted/30 text-muted-foreground hover:border-border/70 hover:bg-muted/50'
                  }`}
                  title={tpl.description}
                >
                  <span className="text-base leading-none">{tpl.icon}</span>
                  <span className="font-medium whitespace-nowrap">{tpl.name}</span>
                </button>
              ))}
            </div>
            {selectedTemplate && (
              <div className="flex items-center justify-between mt-1.5 px-1">
                <span className="text-xs text-primary/80">
                  Using <span className="font-medium">{selectedTemplate.icon} {selectedTemplate.name}</span> template
                </span>
                <button
                  type="button"
                  onClick={handleClearTemplate}
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" />Clear
                </button>
              </div>
            )}
          </div>

          {/* Title */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">
              Meeting title <span className="text-red-500">*</span>
            </label>
            <Input
              placeholder="e.g., Weekly team sync"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>

          {/* Date + Time row */}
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

            {/* Workspace / Project / Category */}
            <div className="grid grid-cols-1 gap-3">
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

            {/* Project + Category in a row */}
            <div className="grid grid-cols-2 gap-3">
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
                      <SelectItem value="_empty" disabled>No projects yet</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
                  <Tag className="w-3.5 h-3.5" />Category
                  <span className="text-xs text-muted-foreground ml-1">(optional)</span>
                </label>
                <Select value={selectedCategoryId} onValueChange={setSelectedCategoryId}>
                  <SelectTrigger>
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">None</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        <div className="flex items-center gap-2">
                          <div className={`w-2.5 h-2.5 rounded-full ${c.color}`} />
                          {c.name}
                        </div>
                      </SelectItem>
                    ))}
                    {categories.length === 0 && (
                      <SelectItem value="_empty" disabled>No categories yet</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Duration */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">Duration</label>
            <Select
              value={String(durationMinutes)}
              onValueChange={(v) => setDurationMinutes(Number(v))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DURATION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={String(opt.value)}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Repeat */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
              <Repeat className="w-3.5 h-3.5" />Repeat
            </label>
            <Select value={recurrence} onValueChange={setRecurrence}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RECURRENCE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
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
                  className="flex h-9 w-full rounded-md border border-input bg-input-background px-3 py-1 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                />
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
              <AlignLeft className="w-3.5 h-3.5" />Description
              <span className="text-xs text-muted-foreground ml-1">(optional)</span>
            </label>
            <Textarea
              placeholder="Agenda, goals, or context for this meeting…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          {/* Attendees */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 flex items-center gap-1 block">
              <Users className="w-3.5 h-3.5" />Attendees
              <span className="text-xs text-muted-foreground ml-1">(optional)</span>
            </label>

            {/* Workspace members quick-add */}
            {workspaceMembers.length > 0 && (
              <div className="mb-2">
                <p className="text-xs text-muted-foreground mb-1.5">From your workspace:</p>
                <div className="flex flex-wrap gap-1.5">
                  {workspaceMembers.map((m) => {
                    const already = attendees.some((a) => a.email === m.email);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if (already) removeAttendee(m.email);
                          else setAttendees((prev) => [...prev, { email: m.email, name: m.name }]);
                        }}
                        className={`inline-flex items-center gap-1.5 text-xs rounded-full px-2.5 py-1 border transition-colors ${
                          already
                            ? 'bg-primary/10 border-primary/30 text-primary'
                            : 'bg-muted/40 border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
                        }`}
                      >
                        <Avatar className="w-4 h-4">
                          <AvatarFallback className="text-[9px]">{m.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}</AvatarFallback>
                        </Avatar>
                        {m.name}
                        {already && <X className="w-2.5 h-2.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Chips */}
            {attendees.filter((a) => !workspaceMembers.some((m) => m.email === a.email)).length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {attendees
                  .filter((a) => !workspaceMembers.some((m) => m.email === a.email))
                  .map((a) => (
                    <span
                      key={a.email}
                      className="inline-flex items-center gap-1 bg-primary/10 text-primary text-xs rounded-full px-2.5 py-1 border border-primary/20"
                    >
                      {a.name}
                      <button
                        onClick={() => removeAttendee(a.email)}
                        className="text-primary/60 hover:text-primary ml-0.5"
                        aria-label={`Remove ${a.email}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
              </div>
            )}

            {/* Add external attendee row */}
            <div className="flex gap-2">
              <Input
                placeholder="Email"
                type="email"
                value={attendeeEmail}
                onChange={(e) => setAttendeeEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addAttendee()}
                className="flex-1"
              />
              <Input
                placeholder="Name (optional)"
                value={attendeeName}
                onChange={(e) => setAttendeeName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addAttendee()}
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Add attendee"
                onClick={addAttendee}
                disabled={!attendeeEmail.includes('@')}
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <Button
              onClick={handleSubmit}
              disabled={!title.trim() || !date || !time || submitting}
              className="flex-1"
            >
              {submitting ? 'Creating…' : 'Create Meeting'}
            </Button>
            <Button variant="outline" onClick={handleClose} disabled={submitting}>
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
