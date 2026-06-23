import { useEffect, useRef, useState } from 'react';
import Spinner from '@/components/ui/Spinner';
import { bestEffort } from '@/lib/bestEffort';
import {
  Brain, Plus, Zap, CheckSquare, StickyNote, ChevronDown, ChevronUp,
  Loader2, Check, Trash2, Edit2, ListChecks, Link2, Sparkles,
} from 'lucide-react';
import { useMeetingStore } from '@/store/useMeetingStore';
import { supabase } from '@/lib/supabase';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { EmptyState } from './ui/EmptyState';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { HorizonPicker } from './HorizonPicker';
import { useBrainDumpStore } from '@/store/useBrainDumpStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { brainDump, logActivity, type BrainDumpItem } from '@/lib/api';
import { toast } from 'sonner';
import { isoToDisplayLabel } from '@/lib/horizons';

export function BrainDumpPage() {
  const { sessions, isLoading, loadPending, updateItem, commitItem, deleteItem } = useBrainDumpStore();
  const { user } = useUserStore();
  const { workspaces, currentWorkspace } = useWorkspaceStore();
  const isPersonal = currentWorkspace()?.type === 'personal';
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const [expandedTranscripts, setExpandedTranscripts] = useState<Set<string>>(new Set());
  const [committingIds, setCommittingIds] = useState<Set<string>>(new Set());
  const [committingAll, setCommittingAll] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDueMenuOpen, setBulkDueMenuOpen] = useState(false);
  const [bulkDueCustomDate, setBulkDueCustomDate] = useState('');
  const [bulkDueBusy, setBulkDueBusy] = useState(false);
  const bulkDueMenuRef = useRef<HTMLDivElement | null>(null);
  // Track locally-saved items so they show greyed-out with Undo instead of vanishing
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (!bulkDueMenuRef.current) return;
      if (!bulkDueMenuRef.current.contains(event.target as Node)) {
        setBulkDueMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleMarkAllTasks = async (sessionId: string) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;
    const notes = session.brain_dump_items.filter((i) => !i.committed && i.type === 'note');
    await Promise.all(notes.map((i) => updateItem(i.id, { type: 'task' }, user.id)));
    toast.success(`Marked ${notes.length} item${notes.length !== 1 ? 's' : ''} as tasks`);
  };

  const handleBulkMarkTasks = async () => {
    const ids = Array.from(selectedIds);
    await Promise.all(ids.map((id) => updateItem(id, { type: 'task' }, user.id)));
    setSelectedIds(new Set());
    toast.success(`Marked ${ids.length} item${ids.length !== 1 ? 's' : ''} as tasks`);
  };

  const handleBulkCommit = async () => {
    const ids = Array.from(selectedIds);
    setSelectedIds(new Set());
    for (const id of ids) {
      const item = sessions.flatMap((s) => s.brain_dump_items).find((i) => i.id === id);
      setCommittingIds((s) => new Set(s).add(id));
      try {
        await commitItem(id, user.id);
        if (item) {
          void brainDump.audit({
            userId: user.id,
            workspaceId: item.workspace_id || wsId || 'default',
            source: 'brain_dump',
            sourceId: item.id,
            suggestion: item.title,
            action: 'accepted',
          }).catch(bestEffort('[BrainDump] suggestion analytics'));
        }
      } catch { /* continue */ }
      setCommittingIds((s) => { const n = new Set(s); n.delete(id); return n; });
    }
    toast.success(`Saved ${ids.length} item${ids.length !== 1 ? 's' : ''}`);
  };

  useEffect(() => {
    if (user.id) void loadPending(user.id);
  }, [user.id, loadPending]);

  const toggleTranscript = (sessionId: string) => {
    setExpandedTranscripts((prev) => {
      const next = new Set(prev);
      next.has(sessionId) ? next.delete(sessionId) : next.add(sessionId);
      return next;
    });
  };

  const handleCommit = async (itemId: string) => {
    const item = sessions.flatMap((s) => s.brain_dump_items).find((i) => i.id === itemId);
    setCommittingIds((s) => new Set(s).add(itemId));
    try {
      await commitItem(itemId, user.id);
      if (item) {
        void brainDump.audit({
          userId: user.id,
          workspaceId: item.workspace_id || wsId || 'default',
          source: 'brain_dump',
          sourceId: item.id,
          suggestion: item.title,
          action: 'accepted',
        }).catch(bestEffort('[BrainDump] suggestion analytics'));
      }
      // Mark as saved locally (stays visible but greyed)
      setSavedIds((s) => new Set(s).add(itemId));
    } catch {
      toast.error('Failed to save item');
    } finally {
      setCommittingIds((s) => { const n = new Set(s); n.delete(itemId); return n; });
    }
  };

  const handleUndo = async (itemId: string) => {
    await deleteItem(itemId, user.id);
    setSavedIds((s) => { const n = new Set(s); n.delete(itemId); return n; });
    toast('Item restored to inbox');
  };

  const handleLinkToMeeting = async (itemId: string, meetingId: string, meetingTitle: string) => {
    // Save as a pre-meeting note in the notes table
    const item = sessions.flatMap((s) => s.brain_dump_items).find((i) => i.id === itemId);
    if (!item) return;
    const noteWorkspaceId = currentWorkspace()?.id ?? wsId ?? 'default';
    const noteTitle = item.title?.trim() || item.description?.split('\n')[0]?.trim() || 'Brain Dump Note';
    const { error } = await supabase.from('notes').insert({
      user_id: user.id,
      workspace_id: noteWorkspaceId,
      meeting_id: meetingId,
      type: 'note',
      title: noteTitle,
      content: item.description || item.title || '',
    });
    if (error) { toast.error('Failed to link to meeting'); return; }
    void logActivity({
      workspaceId: noteWorkspaceId,
      eventType: 'note_created',
      entityTitle: noteTitle,
      projectId: null,
    });
    await deleteItem(itemId, user.id);
    toast.success(`Linked to "${meetingTitle}" as a pre-meeting note`);
  };

  const handleCommitAll = async () => {
    const allPending = sessions.flatMap((s) => s.brain_dump_items.filter((i) => !i.committed));
    if (!allPending.length) return;
    setCommittingAll(true);
    try {
      for (const item of allPending) {
        await commitItem(item.id, user.id);
        void brainDump.audit({
          userId: user.id,
          workspaceId: item.workspace_id || wsId || 'default',
          source: 'brain_dump',
          sourceId: item.id,
          suggestion: item.title,
          action: 'accepted',
        }).catch(bestEffort('[BrainDump] suggestion analytics'));
      }
      toast.success(`Saved ${allPending.length} item${allPending.length !== 1 ? 's' : ''}!`);
    } catch {
      toast.error('Some items failed to save');
    } finally {
      setCommittingAll(false);
    }
  };

  const getBulkDueDate = (preset: 'today' | 'tomorrow' | 'this_week' | 'next_week') => {
    const now = new Date();
    const addDays = (base: Date, days: number) => new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
    const toISO = (d: Date) => d.toISOString().slice(0, 10);

    if (preset === 'today') return toISO(now);
    if (preset === 'tomorrow') return toISO(addDays(now, 1));

    const daysUntilFriday = (5 - now.getDay() + 7) % 7;
    const thisFriday = addDays(now, daysUntilFriday);
    if (preset === 'this_week') return toISO(thisFriday);
    return toISO(addDays(thisFriday, 7));
  };

  const applyBulkDueDate = async (dueDate: string | null) => {
    const allPending = sessions.flatMap((s) => s.brain_dump_items.filter((i) => !i.committed));
    if (!allPending.length) return;

    setBulkDueBusy(true);
    setBulkDueMenuOpen(false);

    let updated = 0;
    try {
      for (const item of allPending) {
        try {
          await updateItem(item.id, { due_date: dueDate, due_date_source: 'manual' }, user.id);
          updated += 1;
        } catch (err) {
          console.error('[BrainDumpPage] bulk due update failed:', err);
        }
      }

      if (updated > 0) {
        toast.success(`Updated ${updated} item${updated !== 1 ? 's' : ''}`);
      } else {
        toast.error('Failed to update items');
      }
    } finally {
      setBulkDueBusy(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    const item = sessions.flatMap((s) => s.brain_dump_items).find((i) => i.id === itemId);
    if (item) {
      void brainDump.audit({
        userId: user.id,
        workspaceId: item.workspace_id || wsId || 'default',
        source: 'brain_dump',
        sourceId: item.id,
        suggestion: item.title,
        action: 'rejected',
      }).catch(bestEffort('[BrainDump] suggestion analytics'));
    }
    await deleteItem(itemId, user.id);
    toast('Item removed');
  };

  const allPendingItems = sessions.flatMap((s) => s.brain_dump_items.filter((i) => !i.committed));

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner size="lg" label="Loading brain dump" />
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <EmptyState
          icon={Brain}
          title="Your inbox is clear"
          description={
            isPersonal
              ? 'Voice or type whatever\'s rattling around — recipes to try, errands, ideas. AI sorts them into tasks and notes for you to review.'
              : 'Voice or type whatever\'s on your mind — half-formed action items, ideas, things to follow up on. AI sorts them into tasks and notes for you to review.'
          }
          primaryAction={{ label: 'New Brain Dump', onClick: () => window.dispatchEvent(new Event('open-brain-dump')), icon: Plus }}
        />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Zap className="w-6 h-6 text-yellow-500" />
            Brain Dump
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            {allPendingItems.length} item{allPendingItems.length !== 1 ? 's' : ''} waiting to be committed
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {selectedIds.size > 0 && (
            <>
              <Button size="sm" variant="outline" onClick={handleBulkMarkTasks}>
                <CheckSquare className="w-3.5 h-3.5 mr-1.5" />Mark as Tasks ({selectedIds.size})
              </Button>
              <Button size="sm" onClick={handleBulkCommit}>
                <Check className="w-3.5 h-3.5 mr-1.5" />Save Selected ({selectedIds.size})
              </Button>
            </>
          )}
          {selectedIds.size === 0 && allPendingItems.length > 1 && (
            <Button onClick={handleCommitAll} disabled={committingAll}>
              {committingAll
                ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</>
                : <><Check className="w-4 h-4 mr-2" />Commit All</>
              }
            </Button>
          )}
          {allPendingItems.length > 0 && (
            <div className="relative" ref={bulkDueMenuRef}>
              <Button
                variant="outline"
                onClick={() => setBulkDueMenuOpen((v) => !v)}
                disabled={bulkDueBusy}
              >
                <ChevronDown className="w-4 h-4 mr-2" />Set due for all pending
              </Button>
              {bulkDueMenuOpen && (
                <div className="absolute right-0 top-full mt-2 z-50 w-64 rounded-xl border border-border bg-popover p-2 shadow-xl">
                  <div className="space-y-1">
                    {([
                      ['today', 'Today'],
                      ['tomorrow', 'Tomorrow'],
                      ['this_week', 'End of this week'],
                      ['next_week', 'End of next week'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                        onClick={() => void applyBulkDueDate(getBulkDueDate(key))}
                      >
                        {label}
                      </button>
                    ))}
                    <div className="rounded-md px-3 py-2">
                      <p className="mb-1 text-xs font-medium text-muted-foreground">Custom date</p>
                      <div className="flex items-center gap-2">
                        <input
                          type="date"
                          value={bulkDueCustomDate}
                          onChange={(e) => setBulkDueCustomDate(e.target.value)}
                          className="h-9 flex-1 rounded-md border border-border bg-background px-2 text-sm"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => bulkDueCustomDate && void applyBulkDueDate(bulkDueCustomDate)}
                          disabled={!bulkDueCustomDate || bulkDueBusy}
                        >
                          Apply
                        </Button>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="w-full rounded-md px-3 py-2 text-left text-sm text-destructive hover:bg-destructive/10"
                      onClick={() => void applyBulkDueDate(null)}
                    >
                      Clear all dates
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sessions */}
      <div className="space-y-8">
        {sessions.map((session) => {
          // Show pending items + locally-saved items (greyed) together
          const pending = session.brain_dump_items.filter((i) => !i.committed);
          const recentlySaved = session.brain_dump_items.filter((i) => i.committed && savedIds.has(i.id));
          if (!pending.length && !recentlySaved.length) return null;

          const transcriptExpanded = expandedTranscripts.has(session.id);
          const tasks = pending.filter((i) => i.type === 'task');
          const notes = pending.filter((i) => i.type === 'note');

          return (
            <div key={session.id}>
              {/* Transcript toggle */}
              <button
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-4 w-full text-left"
                onClick={() => toggleTranscript(session.id)}
              >
                {transcriptExpanded
                  ? <ChevronUp className="w-4 h-4 flex-shrink-0" />
                  : <ChevronDown className="w-4 h-4 flex-shrink-0" />}
                <span className="font-medium">Transcript</span>
                <span className="text-xs text-muted-foreground/60 ml-auto">
                  {new Date(session.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                </span>
              </button>
              {transcriptExpanded && (
                <div className="mb-5 p-4 bg-muted/30 rounded-xl border border-border/50 text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                  {session.transcript}
                </div>
              )}

              {/* Tasks */}
              {tasks.length > 0 && (
                <div className="mb-5">
                  <div className="flex items-center gap-2 mb-3">
                    <CheckSquare className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Tasks</h3>
                    <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{tasks.length}</span>
                  </div>
                  <div className="space-y-3">
                    {tasks.map((item) => (
                      <div key={item.id} className="flex items-start gap-2">
                        <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleSelect(item.id)} className="mt-4 w-4 h-4 accent-primary cursor-pointer flex-shrink-0" />
                        <div className="flex-1">
                          <BrainDumpItemCard
                            item={item}
                            workspaces={workspaces}
                            defaultWorkspaceId={wsId}
                            isCommitting={committingIds.has(item.id)}
                            isEditing={editingId === item.id}
                            isSaved={savedIds.has(item.id)}
                            onEdit={() => setEditingId(editingId === item.id ? null : item.id)}
                            onCommit={() => void handleCommit(item.id)}
                            onDelete={() => void handleDelete(item.id)}
                            onUndo={() => void handleUndo(item.id)}
                            onUpdate={(updates) => updateItem(item.id, updates, user.id)}
                            onEditDone={() => setEditingId(null)}
                            onLinkToMeeting={(meetingId, meetingTitle) => void handleLinkToMeeting(item.id, meetingId, meetingTitle)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Notes */}
              {notes.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <StickyNote className="w-4 h-4 text-blue-400" />
                    <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Notes</h3>
                    <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{notes.length}</span>
                    <button
                      onClick={() => void handleMarkAllTasks(session.id)}
                      className="ml-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors"
                      title="Mark all notes as tasks"
                    >
                      <ListChecks className="w-3.5 h-3.5" />Mark all as tasks
                    </button>
                  </div>
                  <div className="space-y-3">
                    {notes.map((item) => (
                      <div key={item.id} className="flex items-start gap-2">
                        <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleSelect(item.id)} className="mt-4 w-4 h-4 accent-primary cursor-pointer flex-shrink-0" />
                        <div className="flex-1">
                          <BrainDumpItemCard
                            item={item}
                            workspaces={workspaces}
                            defaultWorkspaceId={wsId}
                            isCommitting={committingIds.has(item.id)}
                            isEditing={editingId === item.id}
                            isSaved={savedIds.has(item.id)}
                            onEdit={() => setEditingId(editingId === item.id ? null : item.id)}
                            onCommit={() => void handleCommit(item.id)}
                            onDelete={() => void handleDelete(item.id)}
                            onUndo={() => void handleUndo(item.id)}
                            onUpdate={(updates) => updateItem(item.id, updates, user.id)}
                            onEditDone={() => setEditingId(null)}
                            onLinkToMeeting={(meetingId, meetingTitle) => void handleLinkToMeeting(item.id, meetingId, meetingTitle)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recently saved items (greyed out with Undo) */}
              {recentlySaved.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-border/50">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase">Just saved</p>
                  {recentlySaved.map((item) => (
                    <BrainDumpItemCard
                      key={item.id}
                      item={item}
                      workspaces={workspaces}
                      defaultWorkspaceId={wsId}
                      isCommitting={false}
                      isEditing={false}
                      isSaved
                      onEdit={() => {}}
                      onEditDone={() => {}}
                      onCommit={() => {}}
                      onDelete={() => void handleDelete(item.id)}
                      onUndo={() => void handleUndo(item.id)}
                      onUpdate={() => {}}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Item card ────────────────────────────────────────────────────────────────

interface Category { id: string; name: string; color: string; }

interface ItemCardProps {
  item: BrainDumpItem;
  workspaces: { id: string; name: string }[];
  defaultWorkspaceId: string;
  isCommitting: boolean;
  isEditing: boolean;
  isSaved?: boolean;
  onEdit: () => void;
  onEditDone: () => void;
  onCommit: () => void;
  onDelete: () => void;
  onUndo?: () => void;
  onUpdate: (updates: Partial<BrainDumpItem>) => void;
  onLinkToMeeting?: (meetingId: string, meetingTitle: string) => void;
}

function BrainDumpItemCard({
  item, workspaces, defaultWorkspaceId, isCommitting,
  isEditing, isSaved, onEdit, onEditDone, onCommit, onDelete, onUndo, onUpdate, onLinkToMeeting,
}: ItemCardProps) {
  const [localTitle, setLocalTitle] = useState(item.title);
  const [localDesc, setLocalDesc] = useState(item.description ?? '');
  const [originalTitle, setOriginalTitle] = useState(item.title);
  const [categories, setCategories] = useState<Category[]>([]);
  const [showLinkMenu, setShowLinkMenu] = useState(false);
  const { meetings } = useMeetingStore();
  const upcomingMeetings = meetings.filter((m) => !m.isPast).slice(0, 8);

  useEffect(() => {
    if (!isEditing || !defaultWorkspaceId) return;
    supabase.from('categories').select('id, name, color').eq('workspace_id', defaultWorkspaceId).order('name')
      .then(({ data }) => setCategories((data ?? []) as Category[]));
  }, [isEditing, defaultWorkspaceId]);

  const priorityColors: Record<string, string> = {
    high: 'bg-destructive/10 text-destructive border-destructive/20',
    medium: 'bg-warning/10 text-warning border-warning/20',
    low: 'bg-success/10 text-success border-success/20',
  };

  const handleSaveEdit = () => {
    const titleChanged = localTitle.trim() !== originalTitle.trim();
    void Promise.resolve(onUpdate({ title: localTitle, description: localDesc })).then(() => {
      if (titleChanged) {
        void brainDump.audit({
          userId: useUserStore.getState().user.id,
          workspaceId: item.workspace_id || defaultWorkspaceId,
          source: 'brain_dump',
          sourceId: item.id,
          suggestion: originalTitle,
          action: 'edited',
        }).catch(bestEffort('[BrainDump] suggestion analytics'));
      }
    }).catch(bestEffort('[BrainDump] suggestion analytics'));
    onEditDone();
  };

  return (
    <Card className={`p-4 border-l-4 transition-opacity ${
      isSaved
        ? 'border-l-success opacity-50'
        : item.type === 'task' ? 'border-l-primary' : 'border-l-info'
    }`}>
      {isEditing ? (
        <div className="space-y-3">
          {/* Type toggle */}
          <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg w-fit">
            <button
              onClick={() => onUpdate({ type: 'task' })}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${item.type === 'task' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground'}`}
            >
              <CheckSquare className="w-3 h-3" />Task
            </button>
            <button
              onClick={() => onUpdate({ type: 'note' })}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${item.type === 'note' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground'}`}
            >
              <StickyNote className="w-3 h-3" />Note
            </button>
          </div>

          <Input
            value={localTitle}
            aria-label="Title"
            onChange={(e) => setLocalTitle(e.target.value)}
            placeholder="Title"
            className="text-sm"
            autoFocus
          />

          <Input
            value={localDesc}
            aria-label="Description (optional)"
            onChange={(e) => setLocalDesc(e.target.value)}
            placeholder="Description (optional)"
            className="text-sm"
          />

          {item.type === 'task' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Priority</label>
                  <Select
                    value={item.priority ?? 'medium'}
                    onValueChange={(v: BrainDumpItem['priority']) => onUpdate({ priority: v })}
                  >
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Column</label>
                  <Select
                    value={item.status ?? 'backlog'}
                    onValueChange={(v) => onUpdate({ status: v })}
                  >
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="backlog">Backlog</SelectItem>
                      <SelectItem value="not-started">To Do</SelectItem>
                      <SelectItem value="in-progress">In Progress</SelectItem>
                      <SelectItem value="completed">Done</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Category</label>
                  <Select
                    value={item.category ?? '_none'}
                    onValueChange={(v) => onUpdate({ category: v === '_none' ? null : v })}
                  >
                    <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="None" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">No category</SelectItem>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.name}>
                          <div className="flex items-center gap-2">
                            <div className={`w-2.5 h-2.5 ${c.color} rounded-full`} />
                            {c.name}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Due</label>
                  <HorizonPicker
                    value={item.due_date ?? ''}
                    onChange={(v) => onUpdate({ due_date: v || null, due_date_source: 'manual' })}
                  />
                </div>
              </div>
            </div>
          )}

          {workspaces.length > 1 && (
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Workspace</label>
              <Select
                value={item.workspace_id || defaultWorkspaceId}
                onValueChange={(v) => onUpdate({ workspace_id: v })}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {workspaces.map((w) => (
                    <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex gap-2">
            <Button size="sm" onClick={handleSaveEdit} className="h-7 text-xs">Save</Button>
            <Button size="sm" variant="ghost" onClick={onEditDone} className="h-7 text-xs">Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            {!item.committed && !item.review_action && !item.reviewed_at && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-primary mb-1">
                <Sparkles className="w-3 h-3" />
                AI Suggestion
              </span>
            )}
            <p className="font-medium text-foreground text-sm">{item.title}</p>
            {item.description && (
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{item.description}</p>
            )}
            {item.type === 'task' && (
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {item.priority && (
                  <Badge variant="outline" className={`text-xs border ${priorityColors[item.priority]}`}>
                    {item.priority}
                  </Badge>
                )}
                {item.due_date && (
                  <>
                    <span className="text-xs text-muted-foreground">{isoToDisplayLabel(item.due_date)}</span>
                    {item.due_date_source === 'ai' && (
                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                        🤖 AI
                      </Badge>
                    )}
                    {item.due_date_source === 'default' && (
                      <span className="text-[10px] text-muted-foreground">Default</span>
                    )}
                    {item.due_date_source === 'manual' && (
                      <span className="text-[10px] text-muted-foreground">Manual</span>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => {
                setOriginalTitle(item.title);
                setLocalTitle(item.title);
                setLocalDesc(item.description ?? '');
                onEdit();
              }}
              aria-label="Edit"
              className="p-1.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted transition-colors"
              title="Edit"
            >
              <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              onClick={onDelete}
              aria-label="Discard"
              className="p-1.5 rounded text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10 transition-colors"
              title="Discard"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <div className="relative">
              <button
                onClick={() => setShowLinkMenu((v) => !v)}
                className="p-1.5 rounded text-muted-foreground/60 hover:text-info hover:bg-info/10 transition-colors"
                title="Link to a meeting as a pre-meeting note"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
              {showLinkMenu && (
                <div className="absolute right-0 bottom-8 bg-popover border border-border rounded-lg shadow-lg p-2 w-56 z-50">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase px-2 mb-1">Link to upcoming meeting</p>
                  {upcomingMeetings.length === 0 && (
                    <p className="text-xs text-muted-foreground/60 px-2 py-1">No upcoming meetings</p>
                  )}
                  {upcomingMeetings.map((m) => (
                    <button
                      key={m.id}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs text-foreground transition-colors"
                      onClick={() => { onLinkToMeeting?.(m.id, m.title); setShowLinkMenu(false); }}
                    >
                      <span className="font-medium">{m.title}</span>
                      <span className="text-muted-foreground/60 ml-1">{m.date}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {isSaved ? (
              <div className="flex items-center gap-1.5 ml-1">
                <span className="text-xs text-success flex items-center gap-1 font-medium">
                  <Check className="w-3 h-3" />Saved
                </span>
                <button
                  onClick={onUndo}
                  className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
                >
                  Undo
                </button>
              </div>
            ) : (
              <Button
                size="sm"
                className="h-7 px-3 text-xs ml-1"
                onClick={onCommit}
                disabled={isCommitting}
              >
                {isCommitting
                  ? <Loader2 className="w-3 h-3 animate-spin" />
                  : <><Check className="w-3 h-3 mr-1" />Save</>
                }
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
