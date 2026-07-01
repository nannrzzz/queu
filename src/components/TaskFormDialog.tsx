import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Textarea } from './ui/textarea';
import { HorizonPicker } from './HorizonPicker';
import { SmartTaskChips } from './SmartTaskChips';
import { useWorkspaceReferenceData } from '@/hooks/useWorkspaceReferenceData';
import { parseSmartTaskInput, resolveTaskInput } from '@/lib/parseSmartTaskInput';
import { useKanbanColumnsStore, useKanbanColumns } from '@/store/useKanbanColumnsStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import type { Task } from '@/store/types';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { CalendarDays, ChevronDown, ChevronRight, Copy, FolderKanban, Plus, Users, X as XIcon } from 'lucide-react';
import { toast } from 'sonner';

interface TaskFormDialogProps { open: boolean; onClose: () => void; defaultStatus?: Task['status']; editTask?: Task }

const PRIORITY_META: Record<Task['priority'], { label: string; dotClass: string }> = {
  low: { label: 'Low', dotClass: 'bg-emerald-500' }, medium: { label: 'Medium', dotClass: 'bg-amber-500' }, high: { label: 'High', dotClass: 'bg-rose-500' },
};

function toLocalIso(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function formatDuePillLabel(iso: string) {
  if (!iso || iso === 'No due date') return 'Due';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (iso === toLocalIso(today)) return 'Today';
  if (iso === toLocalIso(tomorrow)) return 'Tomorrow';
  const parsed = new Date(`${iso}T12:00:00`);
  return parsed
    .toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric',
      ...(parsed.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
    })
    .replace(',', '');
}

function CheckMark() {
  return <div className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-primary"><svg className="h-2.5 w-2.5 text-primary-foreground" fill="none" viewBox="0 0 10 10"><path d="M2 5l2.5 2.5L8 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></div>;
}

function AssignmentModeToggle({ value, onChange }: { value: 'shared' | 'delegated'; onChange: (v: 'shared' | 'delegated') => void }) {
  const items: Array<{ key: 'shared' | 'delegated'; label: string; sub: string; icon: ReactNode }> = [
    { key: 'shared', label: 'Shared', sub: 'Everyone does this', icon: <Users className="h-4 w-4 flex-shrink-0" /> },
    { key: 'delegated', label: 'Delegated', sub: 'Someone does this', icon: <Copy className="h-4 w-4 flex-shrink-0" /> },
  ];
  return (
    <div className="flex gap-2">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onChange(item.key)}
          className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
            value === item.key ? 'border-primary bg-primary/8 text-primary' : 'border-border text-muted-foreground hover:border-primary/50'
          }`}
        >
          {item.icon}
          <div className="text-left"><div className="text-xs font-medium">{item.label}</div><div className="text-[10px] text-muted-foreground">{item.sub}</div></div>
        </button>
      ))}
    </div>
  );
}

function QuickPickPill({ label, active, icon, children, contentClassName }: { label: string; active?: boolean; icon: ReactNode; children: ReactNode; contentClassName?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
            active ? 'border-primary/35 bg-primary/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
          }`}
        >
          {icon}<span className="max-w-[11rem] truncate">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className={contentClassName}>{children}</PopoverContent>
    </Popover>
  );
}

function CollapsibleSection({ defaultOpen, label, summary, children, onToggle, containerRef }: {
  defaultOpen: boolean; label: string; summary?: ReactNode; children: ReactNode; onToggle: (nextOpen: boolean) => void; containerRef?: React.RefObject<HTMLDivElement | null>
}) {
  return (
    <section ref={containerRef} className="rounded-xl border border-border/70 bg-card/40">
      <button type="button" onClick={() => onToggle(!defaultOpen)} className="flex w-full items-center justify-between px-3 py-2.5 text-left">
        <div className="flex items-center gap-2">{defaultOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}<span className="text-sm font-medium">{label}</span></div>
        {summary ? <div className="text-xs text-muted-foreground">{summary}</div> : null}
      </button>
      {defaultOpen ? <div className="space-y-3 px-3 pb-3">{children}</div> : null}
    </section>
  );
}

export function TaskFormDialog({ open, onClose, defaultStatus, editTask }: TaskFormDialogProps) {
  const { user } = useUserStore();
  const { addTask, updateTask } = useTaskStore();
  const getFreshToken = useGetFreshClerkToken();
  const { getUpcoming } = useMeetingStore();
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const { loadColumns } = useKanbanColumnsStore();
  useEffect(() => { if (wsId && wsId !== 'default') void loadColumns(wsId); }, [wsId]);

  const kanbanColumns = useKanbanColumns(wsId);
  const columnOptions = kanbanColumns.length > 0
    ? kanbanColumns.map((c) => ({ value: c.status_key, label: c.name }))
    : [
        { value: 'backlog', label: 'Backlog' },
        { value: 'not-started', label: 'To Do' },
        { value: 'in-progress', label: 'In Progress' },
        { value: 'completed', label: 'Done' },
      ];

  const [title, setTitle] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<Task['priority']>('medium');
  const [status, setStatus] = useState<Task['status']>(defaultStatus ?? 'not-started');
  const [category, setCategory] = useState('');
  const [projectId, setProjectId] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [assignmentMode, setAssignmentMode] = useState<'shared' | 'delegated'>('shared');
  const [contextNote, setContextNote] = useState('');
  const [linkedMeetingId, setLinkedMeetingId] = useState('');
  const [saving, setSaving] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const { categories, projects, members, groups, memberGroups } = useWorkspaceReferenceData(wsId);
  const [assignTarget, setAssignTarget] = useState<'members' | 'group'>('members');
  const [selectedGroupId, setSelectedGroupId] = useState('');

  const parsed = useMemo(() => parseSmartTaskInput(title), [title]);
  const resolved = useMemo(
    () => resolveTaskInput(parsed, { members: members.map((m) => ({ id: m.id, name: m.name })), projects: projects.map((p) => ({ id: p.id, name: p.name })) }),
    [parsed, members, projects],
  );

  useEffect(() => {
    if (resolved.dueDate && !dueDate) setDueDate(resolved.dueDate);
    if (resolved.projectId && !projectId) setProjectId(resolved.projectId);
    if (resolved.assigneeId && assigneeIds.length === 0) { setAssigneeIds([resolved.assigneeId]); setAssignOpen(true); }
  }, [resolved.dueDate, resolved.projectId, resolved.assigneeId, dueDate, projectId, assigneeIds.length]);

  useEffect(() => { setStatus(defaultStatus ?? 'not-started'); }, [defaultStatus]);

  const reset = () => {
    setTitle('');
    setDescription('');
    setDueDate('');
    setPriority('medium');
    setStatus(defaultStatus ?? 'not-started');
    setCategory('');
    setProjectId('');
    setAssigneeIds([]);
    setAssignmentMode('shared');
    setContextNote('');
    setLinkedMeetingId('');
    setAssignTarget('members');
    setSelectedGroupId('');
    setDescOpen(false);
    setAssignOpen(false);
    setMoreOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    if (!editTask) {
      reset();
      return;
    }
    const editAssigneeIds = (editTask.taskAssignees?.map((a) => a.memberId).filter(Boolean) as string[]) ?? [];
    const baseStatus = defaultStatus ?? 'not-started';
    setTitle(editTask.title);
    setDescription(editTask.description ?? '');
    setDueDate(editTask.dueDate ?? '');
    setPriority(editTask.priority);
    setStatus(editTask.status);
    setCategory(editTask.category ?? '');
    setProjectId(editTask.projectId ?? '');
    setAssigneeIds(editAssigneeIds);
    setAssignmentMode(editTask.assignmentMode ?? 'shared');
    setContextNote(editTask.contextNote ?? '');
    setLinkedMeetingId(editTask.meetingId ?? '');
    setAssignTarget('members');
    setSelectedGroupId('');
    setDescOpen(Boolean((editTask.description ?? '').trim()));
    setAssignOpen(editAssigneeIds.length > 0);
    setMoreOpen(Boolean(editTask.category) || Boolean(editTask.meetingId) || editTask.status !== baseStatus);
  }, [open, editTask]);

  const toggleAssignee = (memberId: string) => setAssigneeIds((prev) => (prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]));
  const handleClose = () => { if (!editTask) reset(); onClose(); };

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    const selectedProject = projects.find((p) => p.id === projectId);

    let resolvedAssigneeIds = assigneeIds;
    if (assignTarget === 'group' && selectedGroupId) resolvedAssigneeIds = memberGroups.filter((mg) => mg.group_id === selectedGroupId).map((mg) => mg.member_id);
    if (resolvedAssigneeIds.length === 0 && !(assignTarget === 'group' && selectedGroupId) && resolved.assigneeId) resolvedAssigneeIds = [resolved.assigneeId];

    const hasAssignees = resolvedAssigneeIds.length > 0;
    const finalDueDate = dueDate || resolved.dueDate || '';
    const finalProjectId = projectId ? (projectId === '_none' ? undefined : projectId) : resolved.projectId ?? undefined;
    const resolvedAssignee = resolvedAssigneeIds.length === 1 ? members.find((m) => m.id === resolvedAssigneeIds[0]) : undefined;

    try {
      if (editTask) {
        await updateTask(
          editTask.id,
          {
            title: resolved.cleanTitle || title.trim(),
            description: description || undefined,
            dueDate: finalDueDate,
            priority,
            status,
            category: category && category !== '_none' ? category : undefined,
            project: projectId && projectId !== '_none' ? projects.find((p) => p.id === projectId)?.name : undefined,
            projectId: projectId && projectId !== '_none' ? projectId : undefined,
            meetingId: linkedMeetingId && linkedMeetingId !== '_none' ? linkedMeetingId : undefined,
            contextNote: contextNote.trim() || undefined,
          },
          user.id,
        );
        toast.success('Task updated');
        handleClose();
        return;
      }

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
          assignee: resolvedAssignee ? { name: resolvedAssignee.name, avatar: resolvedAssignee.avatar ?? '' } : undefined,
          assignmentMode: hasAssignees ? assignmentMode : null,
          contextNote: contextNote.trim() || undefined,
          meetingId: linkedMeetingId && linkedMeetingId !== '_none' ? linkedMeetingId : undefined,
          workspaceId: wsId,
        },
        user.id,
        wsId,
        newTaskId,
      );

      if (hasAssignees) {
        const assigneePayload = resolvedAssigneeIds
          .map((mid) => {
            const m = members.find((x) => x.id === mid);
            return { userId: m?.user_id ?? '', memberId: mid, name: m?.name ?? '', avatar: m?.avatar ?? undefined };
          })
          .filter((a) => a.userId);

        const clerkToken = await getFreshToken();
        if (!clerkToken) throw new Error('Could not authenticate task assignment');
        const resp = await fetch('/api/tasks/assign', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${clerkToken}`,
          },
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

  const selectedProject = projects.find((p) => p.id === projectId);
  const priorityMeta = PRIORITY_META[priority];
  const selectedGroupCount = selectedGroupId ? memberGroups.filter((mg) => mg.group_id === selectedGroupId).length : 0;
  const assigneeCount = assignTarget === 'group' && selectedGroupId ? selectedGroupCount : assigneeIds.length;
  const moreSectionRef = useRef<HTMLDivElement | null>(null);
  const openMoreSection = () => {
    setMoreOpen(true);
    requestAnimationFrame(() => moreSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{editTask ? 'Edit Task' : 'New Task'}</DialogTitle></DialogHeader>

        <div className="flex-1 min-h-0 space-y-4 overflow-y-auto pr-1">
          <div className="space-y-2">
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
              className="h-11"
            />
            {mentionQuery !== null && (() => {
              const matches = members
                .filter((m) => {
                  if (mentionQuery === '') return true;
                  const n = m.name.toLowerCase();
                  return n.includes(mentionQuery) || n.split(' ')[0].startsWith(mentionQuery);
                })
                .slice(0, 6);
              if (matches.length === 0) return null;
              return (
                <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-border bg-popover shadow-md">
                  {matches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent"
                      onClick={() => {
                        const firstName = m.name.split(' ')[0];
                        setTitle(title.replace(/@([\w-]*)$/, `@${firstName} `));
                        setMentionQuery(null);
                        if (!assigneeIds.includes(m.id)) setAssigneeIds([m.id]);
                      }}
                    >
                      {m.avatar && <img src={m.avatar} alt="" className="h-5 w-5 rounded-full" />}
                      <span>{m.name}</span>
                    </button>
                  ))}
                </div>
              );
            })()}
            <SmartTaskChips resolved={resolved} />
          </div>

          <div className="flex flex-wrap gap-2">
            <QuickPickPill label={formatDuePillLabel(dueDate)} active={Boolean(dueDate)} icon={<CalendarDays className="h-3.5 w-3.5" />} contentClassName="w-72 p-2"><HorizonPicker value={dueDate} onChange={setDueDate} /></QuickPickPill>
            <QuickPickPill label={priorityMeta.label} active={priority !== 'medium'} icon={<span className={`h-2 w-2 rounded-full ${priorityMeta.dotClass}`} />} contentClassName="w-48 p-1">
              {(['low', 'medium', 'high'] as Task['priority'][]).map((option) => {
                const meta = PRIORITY_META[option];
                return (
                  <button key={option} type="button" onClick={() => setPriority(option)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm ${option === priority ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'}`}>
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} /><span>{meta.label}</span>
                  </button>
                );
              })}
            </QuickPickPill>

            <QuickPickPill label={selectedProject ? selectedProject.name : 'Project'} active={Boolean(selectedProject)} icon={selectedProject ? <span className="h-2 w-2 rounded-full bg-primary" /> : <FolderKanban className="h-3.5 w-3.5" />} contentClassName="w-64 p-1">
              <button type="button" onClick={() => setProjectId('_none')} className={`w-full rounded-lg px-2 py-2 text-left text-sm ${!selectedProject ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'}`}>No project</button>
              {projects.map((p) => (
                <button key={p.id} type="button" onClick={() => setProjectId(p.id)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${p.id === projectId ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'}`}>
                  <span className="h-2 w-2 rounded-full bg-primary" /><span>{p.name}</span>
                </button>
              ))}
            </QuickPickPill>

            <button
              type="button"
              onClick={openMoreSection}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                moreOpen ? 'border-primary/35 bg-primary/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <Plus className="h-3.5 w-3.5" /><span>+ More</span>
            </button>
          </div>

          <CollapsibleSection defaultOpen={descOpen} onToggle={setDescOpen} label={description.trim() ? 'Description' : 'Add description'}>
            <Textarea placeholder="Add details (optional)…" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="resize-none" />
          </CollapsibleSection>

          {(members.length > 0 || groups.length > 0) && (
            <CollapsibleSection defaultOpen={assignOpen} onToggle={setAssignOpen} label="Assign to people" summary={assigneeCount > 0 ? `${assigneeCount} selected` : undefined}>
              {groups.length > 0 && (
                <div className="mb-2 flex gap-1 rounded-lg bg-muted p-1">
                  <button type="button" onClick={() => { setAssignTarget('members'); setSelectedGroupId(''); }} className={`flex-1 rounded-md py-1 text-xs font-medium transition-colors ${assignTarget === 'members' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>Members</button>
                  <button type="button" onClick={() => { setAssignTarget('group'); setAssigneeIds([]); }} className={`flex-1 rounded-md py-1 text-xs font-medium transition-colors ${assignTarget === 'group' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>Group</button>
                </div>
              )}

              {assignTarget === 'group' && (
                <div className="space-y-2">
                  <div className="divide-y divide-border/50 rounded-lg border border-border">
                    {groups.map((g) => {
                      const count = memberGroups.filter((mg) => mg.group_id === g.id).length;
                      const selected = selectedGroupId === g.id;
                      return (
                        <button key={g.id} type="button" onClick={() => setSelectedGroupId(selected ? '' : g.id)} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors ${selected ? 'bg-primary/8 dark:bg-primary/10' : 'hover:bg-muted/50'}`}>
                          <div className={`h-5 w-5 flex-shrink-0 rounded-md ${g.color}`} />
                          <span className="flex-1 text-sm">{g.name}</span>
                          <span className="text-xs text-muted-foreground">{count} {count === 1 ? 'member' : 'members'}</span>
                          {selected && <CheckMark />}
                        </button>
                      );
                    })}
                  </div>
                  {selectedGroupId && selectedGroupCount === 0 ? <p className="text-xs text-amber-500">This group has no active members yet.</p> : null}
                </div>
              )}

              {assignTarget === 'members' && (
                <div className="max-h-36 divide-y divide-border/50 overflow-y-auto rounded-lg border border-border">
                  {members.map((m) => {
                    const selected = assigneeIds.includes(m.id);
                    return (
                      <button key={m.id} type="button" onClick={() => toggleAssignee(m.id)} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors ${selected ? 'bg-primary/8 dark:bg-primary/10' : 'hover:bg-muted/50'}`}>
                        <Avatar className="h-6 w-6 flex-shrink-0"><AvatarImage src={m.avatar ?? undefined} /><AvatarFallback className="text-[10px]">{m.name?.[0] ?? '?'}</AvatarFallback></Avatar>
                        <span className="flex-1 text-sm">{m.name}</span>
                        {selected && <CheckMark />}
                      </button>
                    );
                  })}
                </div>
              )}

              {assignTarget === 'group' && selectedGroupId && <AssignmentModeToggle value={assignmentMode} onChange={setAssignmentMode} />}

              {assignTarget === 'members' && assigneeIds.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {assigneeIds.map((mid) => {
                      const m = members.find((x) => x.id === mid);
                      return m ? (
                        <Badge key={mid} variant="secondary" className="flex items-center gap-1 pr-1">
                          {m.name}
                          <button type="button" onClick={() => toggleAssignee(mid)} className="hover:text-destructive"><XIcon className="h-3 w-3" /></button>
                        </Badge>
                      ) : null;
                    })}
                  </div>
                  <AssignmentModeToggle value={assignmentMode} onChange={setAssignmentMode} />
                </div>
              )}

              {(assigneeIds.length > 0 || (assignTarget === 'group' && selectedGroupId)) && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Context for assignees <span className="font-normal text-muted-foreground">(optional)</span></label>
                  <Textarea placeholder="Why does this matter? What do they need to know?" value={contextNote} onChange={(e) => setContextNote(e.target.value)} rows={2} className="resize-none" />
                </div>
              )}
            </CollapsibleSection>
          )}

          <CollapsibleSection defaultOpen={moreOpen} onToggle={setMoreOpen} containerRef={moreSectionRef} label="More options" summary="column, category, meeting">
            <div>
              <label className="mb-1.5 block text-sm font-medium">Column</label>
              <Select value={status} onValueChange={(v: Task['status']) => setStatus(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{columnOptions.map((col) => <SelectItem key={col.value} value={col.value}>{col.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium">Category</label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger><SelectValue placeholder="Select category (optional)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No category</SelectItem>
                  {categories.length === 0 && <SelectItem value="_empty" disabled>No categories yet — add in Settings</SelectItem>}
                  {categories.map((cat) => <SelectItem key={cat.id} value={cat.name}><div className="flex items-center gap-2"><div className={`h-3 w-3 rounded-full ${cat.color}`} />{cat.name}</div></SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium">Link to meeting (optional)</label>
              <Select value={linkedMeetingId} onValueChange={setLinkedMeetingId}>
                <SelectTrigger><SelectValue placeholder="Select a meeting…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No meeting</SelectItem>
                  {getUpcoming().map((m) => <SelectItem key={m.id} value={m.id}>{m.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </CollapsibleSection>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={!title.trim() || saving}>{saving ? 'Saving…' : editTask ? 'Save Changes' : 'Create Task'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
