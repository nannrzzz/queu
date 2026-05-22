import { useState, useEffect, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import { HorizonPicker } from './HorizonPicker';
import { SmartTaskChips } from './SmartTaskChips';
import { parseSmartTaskInput, resolveTaskInput } from '@/lib/parseSmartTaskInput';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useKanbanColumnsStore, useKanbanColumns } from '@/store/useKanbanColumnsStore';
import { useWorkspaceReferenceData } from '@/hooks/useWorkspaceReferenceData';
import { toast } from 'sonner';
import { Users, Copy, X as XIcon } from 'lucide-react';
import type { Task } from '@/store/types';

interface TaskFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Pre-set the status column (e.g. from Kanban + button) — ignored when editTask is provided */
  defaultStatus?: Task['status'];
  /** When provided, dialog acts as edit instead of create. */
  editTask?: Task;
}

export function TaskFormDialog({ open, onClose, defaultStatus, editTask }: TaskFormDialogProps) {
  const { user } = useUserStore();
  const { addTask, updateTask } = useTaskStore();
  const { getUpcoming } = useMeetingStore();
  // Subscribe directly to the store so wsId is reactive and re-triggers effects
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const { currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();
  const { loadColumns } = useKanbanColumnsStore();

  useEffect(() => {
    if (wsId && wsId !== 'default') void loadColumns(wsId);
  }, [wsId]);

  // Reactive — re-renders when columns change
  const kanbanColumns = useKanbanColumns(wsId);
  // Fall back to static defaults if columns haven't loaded yet
  const columnOptions = kanbanColumns.length > 0
    ? kanbanColumns.map((c) => ({ value: c.status_key, label: c.name }))
    : [
        { value: 'backlog',     label: 'Backlog' },
        { value: 'not-started', label: 'To Do' },
        { value: 'in-progress', label: 'In Progress' },
        { value: 'completed',   label: 'Done' },
      ];

  const [title, setTitle] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<Task['priority']>('medium');
  const [status, setStatus] = useState<Task['status']>(defaultStatus ?? 'not-started');
  const [category, setCategory] = useState('');
  const [projectId, setProjectId] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]); // multi-select
  const [assignmentMode, setAssignmentMode] = useState<'shared' | 'delegated'>('shared');
  const [contextNote, setContextNote] = useState('');
  const [linkedMeetingId, setLinkedMeetingId] = useState('');
  const [saving, setSaving] = useState(false);

  const { categories, projects, members, groups, memberGroups } = useWorkspaceReferenceData(wsId);
  const [assignTarget, setAssignTarget] = useState<'members' | 'group'>('members');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');

  const parsed = useMemo(() => parseSmartTaskInput(title), [title]);
  const resolved = useMemo(() => resolveTaskInput(parsed, {
    members: members.map((m) => ({ id: m.id, name: m.name })),
    projects: projects.map((p) => ({ id: p.id, name: p.name })),
  }), [parsed, members, projects]);

  // Auto-apply parsed values when user hasn't manually set them yet
  useEffect(() => {
    if (resolved.dueDate && !dueDate) {
      setDueDate(resolved.dueDate);
    }
    if (resolved.projectId && !projectId) {
      setProjectId(resolved.projectId);
    }
    if (resolved.assigneeId && assigneeIds.length === 0) {
      setAssigneeIds([resolved.assigneeId]);
    }
  }, [resolved.dueDate, resolved.projectId, resolved.assigneeId]);

  // Reset status when defaultStatus changes (e.g. different kanban column)
  useEffect(() => {
    setStatus(defaultStatus ?? 'not-started');
  }, [defaultStatus]);

  useEffect(() => {
    if (!open) return;

    if (editTask) {
      setTitle(editTask.title);
      setDescription(editTask.description ?? '');
      setDueDate(editTask.dueDate ?? '');
      setPriority(editTask.priority);
      setStatus(editTask.status);
      setCategory(editTask.category ?? '');
      setProjectId(editTask.projectId ?? '');
      setAssigneeIds((editTask.taskAssignees?.map((a) => a.memberId).filter(Boolean) as string[]) ?? []);
      setAssignmentMode(editTask.assignmentMode ?? 'shared');
      setContextNote(editTask.contextNote ?? '');
      setLinkedMeetingId(editTask.meetingId ?? '');
      setAssignTarget('members');
      setSelectedGroupId('');
    } else {
      reset();
    }
  }, [open, editTask]);

  const toggleAssignee = (memberId: string) => {
    setAssigneeIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const reset = () => {
    setTitle(''); setDescription(''); setDueDate('');
    setPriority('medium'); setStatus(defaultStatus ?? 'not-started');
    setCategory(''); setProjectId(''); setAssigneeIds([]);
    setAssignmentMode('shared'); setContextNote(''); setLinkedMeetingId('');
    setAssignTarget('members'); setSelectedGroupId('');
  };

  const handleClose = () => {
    if (!editTask) reset();
    onClose();
  };

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    const selectedProject = projects.find((p) => p.id === projectId);

    // Resolve final assignee list — from group or individual selection
    let resolvedAssigneeIds = assigneeIds;
    if (assignTarget === 'group' && selectedGroupId) {
      const groupMemberIds = memberGroups
        .filter((mg) => mg.group_id === selectedGroupId)
        .map((mg) => mg.member_id);
      resolvedAssigneeIds = groupMemberIds;
    }
    if (resolvedAssigneeIds.length === 0 && !(assignTarget === 'group' && selectedGroupId) && resolved.assigneeId) {
      resolvedAssigneeIds = [resolved.assigneeId];
    }
    const hasAssignees = resolvedAssigneeIds.length > 0;
    const finalDueDate = dueDate || resolved.dueDate || '';
    const finalProjectId = projectId
      ? (projectId === '_none' ? undefined : projectId)
      : resolved.projectId ?? undefined;
    const resolvedAssignee = resolvedAssigneeIds.length === 1
      ? members.find((m) => m.id === resolvedAssigneeIds[0])
      : undefined;

    try {
      if (editTask) {
        // Multi-assignee re-assignment is out of T2 scope.
        await updateTask(editTask.id, {
          title: resolved.cleanTitle || title.trim(),
          description: description || undefined,
          dueDate: finalDueDate,
          priority,
          status,
          category: category && category !== '_none' ? category : undefined,
          project: projectId && projectId !== '_none'
            ? projects.find((p) => p.id === projectId)?.name
            : undefined,
          projectId: projectId && projectId !== '_none' ? projectId : undefined,
          meetingId: linkedMeetingId && linkedMeetingId !== '_none' ? linkedMeetingId : undefined,
          contextNote: contextNote.trim() || undefined,
        }, user.id);
        toast.success('Task updated');
        handleClose();
        return;
      }

      // 1. Create the base task
      const newTaskId = crypto.randomUUID();
      await addTask(
        {
          title: resolved.cleanTitle || title.trim(),
          description,
          assignedBy: { name: user.name ?? 'You', avatar: user.avatar ?? '' },
          dueDate: finalDueDate,
          priority,
          status,
          category: category && category !== '_none' ? category : undefined,
          project: projectId ? selectedProject?.name : resolved.projectName ?? undefined,
          projectId: finalProjectId,
          assignee: resolvedAssignee
            ? { name: resolvedAssignee.name, avatar: resolvedAssignee.avatar ?? '' }
            : undefined,
          assignmentMode: hasAssignees ? assignmentMode : null,
          contextNote: contextNote.trim() || undefined,
          meetingId: linkedMeetingId && linkedMeetingId !== '_none' ? linkedMeetingId : undefined,
          workspaceId: wsId,
        },
        user.id,
        wsId,
        newTaskId
      );

      // 2. If assignees selected, call server to fan out assignment
      if (hasAssignees) {
        const assigneePayload = resolvedAssigneeIds.map((mid) => {
          const m = members.find((x) => x.id === mid);
          return { userId: m?.user_id ?? '', memberId: mid, name: m?.name ?? '', avatar: m?.avatar ?? undefined };
        }).filter((a) => a.userId);

        const resp = await fetch('/api/tasks/assign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taskId: newTaskId,
            mode: assignmentMode,
            assignees: assigneePayload,
            workspaceId: wsId,
            creatorUserId: user.id,
            creatorName: user.name ?? 'Someone',
            creatorAvatar: user.avatar ?? undefined,
          }),
        });
        if (!resp.ok) throw new Error('Assignment failed');
      }

      const groupName = assignTarget === 'group' ? groups.find((g) => g.id === selectedGroupId)?.name : null;
      const successMsg = hasAssignees
        ? groupName
          ? `Task assigned to ${groupName} (${resolvedAssigneeIds.length} ${resolvedAssigneeIds.length === 1 ? 'person' : 'people'})`
          : `Task created & assigned to ${resolvedAssigneeIds.length} ${resolvedAssigneeIds.length === 1 ? 'person' : 'people'}`
        : 'Task created';
      toast.success(successMsg);
      handleClose();
    } catch {
      toast.error(editTask ? 'Failed to update task' : 'Failed to create task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editTask ? 'Edit Task' : 'New Task'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {/* Title */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">Title *</label>
            <Input
              placeholder="What needs to be done?"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                const v = e.target.value;
                const cursor = e.target.selectionStart ?? v.length;
                const before = v.slice(0, cursor);
                const m = before.match(/@([\w-]*)$/);
                setMentionQuery(m ? m[1].toLowerCase() : null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && void handleSave()}
              autoFocus
            />
            {mentionQuery !== null && (() => {
              const matches = members.filter((m) => {
                if (mentionQuery === '') return true;
                const n = m.name.toLowerCase();
                return n.includes(mentionQuery) || n.split(' ')[0].startsWith(mentionQuery);
              }).slice(0, 6);
              if (matches.length === 0) return null;
              return (
                <div className="mt-1 border border-border rounded-lg bg-popover shadow-md max-h-48 overflow-y-auto">
                  {matches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent flex items-center gap-2"
                      onClick={() => {
                        const firstName = m.name.split(' ')[0];
                        const replaced = title.replace(/@([\w-]*)$/, `@${firstName} `);
                        setTitle(replaced);
                        setMentionQuery(null);
                        if (!assigneeIds.includes(m.id)) setAssigneeIds([m.id]);
                      }}
                    >
                      {m.avatar && <img src={m.avatar} alt="" className="w-5 h-5 rounded-full" />}
                      <span>{m.name}</span>
                    </button>
                  ))}
                </div>
              );
            })()}
            <SmartTaskChips resolved={resolved} />
          </div>

          {/* Description */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">Description</label>
            <Textarea
              placeholder="Add details (optional)…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          {/* Due date */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">When</label>
            <HorizonPicker value={dueDate} onChange={setDueDate} />
          </div>

          {/* Priority + Status */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium mb-1.5 block">Priority</label>
              <Select value={priority} onValueChange={(v: Task['priority']) => setPriority(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-1.5 block">Column</label>
              <Select value={status} onValueChange={(v: Task['status']) => setStatus(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {columnOptions.map((col) => (
                    <SelectItem key={col.value} value={col.value}>{col.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Project */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">Project</label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger><SelectValue placeholder="Assign to project (optional)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">No project</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Category */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">Category</label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue placeholder="Select category (optional)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">No category</SelectItem>
                {categories.length === 0 && (
                  <SelectItem value="_empty" disabled>No categories yet — add in Settings</SelectItem>
                )}
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.name}>
                    <div className="flex items-center gap-2">
                      <div className={`w-3 h-3 ${cat.color} rounded-full`} />
                      {cat.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Assignees — multi-select or group */}
          {(members.length > 0 || groups.length > 0) && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Assign to</label>

              {/* Members vs Group toggle — only show if groups exist */}
              {groups.length > 0 && (
                <div className="flex gap-1 mb-2 p-1 bg-muted rounded-lg">
                  <button
                    type="button"
                    onClick={() => { setAssignTarget('members'); setSelectedGroupId(''); }}
                    className={`flex-1 text-xs py-1 rounded-md font-medium transition-colors ${
                      assignTarget === 'members' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Members
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAssignTarget('group'); setAssigneeIds([]); }}
                    className={`flex-1 text-xs py-1 rounded-md font-medium transition-colors ${
                      assignTarget === 'group' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Group
                  </button>
                </div>
              )}

              {/* Group picker */}
              {assignTarget === 'group' && (
                <div className="space-y-2">
                  <div className="border border-border rounded-lg divide-y divide-border/50">
                    {groups.map((g) => {
                      const count = memberGroups.filter((mg) => mg.group_id === g.id).length;
                      const selected = selectedGroupId === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setSelectedGroupId(selected ? '' : g.id)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                            selected ? 'bg-primary/8 dark:bg-primary/10' : 'hover:bg-muted/50'
                          }`}
                        >
                          <div className={`w-5 h-5 ${g.color} rounded-md flex-shrink-0`} />
                          <span className="text-sm flex-1">{g.name}</span>
                          <span className="text-xs text-muted-foreground">{count} {count === 1 ? 'member' : 'members'}</span>
                          {selected && (
                            <div className="w-4 h-4 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                              <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 10 10">
                                <path d="M2 5l2.5 2.5L8 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {selectedGroupId && (() => {
                    const count = memberGroups.filter((mg) => mg.group_id === selectedGroupId).length;
                    return count === 0 ? (
                      <p className="text-xs text-amber-500">This group has no active members yet.</p>
                    ) : null;
                  })()}
                </div>
              )}

              {/* Member picker list */}
              {assignTarget === 'members' && (
              <div className="border border-border rounded-lg divide-y divide-border/50 max-h-36 overflow-y-auto">
                {members.map((m) => {
                  const selected = assigneeIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleAssignee(m.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                        selected ? 'bg-primary/8 dark:bg-primary/10' : 'hover:bg-muted/50'
                      }`}
                    >
                      <Avatar className="w-6 h-6 flex-shrink-0">
                        <AvatarImage src={m.avatar ?? undefined} />
                        <AvatarFallback className="text-[10px]">{m.name?.[0] ?? '?'}</AvatarFallback>
                      </Avatar>
                      <span className="text-sm flex-1">{m.name}</span>
                      {selected && (
                        <div className="w-4 h-4 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                          <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 10 10">
                            <path d="M2 5l2.5 2.5L8 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              )} {/* end assignTarget === 'members' */}

              {/* Shared/Delegated mode toggle — group mode */}
              {assignTarget === 'group' && selectedGroupId && (
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignmentMode('shared')}
                    className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
                      assignmentMode === 'shared'
                        ? 'border-primary bg-primary/8 text-primary'
                        : 'border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    <Users className="w-4 h-4 flex-shrink-0" />
                    <div className="text-left">
                      <div className="font-medium text-xs">Shared</div>
                      <div className="text-[10px] text-muted-foreground">Everyone does this</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignmentMode('delegated')}
                    className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
                      assignmentMode === 'delegated'
                        ? 'border-primary bg-primary/8 text-primary'
                        : 'border-border text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    <Copy className="w-4 h-4 flex-shrink-0" />
                    <div className="text-left">
                      <div className="font-medium text-xs">Delegated</div>
                      <div className="text-[10px] text-muted-foreground">Someone does this</div>
                    </div>
                  </button>
                </div>
              )}

              {/* Selected summary + mode toggle — members mode */}
              {assignTarget === 'members' && assigneeIds.length > 0 && (
                <div className="mt-2 space-y-2">
                  {/* Selected chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {assigneeIds.map((mid) => {
                      const m = members.find((x) => x.id === mid);
                      return m ? (
                        <Badge key={mid} variant="secondary" className="flex items-center gap-1 pr-1">
                          {m.name}
                          <button onClick={() => toggleAssignee(mid)} className="hover:text-destructive">
                            <XIcon className="w-3 h-3" />
                          </button>
                        </Badge>
                      ) : null;
                    })}
                  </div>

                  {/* Mode toggle */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAssignmentMode('shared')}
                      className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
                        assignmentMode === 'shared'
                          ? 'border-primary bg-primary/8 text-primary'
                          : 'border-border text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      <Users className="w-4 h-4 flex-shrink-0" />
                      <div className="text-left">
                        <div className="font-medium text-xs">Shared</div>
                        <div className="text-[10px] text-muted-foreground">Everyone does this</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignmentMode('delegated')}
                      className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
                        assignmentMode === 'delegated'
                          ? 'border-primary bg-primary/8 text-primary'
                          : 'border-border text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      <Copy className="w-4 h-4 flex-shrink-0" />
                      <div className="text-left">
                        <div className="font-medium text-xs">Delegated</div>
                        <div className="text-[10px] text-muted-foreground">Someone does this</div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Context note — only show when assigning to someone */}
          {(assigneeIds.length > 0 || (assignTarget === 'group' && selectedGroupId)) && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Context for assignees <span className="text-muted-foreground font-normal">(optional)</span></label>
              <Textarea
                placeholder="Why does this matter? What do they need to know?"
                value={contextNote}
                onChange={(e) => setContextNote(e.target.value)}
                rows={2}
                className="resize-none"
              />
            </div>
          )}

          {/* Link to meeting */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">Link to meeting (optional)</label>
            <Select value={linkedMeetingId} onValueChange={setLinkedMeetingId}>
              <SelectTrigger><SelectValue placeholder="Select a meeting…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">No meeting</SelectItem>
                {getUpcoming().map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex gap-2 pt-2">
          <Button onClick={handleSave} disabled={!title.trim() || saving} className="flex-1">
            {saving ? 'Saving…' : editTask ? 'Save Changes' : 'Create Task'}
          </Button>
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
