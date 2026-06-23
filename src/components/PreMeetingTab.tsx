import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clock, FileText, Loader2, Upload } from 'lucide-react';
import { useAuth } from '@clerk/clerk-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Textarea } from './ui/textarea';
import { MeetingBriefPanel } from './MeetingBriefPanel';
import { supabase } from '@/lib/supabase';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { formatMeetingWhen } from '@/lib/meetingFormat';
import { sanitizeStorageFilename } from '@/lib/storageFilename';
import { toast } from 'sonner';
import type { Task } from '@/store/types';

interface DbActivity {
  id: string;
  type: 'question' | 'note' | 'file';
  user_name: string;
  user_avatar: string | null;
  content: string;
  file_url: string | null;
  file_name: string | null;
  created_at: string;
  assigned_to_user_id: string | null;
  workspace_id: string | null;
  meeting_activity_reactions: Array<{ emoji: string; user_id: string }>;
}

interface DbActionItem {
  id: string;
  title: string;
  description: string | null;
  created_at: string;
  assignee_name: string | null;
  assignee_avatar: string | null;
  assignee_user_id: string | null;
}

interface WorkspaceMember {
  id: string;
  user_id: string | null;
  name: string;
  avatar: string | null;
}

interface PrepFeedItem {
  id: string;
  kind: 'question' | 'note' | 'action' | 'file';
  createdAt: string;
  timestamp: string;
  content: string;
  actorName?: string;
  actorAvatar?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  assigneeAvatar?: string | null;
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

function activityKindLabel(kind: PrepFeedItem['kind']): string {
  switch (kind) {
    case 'question': return 'Q';
    case 'note': return 'N';
    case 'action': return 'A';
    case 'file': return 'F';
  }
}

function activityKindTitle(kind: PrepFeedItem['kind']): string {
  switch (kind) {
    case 'question': return 'Question';
    case 'note': return 'Note';
    case 'action': return 'Action';
    case 'file': return 'File';
  }
}

export function PreMeetingTab({ meetingId, onBack, onViewTasks, hideHeader = false }: PreMeetingTabProps) {
  const [activity, setActivity] = useState<DbActivity[]>([]);
  const [actionItems, setActionItems] = useState<DbActionItem[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [draft, setDraft] = useState('');
  const [prepType, setPrepType] = useState<'question' | 'note' | 'action'>('question');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string | null>(null);
  const [showAssigneePicker, setShowAssigneePicker] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const assigneeButtonRef = useRef<HTMLButtonElement>(null);
  const assigneeMenuRef = useRef<HTMLDivElement>(null);

  const { getMeeting } = useMeetingStore();
  const { addTask, updateTask } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const { getToken } = useAuth();

  const meeting = getMeeting(meetingId);
  const workspaceId = meeting?.workspaceId ?? currentWorkspace()?.id ?? '';
  const meetingTitle = meeting?.title ?? 'Meeting';

  const selectedAssignee = useMemo(
    () => members.find((member) => member.user_id === selectedAssigneeId) ?? null,
    [members, selectedAssigneeId]
  );

  const memberByUserId = useMemo(() => new Map(members
    .filter((member): member is WorkspaceMember & { user_id: string } => Boolean(member.user_id))
    .map((member) => [member.user_id, member])), [members]);

  const combinedFeed = useMemo(() => {
    const meetingItems: PrepFeedItem[] = activity.map((row) => ({
      id: row.id,
      kind: row.type,
      createdAt: row.created_at,
      timestamp: formatTimestamp(row.created_at),
      content: row.type === 'file' ? (row.file_name ?? row.content) : row.content,
      actorName: row.user_name,
      actorAvatar: row.user_avatar,
      fileUrl: row.file_url,
      fileName: row.file_name ?? undefined,
      assigneeUserId: row.assigned_to_user_id,
      assigneeName: row.assigned_to_user_id ? memberByUserId.get(row.assigned_to_user_id)?.name : undefined,
      assigneeAvatar: row.assigned_to_user_id ? memberByUserId.get(row.assigned_to_user_id)?.avatar : undefined,
    }));

    const taskItems: PrepFeedItem[] = actionItems.map((task) => ({
      id: task.id,
      kind: 'action',
      createdAt: task.created_at,
      timestamp: formatTimestamp(task.created_at),
      content: task.title,
      actorName: user.name,
      actorAvatar: user.avatar,
      assigneeUserId: task.assignee_user_id,
      assigneeName: task.assignee_user_id ? memberByUserId.get(task.assignee_user_id)?.name ?? task.assignee_name ?? undefined : task.assignee_name ?? undefined,
      assigneeAvatar: task.assignee_user_id ? memberByUserId.get(task.assignee_user_id)?.avatar ?? task.assignee_avatar ?? undefined : task.assignee_avatar ?? undefined,
    }));

    return [...meetingItems, ...taskItems].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [activity, actionItems, memberByUserId, user.avatar, user.name]);

  const fileItems = combinedFeed.filter((item) => item.kind === 'file');

  const loadActivity = async () => {
    const { data, error } = await supabase
      .from('meeting_activity')
      .select('id, type, user_name, user_avatar, content, file_url, file_name, created_at, assigned_to_user_id, workspace_id, meeting_activity_reactions(emoji, user_id)')
      .eq('meeting_id', meetingId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[PreMeetingTab] load activity:', error);
      return;
    }

    setActivity((data ?? []) as unknown as DbActivity[]);
  };

  const loadActionItems = async () => {
    const { data, error } = await supabase
      .from('tasks')
      .select('id, title, description, created_at, assignee_name, assignee_avatar, assignee_user_id')
      .eq('source_meeting_id', meetingId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[PreMeetingTab] load action items:', error);
      return;
    }

    setActionItems((data ?? []) as DbActionItem[]);
  };

  const loadMembers = async () => {
    if (!workspaceId) {
      setMembers([]);
      return;
    }

    const { data, error } = await supabase
      .from('workspace_members')
      .select('id, user_id, name, avatar')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active')
      .order('name');

    if (error) {
      console.error('[PreMeetingTab] load members:', error);
      setMembers([]);
      return;
    }

    setMembers((data ?? []) as WorkspaceMember[]);
  };

  useEffect(() => {
    void loadActivity();
    void loadActionItems();
    void loadMembers();

    const activityChannel = supabase
      .channel(`meeting-activity-${meetingId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'meeting_activity', filter: `meeting_id=eq.${meetingId}`,
      }, () => void loadActivity())
      .subscribe();

    const taskChannel = supabase
      .channel(`meeting-actions-${meetingId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'tasks', filter: `source_meeting_id=eq.${meetingId}`,
      }, () => void loadActionItems())
      .subscribe();

    return () => {
      void supabase.removeChannel(activityChannel);
      void supabase.removeChannel(taskChannel);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId, workspaceId]);

  useEffect(() => {
    void loadMembers();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
  }, [draft]);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (assigneeMenuRef.current && !assigneeMenuRef.current.contains(event.target as Node) &&
          assigneeButtonRef.current && !assigneeButtonRef.current.contains(event.target as Node)) {
        setShowAssigneePicker(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    setSelectedAssigneeId(null);
    setShowAssigneePicker(false);
  }, [workspaceId]);

  const submitPrepItem = async () => {
    const content = draft.trim();
    if (!content) return;
    if (!meeting) return;

    const workspaceIdToUse = workspaceId || currentWorkspace()?.id || '';
    if (!workspaceIdToUse) {
      toast.error('No workspace found for this meeting');
      return;
    }

    setIsSubmitting(true);
    try {
      if (prepType === 'action') {
        const taskId = crypto.randomUUID();
        const assignee = selectedAssigneeId ? memberByUserId.get(selectedAssigneeId) ?? null : null;
        await addTask(
          {
            title: content,
            description: undefined,
            assignedBy: { name: user.name, avatar: user.avatar },
            dueDate: '',
            priority: 'medium',
            status: 'not-started',
            workspaceId: workspaceIdToUse,
            sourceMeetingId: meetingId,
            assignee: assignee ? { name: assignee.name, avatar: assignee.avatar ?? '' } : undefined,
            assigneeUserId: assignee?.user_id ?? undefined,
          } as Omit<Task, 'id'>,
          user.id,
          workspaceIdToUse,
          taskId
        );

        if (selectedAssigneeId) {
          const clerkToken = await getToken({ template: 'supabase' });
          if (!clerkToken) {
            throw new Error('Could not authenticate task assignment');
          }
          const assignee = memberByUserId.get(selectedAssigneeId);
          if (!assignee?.user_id) {
            throw new Error('Selected assignee is missing a user id');
          }

          const res = await fetch('/api/tasks/assign', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${clerkToken}`,
            },
            body: JSON.stringify({
              taskId,
              mode: 'shared',
              assignees: [{ userId: assignee.user_id, name: assignee.name, avatar: assignee.avatar ?? undefined }],
              workspaceId: workspaceIdToUse,
              creatorUserId: user.id,
              creatorName: user.name,
              creatorAvatar: user.avatar,
            }),
          });

          if (!res.ok) {
            const err = await res.json().catch(() => ({ error: 'Assignment failed' }));
            throw new Error((err as { error?: string }).error ?? 'Assignment failed');
          }
        }
      } else {
        const assignee = selectedAssigneeId ? memberByUserId.get(selectedAssigneeId) ?? null : null;
        const payload = {
          meeting_id: meetingId,
          user_id: user.id,
          user_name: user.name,
          user_avatar: user.avatar,
          type: prepType,
          content,
          assigned_to_user_id: assignee?.user_id ?? null,
          workspace_id: workspaceIdToUse,
        };

        const { data, error } = await supabase.from('meeting_activity').insert(payload).select('id').single();
        if (error) throw error;

        if (assignee?.user_id && data?.id) {
          await supabase.from('notifications').insert({
            user_id: assignee.user_id,
            actor_name: user.name,
            actor_avatar: user.avatar,
            type: 'meeting_assignment',
            meeting_id: meetingId,
            meeting_title: meetingTitle,
            content: content.length > 80 ? `${content.slice(0, 77)}...` : content,
            is_read: false,
            metadata: {
              meetingId,
              meetingTitle,
              activityId: data.id,
              type: prepType,
              excerpt: content.length > 80 ? `${content.slice(0, 77)}...` : content,
            },
          });
        }
      }

      setDraft('');
      setSelectedAssigneeId(null);
      setShowAssigneePicker(false);
      setPrepType('question');
      await loadActivity();
      await loadActionItems();
      toast.success(prepType === 'action' ? 'Action item added' : `${activityKindTitle(prepType)} added`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong';
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);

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

    if (!signedData) {
      setIsUploading(false);
      return;
    }

    const { error } = await supabase.from('meeting_activity').insert({
      meeting_id: meetingId,
      user_id: user.id,
      user_name: user.name,
      user_avatar: user.avatar,
      type: 'file',
      content: file.name,
      file_url: signedData.signedUrl,
      file_name: file.name,
      workspace_id: workspaceId || currentWorkspace()?.id || null,
    });

    if (error) {
      toast.error('File upload logged, but the feed insert failed');
    }

    setIsUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success('File uploaded');
    await loadActivity();
  };

  const typeButtonClass = (kind: typeof prepType) =>
    `h-8 w-8 rounded-full text-xs font-semibold transition-colors ${prepType === kind ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`;

  return (
    <div className="min-h-screen bg-muted/30">
      <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />

      {!hideHeader && (
        <div className="bg-card shadow-sm sticky top-0 z-10 border-b border-border/50">
          <div className="px-4 py-4 space-y-3">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={onBack} aria-label="Back" className="rounded-full w-10 h-10 p-0">
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              </Button>
              <div className="flex-1 min-w-0">
                <h1 className="font-bold text-foreground truncate">{meetingTitle}</h1>
                <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {meeting ? formatMeetingWhen(meeting.date, meeting.time) : ''}
                  </div>
                  <button
                    onClick={onViewTasks}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-muted hover:bg-muted/70 text-muted-foreground/80 transition-colors"
                  >
                    {actionItems.length} task{actionItems.length !== 1 ? 's' : ''} from this meeting
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="px-4 py-4 space-y-5">
        {meeting && (
          <MeetingBriefPanel
            meetingId={meetingId}
            meeting={meeting}
            workspaceId={workspaceId || currentWorkspace()?.id || 'default'}
            userId={user.id}
          />
        )}

        <Card className="p-4 space-y-4">
          <div className="flex items-start gap-2">
            <div className="flex items-center gap-1 shrink-0 pt-1">
              <button className={typeButtonClass('question')} onClick={() => setPrepType('question')} title="Question">Q</button>
              <button className={typeButtonClass('note')} onClick={() => setPrepType('note')} title="Note">N</button>
              <button className={typeButtonClass('action')} onClick={() => setPrepType('action')} title="Action">A</button>
            </div>

            <div className="flex-1 min-w-0">
              <Textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void submitPrepItem();
                  }
                }}
                placeholder={
                  prepType === 'question'
                    ? 'Add a question...'
                    : prepType === 'note'
                      ? 'Add a note...'
                      : 'Add an action item...'
                }
                className="min-h-[80px] resize-none"
              />
            </div>

            <div className="relative shrink-0">
              <button
                ref={assigneeButtonRef}
                type="button"
                onClick={() => setShowAssigneePicker((open) => !open)}
                className="w-10 h-10 rounded-full border border-border bg-background flex items-center justify-center overflow-hidden hover:border-primary/50 transition-colors"
                title="Assign to"
              >
                {selectedAssignee ? (
                  <Avatar className="w-10 h-10">
                    <AvatarImage src={selectedAssignee.avatar ?? undefined} alt={selectedAssignee.name} />
                    <AvatarFallback className="text-xs">{selectedAssignee.name?.[0] ?? '?'}</AvatarFallback>
                  </Avatar>
                ) : (
                  <span className="text-xs text-muted-foreground">•</span>
                )}
              </button>
              {showAssigneePicker && (
                <div
                  ref={assigneeMenuRef}
                  className="absolute right-0 top-12 z-20 w-64 rounded-xl border border-border bg-card shadow-xl p-2"
                >
                  <button
                    type="button"
                    onClick={() => { setSelectedAssigneeId(null); setShowAssigneePicker(false); }}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left hover:bg-muted/50 ${!selectedAssigneeId ? 'bg-muted/40' : ''}`}
                  >
                    <div className="w-7 h-7 rounded-full border border-dashed border-border flex items-center justify-center text-xs text-muted-foreground">—</div>
                    <div>
                      <p className="text-sm font-medium text-foreground">Unassigned</p>
                      <p className="text-xs text-muted-foreground">Leave it open</p>
                    </div>
                  </button>
                  <div className="mt-2 max-h-56 overflow-y-auto space-y-1">
                    {members.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-muted-foreground">No members yet — invite teammates in Members.</p>
                    ) : members.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => { setSelectedAssigneeId(member.user_id); setShowAssigneePicker(false); }}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left hover:bg-muted/50 ${selectedAssigneeId === member.user_id ? 'bg-muted/40' : ''}`}
                      >
                        <Avatar className="w-7 h-7">
                          <AvatarImage src={member.avatar ?? undefined} alt={member.name} />
                          <AvatarFallback className="text-xs">{member.name?.[0] ?? '?'}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{member.name}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <Button onClick={() => void submitPrepItem()} disabled={!draft.trim() || isSubmitting} className="shrink-0">
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Add'}
            </Button>
          </div>

          <div className="space-y-2">
            {combinedFeed.length === 0 ? (
              <p className="text-sm text-muted-foreground/70">Nothing prepped yet. Drop a question, note, or action item above.</p>
            ) : (
              combinedFeed.map((item) => (
                <div key={item.id} className="flex items-start gap-3 rounded-lg border border-border/50 bg-background/60 px-3 py-2">
                  <span className="mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-bold text-muted-foreground">{activityKindLabel(item.kind)}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-foreground truncate">
                        {item.kind === 'action' ? 'Action item' : item.actorName ?? 'Prep item'}
                      </span>
                      {item.assigneeUserId && (
                        <Avatar className="w-5 h-5">
                          <AvatarImage src={item.assigneeAvatar ?? undefined} alt={item.assigneeName ?? 'Assignee'} />
                          <AvatarFallback className="text-[10px]">{item.assigneeName?.[0] ?? '?'}</AvatarFallback>
                        </Avatar>
                      )}
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground/60">{activityKindLabel(item.kind)}</span>
                    </div>
                    <p className="text-sm text-foreground/80 mt-0.5 break-words">{item.content}</p>
                    <p className="text-[10px] text-muted-foreground/50 mt-1">{item.timestamp}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-3 opacity-90">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <FileText className="w-4 h-4" />
              Files
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-3"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
              Upload
            </Button>
          </div>

          {fileItems.length === 0 ? (
            <p className="text-xs text-muted-foreground/60">No files yet.</p>
          ) : (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {fileItems.map((file) => (
                <a
                  key={file.id}
                  href={file.fileUrl ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex shrink-0 max-w-56 flex-col gap-1 rounded-lg border border-border/50 bg-card px-3 py-2 hover:bg-muted/40 transition-colors"
                >
                  <span className="text-xs font-medium text-foreground truncate">{file.fileName ?? file.content}</span>
                  <span className="text-[10px] text-muted-foreground/50">{file.timestamp}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
