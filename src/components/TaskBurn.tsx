import { useState, useEffect, useCallback, useMemo } from 'react';
import { X, Check, SkipForward, Clock, ChevronDown, Flame, RotateCcw, Trophy, ArrowRight, Trash2 } from 'lucide-react';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useKanbanColumnsStore, useKanbanColumns, type KanbanColumn } from '@/store/useKanbanColumnsStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import type { Task } from '@/store/types';

const POSTPONE_OPTIONS = [
  { label: 'Tomorrow', days: 1 },
  { label: '3 Days', days: 3 },
  { label: 'Next Week', days: 7 },
  { label: '2 Weeks', days: 14 },
  { label: 'Next Month', days: 30 },
];

const BULK_POSTPONE_OPTIONS = [
  { label: 'Tomorrow', days: 1 },
  { label: 'Next week', days: 7 },
];

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const PRIORITY_STYLES: Record<string, { dot: string; label: string }> = {
  high: { dot: 'bg-orange-500', label: 'text-orange-500' },
  medium: { dot: 'bg-yellow-500', label: 'text-yellow-500' },
  low: { dot: 'bg-blue-400', label: 'text-blue-400' },
};

type BurnAction =
  | { type: 'done'; taskId: string; prevStatus: Task['status'] }
  | { type: 'postpone'; taskId: string; prevDueDate: string; newDueDate: string }
  | { type: 'move'; taskId: string; prevStatus: Task['status']; newStatus: Task['status'] }
  | { type: 'skip' };

function LiveTally({
  done,
  moved,
  postponed,
  dropped,
  remaining,
  compact = false,
}: {
  done: number;
  moved: number;
  postponed: number;
  dropped: number;
  remaining: number;
  compact?: boolean;
}) {
  const items = [
    { label: 'Done', value: done, valueClass: 'text-success' },
    { label: 'Moved', value: moved, valueClass: 'text-primary' },
    { label: 'Postponed', value: postponed, valueClass: 'text-warning' },
    { label: 'Dropped', value: dropped, valueClass: 'text-destructive' },
    { label: 'Remaining', value: remaining, valueClass: 'text-foreground' },
  ];

  if (compact) {
    return (
      <div className="grid grid-cols-5 gap-1.5 rounded-xl border border-border bg-card/60 p-2">
        {items.map((item) => (
          <div key={item.label} className="rounded-lg bg-muted/70 px-1.5 py-2 text-center">
            <p className={`text-sm font-semibold ${item.valueClass}`}>{item.value}</p>
            <p className="text-[10px] text-muted-foreground">{item.label}</p>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-2">
      {items.map((item) => (
        <div key={item.label} className="flex items-center justify-between rounded-lg border border-border/70 bg-card/70 px-3 py-2">
          <span className="text-xs text-muted-foreground">{item.label}</span>
          <span className={`text-sm font-semibold ${item.valueClass}`}>{item.value}</span>
        </div>
      ))}
    </div>
  );
}

function UpNext({ tasks }: { tasks: Task[] }) {
  return (
    <div className="rounded-2xl border border-border bg-card/50 p-4 space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Up next</p>
      {tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Final task in queue.</p>
      ) : (
        <ul className="space-y-2">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-start gap-2 rounded-lg border border-border/70 bg-background/60 px-3 py-2">
              <span className={`mt-1 h-2 w-2 rounded-full shrink-0 ${PRIORITY_STYLES[task.priority]?.dot ?? 'bg-muted-foreground'}`} />
              <div className="min-w-0">
                <p className="text-sm text-foreground truncate">{task.title}</p>
                <p className="text-[11px] capitalize text-muted-foreground">{task.priority} priority</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BurnSummary({
  total,
  done,
  moved,
  postponed,
  dropped,
  skipped,
  onClose,
  onViewTasks,
}: {
  total: number;
  done: number;
  moved: number;
  postponed: number;
  dropped: number;
  skipped: number;
  onClose: () => void;
  onViewTasks: () => void;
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
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 w-full max-w-2xl">
        <div className="bg-success/10 rounded-xl p-3">
          <p className="text-xl font-bold text-success">{done}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Done</p>
        </div>
        <div className="bg-primary/10 rounded-xl p-3">
          <p className="text-xl font-bold text-primary">{moved}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Moved</p>
        </div>
        <div className="bg-warning/10 rounded-xl p-3">
          <p className="text-xl font-bold text-warning">{postponed}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Postponed</p>
        </div>
        <div className="bg-destructive/10 rounded-xl p-3">
          <p className="text-xl font-bold text-destructive">{dropped}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Dropped</p>
        </div>
        <div className="bg-muted rounded-xl p-3">
          <p className="text-xl font-bold text-muted-foreground">{skipped}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Skipped</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button
          onClick={onClose}
          className="px-6 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
        >
          Back to Home
        </button>
        <button
          onClick={onViewTasks}
          className="px-6 py-2.5 rounded-xl border border-border bg-card text-foreground text-sm font-semibold hover:bg-accent transition-colors"
        >
          View my tasks
        </button>
      </div>
    </div>
  );
}

interface TaskBurnProps {
  open: boolean;
  onClose: () => void;
  onNavigate?: (screen: string, meetingId?: string) => void;
}

export function TaskBurn({ open, onClose, onNavigate }: TaskBurnProps) {
  const { tasks, updateTask, deleteTask } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const { loadColumns } = useKanbanColumnsStore();
  const { getMeeting } = useMeetingStore();
  const { confettiOnComplete } = usePreferencesStore();

  const workspaceId = currentWorkspace()?.id ?? '';
  const columns = useKanbanColumns(workspaceId);
  const sortedColumns = useMemo(() => [...columns].sort((a, b) => a.position - b.position), [columns]);

  const [burnQueue, setBurnQueue] = useState<Task[]>([]);
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const [history, setHistory] = useState<BurnAction[]>([]);
  const [done, setDone] = useState(0);
  const [moved, setMoved] = useState(0);
  const [postponed, setPostponed] = useState(0);
  const [dropped, setDropped] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [finished, setFinished] = useState(false);
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [bulkPostponeOpen, setBulkPostponeOpen] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [isActing, setIsActing] = useState(false);

  useEffect(() => {
    if (!open) return;
    const ws = currentWorkspace();
    // Honor the home page's workspace scope toggle. 'all' burns across every
    // workspace; 'current' (default) restricts to the active workspace.
    const scope = (typeof window !== 'undefined'
      ? window.localStorage.getItem('queu-homefeed-workspace-scope')
      : null) === 'all' ? 'all' : 'current';
    const todayStr = new Date().toISOString().slice(0, 10);
    const queue = tasks
      .filter((t) => {
        if (t.status === 'completed') return false;
        if (scope === 'current' && ws?.id && t.workspaceId && t.workspaceId !== ws.id) return false;
        if (!t.dueDate || t.dueDate === 'No due date') return false;
        if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
        return t.dueDate.slice(0, 10) <= todayStr;
      })
      .sort((a, b) => {
        const order = { high: 0, medium: 1, low: 2 };
        return (order[a.priority as keyof typeof order] ?? 1) - (order[b.priority as keyof typeof order] ?? 1);
      });

    setBurnQueue(queue);
    setIndex(0);
    setStarted(false);
    setHistory([]);
    setDone(0);
    setMoved(0);
    setPostponed(0);
    setDropped(0);
    setSkipped(0);
    setFinished(false);
    setPostponeOpen(false);
    setMoveOpen(false);
    setBulkPostponeOpen(false);
    setConfirmDrop(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!workspaceId || workspaceId === 'default') return;
    void loadColumns(workspaceId);
  }, [open, workspaceId, loadColumns]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const currentTask = started ? burnQueue[index] : burnQueue[0];
  const total = burnQueue.length;
  const isLast = index >= total - 1;
  const overdueCount = burnQueue.filter((t) => t.dueDate.slice(0, 10) < todayStr).length;
  const dueTodayCount = total - overdueCount;
  const remaining = finished ? 0 : started ? Math.max(total - index, 0) : total;
  const upNext = useMemo(() => {
    if (!started) return burnQueue.slice(0, 4);
    return burnQueue.slice(index + 1, index + 5);
  }, [burnQueue, started, index]);

  const advance = useCallback(() => {
    if (isLast) {
      setFinished(true);
    } else {
      setIndex((i) => i + 1);
    }
    setPostponeOpen(false);
    setMoveOpen(false);
    setBulkPostponeOpen(false);
    setConfirmDrop(false);
  }, [isLast]);

  const handleDone = useCallback(async () => {
    if (!currentTask || isActing) return;
    setIsActing(true);
    const prevStatus = currentTask.status;
    setHistory((h) => [...h, { type: 'done', taskId: currentTask.id, prevStatus }]);
    setDone((d) => d + 1);
    await updateTask(currentTask.id, { status: 'completed' }, user.id);
    if (confettiOnComplete) {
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

  const handleMove = useCallback(async (column: KanbanColumn) => {
    if (!currentTask || isActing) return;
    setIsActing(true);
    const prevStatus = currentTask.status;
    const nextStatus = column.status_key as Task['status'];
    setHistory((h) => [...h, { type: 'move', taskId: currentTask.id, prevStatus, newStatus: nextStatus }]);
    setMoved((m) => m + 1);
    await updateTask(currentTask.id, { status: nextStatus }, user.id);
    setIsActing(false);
    advance();
  }, [currentTask, isActing, updateTask, user.id, advance]);

  const handleDropConfirm = useCallback(async () => {
    if (!currentTask || isActing) return;
    setIsActing(true);
    await deleteTask(currentTask.id, user.id);
    setDropped((d) => d + 1);
    setIsActing(false);
    advance();
  }, [currentTask, isActing, deleteTask, user.id, advance]);

  const handleBulkPostpone = useCallback(async (days: number) => {
    if (isActing || remaining === 0) return;
    setIsActing(true);
    const newDueDate = addDays(days);
    const remainingTasks = burnQueue.slice(started ? index : 0);
    await Promise.all(remainingTasks.map((task) => updateTask(task.id, { dueDate: newDueDate }, user.id)));
    setPostponed((p) => p + remainingTasks.length);
    setHistory([]);
    setFinished(true);
    setStarted(true);
    setBulkPostponeOpen(false);
    setPostponeOpen(false);
    setMoveOpen(false);
    setConfirmDrop(false);
    setIsActing(false);
  }, [isActing, remaining, burnQueue, started, index, updateTask, user.id]);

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
    } else if (last.type === 'move') {
      setMoved((m) => Math.max(0, m - 1));
      await updateTask(last.taskId, { status: last.prevStatus }, user.id);
    } else {
      setSkipped((s) => Math.max(0, s - 1));
    }

    setIndex((i) => Math.max(0, i - 1));
    setFinished(false);
    setIsActing(false);
  }, [history, isActing, updateTask, user.id]);

  const handleViewTasks = useCallback(() => {
    onNavigate?.('tasks');
    onClose();
  }, [onNavigate, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-background">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-orange-500/15 flex items-center justify-center">
            <Flame className="w-4 h-4 text-orange-500" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Task Burn</h2>
            {!finished && total > 0 && (
              <p className="text-xs text-muted-foreground">{started ? `${Math.min(index + 1, total)} of ${total}` : `0 of ${total}`}</p>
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

      {!finished && total > 0 && (
        <div className="h-1 bg-muted shrink-0">
          <div
            className="h-full bg-orange-500 transition-all duration-300"
            style={{ width: `${(started ? index / total : 0) * 100}%` }}
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        {finished ? (
          <BurnSummary
            total={total}
            done={done}
            moved={moved}
            postponed={postponed}
            dropped={dropped}
            skipped={skipped}
            onClose={onClose}
            onViewTasks={handleViewTasks}
          />
        ) : total === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-success/10 flex items-center justify-center mx-auto">
                <Check className="w-7 h-7 text-success" />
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
          </div>
        ) : !started ? (
          <div className="h-full flex items-center justify-center">
            <div className="w-full max-w-xl rounded-3xl border border-border bg-card/60 p-8 text-center space-y-6">
              <div className="w-16 h-16 rounded-2xl bg-orange-500/15 flex items-center justify-center mx-auto">
                <Flame className="w-8 h-8 text-orange-500" />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-bold text-foreground">Daily burn ritual</h3>
                <p className="text-sm text-muted-foreground">
                  <span className="font-semibold text-destructive">{overdueCount} overdue</span>
                  {' · '}
                  <span className="font-semibold text-foreground">{dueTodayCount} due today</span>
                </p>
              </div>
              <button
                onClick={() => setStarted(true)}
                className="px-6 py-3 rounded-xl bg-orange-500 text-white text-sm font-semibold hover:bg-orange-500/90 transition-colors"
              >
                Start burning 🔥
              </button>
            </div>
          </div>
        ) : currentTask ? (
          <div className="mx-auto w-full max-w-5xl">
            <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
              <div className="mx-auto w-full max-w-md space-y-4">
                <div className="lg:hidden">
                  <LiveTally
                    done={done}
                    moved={moved}
                    postponed={postponed}
                    dropped={dropped}
                    remaining={remaining}
                    compact
                  />
                </div>

                <div className="relative">
                  <button
                    onClick={() => {
                      setBulkPostponeOpen((v) => !v);
                      setPostponeOpen(false);
                      setMoveOpen(false);
                      setConfirmDrop(false);
                    }}
                    disabled={isActing}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card/60 px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-accent transition-colors disabled:opacity-50"
                  >
                    Postpone all {remaining} remaining
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${bulkPostponeOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {bulkPostponeOpen && (
                    <div className="absolute left-0 right-0 top-full mt-2 rounded-xl border border-border bg-popover shadow-xl z-20 overflow-hidden">
                      {BULK_POSTPONE_OPTIONS.map((opt) => (
                        <button
                          key={opt.days}
                          onClick={() => handleBulkPostpone(opt.days)}
                          className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-accent transition-colors flex items-center justify-between"
                        >
                          <span>{opt.label}</span>
                          <span className="text-xs text-muted-foreground">{addDays(opt.days)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-card border border-border rounded-2xl p-5 shadow-lg space-y-3">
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

                  <h3 className="text-lg font-semibold text-foreground leading-snug">{currentTask.title}</h3>

                  <div className="flex items-center gap-3 pt-1">
                    {currentTask.dueDate && currentTask.dueDate !== 'No due date' && (
                      <div className="flex items-center gap-1 text-xs">
                        <Clock className="w-3 h-3 text-muted-foreground" />
                        {currentTask.dueDate.slice(0, 10) < todayStr ? (
                          <span className="text-destructive font-medium">Overdue · {currentTask.dueDate.slice(0, 10)}</span>
                        ) : (
                          <span className="text-muted-foreground">{currentTask.dueDate.slice(0, 10)}</span>
                        )}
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

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <button
                    onClick={handleDone}
                    disabled={isActing}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-success/10 hover:bg-success/20 border border-success/20 hover:border-success/40 transition-all active:scale-[0.98] disabled:opacity-50"
                  >
                    <Check className="w-5 h-5 text-success" />
                    <span className="text-xs font-semibold text-success">Done</span>
                  </button>

                  <div className="relative">
                    <button
                      onClick={() => {
                        setPostponeOpen((v) => !v);
                        setMoveOpen(false);
                        setBulkPostponeOpen(false);
                        setConfirmDrop(false);
                      }}
                      disabled={isActing}
                      className="w-full flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-warning/10 hover:bg-warning/20 border border-warning/20 hover:border-warning/40 transition-all active:scale-[0.98] disabled:opacity-50"
                    >
                      <div className="flex items-center gap-1">
                        <Clock className="w-5 h-5 text-warning" />
                        <ChevronDown className={`w-3.5 h-3.5 text-warning transition-transform ${postponeOpen ? 'rotate-180' : ''}`} />
                      </div>
                      <span className="text-xs font-semibold text-warning">Postpone</span>
                    </button>

                    {postponeOpen && (
                      <div className="absolute left-0 right-0 bottom-full mb-2 bg-popover border border-border rounded-xl shadow-xl overflow-hidden z-20">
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

                  <button
                    onClick={handleSkip}
                    disabled={isActing}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-muted hover:bg-accent border border-border transition-all active:scale-[0.98] disabled:opacity-50"
                  >
                    <SkipForward className="w-5 h-5 text-muted-foreground" />
                    <span className="text-xs font-semibold text-muted-foreground">Skip</span>
                  </button>

                  <div className="relative">
                    <button
                      onClick={() => {
                        setMoveOpen((v) => !v);
                        setPostponeOpen(false);
                        setBulkPostponeOpen(false);
                        setConfirmDrop(false);
                      }}
                      disabled={isActing}
                      className="w-full flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-primary/10 hover:bg-primary/20 border border-primary/20 hover:border-primary/40 transition-all active:scale-[0.98] disabled:opacity-50"
                    >
                      <div className="flex items-center gap-1">
                        <ArrowRight className="w-5 h-5 text-primary" />
                        <ChevronDown className={`w-3.5 h-3.5 text-primary transition-transform ${moveOpen ? 'rotate-180' : ''}`} />
                      </div>
                      <span className="text-xs font-semibold text-primary">Move to</span>
                    </button>

                    {moveOpen && (
                      <div className="absolute left-0 right-0 bottom-full mb-2 bg-popover border border-border rounded-xl shadow-xl overflow-hidden z-20">
                        {sortedColumns.length > 0 ? (
                          sortedColumns.map((column) => (
                            <button
                              key={column.id}
                              onClick={() => handleMove(column)}
                              className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-accent transition-colors flex items-center gap-2"
                            >
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${column.color || 'bg-muted'}`} />
                              <span className="truncate">{column.name}</span>
                            </button>
                          ))
                        ) : (
                          <div className="px-4 py-3 text-sm text-muted-foreground">No workspace columns found.</div>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      setConfirmDrop(true);
                      setPostponeOpen(false);
                      setMoveOpen(false);
                      setBulkPostponeOpen(false);
                    }}
                    disabled={isActing}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-destructive/10 hover:bg-destructive/20 border border-destructive/20 hover:border-destructive/40 transition-all active:scale-[0.98] disabled:opacity-50"
                  >
                    <Trash2 className="w-5 h-5 text-destructive" />
                    <span className="text-xs font-semibold text-destructive">Drop</span>
                  </button>
                </div>

                {confirmDrop && (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 flex items-center justify-between gap-3">
                    <p className="text-xs text-destructive">Delete this task permanently?</p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setConfirmDrop(false)}
                        className="px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleDropConfirm}
                        disabled={isActing}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold text-destructive bg-destructive/10 hover:bg-destructive/20 transition-colors disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}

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

              <aside className="hidden lg:block space-y-4">
                <div className="rounded-2xl border border-border bg-card/50 p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Live tally</p>
                  <LiveTally
                    done={done}
                    moved={moved}
                    postponed={postponed}
                    dropped={dropped}
                    remaining={remaining}
                  />
                </div>
                <UpNext tasks={upNext} />
              </aside>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
