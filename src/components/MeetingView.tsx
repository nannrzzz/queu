/**
 * MeetingView — unified meeting page
 *
 * - Full-bleed hero (edge-to-edge, no max-width cap)
 * - Full-width tab bar matching the rest of the app
 * - Prep tab: same card-section style as Debrief (Questions, Notes, Files, Action Items)
 * - Debrief tab: existing DebriefView with hideHeader
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import * as Sentry from '@sentry/react';
import { useUser } from '@clerk/clerk-react';
import {
  ArrowLeft, Clock, Calendar, ExternalLink,
  CheckSquare, Plus, FileText, HelpCircle, Paperclip,
  Loader2, Sparkles, FolderOpen, ChevronDown, Check, Pencil,
} from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { supabase } from '@/lib/supabase';
import { ai, notificationsApi } from '@/lib/api';
import { sanitizeStorageFilename } from '@/lib/storageFilename';
import { DebriefView } from './DebriefView';
import { EditMeetingModal } from './EditMeetingModal';
import { NoteDrawer } from './ui/NoteDrawer';
import { PrepQuickAdd, type PrepQuickAddHandle } from './meeting/PrepQuickAdd';
import { PrepStarter } from './meeting/PrepStarter';
import Spinner from './ui/Spinner';
import { toast } from 'sonner';

interface MeetingViewProps {
  meetingId: string;
  onBack: () => void;
  onViewTasks: () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getCountdown(rawStart?: string): { label: string; urgent: boolean; past: boolean } {
  if (!rawStart) return { label: '', urgent: false, past: false };
  const diff = new Date(rawStart).getTime() - Date.now();
  const abs = Math.abs(diff);
  const past = diff < 0;
  const mins = Math.floor(abs / 60000);
  const hrs = Math.floor(abs / 3600000);
  const days = Math.floor(abs / 86400000);
  let label = '';
  if (mins < 1) label = past ? 'Just ended' : 'Starting now';
  else if (mins < 60) label = past ? `Ended ${mins}m ago` : `In ${mins}m`;
  else if (hrs < 24) label = past ? `Ended ${hrs}h ago` : `In ${hrs}h`;
  else label = past ? `${days}d ago` : `In ${days}d`;
  return { label, urgent: !past && mins <= 30, past };
}

function formatDuration(mins?: number): string {
  if (!mins) return '';
  if (mins < 60) return `${mins} min`;
  if (mins % 60 === 0) return `${mins / 60} hr`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function formatTimestamp(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ─── Activity types (same as PreMeetingTab) ───────────────────────────────────

interface Reaction { emoji: string; count: number; userReacted: boolean; }
interface ActivityItem {
  id: string;
  type: 'question' | 'file' | 'note';
  user: { name: string; avatar: string };
  content: string;
  timestamp: string;
  file_url?: string | null;
  file_name?: string | null;
  reactions: Reaction[];
}
interface DbActivity {
  id: string; type: 'question' | 'note' | 'file';
  user_name: string; user_avatar: string | null;
  content: string; file_url: string | null; file_name: string | null;
  created_at: string;
  meeting_activity_reactions: Array<{ emoji: string; user_id: string }>;
}

function buildReactions(rows: Array<{ emoji: string; user_id: string }>, uid: string): Reaction[] {
  const counts: Record<string, { count: number; userReacted: boolean }> = {};
  for (const r of rows) {
    if (!counts[r.emoji]) counts[r.emoji] = { count: 0, userReacted: false };
    counts[r.emoji].count += 1;
    if (r.user_id === uid) counts[r.emoji].userReacted = true;
  }
  return Object.entries(counts).map(([emoji, d]) => ({ emoji, count: d.count, userReacted: d.userReacted }));
}

// ─── Hero AI tools (sits inside hero card, triggers panels in PrepTab) ────────
// Uses a custom event so hero buttons can toggle panels rendered in PrepTab.

const PREP_AI_EVENT = 'queu:prep-ai';

function HeroAITools({ meetingId }: { meetingId: string }) {
  const { getMeeting, assignProject } = useMeetingStore();
  const { user } = useUserStore();
  const meeting = getMeeting(meetingId);
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });

  const [projects, setProjects] = useState<Array<{ id: string; name: string; color: string }>>([]);
  const [showPicker, setShowPicker] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pickerPos, setPickerPos] = useState<{ top: number; left: number } | null>(null);
  const assignedProject = projects.find((p) => p.id === meeting?.projectId);

  useEffect(() => {
    if (!wsId) return;
    supabase.from('projects').select('id, name, color').eq('workspace_id', wsId).order('name').then(({ data }) => {
      setProjects((data ?? []) as Array<{ id: string; name: string; color: string }>);
    });
  }, [wsId]);

  const fire = (action: 'agenda' | 'summary') =>
    window.dispatchEvent(new CustomEvent(PREP_AI_EVENT, { detail: action }));

  return (
    <div className="mt-4 pt-4 border-t border-border/50 flex items-center gap-2 flex-wrap">
      <Button
        variant="outline" size="sm"
        onClick={() => fire('agenda')}
        className="text-accent-1 border-accent-1/30 hover:bg-accent-1/10 h-8 text-xs"
      >
        <Sparkles className="w-3.5 h-3.5 mr-1.5" />Generate Agenda
      </Button>
      <Button
        variant="outline" size="sm"
        onClick={() => fire('summary')}
        className="text-accent-2 border-accent-2/30 hover:bg-accent-2/10 h-8 text-xs"
      >
        <Sparkles className="w-3.5 h-3.5 mr-1.5" />AI Summary
      </Button>
      <div className="relative">
        <button
          ref={btnRef}
          onClick={() => {
            if (showPicker) { setShowPicker(false); return; }
            const rect = btnRef.current?.getBoundingClientRect();
            if (rect) setPickerPos({ top: rect.bottom + 6, left: rect.left });
            setShowPicker(true);
          }}
          className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md border text-xs transition-colors ${
            assignedProject
              ? 'border-border bg-muted text-foreground/80'
              : 'border-dashed border-border/60 text-muted-foreground/60 hover:border-border hover:text-muted-foreground'
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          {assignedProject ? assignedProject.name : 'Assign project'}
          <ChevronDown className="w-3 h-3" />
        </button>
      </div>
      {showPicker && pickerPos && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setShowPicker(false)} />
          <div className="fixed bg-card border border-border rounded-lg shadow-lg z-[61] min-w-48 py-1 max-h-64 overflow-y-auto" style={{ top: pickerPos.top, left: pickerPos.left }}>
            {projects.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">No projects yet</p>}
            {projects.map((p) => (
              <button key={p.id} onClick={() => { void assignProject(meetingId, p.id, user.id); setShowPicker(false); toast.success('Project assigned'); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted/30 text-left">
                <div className={`w-3 h-3 ${p.color} rounded-full flex-shrink-0`} />{p.name}
              </button>
            ))}
            {meeting?.projectId && (
              <button onClick={() => { void assignProject(meetingId, null, user.id); setShowPicker(false); }} className="w-full px-3 py-2 text-xs text-muted-foreground/60 hover:bg-muted/30 text-left border-t border-border/50 mt-1">Remove</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Full-bleed hero ──────────────────────────────────────────────────────────

function MeetingHero({ meetingId, onBack, onEdit }: { meetingId: string; onBack: () => void; onEdit: () => void }) {
  const { getMeeting } = useMeetingStore();
  const { tasks } = useTaskStore();
  const meeting = getMeeting(meetingId);
  const [countdown, setCountdown] = useState(() => getCountdown(meeting?.rawStart));

  useEffect(() => {
    const t = setInterval(() => setCountdown(getCountdown(meeting?.rawStart)), 30000);
    return () => clearInterval(t);
  }, [meeting?.rawStart]);

  if (!meeting) return null;
  const linkedTaskCount = tasks.filter((t) => t.meetingId === meetingId && t.status !== 'completed').length;

  return (
    <div className="bg-card border-b border-border w-full">
      <div className="px-4 md:px-6 pt-5 pb-6">

        {/* Back + title */}
        <div className="flex items-start gap-3 mb-5">
          <Button
            variant="ghost" size="sm" onClick={onBack}
            aria-label="Back"
            className="rounded-full w-9 h-9 p-0 flex-shrink-0 mt-0.5 hover:bg-muted"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground leading-tight flex-1 min-w-0">{meeting.title}</h1>
              <button
                onClick={onEdit}
                aria-label="Edit meeting"
                className="flex-shrink-0 p-1.5 rounded-lg text-muted-foreground/50 hover:text-foreground hover:bg-muted transition-colors"
                title="Edit meeting"
              >
                <Pencil className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex items-center gap-3 mt-1.5 text-sm text-muted-foreground flex-wrap">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                {meeting.date}
              </span>
              <span className="text-muted-foreground/30">·</span>
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {meeting.time}
              </span>
              {meeting.durationMinutes && (
                <>
                  <span className="text-muted-foreground/30">·</span>
                  <span>{formatDuration(meeting.durationMinutes)}</span>
                </>
              )}
            </div>
          </div>

          {/* Join button — top right on desktop */}
          {meeting.zoomJoinUrl && !meeting.isPast && (
            <a
              href={meeting.zoomJoinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm bg-primary hover:bg-primary/90 text-primary-foreground transition-colors shadow-sm flex-shrink-0"
            >
              <span className="text-base leading-none">📹</span>
              Join
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          )}
        </div>

        {/* Pills row */}
        <div className="flex items-center gap-2 flex-wrap mb-4">
          {countdown.label && (
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border ${
              countdown.urgent
                ? 'bg-warning/10 border-warning/30 text-warning'
                : countdown.past
                ? 'bg-muted border-border text-muted-foreground'
                : 'bg-primary/10 border-primary/20 text-primary'
            }`}>
              <Clock className="w-3 h-3" />
              {countdown.label}
            </span>
          )}
          {meeting.project && meeting.project !== 'Calendar' && (
            <span className={`text-xs font-medium text-white px-3 py-1 rounded-full ${meeting.projectColor}`}>
              {meeting.project}
            </span>
          )}
          {linkedTaskCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-3 py-1 rounded-full border border-border">
              <CheckSquare className="w-3 h-3" />
              {linkedTaskCount} open task{linkedTaskCount !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Attendees */}
        {meeting.attendees.length > 0 && (
          <div className="flex items-center gap-2.5">
            <div className="flex -space-x-2.5">
              {meeting.attendees.slice(0, 7).map((a) => (
                <Avatar key={a.id} className="w-8 h-8 border-2 border-card ring-0">
                  <AvatarImage src={a.avatar} alt={a.name} />
                  <AvatarFallback className="text-[10px] font-semibold">{a.name?.[0] ?? '?'}</AvatarFallback>
                </Avatar>
              ))}
              {meeting.attendees.length > 7 && (
                <div className="w-8 h-8 rounded-full bg-muted border-2 border-card flex items-center justify-center text-[10px] font-semibold text-muted-foreground">
                  +{meeting.attendees.length - 7}
                </div>
              )}
            </div>
            <span className="text-xs text-muted-foreground">
              {meeting.attendees.map((a) => a.name).slice(0, 3).join(', ')}
              {meeting.attendees.length > 3 ? ` +${meeting.attendees.length - 3} more` : ''}
            </span>
          </div>
        )}

        {/* Join button — mobile (full width below) */}
        {meeting.zoomJoinUrl && !meeting.isPast && (
          <a
            href={meeting.zoomJoinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 sm:hidden flex items-center justify-center gap-2 w-full px-5 py-2.5 rounded-xl font-semibold text-sm bg-primary hover:bg-primary/90 text-primary-foreground transition-colors"
          >
            <span className="text-base leading-none">📹</span>
            Join Meeting
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </a>
        )}

        {/* AI tools row in hero */}
        <HeroAITools meetingId={meetingId} />
      </div>
    </div>
  );
}

// ─── Full-width tab bar ───────────────────────────────────────────────────────

type Tab = 'prep' | 'debrief';

function TabBar({ active, onChange, isPast }: { active: Tab; onChange: (t: Tab) => void; isPast: boolean }) {
  return (
    <div className="sticky top-0 z-20 bg-background border-b border-border w-full">
      <div className="px-4 md:px-6 flex gap-0">
        {(['prep', 'debrief'] as Tab[]).map((tab) => {
          const isActive = active === tab;
          const labels: Record<Tab, string> = { prep: '📋 Prep', debrief: '🎯 Debrief' };
          return (
            <button
              key={tab}
              onClick={() => onChange(tab)}
              className={`relative px-6 py-4 text-sm font-semibold transition-colors border-b-2 ${
                isActive
                  ? 'text-primary border-primary'
                  : 'text-muted-foreground border-transparent hover:text-foreground hover:border-border'
              }`}
            >
              {labels[tab]}
              {tab === 'debrief' && isPast && (
                <span className="ml-1.5 text-[10px] font-normal opacity-50">past</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Inline quick-add (mimics Debrief modal pattern but inline) ───────────────
// Shows as a ghost "+ Add" button in the card header; expands to input inline.

function InlineAddModal({
  label,
  placeholder,
  onSubmit,
  multiline = false,
}: {
  label?: string;
  placeholder: string;
  onSubmit: (text: string) => Promise<void>;
  multiline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    const val = text.trim();
    if (!val) return;
    setSaving(true);
    await onSubmit(val);
    setText('');
    setOpen(false);
    setSaving(false);
  };

  return (
    <>
      {/* Trigger — ghost button matching Debrief header row */}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-7 text-xs px-2"
      >
        <Plus className="w-3.5 h-3.5 mr-1" />{label ?? 'Add'}
      </Button>

      {/* Inline expansion below the card header, only when open */}
      {open && (
        <div className="mt-3 space-y-2 border-t border-border/50 pt-3">
          {multiline ? (
            <Textarea
              autoFocus
              placeholder={placeholder}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              className="resize-none text-sm"
            />
          ) : (
            <Input
              autoFocus
              placeholder={placeholder}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmit();
                if (e.key === 'Escape') { setOpen(false); setText(''); }
              }}
              className="text-sm"
            />
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void handleSubmit()} disabled={!text.trim() || saving}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setText(''); }}>Cancel</Button>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Prep tab ─────────────────────────────────────────────────────────────────

function PrepTab({ meetingId, onViewTasks }: { meetingId: string; onViewTasks: () => void }) {
  const { getMeeting } = useMeetingStore();
  const { addTask, getTasksByMeeting } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const meeting = getMeeting(meetingId);
  const wsId = meeting?.workspaceId ?? currentWorkspace()?.id ?? '';

  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isGeneratingAgenda, setIsGeneratingAgenda] = useState(false);
  const [agenda, setAgenda] = useState('');
  const [showAgenda, setShowAgenda] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summary, setSummary] = useState('');
  const [showSummary, setShowSummary] = useState(false);
  const [showNoteDrawer, setShowNoteDrawer] = useState(false);
  const [noteInput, setNoteInput] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const quickAddRef = useRef<PrepQuickAddHandle>(null);

  const loadActivity = useCallback(async () => {
    const { data, error } = await supabase
      .from('meeting_activity')
      .select('*, meeting_activity_reactions(emoji, user_id)')
      .eq('meeting_id', meetingId)
      .order('created_at', { ascending: true });
    if (error) {
      // Don't toast — this is a background poll. Log + Sentry only so it shows
      // up in dashboards but doesn't bug the user every refresh interval.
      console.error('[MeetingView] loadActivity error:', error);
      Sentry.captureException(new Error(`MeetingView.loadActivity: ${error.message}`), {
        tags: { op: 'meeting-activity-load' },
      });
      return;
    }
    setActivity((data as unknown as DbActivity[]).map((row) => ({
      id: row.id, type: row.type,
      user: { name: row.user_name, avatar: row.user_avatar ?? '' },
      content: row.content, timestamp: formatTimestamp(row.created_at),
      file_url: row.file_url, file_name: row.file_name,
      reactions: buildReactions(row.meeting_activity_reactions, user.id),
    })));
  }, [meetingId, user.id]);

  useEffect(() => {
    void loadActivity();
    const ch = supabase.channel(`prep-${meetingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_activity', filter: `meeting_id=eq.${meetingId}` }, () => void loadActivity())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [meetingId, loadActivity]);

  const handleGenerateAgenda = useCallback(async () => {
    if (!meeting) return;
    setIsGeneratingAgenda(true); setShowAgenda(true); setAgenda('');
    try {
      const { agenda: r } = await ai.agenda(meeting.title, meeting.attendees.map((a) => a.name), getTasksByMeeting(meetingId).map((t) => t.title), activity.filter((a) => a.type === 'note').map((a) => a.content), undefined);
      setAgenda(r);
    } catch { setAgenda('⚠️ AI unavailable — if this keeps happening, use error code: AI-AGENDA in your bug report. Try again in a moment.'); } finally { setIsGeneratingAgenda(false); }
  }, [meeting, meetingId, activity, getTasksByMeeting]);

  const handleSummarize = useCallback(async () => {
    if (!activity.length) { toast.error('No activity yet'); return; }
    setIsSummarizing(true); setShowSummary(true); setSummary('');
    try {
      const { summary: r } = await ai.summarize(meeting?.title ?? 'Meeting', activity.map((a) => `[${a.type}] ${a.user.name}: ${a.content}`));
      setSummary(r);
    } catch { setSummary('⚠️ AI unavailable — if this keeps happening, use error code: AI-SUMMARY in your bug report. Try again in a moment.'); } finally { setIsSummarizing(false); }
  }, [meeting, activity]);

  // Listen for AI trigger events dispatched from HeroAITools
  useEffect(() => {
    const handler = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (action === 'agenda') void handleGenerateAgenda();
      if (action === 'summary') void handleSummarize();
    };
    window.addEventListener(PREP_AI_EVENT, handler);
    return () => window.removeEventListener(PREP_AI_EVENT, handler);
  }, [handleGenerateAgenda, handleSummarize]);

  const insertActivity = async (type: 'question' | 'note', content: string) => {
    await supabase.from('meeting_activity').insert({
      meeting_id: meetingId, user_id: user.id,
      user_name: user.name, user_avatar: user.avatar, type, content,
    });
    // Notify other attendees
    if (meeting && meeting.attendees.length > 0) {
      const typeLabel = type === 'question' ? 'prep_question' : 'prep_note';
      const preview = content.length > 80 ? content.slice(0, 77) + '...' : content;
      const otherAttendees = meeting.attendees.filter((a) => a.name !== user.name);
      if (otherAttendees.length > 0) {
        // Best-effort — non-fatal
        void notificationsApi.create(wsId, otherAttendees.map((a) => ({
            user_id: a.id,
            type: typeLabel,
            meeting_id: meetingId,
            meeting_title: meeting.title,
            content: preview,
          }))
        ).catch(() => {});
      }
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setIsUploading(true);
    const safeName = sanitizeStorageFilename(file.name);
    const path = `${user.id}/${meetingId}/${Date.now()}-${safeName}`;
    const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, file, { upsert: true, contentType: file.type || undefined });
    if (upErr) { console.error('[MeetingView] upload error:', upErr, 'path:', path); toast.error(`Upload failed: ${upErr.message}`); setIsUploading(false); return; }
    const { data: signed } = await supabase.storage.from('meeting-files').createSignedUrl(path, 604800);
    if (signed) await supabase.from('meeting_activity').insert({ meeting_id: meetingId, user_id: user.id, user_name: user.name, user_avatar: user.avatar, type: 'file', content: file.name, file_url: signed.signedUrl, file_name: file.name });
    setIsUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success('File uploaded');
  };

  const handleReaction = async (activityId: string, emoji: string) => {
    const item = activity.find((a) => a.id === activityId);
    const existing = item?.reactions.find((r) => r.emoji === emoji);
    if (existing?.userReacted) {
      await supabase.from('meeting_activity_reactions').delete().eq('activity_id', activityId).eq('user_id', user.id).eq('emoji', emoji);
    } else {
      await supabase.from('meeting_activity_reactions').upsert({ activity_id: activityId, user_id: user.id, emoji });
    }
    await loadActivity();
  };

  const handleAddActionItem = async (title: string) => {
    const taskWorkspaceId = wsId || 'default';
    await addTask({ title, assignedBy: { name: user.name, avatar: user.avatar }, dueDate: '', priority: 'medium', status: 'not-started', meetingId, workspaceId: taskWorkspaceId }, user.id, taskWorkspaceId);
    toast.success('Action item added');
  };

  const handleQuickAdd = async (type: 'question' | 'note' | 'action', text: string) => {
    if (!text.trim()) return;
    if (type === 'action') {
      await handleAddActionItem(text.trim());
    } else {
      await insertActivity(type, text.trim());
    }
  };

  const questions = activity.filter((a) => a.type === 'question');
  const notes = activity.filter((a) => a.type === 'note');
  const files = activity.filter((a) => a.type === 'file');
  const linkedTasks = getTasksByMeeting(meetingId);
  const isPrepEmpty = questions.length === 0 && notes.length === 0 && files.length === 0 && linkedTasks.length === 0;

  const AddPill = ({ icon: Icon, label, onClick }: { icon: typeof HelpCircle; label: string; onClick: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-border text-xs text-muted-foreground hover:bg-muted transition-colors"
    >
      <Icon className="w-3.5 h-3.5" />
      {label}
    </button>
  );

  return (
    <div className="p-4 md:p-6 space-y-4">
      <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />

      {/* AI result panels — shown inline when generated */}
      {showAgenda && (
        <Card className="p-5 border-accent-1/20 bg-accent-1/5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-accent-1" /><span className="font-semibold text-sm">AI Agenda</span></div>
            <button onClick={() => setShowAgenda(false)} className="text-xs text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
          {isGeneratingAgenda
            ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" />Generating…</div>
            : <pre className="text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed font-sans">{agenda}</pre>}
        </Card>
      )}
      {showSummary && (
        <Card className="p-5 border-accent-2/20 bg-accent-2/5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-accent-2" /><span className="font-semibold text-sm">AI Summary</span></div>
            <button onClick={() => setShowSummary(false)} className="text-xs text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
          {isSummarizing
            ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" />Generating…</div>
            : <p className="text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed">{summary}</p>}
        </Card>
      )}

      <PrepQuickAdd ref={quickAddRef} onSubmit={handleQuickAdd} />

      {isPrepEmpty ? (
        <PrepStarter
          onPickType={(type) => quickAddRef.current?.focusWithType(type)}
          onPickFile={() => fileInputRef.current?.click()}
        />
      ) : (
        <>
          {/* Questions */}
          {questions.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-foreground">Questions</h2>
                <InlineAddModal placeholder="What do you want to cover?" onSubmit={(t) => insertActivity('question', t)} multiline />
              </div>
              <div className="space-y-3">{questions.map((item) => <ActivityRow key={item.id} item={item} onReact={handleReaction} />)}</div>
            </Card>
          )}

          {/* Notes */}
          {notes.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-foreground">Notes</h2>
                <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={() => setShowNoteDrawer(true)}>
                  <Plus className="w-3.5 h-3.5 mr-1" />Add
                </Button>
              </div>
              <div className="space-y-3">{notes.map((item) => <ActivityRow key={item.id} item={item} onReact={handleReaction} />)}</div>
            </Card>
          )}

          {/* Files */}
          {files.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-foreground">Files</h2>
                <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={() => fileInputRef.current?.click()} disabled={isUploading}>
                  {isUploading ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Plus className="w-3.5 h-3.5 mr-1" />}Upload
                </Button>
              </div>
              <div className="space-y-2">
                {files.map((item) => (
                  <div key={item.id} className="flex items-center gap-2 py-1.5">
                    <FileText className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
                    {item.file_url
                      ? <a href={item.file_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline flex-1 truncate">{item.file_name ?? item.content}</a>
                      : <span className="text-sm text-foreground/80 flex-1 truncate">{item.content}</span>
                    }
                    <span className="text-xs text-muted-foreground/50 flex-shrink-0">{item.timestamp}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Action Items */}
          {linkedTasks.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-foreground">Action Items</h2>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={onViewTasks}>View all</Button>
                  <InlineAddModal placeholder="What needs to happen…" onSubmit={handleAddActionItem} />
                </div>
              </div>
              <div className="space-y-2">
                {linkedTasks.map((t) => (
                  <div key={t.id} className="flex items-start justify-between gap-2 py-1.5">
                    <span className={`text-sm flex-1 ${t.status === 'completed' ? 'line-through text-muted-foreground/50' : 'text-foreground/80'}`}>{t.title}</span>
                    {t.status === 'completed' && (
                      <span className="text-xs text-success flex items-center gap-1 flex-shrink-0"><Check className="w-3 h-3" />Done</span>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      <NoteDrawer
        open={showNoteDrawer}
        onOpenChange={setShowNoteDrawer}
        title="Add Note"
        placeholder="Add a note or reminder…"
        value={noteInput}
        onChange={setNoteInput}
        onSave={async () => {
          if (!noteInput.trim()) return;
          await insertActivity('note', noteInput.trim());
          setNoteInput('');
          setShowNoteDrawer(false);
        }}
      />

      {!isPrepEmpty && (
        <div className="flex flex-wrap gap-2 pt-2">
          {questions.length === 0 && (
            <AddPill icon={HelpCircle} label="Add question" onClick={() => quickAddRef.current?.focusWithType('question')} />
          )}
          {notes.length === 0 && (
            <AddPill icon={FileText} label="Add note" onClick={() => quickAddRef.current?.focusWithType('note')} />
          )}
          {files.length === 0 && (
            <AddPill icon={Paperclip} label="Attach file" onClick={() => fileInputRef.current?.click()} />
          )}
          {linkedTasks.length === 0 && (
            <AddPill icon={CheckSquare} label="Add action" onClick={() => quickAddRef.current?.focusWithType('action')} />
          )}
        </div>
      )}

    </div>
  );
}

// ─── Activity row (reactions etc.) ───────────────────────────────────────────

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '✅', '❓'];

// Chat-bubble style activity row — matches Debrief visual quality
function ActivityRow({ item, onReact }: { item: ActivityItem; onReact: (id: string, emoji: string) => void }) {
  const [showReactionPicker, setShowReactionPicker] = useState(false);

  return (
    <div className="flex gap-3 group">
      <Avatar className="w-8 h-8 flex-shrink-0 mt-0.5">
        <AvatarImage src={item.user.avatar} alt={item.user.name} />
        <AvatarFallback className="text-xs font-semibold">{item.user.name?.[0] ?? '?'}</AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        {/* Name + timestamp */}
        <div className="flex items-baseline gap-2 mb-1">
          <span className="text-xs font-semibold text-foreground">{item.user.name}</span>
          <span className="text-[10px] text-muted-foreground/50">{item.timestamp}</span>
        </div>
        {/* Bubble */}
        <div className="inline-block max-w-full">
          <div className="bg-muted/60 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm text-foreground/90 leading-relaxed">
            {item.file_url
              ? <a href={item.file_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 flex-shrink-0" />{item.file_name ?? item.content}</a>
              : item.content
            }
          </div>
        </div>
        {/* Reactions row */}
        <div className="flex items-center gap-1 mt-1.5 flex-wrap">
          {item.reactions.map((r) => (
            <button
              key={r.emoji}
              onClick={() => onReact(item.id, r.emoji)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors ${
                r.userReacted ? 'bg-primary/10 border-primary/30 text-primary' : 'bg-background border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              {r.emoji} <span className="font-medium">{r.count}</span>
            </button>
          ))}
          {/* Quick react picker */}
          <div className="relative">
            <button
              onClick={() => setShowReactionPicker((v) => !v)}
              className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded-full text-xs border border-transparent hover:border-border hover:bg-muted transition-all text-muted-foreground/60"
              title="React"
            >
              😊
            </button>
            {showReactionPicker && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowReactionPicker(false)} />
                <div className="absolute bottom-full left-0 mb-1 flex gap-1 bg-card border border-border rounded-xl px-2 py-1.5 shadow-lg z-20">
                  {QUICK_REACTIONS.map((e) => (
                    <button
                      key={e}
                      onClick={() => { onReact(item.id, e); setShowReactionPicker(false); }}
                      className="text-base hover:scale-125 transition-transform px-0.5"
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main MeetingView ─────────────────────────────────────────────────────────

export function MeetingView({ meetingId, onBack, onViewTasks }: MeetingViewProps) {
  const { getMeeting, isLoaded, loadFromSupabase } = useMeetingStore();
  const { user } = useUser();
  const meeting = getMeeting(meetingId);
  const retriedMissingRef = useRef<string | null>(null);

  const defaultTab: Tab = meeting?.isPast ? 'debrief' : 'prep';
  const [activeTab, setActiveTab] = useState<Tab>(defaultTab);
  const [showEdit, setShowEdit] = useState(false);

  useEffect(() => {
    setActiveTab(meeting?.isPast ? 'debrief' : 'prep');
  }, [meeting?.isPast]);

  useEffect(() => {
    if (!isLoaded || meeting || !meetingId || !user?.id) return;
    const retryKey = `${user.id}:${meetingId}`;
    if (retriedMissingRef.current === retryKey) return;
    retriedMissingRef.current = retryKey;
    void loadFromSupabase(user.id);
  }, [isLoaded, meeting, meetingId, user?.id, loadFromSupabase]);

  if (!isLoaded) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Back
        </Button>
        <div className="mt-4 py-8">
          <Spinner label="Loading meeting" />
        </div>
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Back
        </Button>
        <p className="mt-4 text-muted-foreground text-sm">Meeting not found.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <MeetingHero meetingId={meetingId} onBack={onBack} onEdit={() => setShowEdit(true)} />
      <EditMeetingModal meetingId={meetingId} open={showEdit} onClose={() => setShowEdit(false)} />
      <TabBar active={activeTab} onChange={setActiveTab} isPast={meeting.isPast} />

      {activeTab === 'prep' ? (
        <PrepTab meetingId={meetingId} onViewTasks={onViewTasks} />
      ) : (
        <DebriefView meetingId={meetingId} onBack={onBack} hideHeader />
      )}
    </div>
  );
}
