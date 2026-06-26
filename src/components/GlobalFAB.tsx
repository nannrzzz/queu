import { useState, useEffect } from 'react';
import { Plus, Zap, StickyNote, CheckSquare, Bug, Lightbulb, MessageSquare, CalendarPlus, Flame } from 'lucide-react';
import { CreateMeetingModal } from './CreateMeetingModal';
import { TaskFormDialog } from './TaskFormDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useUserStore } from '@/store/useUserStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { supabase } from '@/lib/supabase';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';
import { toast } from 'sonner';

interface GlobalFABProps {
  onBrainDump: () => void;
  onNavigate: (screen: string) => void;
  onMeetingCreated?: (meetingId: string) => void;
  onTaskBurn?: () => void;
}

export function GlobalFAB({ onBrainDump, onNavigate, onMeetingCreated, onTaskBurn }: GlobalFABProps) {
  const [open, setOpen] = useState(false);
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [meetingPrefill, setMeetingPrefill] = useState<{ date?: string; time?: string; duration?: number } | null>(null);

  // Allow other components to trigger the meeting modal via custom event
  // Supports optional prefill detail from CalendarView slot selection
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ date?: string; time?: string; duration?: number } | undefined>).detail;
      if (detail?.date || detail?.time) setMeetingPrefill(detail ?? null);
      else setMeetingPrefill(null);
      setMeetingModalOpen(true);
    };
    window.addEventListener('open-create-meeting', handler);
    return () => window.removeEventListener('open-create-meeting', handler);
  }, []);

  useEffect(() => {
    const handler = () => setTaskFormOpen(true);
    window.addEventListener('queu:open-quick-task', handler);
    return () => window.removeEventListener('queu:open-quick-task', handler);
  }, []);

  const actions = [
    {
      label: 'New Meeting',
      icon: <CalendarPlus className="w-4 h-4 text-purple-400" />,
      onClick: () => { setOpen(false); setMeetingModalOpen(true); },
    },
    {
      label: 'Brain Dump',
      icon: <Zap className="w-4 h-4 text-yellow-500" />,
      onClick: () => { setOpen(false); onBrainDump(); },
    },
    {
      label: 'Task Burn',
      icon: <Flame className="w-4 h-4 text-orange-500" />,
      onClick: () => { setOpen(false); onTaskBurn?.(); },
    },
    {
      label: 'New Task',
      icon: <CheckSquare className="w-4 h-4 text-primary" />,
      onClick: () => { setOpen(false); setTaskFormOpen(true); },
    },
    {
      label: 'New Note',
      icon: <StickyNote className="w-4 h-4 text-blue-400" />,
      onClick: () => { setOpen(false); onNavigate('notes'); },
    },
  ];

  return (
    <>
      {/* Backdrop */}
      {open && (
        <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
      )}

      {/* Action menu */}
      {open && (
        <div className="fixed right-6 flex flex-col gap-2 items-end z-50 bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+5rem)] md:bottom-24">
          {actions.map((action) => (
            <button
              key={action.label}
              onClick={action.onClick}
              className="flex items-center gap-2 bg-card shadow-lg rounded-full px-4 py-2.5 text-sm font-medium text-foreground hover:bg-accent border border-border transition-colors"
            >
              {action.icon}
              {action.label}
            </button>
          ))}
        </div>
      )}

      <CreateMeetingModal
        open={meetingModalOpen}
        prefill={meetingPrefill ?? undefined}
        onClose={() => { setMeetingModalOpen(false); setMeetingPrefill(null); }}
        onCreated={(id) => { setMeetingModalOpen(false); setMeetingPrefill(null); onMeetingCreated?.(id); }}
      />

    <TaskFormDialog
        open={taskFormOpen}
        onClose={() => setTaskFormOpen(false)}
      />

    {/* FAB button */}
      <button
        onClick={() => setOpen(!open)}
        className={`fixed right-6 w-14 h-14 rounded-full shadow-lg bg-primary hover:bg-primary/90 flex items-center justify-center z-50 transition-transform duration-200 bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+0.5rem)] md:bottom-6 ${open ? 'rotate-45' : ''}`}
      >
        <Plus className="w-6 h-6 text-white" />
      </button>
    </>
  );
}

// ─── New Task Quick-Add Dialog ─────────────────────────────────────────────────
// Lightweight global task add — just title + workspace, no full form

interface QuickAddTaskProps {
  open: boolean;
  onClose: () => void;
}

export function QuickAddTaskDialog({ open, onClose }: QuickAddTaskProps) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const { user } = useUserStore();
  const { addTask } = useTaskStore();
  const { currentWorkspace } = useWorkspaceStore();

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await addTask(
        {
          title: title.trim(),
          description: '',
          assignedBy: { name: 'You', avatar: user.avatar ?? '' },
          dueDate: '',
          priority: 'medium',
          status: 'not-started',
          workspaceId: currentWorkspace()?.id ?? 'default',
        },
        user.id,
        currentWorkspace()?.id ?? 'default'
      );
      toast.success('Task added');
      setTitle('');
      onClose();
    } catch {
      toast.error('Failed to save task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setTitle(''); onClose(); } }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-primary" />
            Quick Add Task
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            placeholder="What needs to be done?"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleSave()}
            autoFocus
          />
          <p className="text-xs text-muted-foreground">
            Task will be added to your current workspace. Edit details from All Tasks.
          </p>
          <div className="flex gap-2">
            <Button onClick={handleSave} disabled={!title.trim() || saving} className="flex-1">
              {saving ? 'Saving…' : 'Add Task'}
            </Button>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Feedback Dialog ───────────────────────────────────────────────────────────

interface FeedbackDialogProps {
  open: boolean;
  onClose: () => void;
}

export function FeedbackDialog({ open, onClose }: FeedbackDialogProps) {
  const [type, setType] = useState<'bug' | 'feature'>('bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [errorLog, setErrorLog] = useState('');
  const [saving, setSaving] = useState(false);
  const { user } = useUserStore();

  const reset = () => { setType('bug'); setTitle(''); setDescription(''); setErrorLog(''); };

  const handleSubmit = async () => {
    if (!title.trim()) return;
    setSaving(true);
    const fullDescription = type === 'bug'
      ? [description.trim(), errorLog.trim() ? `--- Error Log ---\n${errorLog.trim()}` : ''].filter(Boolean).join('\n\n')
      : description.trim();
    const payload: Record<string, unknown> = {
      user_id: user.id,
      user_email: user.email ?? undefined,
      user_name: user.name ?? undefined,
      type,
      title: title.trim(),
      description: fullDescription || null,
      status: 'new',
    };
    const { error } = await supabase.from('feedback').insert(payload);
    setSaving(false);
    if (error) { toast.error('Failed to submit — try again'); return; }
    toast.success('Feedback submitted — thank you! 🙌');
    reset();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-primary" />
            Share Feedback
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {/* Type toggle */}
          <div className="flex gap-2">
            <button
              onClick={() => setType('bug')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                type === 'bug'
                  ? 'bg-destructive/10 border-destructive/30 text-destructive'
                  : 'border-border text-muted-foreground hover:bg-accent'
              }`}
            >
              <Bug className="w-4 h-4" />Bug Report
            </button>
            <button
              onClick={() => setType('feature')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                type === 'feature'
                  ? 'bg-primary/10 border-primary/30 text-primary'
                  : 'border-border text-muted-foreground hover:bg-accent'
              }`}
            >
              <Lightbulb className="w-4 h-4" />Feature Request
            </button>
          </div>

          {/* Bug-specific fields */}
          {type === 'bug' ? (
            <>
              {/* Helper tip */}
              <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2.5 text-xs text-amber-600 dark:text-amber-400 leading-relaxed">
                <strong>💡 Tip:</strong> If the app showed an error screen, copy the <strong>Error ID</strong> (starts with Q-) and paste it in the description — it tells us exactly what happened. Otherwise, the more detail the better!
              </div>

              <div>
                <label className="text-sm font-medium mb-1.5 block">What went wrong? <span className="text-red-500">*</span></label>
                <Input
                  placeholder="Short description — e.g. 'Brain dump won't save'"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                />
              </div>

              <div>
                <label className="text-sm font-medium mb-1.5 block">Explain in your own words</label>
                <Textarea
                  placeholder={`What were you trying to do?\nWhat happened instead?\nDoes it happen every time?`}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="resize-none"
                />
              </div>

              <div>
                <label className="text-sm font-medium mb-1.5 block">
                  Error messages / console output
                  <span className="ml-2 text-xs font-normal text-muted-foreground">(optional but very helpful)</span>
                </label>
                <Textarea
                  placeholder="Paste any error messages or console output here…"
                  value={errorLog}
                  onChange={(e) => setErrorLog(e.target.value)}
                  rows={3}
                  className="resize-none font-mono text-xs"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="text-sm font-medium mb-1.5 block">What would you like to see? <span className="text-red-500">*</span></label>
                <Input
                  placeholder="Describe the feature…"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1.5 block">More detail <span className="text-xs font-normal text-muted-foreground">(optional)</span></label>
                <Textarea
                  placeholder="Why would this help? How would you use it?"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  className="resize-none"
                />
              </div>
            </>
          )}

          <div className="flex gap-2">
            <Button onClick={handleSubmit} disabled={!title.trim() || saving} className="flex-1">
              {saving ? 'Sending…' : 'Submit Feedback'}
            </Button>
            <Button variant="outline" onClick={() => { reset(); onClose(); }}>Cancel</Button>
          </div>
          <p className="text-[11px] text-muted-foreground/70 text-center pt-1">
            Prefer email?{' '}
            <a href={supportMailto()} className="text-primary hover:underline">{SUPPORT_EMAIL}</a>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
