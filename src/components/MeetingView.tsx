/**
 * MeetingView — unified meeting page
 *
 * - Full-bleed hero (edge-to-edge, no max-width cap)
 * - Full-width tab bar matching the rest of the app
 * - Prep tab: same card-section style as Debrief (Questions, Notes, Files, Action Items)
 * - Debrief tab: existing DebriefView with hideHeader
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft, Clock, Users, Calendar, ExternalLink,
  CheckSquare, Plus, X, MessageSquare, FileText, Upload,
  Loader2, Smile, Sparkles, FolderOpen, ChevronDown,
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
import { ai } from '@/lib/api';
import { DebriefView } from './DebriefView';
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

// ─── Full-bleed hero ──────────────────────────────────────────────────────────

function MeetingHero({ meetingId, onBack }: { meetingId: string; onBack: () => void }) {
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
            className="rounded-full w-9 h-9 p-0 flex-shrink-0 mt-0.5 hover:bg-muted"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-foreground leading-tight">{meeting.title}</h1>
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
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm bg-blue-500 hover:bg-blue-600 text-white transition-colors shadow-sm flex-shrink-0"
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
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-500'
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
                  <AvatarFallback className="text-[10px] font-semibold">{a.name[0]}</AvatarFallback>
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
            className="mt-4 sm:hidden flex items-center justify-center gap-2 w-full px-5 py-2.5 rounded-xl font-semibold text-sm bg-blue-500 hover:bg-blue-600 text-white transition-colors"
          >
            <span className="text-base leading-none">📹</span>
            Join Meeting
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </a>
        )}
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

// ─── Inline quick-add row ─────────────────────────────────────────────────────

function InlineAdd({
  placeholder,
  onSubmit,
  multiline = false,
}: {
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

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors py-1"
      >
        <Plus className="w-3.5 h-3.5" />
        Add
      </button>
    );
  }

  return (
    <div className="space-y-2 pt-1">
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
          onKeyDown={(e) => { if (e.key === 'Enter') void handleSubmit(); if (e.key === 'Escape') { setOpen(false); setText(''); } }}
          className="text-sm"
        />
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void handleSubmit()} disabled={!text.trim() || saving}>
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Add'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setText(''); }}>Cancel</Button>
      </div>
    </div>
  );
}

// ─── Prep tab (card-section style matching Debrief) ───────────────────────────

function PrepTab({ meetingId, onViewTasks }: { meetingId: string; onViewTasks: () => void }) {
  const { getMeeting, assignProject } = useMeetingStore();
  const { addTask, getTasksByMeeting } = useTaskStore();
  const { user } = useUserStore();
  const { workspaces, currentWorkspace } = useWorkspaceStore();
  const meeting = getMeeting(meetingId);

  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isGeneratingAgenda, setIsGeneratingAgenda] = useState(false);
  const [agenda, setAgenda] = useState('');
  const [showAgenda, setShowAgenda] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summary, setSummary] = useState('');
  const [showSummary, setShowSummary] = useState(false);

  // Project picker
  const [projects, setProjects] = useState<Array<{ id: string; name: string; color: string; workspace_id: string; workspace_name?: string }>>([]);
  const [showProjectPicker, setShowProjectPicker] = useState(false);
  const projectBtnRef = useRef<HTMLButtonElement>(null);
  const [pickerPos, setPickerPos] = useState<{ top: number; left: number } | null>(null);
  const assignedProject = projects.find((p) => p.id === meeting?.projectId);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Load activity ───────────────────────────────────────────────────────────
  const loadActivity = useCallback(async () => {
    const { data, error } = await supabase
      .from('meeting_activity')
      .select('*, meeting_activity_reactions(emoji, user_id)')
      .eq('meeting_id', meetingId)
      .order('created_at', { ascending: true });
    if (error) { console.error('[PrepTab]', error); return; }
    setActivity((data as DbActivity[]).map((row) => ({
      id: row.id,
      type: row.type,
      user: { name: row.user_name, avatar: row.user_avatar ?? '' },
      content: row.content,
      timestamp: formatTimestamp(row.created_at),
      file_url: row.file_url,
      file_name: row.file_name,
      reactions: buildReactions(row.meeting_activity_reactions, user.id),
    })));
  }, [meetingId, user.id]);

  useEffect(() => {
    void loadActivity();
    const channel = supabase
      .channel(`prep-activity-${meetingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_activity', filter: `meeting_id=eq.${meetingId}` }, () => void loadActivity())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [meetingId, loadActivity]);

  // ── Load projects ───────────────────────────────────────────────────────────
  useEffect(() => {
    const wsNameMap = new Map(workspaces.map((w) => [w.id, w.name]));
    supabase.from('projects').select('id, name, color, workspace_id').order('name').then(({ data }) => {
      setProjects((data ?? []).map((r) => ({
        id: r.id as string, name: r.name as string, color: r.color as string,
        workspace_id: r.workspace_id as string,
        workspace_name: wsNameMap.get(r.workspace_id as string) ?? 'Workspace',
      })));
    });
  }, [workspaces]);

  // ── Add helpers ─────────────────────────────────────────────────────────────
  const insertActivity = async (type: 'question' | 'note', content: string) => {
    const { error } = await supabase.from('meeting_activity').insert({
      meeting_id: meetingId, user_id: user.id,
      user_name: user.name, user_avatar: user.avatar,
      type, content,
    });
    if (error) toast.error('Failed to add');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    const path = `${user.id}/${meetingId}/${file.name}`;
    const { error: upErr } = await supabase.storage.from('meeting-files').upload(path, file, { upsert: true });
    if (upErr) { toast.error('Upload failed'); setIsUploading(false); return; }
    const { data: signed } = await supabase.storage.from('meeting-files').createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signed) {
      await supabase.from('meeting_activity').insert({
        meeting_id: meetingId, user_id: user.id,
        user_name: user.name, user_avatar: user.avatar,
        type: 'file', content: file.name, file_url: signed.signedUrl, file_name: file.name,
      });
    }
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
    const wsId = currentWorkspace()?.id ?? 'default';
    await addTask(
      { title, assignedBy: { name: user.name, avatar: user.avatar }, dueDate: '', priority: 'medium', status: 'not-started', meetingId, workspaceId: wsId },
      user.id, wsId
    );
    toast.success('Action item added');
  };

  const handleGenerateAgenda = async () => {
    if (!meeting) return;
    setIsGeneratingAgenda(true); setShowAgenda(true); setAgenda('');
    try {
      const { agenda: result } = await ai.agenda(meeting.title, meeting.attendees.map((a) => a.name), getTasksByMeeting(meetingId).map((t) => t.title), activity.filter((a) => a.type === 'note').map((a) => a.content), undefined);
      setAgenda(result);
    } catch { setAgenda('Failed to generate. Make sure the server is running.'); }
    finally { setIsGeneratingAgenda(false); }
  };

  const handleSummarize = async () => {
    if (activity.length === 0) { toast.error('No activity to summarize yet'); return; }
    setIsSummarizing(true); setShowSummary(true); setSummary('');
    try {
      const { summary: result } = await ai.summarize(meeting?.title ?? 'Meeting', activity.map((a) => `[${a.type}] ${a.user.name}: ${a.content}`));
      setSummary(result);
    } catch { setSummary('Failed to generate. Make sure the server is running.'); }
    finally { setIsSummarizing(false); }
  };

  // Split activity by type
  const questions = activity.filter((a) => a.type === 'question');
  const notes = activity.filter((a) => a.type === 'note');
  const files = activity.filter((a) => a.type === 'file');
  const linkedTasks = getTasksByMeeting(meetingId);

  const QUICK_REACTIONS = ['👍', '❤️', '🔥', '✅'];

  return (
    <div className="p-4 md:p-6 space-y-4">
      <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />

      {/* AI panels */}
      {showAgenda && (
        <Card className="p-5 border-indigo-500/20 bg-indigo-500/5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span className="font-semibold text-sm">AI-Generated Agenda</span>
            </div>
            <button onClick={() => setShowAgenda(false)} className="text-xs text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
          {isGeneratingAgenda
            ? <div className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="w-4 h-4 animate-spin" />Generating…</div>
            : <pre className="text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed font-sans">{agenda}</pre>
          }
        </Card>
      )}
      {showSummary && (
        <Card className="p-5 border-purple-500/20 bg-purple-500/5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              <span className="font-semibold text-sm">AI Summary</span>
            </div>
            <button onClick={() => setShowSummary(false)} className="text-xs text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
          {isSummarizing
            ? <div className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="w-4 h-4 animate-spin" />Generating…</div>
            : <p className="text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed">{summary}</p>
          }
        </Card>
      )}

      {/* Questions */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground">Questions</h2>
          </div>
        </div>
        {questions.length === 0 && (
          <p className="text-sm text-muted-foreground/60 italic mb-3">No questions yet.</p>
        )}
        <div className="space-y-3 mb-3">
          {questions.map((item) => (
            <ActivityRow key={item.id} item={item} onReact={handleReaction} quickReactions={QUICK_REACTIONS} />
          ))}
        </div>
        <InlineAdd placeholder="What do you want to cover in this meeting?" onSubmit={(t) => insertActivity('question', t)} multiline />
      </Card>

      {/* Notes */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground">Notes</h2>
          </div>
        </div>
        {notes.length === 0 && (
          <p className="text-sm text-muted-foreground/60 italic mb-3">No notes yet.</p>
        )}
        <div className="space-y-3 mb-3">
          {notes.map((item) => (
            <ActivityRow key={item.id} item={item} onReact={handleReaction} quickReactions={QUICK_REACTIONS} />
          ))}
        </div>
        <InlineAdd placeholder="Add a note or reminder for this meeting…" onSubmit={(t) => insertActivity('note', t)} multiline />
      </Card>

      {/* Files */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground">Files</h2>
          </div>
        </div>
        {files.length === 0 && (
          <p className="text-sm text-muted-foreground/60 italic mb-3">No files attached.</p>
        )}
        <div className="space-y-2 mb-3">
          {files.map((item) => (
            <div key={item.id} className="flex items-center gap-2 text-sm">
              <FileText className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
              {item.file_url
                ? <a href={item.file_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline truncate">{item.file_name ?? item.content}</a>
                : <span className="text-foreground/80 truncate">{item.content}</span>
              }
              <span className="text-xs text-muted-foreground/50 ml-auto flex-shrink-0">{item.timestamp}</span>
            </div>
          ))}
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors py-1"
        >
          {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          {isUploading ? 'Uploading…' : 'Upload file'}
        </button>
      </Card>

      {/* Action Items */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground">Action Items</h2>
          </div>
          {linkedTasks.length > 0 && (
            <button onClick={onViewTasks} className="text-xs text-muted-foreground hover:text-primary transition-colors">
              View all →
            </button>
          )}
        </div>
        {linkedTasks.length === 0 && (
          <p className="text-sm text-muted-foreground/60 italic mb-3">No action items yet.</p>
        )}
        <div className="space-y-2 mb-3">
          {linkedTasks.slice(0, 5).map((t) => (
            <div key={t.id} className="flex items-center gap-2 text-sm">
              <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                t.priority === 'high' ? 'bg-red-500' : t.priority === 'medium' ? 'bg-yellow-500' : 'bg-green-500'
              }`} />
              <span className={`flex-1 ${t.status === 'completed' ? 'line-through text-muted-foreground/50' : 'text-foreground/80'}`}>{t.title}</span>
            </div>
          ))}
          {linkedTasks.length > 5 && (
            <button onClick={onViewTasks} className="text-xs text-muted-foreground/60 hover:text-primary">+{linkedTasks.length - 5} more</button>
          )}
        </div>
        <InlineAdd placeholder="What needs to happen…" onSubmit={handleAddActionItem} />
      </Card>

      {/* AI tools */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-foreground">AI Tools</h2>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={handleGenerateAgenda} disabled={isGeneratingAgenda} className="text-indigo-400 border-indigo-400/30 hover:bg-indigo-400/10">
            {isGeneratingAgenda ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-2" />}
            Generate Agenda
          </Button>
          <Button variant="outline" size="sm" onClick={handleSummarize} disabled={isSummarizing || activity.length === 0} className="text-purple-400 border-purple-400/30 hover:bg-purple-400/10">
            {isSummarizing ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-2" />}
            AI Summary
          </Button>
          {/* Project assignment */}
          <div className="relative">
            <button
              ref={projectBtnRef}
              onClick={() => {
                if (showProjectPicker) { setShowProjectPicker(false); return; }
                const rect = projectBtnRef.current?.getBoundingClientRect();
                if (rect) setPickerPos({ top: rect.bottom + 6, left: rect.left });
                setShowProjectPicker(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm transition-colors ${
                assignedProject
                  ? 'border-border bg-muted text-foreground/80'
                  : 'border-dashed border-border/70 text-muted-foreground/60 hover:border-border hover:text-muted-foreground'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {assignedProject ? assignedProject.name : 'Assign project'}
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>
        </div>
      </Card>

      {/* Project picker portal */}
      {showProjectPicker && pickerPos && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setShowProjectPicker(false)} />
          <div className="fixed bg-card border border-border rounded-lg shadow-lg z-[61] min-w-48 py-1 max-h-72 overflow-y-auto" style={{ top: pickerPos.top, left: pickerPos.left }}>
            {projects.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">No projects yet</p>}
            {projects.map((p) => (
              <button key={p.id} onClick={() => { void assignProject(meetingId, p.id, user.id); setShowProjectPicker(false); toast.success('Project assigned'); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted/30 text-left">
                <div className={`w-3 h-3 ${p.color} rounded-full flex-shrink-0`} />
                {p.name}
              </button>
            ))}
            {meeting?.projectId && (
              <button onClick={() => { void assignProject(meetingId, null, user.id); setShowProjectPicker(false); }} className="w-full px-3 py-2 text-xs text-muted-foreground/60 hover:bg-muted/30 text-left border-t border-border/50 mt-1">
                Remove assignment
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Activity row (reactions etc.) ───────────────────────────────────────────

function ActivityRow({ item, onReact, quickReactions }: { item: ActivityItem; onReact: (id: string, emoji: string) => void; quickReactions: string[] }) {
  return (
    <div className="flex gap-3">
      <Avatar className="w-8 h-8 flex-shrink-0">
        <AvatarImage src={item.user.avatar} alt={item.user.name} />
        <AvatarFallback className="text-xs">{item.user.name[0]}</AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-sm font-medium text-foreground">{item.user.name}</span>
          <span className="text-xs text-muted-foreground/60">{item.timestamp}</span>
        </div>
        {item.file_url
          ? <a href={item.file_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">{item.file_name ?? item.content}</a>
          : <p className="text-sm text-foreground/80 leading-relaxed">{item.content}</p>
        }
        {/* Reactions */}
        <div className="flex items-center gap-1 mt-1.5 flex-wrap">
          {item.reactions.map((r) => (
            <button
              key={r.emoji}
              onClick={() => onReact(item.id, r.emoji)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors ${
                r.userReacted ? 'bg-primary/10 border-primary/30 text-primary' : 'bg-muted/40 border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              {r.emoji} {r.count}
            </button>
          ))}
          {quickReactions.filter((e) => !item.reactions.find((r) => r.emoji === e)).map((e) => (
            <button
              key={e}
              onClick={() => onReact(item.id, e)}
              className="opacity-0 hover:opacity-100 focus:opacity-100 group-hover:opacity-60 px-1.5 py-0.5 rounded-full text-xs border border-transparent hover:border-border hover:bg-muted transition-all"
            >
              {e}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Main MeetingView ─────────────────────────────────────────────────────────

export function MeetingView({ meetingId, onBack, onViewTasks }: MeetingViewProps) {
  const { getMeeting } = useMeetingStore();
  const meeting = getMeeting(meetingId);

  const defaultTab: Tab = meeting?.isPast ? 'debrief' : 'prep';
  const [activeTab, setActiveTab] = useState<Tab>(defaultTab);

  useEffect(() => {
    setActiveTab(meeting?.isPast ? 'debrief' : 'prep');
  }, [meeting?.isPast]);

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
      <MeetingHero meetingId={meetingId} onBack={onBack} />
      <TabBar active={activeTab} onChange={setActiveTab} isPast={meeting.isPast} />

      {activeTab === 'prep' ? (
        <PrepTab meetingId={meetingId} onViewTasks={onViewTasks} />
      ) : (
        <DebriefView meetingId={meetingId} onBack={onBack} hideHeader />
      )}
    </div>
  );
}
