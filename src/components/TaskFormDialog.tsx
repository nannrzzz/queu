import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { HorizonPicker } from './HorizonPicker';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useKanbanColumnsStore, useKanbanColumns } from '@/store/useKanbanColumnsStore';
import { toast } from 'sonner';
import type { Task } from '@/store/types';

interface Category { id: string; name: string; color: string; }
interface Project { id: string; name: string; }
interface Member { id: string; user_id: string; name: string; avatar?: string | null; }

interface TaskFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Pre-set the status column (e.g. from Kanban + button) */
  defaultStatus?: Task['status'];
}

export function TaskFormDialog({ open, onClose, defaultStatus }: TaskFormDialogProps) {
  const { user } = useUserStore();
  const { addTask } = useTaskStore();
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
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<Task['priority']>('medium');
  const [status, setStatus] = useState<Task['status']>(defaultStatus ?? 'not-started');
  const [category, setCategory] = useState('');
  const [projectId, setProjectId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [contextNote, setContextNote] = useState('');
  const [linkedMeetingId, setLinkedMeetingId] = useState('');
  const [saving, setSaving] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<Member[]>([]);

  // Reset status when defaultStatus changes (e.g. different kanban column)
  useEffect(() => {
    setStatus(defaultStatus ?? 'not-started');
  }, [defaultStatus]);

  // Load categories, projects, members on open
  useEffect(() => {
    if (!open || !wsId || wsId === 'default') return;
    async function load() {
      const [catRes, projRes, memberRes] = await Promise.all([
        supabase.from('categories').select('id, name, color').eq('workspace_id', wsId).order('name'),
        supabase.from('projects').select('id, name').eq('workspace_id', wsId).order('name'),
        supabase.from('workspace_members').select('id, user_id, name, avatar').eq('workspace_id', wsId).order('name'),
      ]);
      if (!catRes.error) setCategories((catRes.data ?? []) as Category[]);
      if (!projRes.error) setProjects((projRes.data ?? []) as Project[]);
      if (!memberRes.error) setMembers((memberRes.data ?? []) as Member[]);
    }
    void load();
  }, [open, wsId]);

  const reset = () => {
    setTitle(''); setDescription(''); setDueDate('');
    setPriority('medium'); setStatus(defaultStatus ?? 'not-started');
    setCategory(''); setProjectId(''); setAssigneeId('');
    setContextNote(''); setLinkedMeetingId('');
  };

  const handleClose = () => { reset(); onClose(); };

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    const selectedMember = members.find((m) => m.id === assigneeId);
    const selectedProject = projects.find((p) => p.id === projectId);
    // If assigning to someone else, land it as 'requested' in their inbox
    const effectiveStatus: Task['status'] =
      assigneeId && assigneeId !== '_none' && selectedMember?.user_id !== user.id
        ? 'requested'
        : status;
    try {
      await addTask(
        {
          title: title.trim(),
          description,
          assignedBy: { name: user.name ?? 'You', avatar: user.avatar ?? '' },
          assignee: selectedMember
            ? { name: selectedMember.name, avatar: selectedMember.avatar ?? '' }
            : undefined,
          dueDate,
          priority,
          status: effectiveStatus,
          category: category && category !== '_none' ? category : undefined,
          project: selectedProject?.name,               // keep for backwards compat
          projectId: projectId && projectId !== '_none' ? projectId : undefined,
          assignedToMemberId: assigneeId && assigneeId !== '_none' ? assigneeId : undefined,
          assigneeUserId: assigneeId && assigneeId !== '_none'
            ? (members.find((m) => m.id === assigneeId)?.user_id ?? undefined)
            : undefined,
          contextNote: contextNote.trim() || undefined,
          meetingId: linkedMeetingId && linkedMeetingId !== '_none' ? linkedMeetingId : undefined,
          workspaceId: wsId,
        },
        user.id,
        wsId
      );
      toast.success('Task created');
      handleClose();
    } catch {
      toast.error('Failed to create task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New Task</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {/* Title */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">Title *</label>
            <Input
              placeholder="What needs to be done?"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && void handleSave()}
              autoFocus
            />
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

          {/* Assignee */}
          {members.length > 0 && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Assign to</label>
              <Select value={assigneeId} onValueChange={setAssigneeId}>
                <SelectTrigger><SelectValue placeholder="Select member (optional)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">Just me</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      <div className="flex items-center gap-2">
                        <Avatar className="w-5 h-5">
                          <AvatarImage src={m.avatar ?? undefined} />
                          <AvatarFallback>{m.name?.[0] ?? '?'}</AvatarFallback>
                        </Avatar>
                        {m.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Context note — only show when assigning to someone */}
          {assigneeId && assigneeId !== '_none' && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Context for assignee <span className="text-muted-foreground font-normal">(optional)</span></label>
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
            {saving ? 'Saving…' : 'Create Task'}
          </Button>
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
