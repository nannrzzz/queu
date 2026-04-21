import { useState, useEffect, useCallback } from 'react';
import { X, Check, SkipForward, Clock, ChevronDown, Flame, RotateCcw, Trophy } from 'lucide-react';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import type { Task } from '@/store/types';

// ─── Postpone options ─────────────────────────────────────────────────────────
const POSTPONE_OPTIONS = [
  { label: 'Tomorrow',    days: 1 },
  { label: '3 Days',      days: 3 },
  { label: 'Next Week',   days: 7 },
  { label: '2 Weeks',     days: 14 },
  { label: 'Next Month',  days: 30 },
];

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// ─── Priority styling ─────────────────────────────────────────────────────────
const PRIORITY_STYLES: Record<string, { dot: string; label: string }> = {
  urgent: { dot: 'bg-red-500',    label: 'text-red-500' },
  high:   { dot: 'bg-orange-500', label: 'text-orange-500' },
  medium: { dot: 'bg-yellow-500', label: 'text-yellow-500' },
  low:    { dot: 'bg-blue-400',   label: 'text-blue-400' },
};

// ─── Action types ─────────────────────────────────────────────────────────────
type BurnAction =
  | { type: 'done';     taskId: string; prevStatus: Task['status'] }
  | { type: 'postpone'; taskId: string; prevDueDate: string; newDueDate: string }
  | { type: 'skip' };

// ─── Summary screen ───────────────────────────────────────────────────────────
function BurnSummary({
  total, done, postponed, skipped, onClose,
}: {
  total: number; done: number; postponed: number; skipped: number; onClose: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-8 text-center gap-6">
      <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
        <Trophy className="w-8 h-8 text-primary" />
      </div>
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-1">Burn complete!</h2>
        <p className="text-sm text-muted-foreground">You worked through {total} task{total !== 1 ? 's' : ''}.</p>
      </div>
      <div className="grid grid-cols-3 gap-4 w-full max-w-xs">
        <div className="bg-green-500/10 rounded-xl p-4">
          <p className="text-2xl font-bold text-green-500">{done}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Done</p>
        </div>
        <div className="bg-amber-500/10 rounded-xl p-4">
          <p className="text-2xl font-bold text-amber-500">{postponed}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Postponed</p>
        </div>
        <div className="bg-muted rounded-xl p-4">
          <p className="text-2xl font-bold text-muted-foreground">{skipped}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Skipped</p>
        </div>
      </div>
      <button
        onClick={onClose}
        className="mt-2 px-6 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
      >
        Back to Home
      </button>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
interface TaskBurnProps {
  open: boolean;
  onClose: () => void;
}

export function TaskBurn({ open, onClose }: TaskBurnProps) {
  const { tasks, updateTask } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const { getMeeting } = useMeetingStore();
  const { confettiOnComplete } = usePreferencesStore();

  const [burnQueue, setBurnQueue] = useState<Task[]>([]);
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<BurnAction[]>([]);
  const [done, setDone] = useState(0);
  const [postponed, setPostponed] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [finished, setFinished] = useState(false);
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [isActing, setIsActing] = useState(false);

  // Build queue on open — today + overdue, not completed
  useEffect(() => {
    if (!open) return;
    const ws = currentWorkspace();
    const todayStr = new Date().toISOString().slice(0, 10);
    const queue = tasks.filter((t) => {
      if (t.status === 'completed') return false;
      if (ws?.id && t.workspaceId && t.workspaceId !== ws.id) return false;
      if (!t.dueDate || t.dueDate === 'No due date') return false;
      if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
      return t.dueDate.slice(0, 10) <= todayStr;
    }).sort((a, b) => {
      const order = { urgent: 0, high: 1, medium: 2, low: 3 };
      return (order[a.priority as keyof typeof order] ?? 2) - (order[b.priority as keyof typeof order] ?? 2);
    });
    setBurnQueue(queue);
    setIndex(0);
    setHistory([]);
    setDone(0);
    setPostponed(0);
    setSkipped(0);
    setFinished(false);
    setPostponeOpen(false);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const currentTask = burnQueue[index];
  const total = burnQueue.length;
  const isLast = index >= total - 1;

  const advance = useCallback(() => {
    if (isLast) {
      setFinished(true);
    } else {
      setIndex((i) => i + 1);
    }
    setPostponeOpen(false);
  }, [isLast]);

  const handleDone = useCallback(async () => {
    if (!currentTask || isActing) return;
    setIsActing(true);
    const prevStatus = currentTask.status;
    setHistory((h) => [...h, { type: 'done', taskId: currentTask.id, prevStatus }]);
    setDone((d) => d + 1);
    await updateTask(currentTask.id, { status: 'completed' }, user.id);
    if (confettiOnComplete) {
      // Small confetti burst — reuse same approach as HomeFeed
      const event = new CustomEvent('queu:confetti');
      window.dispatchEvent(event);
    }
    setIsActing(false);
    advance();
  }, [currentTask, isActing, updateTask, user.id, confettiOnComplete, advance]);

  const handlePostpone = useCallback(async (days: number) => {
    if (!currentTask || isActing) return;
    setIsActing(true);
    const newDueDate = addDays(days);
    const prevDueDate = currentTask.dueDate;
    setHistory((h) => [...h, { type: 'postpone', taskId: currentTask.id, prevDueDate, newDueDate }]);
    setPostponed((p) => p + 1);
    await updateTask(currentTask.id, { dueDate: newDueDate }, user.id);
    setIsActing(false);
    advance();
  }, [currentTask, isActing, updateTask, user.id, advance]);

  const handleSkip = useCallback(() => {
    if (!currentTask || isActing) return;
    setHistory((h) => [...h, { type: 'skip' }]);
    setSkipped((s) => s + 1);
    advance();
  }, [currentTask, isActing, advance]);

  const handleUndo = useCallback(async () => {
    if (history.length === 0 || isActing) return;
    setIsActing(true);
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));

    if (last.type === 'done') {
      setDone((d) => Math.max(0, d - 1));
      await updateTask(last.taskId, { status: last.prevStatus }, user.id);
    } else if (last.type === 'postpone') {
      setPostponed((p) => Math.max(0, p - 1));
      await updateTask(last.taskId, { dueDate: last.prevDueDate }, user.id);
    } else {
      setSkipped((s) => Math.max(0, s - 1));
    }

    setIndex((i) => Math.max(0, i - 1));
    setFinished(false);
    setIsActing(false);
  }, [history, isActing, updateTask, user.id]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-orange-500/15 flex items-center justify-center">
            <Flame className="w-4 h-4 text-orange-500" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Task Burn</h2>
            {!finished && total > 0 && (
              <p className="text-xs text-muted-foreground">{index + 1} of {total}</p>
            )}
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Progress bar */}
      {!finished && total > 0 && (
        <div className="h-1 bg-muted shrink-0">
          <div
            className="h-full bg-orange-500 transition-all duration-300"
            style={{ width: `${((index) / total) * 100}%` }}
          />
        </div>
      )}

      {/* Body */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 overflow-hidden">
        {finished ? (
          <BurnSummary
            total={total}
            done={done}
            postponed={postponed}
            skipped={skipped}
            onClose={onClose}
          />
        ) : total === 0 ? (
          <div className="text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-green-500/10 flex items-center justify-center mx-auto">
              <Check className="w-7 h-7 text-green-500" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">All clear!</h3>
            <p className="text-sm text-muted-foreground">No tasks due today. Enjoy it.</p>
            <button
              onClick={onClose}
              className="mt-2 px-5 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
            >
              Back to Home
            </button>
          </div>
        ) : currentTask ? (
          <div className="w-full max-w-sm flex flex-col gap-5">
            {/* Task card */}
            <div className="bg-card border border-border rounded-2xl p-5 shadow-lg space-y-3">
              {/* Priority + category */}
              <div className="flex items-center gap-2">
                {currentTask.priority && (
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${PRIORITY_STYLES[currentTask.priority]?.dot ?? 'bg-muted-foreground'}`} />
                    <span className={`text-xs font-semibold capitalize ${PRIORITY_STYLES[currentTask.priority]?.label ?? 'text-muted-foreground'}`}>
                      {currentTask.priority}
                    </span>
                  </div>
                )}
                {currentTask.category && (
                  <>
                    <span className="text-muted-foreground/40 text-xs">·</span>
                    <span className="text-xs text-muted-foreground">{currentTask.category}</span>
                  </>
                )}
              </div>

              {/* Title */}
              <h3 className="text-lg font-semibold text-foreground leading-snug">{currentTask.title}</h3>

              {/* Notes preview */}
              {currentTask.notes && (
                <p className="text-sm text-muted-foreground line-clamp-2">{currentTask.notes}</p>
              )}

              {/* Meta row */}
              <div className="flex items-center gap-3 pt-1">
                {currentTask.dueDate && currentTask.dueDate !== 'No due date' && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {currentTask.dueDate.slice(0, 10) < new Date().toISOString().slice(0, 10)
                      ? <span className="text-red-500 font-medium">Overdue · {currentTask.dueDate.slice(0, 10)}</span>
                      : <span>{currentTask.dueDate.slice(0, 10)}</span>
                    }
                  </div>
                )}
                {currentTask.meetingId && getMeeting(currentTask.meetingId) && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <span>·</span>
                    <span className="truncate max-w-[120px]">{getMeeting(currentTask.meetingId)?.title}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex gap-3">
              {/* Done */}
              <button
                onClick={handleDone}
                disabled={isActing}
                className="flex-1 flex flex-col items-center gap-1.5 py-4 rounded-2xl bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 hover:border-green-500/40 transition-all active:scale-95 disabled:opacity-50"
              >
                <Check className="w-6 h-6 text-green-500" />
                <span className="text-xs font-semibold text-green-500">Done</span>
              </button>

              {/* Postpone */}
              <div className="flex-1 relative">
                <button
                  onClick={() => setPostponeOpen((v) => !v)}
                  disabled={isActing}
                  className="w-full flex flex-col items-center gap-1.5 py-4 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 hover:border-amber-500/40 transition-all active:scale-95 disabled:opacity-50"
                >
                  <div className="flex items-center gap-1">
                    <Clock className="w-6 h-6 text-amber-500" />
                    <ChevronDown className={`w-3.5 h-3.5 text-amber-500 transition-transform ${postponeOpen ? 'rotate-180' : ''}`} />
                  </div>
                  <span className="text-xs font-semibold text-amber-500">Postpone</span>
                </button>

                {/* Postpone dropdown */}
                {postponeOpen && (
                  <div className="absolute bottom-full mb-2 left-0 right-0 bg-popover border border-border rounded-xl shadow-xl overflow-hidden z-10">
                    {POSTPONE_OPTIONS.map((opt) => (
                      <button
                        key={opt.days}
                        onClick={() => handlePostpone(opt.days)}
                        className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-accent transition-colors flex items-center justify-between"
                      >
                        <span>{opt.label}</span>
                        <span className="text-xs text-muted-foreground">{addDays(opt.days)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Skip */}
              <button
                onClick={handleSkip}
                disabled={isActing}
                className="flex-1 flex flex-col items-center gap-1.5 py-4 rounded-2xl bg-muted hover:bg-accent border border-border transition-all active:scale-95 disabled:opacity-50"
              >
                <SkipForward className="w-6 h-6 text-muted-foreground" />
                <span className="text-xs font-semibold text-muted-foreground">Skip</span>
              </button>
            </div>

            {/* Undo */}
            {history.length > 0 && (
              <button
                onClick={handleUndo}
                disabled={isActing}
                className="flex items-center justify-center gap-1.5 py-2 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Undo last action
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
