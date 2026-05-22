import { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft, FileText, MessageSquare, Upload, Users,
  Clock, Smile, Loader2, Sparkles, FolderOpen, ChevronDown, StickyNote, Plus, X,
} from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Textarea } from './ui/textarea';
import { MeetingBriefPanel } from './MeetingBriefPanel';
import { supabase } from '@/lib/supabase';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { ai } from '@/lib/api';
import { formatMeetingWhen } from '@/lib/meetingFormat';
import { sanitizeStorageFilename } from '@/lib/storageFilename';
import { toast } from 'sonner';

interface Reaction {
  emoji: string;
  count: number;
  userReacted: boolean;
}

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
  id: string;
  type: 'question' | 'note' | 'file';
  user_name: string;
  user_avatar: string | null;
  content: string;
  file_url: string | null;
  file_name: string | null;
  created_at: string;
  meeting_activity_reactions: Array<{ emoji: string; user_id: string }>;
}

interface DbProject {
  id: string;
  name: string;
  color: string;
  workspace_id: string;
  workspace_name?: string;
}

interface ProjectGroup {
  workspaceId: string;
  workspaceName: string;
  projects: DbProject[];
}

interface PreMeetingTabProps {
  meetingId: string;
  onBack: () => void;
  onViewTasks: () => void;
  hideHeader?: boolean;
}

function formatTimestamp(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours !== 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days !== 1 ? 's' : ''} ago`;
}

function buildReactions(rows: Array<{ emoji: string; user_id: string }>, currentUserId: string): Reaction[] {
  const counts: Record<string, { count: number; userReacted: boolean }> = {};
  for (const r of rows) {
    if (!counts[r.emoji]) counts[r.emoji] = { count: 0, userReacted: false };
    counts[r.emoji].count += 1;
    if (r.user_id === currentUserId) counts[r.emoji].userReacted = true;
  }
  return Object.entries(counts).map(([emoji, data]) => ({ emoji, count: data.count, userReacted: data.userReacted }));
}

function dbRowToActivityItem(row: DbActivity, currentUserId: string): ActivityItem {
  return {
    id: row.id,
    type: row.type,
    user: { name: row.user_name, avatar: row.user_avatar ?? '' },
    content: row.content,
    timestamp: formatTimestamp(row.created_at),
    file_url: row.file_url,
    file_name: row.file_name,
    reactions: buildReactions(row.meeting_activity_reactions, currentUserId),
  };
}

export function PreMeetingTab({ meetingId, onBack, onViewTasks, hideHeader = false }: PreMeetingTabProps) {
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [showAddNote, setShowAddNote] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [newNote, setNewNote] = useState('');
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summary, setSummary] = useState('');
  const [isGeneratingAgenda, setIsGeneratingAgenda] = useState(false);
  const [agenda, setAgenda] = useState('');
  const [showAgenda, setShowAgenda] = useState(false);
  const [projects, setProjects] = useState<DbProject[]>([]);
  const [projectGroups, setProjectGroups] = useState<ProjectGroup[]>([]);
  const [showProjectPicker, setShowProjectPicker] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectBtnRef = useRef<HTMLButtonElement>(null);
  const [pickerPos, setPickerPos] = useState<{ top: number; left: number } | null>(null);

  const { getMeeting, assignProject } = useMeetingStore();
  const { getTasksByMeeting } = useTaskStore();
  const { user } = useUserStore();
  const { workspaces, currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();

  const meeting = getMeeting(meetingId);
  const assignedProject = projects.find((p) => p.id === meeting?.projectId);

  // ─── Load projects for picker ───────────────────────────────────────────────

  useEffect(() => {
    async function loadProjects() {
      // Load all projects — RLS scopes to user, workspace filter handled by policy
      const { data, error } = await supabase
        .from('projects')
        .select('id, name, color, workspace_id')
        .order('name');

      if (error) { console.error('[PreMeetingTab] loadProjects:', error); return; }

      // Build a lookup of workspace id → name from the local store
      const wsNameMap = new Map(workspaces.map((w) => [w.id, w.name]));

      const flat: DbProject[] = (data ?? []).map((r) => ({
        id: r.id as string,
        name: r.name as string,
        color: r.color as string,
        workspace_id: r.workspace_id as string,
        workspace_name: wsNameMap.get(r.workspace_id as string) ?? 'Workspace',
      }));
      setProjects(flat);

      // Group by workspace
      const groupMap = new Map<string, ProjectGroup>();
      for (const p of flat) {
        const key = p.workspace_id;
        if (!groupMap.has(key)) {
          groupMap.set(key, { workspaceId: key, workspaceName: p.workspace_name ?? 'Workspace', projects: [] });
        }
        groupMap.get(key)!.projects.push(p);
      }
      setProjectGroups(Array.from(groupMap.values()));
    }
    void loadProjects();
  }, []);

  // ─── Load activity ──────────────────────────────────────────────────────────

  const loadActivity = async () => {
    const { data, error } = await supabase
      .from('meeting_activity')
      .select('*, meeting_activity_reactions(emoji, user_id)')
      .eq('meeting_id', meetingId)
      .order('created_at', { ascending: true });
    if (error) { console.error('[PreMeetingTab] load activity:', error); return; }
    setActivity((data as DbActivity[]).map((row) => dbRowToActivityItem(row, user.id)));
  };

  // ─── Real-time subscription ─────────────────────────────────────────────────

  useEffect(() => {
    if (!meetingId) return;
    void loadActivity();

    const channel = supabase
      .channel(`meeting-activity-${meetingId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'meeting_activity',
          filter: `meeting_id=eq.${meetingId}`,
        },
        () => { void loadActivity(); }
      )
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId]);

  // ─── Add question ───────────────────────────────────────────────────────────

  const handleAddQuestion = async () => {
    if (!newQuestion.trim()) return;
    const { error } = await supabase.from('meeting_activity').insert({
      meeting_id: meetingId, user_id: user.id,
      user_name: user.name, user_avatar: user.avatar,
      type: 'question', content: newQuestion.trim(),
    });
    if (error) { toast.error('Failed to add question'); return; }
    setNewQuestion('');
    setShowAddQuestion(false);
  };

  // ─── Add note ───────────────────────────────────────────────────────────────

  const handleAddNote = async () => {
    if (!newNote.trim()) return;
    const { error } = await supabase.from('meeting_activity').insert({
      meeting_id: meetingId, user_id: user.id,
      user_name: user.name, user_avatar: user.avatar,
      type: 'note', content: newNote.trim(),
    });
    if (error) { toast.error('Failed to add note'); return; }
    setNewNote('');
    setShowAddNote(false);
  };

  // ─── File upload ────────────────────────────────────────────────────────────

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);

    // Sanitize filename for Supabase Storage. See src/lib/storageFilename.ts.
    const safeName = sanitizeStorageFilename(file.name);
    const path = `${user.id}/${meetingId}/${Date.now()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from('meeting-files')
      .upload(path, file, { upsert: true, contentType: file.type || undefined });

    if (uploadError) {
      console.error('[PreMeetingTab] upload error:', uploadError, 'path:', path);
      toast.error(`Upload failed: ${uploadError.message}`);
      setIsUploading(false);
      return;
    }

    const { data: signedData } = await supabase.storage
      .from('meeting-files')
      .createSignedUrl(path, 60 * 60 * 24 * 7);

    if (!signedData) { setIsUploading(false); return; }

    await supabase.from('meeting_activity').insert({
      meeting_id: meetingId, user_id: user.id,
      user_name: user.name, user_avatar: user.avatar,
      type: 'file', content: file.name,
      file_url: signedData.signedUrl,
      // Show the user's original filename in the UI even though the stored
      // path uses the sanitized one.
      file_name: file.name,
    });

    setIsUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success('File uploaded');
  };

  // ─── Reactions ──────────────────────────────────────────────────────────────

  const handleReaction = async (activityId: string, emoji: string) => {
    const item = activity.find((a) => a.id === activityId);
    const existing = item?.reactions.find((r) => r.emoji === emoji);
    if (existing?.userReacted) {
      await supabase.from('meeting_activity_reactions').delete()
        .eq('activity_id', activityId).eq('user_id', user.id).eq('emoji', emoji);
    } else {
      await supabase.from('meeting_activity_reactions')
        .upsert({ activity_id: activityId, user_id: user.id, emoji });
    }
    await loadActivity();
  };

  // ─── AI Agenda ──────────────────────────────────────────────────────────────

  const handleGenerateAgenda = async () => {
    if (!meeting) return;
    setIsGeneratingAgenda(true);
    setShowAgenda(true);
    setAgenda('');
    try {
      const attendeeNames = meeting.attendees.map((a) => a.name);
      const taskTitles = getTasksByMeeting(meetingId).map((t) => t.title);
      const noteContents = activity.filter((a) => a.type === 'note').map((a) => a.content);
      const { agenda: result } = await ai.agenda(
        meeting.title,
        attendeeNames,
        taskTitles,
        noteContents,
        undefined
      );
      setAgenda(result);
    } catch {
      setAgenda('⚠️ AI unavailable — if this keeps happening, use error code: AI-AGENDA in your bug report. Try again in a moment.');
    } finally {
      setIsGeneratingAgenda(false);
    }
  };

  // ─── AI Summary ─────────────────────────────────────────────────────────────

  const handleSummarize = async () => {
    if (activity.length === 0) {
      toast.error('No activity to summarize yet');
      return;
    }
    setIsSummarizing(true);
    setShowSummary(true);
    setSummary('');
    try {
      const activityStrings = activity.map(
        (a) => `[${a.type}] ${a.user.name}: ${a.content}`
      );
      const { summary: result } = await ai.summarize(
        meeting?.title ?? 'Meeting',
        activityStrings
      );
      setSummary(result);
    } catch {
      setSummary('⚠️ AI unavailable — if this keeps happening, use error code: AI-SUMMARY in your bug report. Try again in a moment.');
    } finally {
      setIsSummarizing(false);
    }
  };

  // ─── Project assign ─────────────────────────────────────────────────────────

  const handleAssignProject = async (projectId: string) => {
    await assignProject(meetingId, projectId, user.id);
    setShowProjectPicker(false);
    toast.success('Project assigned');
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'question': return <MessageSquare className="w-4 h-4 text-blue-500" />;
      case 'file': return <FileText className="w-4 h-4 text-green-500" />;
      case 'note': return <Upload className="w-4 h-4 text-orange-500" />;
      default: return <MessageSquare className="w-4 h-4" />;
    }
  };

  return (
    <div className="min-h-screen bg-muted/30">
      <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />

      {/* Header — hidden when embedded inside MeetingView */}
      {!hideHeader && (
      <div className="bg-card shadow-sm sticky top-0 z-10">
        <div className="px-4 py-4">
          <div className="flex items-center gap-3 mb-3">
            <Button variant="ghost" size="sm" onClick={onBack} className="rounded-full w-10 h-10 p-0">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div className="flex-1 min-w-0">
              <h1 className="font-bold text-foreground truncate">{meeting?.title ?? 'Meeting'}</h1>
              <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
                <div className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {meeting ? formatMeetingWhen(meeting.date, meeting.time) : ''}
                </div>
                {/* Linked tasks chip */}
                {(() => {
                  const linkedTasks = getTasksByMeeting(meetingId);
                  if (linkedTasks.length === 0) return null;
                  return (
                    <button
                      onClick={onViewTasks}
                      className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-muted hover:bg-muted/70 text-muted-foreground/80 transition-colors"
                    >
                      {linkedTasks.length} task{linkedTasks.length !== 1 ? 's' : ''} from this meeting
                    </button>
                  );
                })()}
              {/* Project badge / picker */}
                <div className="relative">
                  <button
                    ref={projectBtnRef}
                    onClick={() => {
                      if (showProjectPicker) { setShowProjectPicker(false); return; }
                      const rect = projectBtnRef.current?.getBoundingClientRect();
                      if (rect) setPickerPos({ top: rect.bottom + 6, left: rect.left });
                      setShowProjectPicker(true);
                    }}
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                      assignedProject
                        ? 'border-transparent bg-muted hover:bg-muted/70 text-foreground/80'
                        : 'border-dashed border-border/70 text-muted-foreground/60 hover:border-border hover:text-muted-foreground'
                    }`}
                  >
                    {assignedProject ? (
                      <>
                        <div className={`w-2 h-2 ${assignedProject.color} rounded-full`} />
                        {assignedProject.name}
                      </>
                    ) : (
                      <>
                        <FolderOpen className="w-3 h-3" />
                        Assign project
                      </>
                    )}
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  {/* project picker rendered as fixed portal at bottom of component */}
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2 flex-wrap">
            <Dialog open={showAddQuestion} onOpenChange={setShowAddQuestion}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="rounded-full">
                  <MessageSquare className="w-4 h-4 mr-2" />Add Question
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Add Question</DialogTitle></DialogHeader>
                <div className="space-y-4">
                  <Textarea
                    placeholder="What would you like to discuss in the meeting?"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button onClick={handleAddQuestion} disabled={!newQuestion.trim()}>Add Question</Button>
                    <Button variant="outline" onClick={() => setShowAddQuestion(false)}>Cancel</Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            <Button
              variant="outline" size="sm" className="rounded-full"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading
                ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                : <Upload className="w-4 h-4 mr-2" />}
              Upload File
            </Button>

            <Dialog open={showAddNote} onOpenChange={setShowAddNote}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="rounded-full">
                  <FileText className="w-4 h-4 mr-2" />Add Note
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Add Note</DialogTitle></DialogHeader>
                <div className="space-y-4">
                  <Textarea
                    placeholder="Share a note or reminder for the meeting..."
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button onClick={handleAddNote} disabled={!newNote.trim()}>Add Note</Button>
                    <Button variant="outline" onClick={() => setShowAddNote(false)}>Cancel</Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            <Button
              variant="outline" size="sm"
              className="rounded-full text-indigo-400 border-indigo-400/30 hover:bg-indigo-400/10"
              onClick={handleGenerateAgenda}
              disabled={isGeneratingAgenda}
            >
              {isGeneratingAgenda
                ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                : <Sparkles className="w-4 h-4 mr-2" />}
              Generate Agenda
            </Button>
            <Button
              variant="outline" size="sm"
              className="rounded-full text-purple-400 border-purple-400/30 hover:bg-purple-400/10"
              onClick={handleSummarize}
              disabled={isSummarizing || activity.length === 0}
            >
              {isSummarizing
                ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                : <Sparkles className="w-4 h-4 mr-2" />}
              AI Summary
            </Button>
          </div>
        </div>
      </div>
      )}{/* end hideHeader */}

      {/* AI Agenda Panel */}
      {showAgenda && (
        <div className="mx-4 mt-4 p-4 bg-indigo-500/10 border border-indigo-500/20 rounded-xl">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span className="font-medium text-indigo-300 text-sm">AI-Generated Agenda</span>
            </div>
            <button onClick={() => setShowAgenda(false)} className="text-indigo-400 hover:text-indigo-300 text-xs">Dismiss</button>
          </div>
          {isGeneratingAgenda ? (
            <div className="flex items-center gap-2 text-indigo-400 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />Generating agenda…
            </div>
          ) : (
            <pre className="text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed font-sans">{agenda}</pre>
          )}
        </div>
      )}

      {/* AI Summary Panel */}
      {showSummary && (
        <div className="mx-4 mt-4 p-4 bg-purple-500/10 border border-purple-500/20 rounded-xl">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-500" />
              <span className="font-medium text-purple-300 text-sm">AI Summary</span>
            </div>
            <button
              onClick={() => setShowSummary(false)}
              className="text-purple-400 hover:text-purple-300 text-xs"
            >
              Dismiss
            </button>
          </div>
          {isSummarizing ? (
            <div className="flex items-center gap-2 text-purple-400 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Generating summary…
            </div>
          ) : (
            <p className="text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed">{summary}</p>
          )}
        </div>
      )}

      {meeting && (
        <MeetingBriefPanel
          meetingId={meetingId}
          meeting={meeting}
          workspaceId={activeWorkspace?.id ?? 'default'}
          userId={user.id}
        />
      )}

      {/* Activity Feed */}
      <div className="px-4 py-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium text-foreground">Pre-Meeting Activity</h2>
          <Button variant="outline" size="sm" onClick={onViewTasks} className="rounded-full">
            <Users className="w-4 h-4 mr-2" />Tasks
          </Button>
        </div>

        {activity.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">
            No activity yet — add a question, note, or file to get started.
          </p>
        )}

        {activity.map((item) => (
          <Card key={item.id} className="bg-card rounded-xl p-4 shadow-sm">
            <div className="flex gap-3">
              <Avatar className="w-10 h-10">
                <AvatarImage src={item.user.avatar} alt={item.user.name} />
                <AvatarFallback>{item.user.name?.[0] ?? '?'}</AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  {getActivityIcon(item.type)}
                  <span className="font-medium text-foreground">{item.user.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {item.type === 'question' ? 'added a question' :
                     item.type === 'file' ? 'uploaded a file' : 'added a note'}
                  </span>
                </div>

                {item.type === 'file' && item.file_url ? (
                  <a
                    href={item.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:underline mb-3 block"
                  >
                    {item.file_name ?? item.content}
                  </a>
                ) : (
                  <p className="text-foreground/80 mb-3">{item.content}</p>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{item.timestamp}</span>
                  <div className="flex items-center gap-2">
                    {item.reactions.map((reaction) => (
                      <Button
                        key={reaction.emoji}
                        variant="ghost"
                        size="sm"
                        className={`h-8 px-2 rounded-full ${reaction.userReacted ? 'bg-primary/10 text-primary' : 'hover:bg-muted'}`}
                        onClick={() => void handleReaction(item.id, reaction.emoji)}
                      >
                        <span className="mr-1">{reaction.emoji}</span>
                        <span className="text-sm">{reaction.count}</span>
                      </Button>
                    ))}
                    <Button variant="ghost" size="sm" className="h-8 px-2 rounded-full">
                      <Smile className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Project picker portal — rendered outside sticky header to avoid stacking context issues */}
      {showProjectPicker && pickerPos && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setShowProjectPicker(false)} />
          <div
            className="fixed bg-card border border-border rounded-lg shadow-lg z-[61] min-w-48 py-1 max-h-72 overflow-y-auto"
            style={{ top: pickerPos.top, left: pickerPos.left }}
          >
            {projectGroups.length === 0 && (
              <p className="px-3 py-2 text-xs text-muted-foreground">No projects yet</p>
            )}
            {projectGroups.map((group, gi) => (
              <div key={group.workspaceId}>
                {projectGroups.length > 1 && (
                  <p className={`px-3 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide ${gi > 0 ? 'border-t border-border/50 mt-1 pt-2' : ''}`}>
                    {group.workspaceName}
                  </p>
                )}
                {group.projects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => void handleAssignProject(p.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted/30 text-left"
                  >
                    <div className={`w-3 h-3 ${p.color} rounded-full flex-shrink-0`} />
                    {p.name}
                  </button>
                ))}
              </div>
            ))}
            {meeting?.projectId && (
              <button
                onClick={() => { void assignProject(meetingId, null, user.id); setShowProjectPicker(false); }}
                className="w-full px-3 py-2 text-xs text-muted-foreground/60 hover:bg-muted/30 text-left border-t border-border/50 mt-1"
              >
                Remove assignment
              </button>
            )}
          </div>
        </>
      )}

      {/* Meeting Notes panel */}
  <MeetingNotesPanel meetingId={meetingId} workspaceId={activeWorkspace?.id ?? 'default'} projectId={meeting?.projectId ?? null} userId={user.id} />
    </div>
  );
}

// ─── Meeting Notes Panel ─────────────────────────────────────────────────────

interface MeetingNote {
  id: string;
  title: string;
  content: string;
  type: 'note' | 'quick-copy';
}

interface ProjectNote {
  id: string;
  title: string;
  content: string;
  type: 'note' | 'quick-copy';
  updated_at: string;
}

function MeetingNotesPanel({ meetingId, workspaceId, projectId, userId }: { meetingId: string; workspaceId: string; projectId: string | null; userId: string }) {
  const [notes, setNotes] = useState<MeetingNote[]>([]);
  const [projectNotes, setProjectNotes] = useState<ProjectNote[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');

  const load = async () => {
    const { data } = await supabase
      .from('notes')
      .select('id, title, content, type')
      .eq('meeting_id', meetingId)
      .order('created_at', { ascending: true });
    setNotes((data ?? []) as MeetingNote[]);

    if (projectId) {
      const { data: projectNotesData } = await supabase
        .from('notes')
        .select('id, title, content, type, updated_at')
        .eq('workspace_id', workspaceId)
        .eq('project_id', projectId)
        .is('meeting_id', null)
        .order('updated_at', { ascending: false })
        .limit(10);
      setProjectNotes((projectNotesData ?? []) as ProjectNote[]);
    } else {
      setProjectNotes([]);
    }
  };

  useEffect(() => {
    if (meetingId) void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId, projectId]);

  const handleAdd = async () => {
    if (!newTitle.trim()) return;
    await supabase.from('notes').insert({
      user_id: userId,
      workspace_id: 'meeting',
      meeting_id: meetingId,
      type: 'note',
      title: newTitle.trim(),
      content: newContent,
    });
    setNewTitle('');
    setNewContent('');
    setShowAdd(false);
    await load();
  };

  const handleSaveEdit = async (id: string) => {
    await supabase.from('notes').update({ content: editContent, updated_at: new Date().toISOString() }).eq('id', id);
    setEditingId(null);
    await load();
  };

  const handleDelete = async (id: string) => {
    await supabase.from('notes').delete().eq('id', id);
    await load();
  };

  return (
    <div className="px-4 pb-8">
      <button
        className="w-full flex items-center gap-2 py-3 text-left"
        onClick={() => setExpanded((e) => !e)}
      >
        <StickyNote className="w-4 h-4 text-muted-foreground/60" />
        <span className="text-sm font-medium text-muted-foreground">Meeting Notes</span>
        {notes.length > 0 && (
          <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{notes.length}</span>
        )}
        <ChevronDown className={`w-4 h-4 text-muted-foreground/60 ml-auto transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="space-y-3">
          {notes.map((note) => (
            <div key={note.id} className="bg-card rounded-lg border border-border/50 p-3 group">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-foreground">{note.title}</span>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => { setEditingId(note.id); setEditContent(note.content); }}
                    className="p-1 text-muted-foreground/40 hover:text-muted-foreground rounded"
                  >
                    <FileText className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => void handleDelete(note.id)}
                    className="p-1 text-muted-foreground/40 hover:text-red-500 rounded"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              {editingId === note.id ? (
                <div className="space-y-2">
                  <textarea
                    className="w-full text-sm border border-border rounded p-2 resize-none focus:outline-none focus:ring-1 focus:ring-primary bg-background text-foreground"
                    rows={4}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <button onClick={() => void handleSaveEdit(note.id)} className="text-xs text-primary font-medium">Save</button>
                    <button onClick={() => setEditingId(null)} className="text-xs text-muted-foreground/60">Cancel</button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{note.content}</p>
              )}
            </div>
          ))}

          {projectNotes.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center gap-1.5 mb-2 text-xs text-muted-foreground">
                <FolderOpen className="w-3 h-3" />
                <span className="font-medium">Project notes ({projectNotes.length})</span>
              </div>
              <div className="space-y-1.5">
                {projectNotes.map((n) => (
                  <div key={n.id} className="p-2 bg-muted/40 rounded text-xs">
                    <div className="font-medium text-foreground truncate">{n.title}</div>
                    <div className="text-muted-foreground/70 line-clamp-2">{n.content}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showAdd ? (
            <div className="bg-card rounded-lg border border-border/50 p-3 space-y-2">
              <input
                className="w-full text-sm border border-border rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary bg-background text-foreground"
                placeholder="Note title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                autoFocus
              />
              <textarea
                className="w-full text-sm border border-border rounded p-2 resize-none focus:outline-none focus:ring-1 focus:ring-primary bg-background text-foreground"
                rows={3}
                placeholder="Write your note…"
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
              />
              <div className="flex gap-2">
                <button
                  onClick={() => void handleAdd()}
                  disabled={!newTitle.trim()}
                  className="text-xs bg-primary text-white px-3 py-1.5 rounded font-medium disabled:opacity-50"
                >
                  Add Note
                </button>
                <button onClick={() => setShowAdd(false)} className="text-xs text-muted-foreground/60">Cancel</button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowAdd(true)}
              className="flex items-center gap-1.5 text-sm text-muted-foreground/60 hover:text-primary transition-colors py-1"
            >
              <Plus className="w-3.5 h-3.5" />Add meeting note
            </button>
          )}
        </div>
      )}
    </div>
  );
}
