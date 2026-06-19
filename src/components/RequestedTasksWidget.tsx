import { useState, useId } from 'react';
import { Inbox, Check, X, Edit2, ChevronDown, ChevronUp, User } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { HorizonPicker } from './HorizonPicker';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { supabase } from '@/lib/supabase';
import { getTaskStatusStripe } from '@/lib/cardClassNames';
import { toast } from 'sonner';
import { isoToDisplayLabel } from '@/lib/horizons';
import type { Task } from '@/store/types';

interface RequestedTasksWidgetProps {
  tasks: Task[];
  workspaceId: string;
}

// ─── Decline modal ────────────────────────────────────────────────────────────

interface DeclineModalProps {
  task: Task;
  onClose: () => void;
}

function DeclineModal({ task, onClose }: DeclineModalProps) {
  const { updateTask, deleteTask } = useTaskStore();
  const { user } = useUserStore();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleDecline = async () => {
    setSaving(true);
    try {
      // Notify the assigner via notifications table
      if (task.assigneeUserId && task.id) {
        await supabase.from('notifications').insert({
          user_id: task.user_id ?? task.assigneeUserId, // notify the creator
          actor_name: user.name ?? 'Someone',
          actor_avatar: user.avatar ?? null,
          type: 'task_declined',
          meeting_id: task.meetingId ?? task.id,
          meeting_title: task.title,
          content: note.trim()
            ? `Declined: "${note.trim()}"`
            : `Declined your task request.`,
          is_read: false,
        });
      }
      // Remove the task from the assignee's view
      await deleteTask(task.id, user.id);
      toast.success('Task declined');
      onClose();
    } catch {
      toast.error('Failed to decline task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Decline task</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-1">
          <div className="p-3 bg-muted/40 rounded-lg">
            <p className="text-sm font-medium text-foreground truncate">{task.title}</p>
            {task.assignedBy && (
              <p className="text-xs text-muted-foreground mt-0.5">
                from {task.assignedBy.name}
              </p>
            )}
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">
              Response note <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <Textarea
              placeholder="Let them know why — e.g. 'At capacity this week' or 'Wrong person, try Marcus'"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="resize-none"
              autoFocus
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              onClick={() => void handleDecline()}
              disabled={saving}
              className="flex-1"
            >
              {saving ? 'Declining…' : 'Decline task'}
            </Button>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Add to Tasks modal ───────────────────────────────────────────────────────

interface AddToTasksModalProps {
  task: Task;
  onClose: () => void;
}

function AddToTasksModal({ task, onClose }: AddToTasksModalProps) {
  const { updateTask } = useTaskStore();
  const { user } = useUserStore();
  const [title, setTitle] = useState(task.title);
  const [dueDate, setDueDate] = useState(task.dueDate ?? '');
  const [priority, setPriority] = useState<Task['priority']>(task.priority ?? 'medium');
  const [status, setStatus] = useState<Task['status']>(task.status === 'requested' ? 'not-started' : task.status);
  const [saving, setSaving] = useState(false);
  const titleId = useId();

  const handleAccept = async () => {
    setSaving(true);
    try {
      await updateTask(
        task.id,
        { title: title.trim(), dueDate, priority, status },
        user.id
      );
      toast.success('Task added to your list');
      onClose();
    } catch {
      toast.error('Failed to accept task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add to your tasks</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-1">
          {task.contextNote && (
            <div className="p-3 bg-warning/10 border border-warning/20 rounded-lg">
              <p className="text-xs font-medium text-warning mb-1">Context from {task.assignedBy?.name}</p>
              <p className="text-sm text-foreground/80">{task.contextNote}</p>
            </div>
          )}
          <div>
            <label htmlFor={titleId} className="text-sm font-medium mb-1.5 block">Title</label>
            <Input
              id={titleId}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">When</label>
            <HorizonPicker value={dueDate} onChange={setDueDate} />
          </div>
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
              <label className="text-sm font-medium mb-1.5 block">Start in</label>
              <Select value={status} onValueChange={(v: Task['status']) => setStatus(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="backlog">Backlog</SelectItem>
                  <SelectItem value="not-started">To Do</SelectItem>
                  <SelectItem value="in-progress">In Progress</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => void handleAccept()}
              disabled={!title.trim() || saving}
              className="flex-1"
            >
              {saving ? 'Adding…' : 'Add to my tasks'}
            </Button>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main widget ──────────────────────────────────────────────────────────────

export function RequestedTasksWidget({ tasks, workspaceId }: RequestedTasksWidgetProps) {
  const { updateTask } = useTaskStore();
  const { user } = useUserStore();
  const [collapsed, setCollapsed] = useState(false);
  const [decliningTask, setDecliningTask] = useState<Task | null>(null);
  const [addingTask, setAddingTask] = useState<Task | null>(null);

  // Only show requested tasks assigned to current user
  const requested = tasks.filter(
    (t) => t.status === 'requested' && t.assigneeUserId === user.id
  );

  if (requested.length === 0) return null;

  const handleDone = async (task: Task) => {
    await updateTask(task.id, { status: 'completed' }, user.id);
    toast.success('Marked complete');
    window.dispatchEvent(new CustomEvent('queu:task-completed', { detail: { taskId: task.id } }));
  };

  return (
    <>
      <div className="mb-4">
        {/* Header */}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="w-full flex items-center justify-between mb-2 group"
        >
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-warning/20 rounded-md flex items-center justify-center">
              <Inbox className="w-3.5 h-3.5 text-warning" />
            </div>
            <span className="text-sm font-semibold text-warning">
              Requested Tasks
            </span>
            <Badge className="bg-warning/20 text-warning border-0 text-xs px-1.5">
              {requested.length}
            </Badge>
          </div>
          {collapsed
            ? <ChevronDown className="w-4 h-4 text-muted-foreground/60" />
            : <ChevronUp className="w-4 h-4 text-muted-foreground/60" />
          }
        </button>

        {/* Task list */}
        {!collapsed && (
          <div className="space-y-2">
            {requested.map((task) => (
              <Card
                key={task.id}
                className={`p-3 border-l-4 border border-warning/30 bg-warning/5 ${getTaskStatusStripe(task)}`}
              >
                <div className="flex items-start gap-3">
                  {/* Assigner avatar */}
                  <Avatar className="w-7 h-7 flex-shrink-0 mt-0.5">
                    <AvatarImage src={task.assignedBy?.avatar} />
                    <AvatarFallback className="text-xs">
                      {task.assignedBy?.name?.[0] ?? <User className="w-3 h-3" />}
                    </AvatarFallback>
                  </Avatar>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground leading-tight">
                      {task.title}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {task.assignedBy?.name && (
                        <span className="text-xs text-muted-foreground">
                          from {task.assignedBy.name}
                        </span>
                      )}
                      {task.dueDate && (
                        <span className="text-xs text-muted-foreground/60">
                          · {isoToDisplayLabel(task.dueDate)}
                        </span>
                      )}
                    </div>
                    {task.contextNote && (
                      <p className="text-xs text-warning mt-1 italic">
                        "{task.contextNote}"
                      </p>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      <Button
                        size="sm"
                        className="h-7 text-xs bg-warning hover:bg-warning/90 text-warning-foreground px-2.5"
                        onClick={() => setAddingTask(task)}
                      >
                        <Edit2 className="w-3 h-3 mr-1" />
                        Add to Tasks
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs px-2.5 border-success/40 text-success hover:bg-success/10"
                        onClick={() => void handleDone(task)}
                      >
                        <Check className="w-3 h-3 mr-1" />
                        Done
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs px-2.5 text-muted-foreground hover:text-destructive"
                        onClick={() => setDecliningTask(task)}
                      >
                        <X className="w-3 h-3 mr-1" />
                        Decline
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      {decliningTask && (
        <DeclineModal task={decliningTask} onClose={() => setDecliningTask(null)} />
      )}
      {addingTask && (
        <AddToTasksModal task={addingTask} onClose={() => setAddingTask(null)} />
      )}
    </>
  );
}
