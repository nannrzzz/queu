// TODO(@levi 2026-05-13): Notes Pass N3 requires migration
// supabase/migrations/20260513_pass53_notes_project_category.sql to be run
// in production. project_id and category columns will be null until then.
import { useEffect, useMemo, useState } from 'react';
import { FileText, Pin, Plus, Search, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { useUIStore } from '@/store/useUIStore';
import { EmptyState } from '../ui/EmptyState';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { useWorkspaceReferenceData } from '@/hooks/useWorkspaceReferenceData';
import { NoteCard } from './NoteCard';
import { NoteDialog } from './NoteDialog';
import { NotesBulkBar } from './NotesBulkBar';
import { NotesHeader } from './NotesHeader';
import { QuickCopyCard } from './QuickCopyCard';
import type { Note, NoteShare, NoteType, NoteVisibility } from './types';

interface NotesViewProps {
  openCreateOnMount?: boolean;
}

export function NotesView({ openCreateOnMount }: NotesViewProps = {}) {
  const { currentWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();
  const activeWorkspace = currentWorkspace();
  const isPersonal = activeWorkspace?.type === 'personal';
  const workspaceId = activeWorkspace?.id ?? 'default';
  const workspaceName = activeWorkspace?.name ?? 'Workspace';

  const { members: wsMembers, categories, projects, groups: wsGroups, loaded } = useWorkspaceReferenceData(isPersonal ? null : workspaceId);
  const userIdToName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of wsMembers) {
      if (m.user_id) map[m.user_id] = m.name;
    }
    return map;
  }, [wsMembers]);
  const projectIdToName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) map[p.id] = p.name;
    return map;
  }, [projects]);

  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState<string | null>(null);
  const [showDialog, setShowDialog] = useState(openCreateOnMount ?? false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [defaultType, setDefaultType] = useState<NoteType>('note');
  const [confirmDelete, setConfirmDelete] = useState<Note | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState<string[] | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'mine' | 'shared' | 'pinned'>('all');
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pinnedTick, setPinnedTick] = useState(0);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(`queu:notes-filter:${workspaceId}`);
      if (stored === 'all' || stored === 'mine' || stored === 'shared' || stored === 'pinned') {
        setFilter(stored);
      } else {
        setFilter('all');
      }
    } catch {
      setFilter('all');
    }
  }, [workspaceId]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(`queu:notes-project-filter:${workspaceId}`);
      setProjectFilter(stored ? stored : null);
    } catch {
      setProjectFilter(null);
    }
  }, [workspaceId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(`queu:notes-filter:${workspaceId}`, filter);
    } catch {
      // ignore storage failures
    }
  }, [workspaceId, filter]);

  useEffect(() => {
    try {
      if (projectFilter) window.localStorage.setItem(`queu:notes-project-filter:${workspaceId}`, projectFilter);
      else window.localStorage.removeItem(`queu:notes-project-filter:${workspaceId}`);
    } catch {
      // ignore storage failures
    }
  }, [workspaceId, projectFilter]);

  const filterCounts = useMemo(() => ({
    all: notes.length,
    mine: notes.filter((n) => n.user_id === user.id).length,
    shared: notes.filter((n) => n.user_id && n.user_id !== user.id).length,
    pinned: notes.filter((n) => n.is_pinned === true).length,
  }), [notes, user.id]);

  // Pass 74 — sidebar project filter (useUIStore) is layered on top of the
  // existing local projectFilter chip filter so both can coexist (the chip
  // is going away in a follow-up pass; this keeps notes consistent with
  // every other view in the meantime).
  const sidebarProjectId = useUIStore((s) => s.selectedProjectId);
  const filteredByChip = notes.filter((n) => {
    if (filter === 'mine') return n.user_id === user.id;
    if (filter === 'shared') return n.user_id && n.user_id !== user.id;
    if (filter === 'pinned') return n.is_pinned === true;
    return true;
  })
    .filter((n) => projectFilter === null || n.project_id === projectFilter)
    .filter((n) => {
      if (sidebarProjectId === null) return true;
      if (sidebarProjectId === 'unassigned') return !n.project_id;
      return n.project_id === sidebarProjectId;
    });

  const sq = searchQuery.toLowerCase();
  const filteredNotes = sq
    ? filteredByChip.filter((n) => n.title.toLowerCase().includes(sq) || n.content.toLowerCase().includes(sq))
    : filteredByChip;
  const pinnedQuickCopies = filteredNotes.filter((n) => n.type === 'quick-copy' && n.is_pinned);
  const unpinnedQuickCopies = filteredNotes.filter((n) => n.type === 'quick-copy' && !n.is_pinned);
  const quickCopies = filteredNotes.filter((n) => n.type === 'quick-copy');
  const regularNotes = filteredNotes.filter((n) => n.type === 'note');
  const pinnedOrder = useMemo(() => {
    if (typeof window === 'undefined' || !workspaceId) return [] as string[];
    try {
      const raw = window.localStorage.getItem(`queu:notes-pinned-order:${workspaceId}`);
      return raw ? JSON.parse(raw) as string[] : [];
    } catch {
      return [] as string[];
    }
  }, [workspaceId, pinnedTick]);
  const orderedPinned = useMemo(() => {
    const ord = new Map(pinnedOrder.map((id, i) => [id, i]));
    return [...pinnedQuickCopies].sort((a, b) => {
      const ai = ord.has(a.id) ? ord.get(a.id)! : -1;
      const bi = ord.has(b.id) ? ord.get(b.id)! : -1;
      if (ai === -1 && bi === -1) return 0;
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
  }, [pinnedQuickCopies, pinnedOrder]);
  const sortedRegularNotes = [...regularNotes].sort((a, b) => {
    if (a.is_pinned && !b.is_pinned) return -1;
    if (!a.is_pinned && b.is_pinned) return 1;
    return 0;
  });

  const load = async () => {
    setIsLoading(true);
    setIsError(null);
    try {
      const { data, error } = await supabase
        .from('notes')
        .select('*')
        .eq('workspace_id', workspaceId)
        .is('meeting_id', null)
        .order('updated_at', { ascending: false });

      if (error) throw error;
      const rawNotes = (data ?? []) as (Note & { visibility: NoteVisibility })[];

      const sharedNoteIds = rawNotes
        .filter((n) => n.visibility === 'shared')
        .map((n) => n.id);

      const sharesMap: Record<string, NoteShare[]> = {};
      if (sharedNoteIds.length > 0) {
        const { data: sharesData, error: sharesError } = await supabase
          .from('note_shares')
          .select('id, note_id, shared_type, shared_with_id')
          .in('note_id', sharedNoteIds);
        if (sharesError) throw sharesError;
        for (const s of sharesData ?? []) {
          const row = s as { id: string; note_id: string; shared_type: 'member' | 'group'; shared_with_id: string };
          const name = row.shared_type === 'member'
            ? (wsMembers.find((m) => m.id === row.shared_with_id)?.name ?? 'Unknown')
            : (wsGroups.find((g) => g.id === row.shared_with_id)?.name ?? 'Unknown');
          const color = row.shared_type === 'group'
            ? (wsGroups.find((g) => g.id === row.shared_with_id)?.color)
            : undefined;
          if (!sharesMap[row.note_id]) sharesMap[row.note_id] = [];
          sharesMap[row.note_id].push({ id: row.id, shared_type: row.shared_type, shared_with_id: row.shared_with_id, name, color });
        }
      }

      setNotes(rawNotes.map((n) => ({ ...n, shares: sharesMap[n.id] ?? [] })));
    } catch (error) {
      console.error('[NotesView] load:', error);
      setIsError(error instanceof Error ? error.message : 'Failed to load notes.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isPersonal && !loaded) return;
    void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, loaded, isPersonal]);

  const handleEdit = (note: Note) => {
    setEditingNote(note);
    setShowDialog(true);
  };

  const handleDelete = (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (note) setConfirmDelete(note);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearBulk = () => {
    setBulkMode(false);
    setSelectedIds(new Set());
  };

  const handleToggleBulk = () => {
    setBulkMode((prev) => !prev);
    setSelectedIds(new Set());
  };

  const doDelete = async (id: string) => {
    const { error } = await supabase.from('notes').delete().eq('id', id);
    if (error) { toast.error('Failed to delete'); return; }
    toast.success('Deleted');
    await load();
  };

  const togglePin = async (id: string, pinned: boolean) => {
    setNotes((prev) => prev.map((n) => n.id === id ? { ...n, is_pinned: pinned } : n));
    const { error } = await supabase.from('notes').update({ is_pinned: pinned }).eq('id', id);
    if (error) {
      setNotes((prev) => prev.map((n) => n.id === id ? { ...n, is_pinned: !pinned } : n));
      toast.error('Failed to pin note');
    }
  };

  const handleDuplicate = async (note: Note) => {
    const { error } = await supabase
      .from('notes')
      .insert({
        user_id: user.id,
        workspace_id: workspaceId,
        type: note.type,
        title: `${note.title} (copy)`,
        content: note.content,
        visibility: 'private',
        project_id: note.project_id ?? null,
        category: note.category ?? null,
      });
    if (error) { toast.error('Failed to duplicate'); return; }
    toast.success('Duplicated');
    await load();
  };

  const moveTo = (id: string, direction: 'up' | 'down') => {
    const ids = orderedPinned.map((n) => n.id);
    const i = ids.indexOf(id);
    if (i < 0) return;
    const j = direction === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      window.localStorage.setItem(`queu:notes-pinned-order:${workspaceId}`, JSON.stringify(ids));
    } catch {
      // ignore storage failures
    }
    setPinnedTick((t) => t + 1);
  };

  const openCreate = (type: NoteType) => {
    setEditingNote(null);
    setDefaultType(type);
    setShowDialog(true);
  };

  const handleBulkDeleteRequest = () => {
    if (selectedIds.size === 0) return;
    setConfirmBulkDelete([...selectedIds]);
  };

  const handleBulkDelete = async () => {
    if (!confirmBulkDelete || confirmBulkDelete.length === 0) return;
    try {
      for (const id of confirmBulkDelete) {
        const { error } = await supabase.from('notes').delete().eq('id', id);
        if (error) throw error;
      }
      toast.success(`Deleted ${confirmBulkDelete.length} notes`);
      await load();
      clearBulk();
    } catch {
      toast.error('Failed to delete selected notes');
    } finally {
      setConfirmBulkDelete(null);
    }
  };

  const getSharedByName = (note: Note) => {
    if (!note.user_id || note.user_id === user.id) return null;
    return userIdToName[note.user_id] ?? 'Someone';
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <NotesHeader
        workspaceName={workspaceName}
        noteCount={notes.length}
        filter={filter}
        filterCounts={filterCounts}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onClearSearch={() => setSearchQuery('')}
        onFilterChange={setFilter}
        projects={projects}
        projectFilter={projectFilter}
        onProjectFilterChange={setProjectFilter}
        bulkMode={bulkMode}
        onToggleBulk={handleToggleBulk}
        onNewQuickCopy={() => openCreate('quick-copy')}
        onNewNote={() => openCreate('note')}
      />

      {isLoading && (
        <div className="flex items-center justify-center py-16">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {!isLoading && isError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
          <p className="text-sm text-destructive">{isError}</p>
          <button onClick={() => void load()} className="text-xs font-semibold text-primary hover:underline">
            Retry
          </button>
        </div>
      )}

      {!isLoading && searchQuery && filteredNotes.length === 0 && (
        <div className="text-center py-12">
          <Search className="w-10 h-10 text-muted-foreground/20 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">No notes match "{searchQuery}"</p>
          <button onClick={() => setSearchQuery('')} className="text-xs text-primary hover:underline mt-1">Clear search</button>
        </div>
      )}
      {!isLoading && notes.length === 0 && (
        <EmptyState
          icon={FileText}
          title="No notes yet"
          description={
            isPersonal
              ? 'Capture recipes, lists, journal entries, or anything you want to remember. Quick Copies are reusable templates — one tap to copy.'
              : 'Notes keep your long-form context here. Quick Copies are reusable templates — Slack messages, status updates, scripts.'
          }
          primaryAction={{ label: 'New Note', onClick: () => openCreate('note'), icon: Plus }}
          secondaryAction={{ label: 'New Quick Copy', onClick: () => openCreate('quick-copy'), icon: Zap }}
        />
      )}

      {bulkMode && selectedIds.size > 0 && (
        <NotesBulkBar count={selectedIds.size} onDelete={handleBulkDeleteRequest} onClear={clearBulk} />
      )}

      {pinnedQuickCopies.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <Pin className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground/80 uppercase tracking-wide">Pinned</h2>
            <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{pinnedQuickCopies.length}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {orderedPinned.map((note) => (
              <QuickCopyCard
                key={note.id}
                note={note}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onTogglePin={togglePin}
                onDuplicate={handleDuplicate}
                onMoveUp={() => moveTo(note.id, 'up')}
                onMoveDown={() => moveTo(note.id, 'down')}
                canMoveUp={orderedPinned.findIndex((n) => n.id === note.id) > 0}
                canMoveDown={orderedPinned.findIndex((n) => n.id === note.id) < orderedPinned.length - 1}
                sharedByName={getSharedByName(note)}
                projectName={note.project_id ? (projectIdToName[note.project_id] ?? null) : null}
                bulkMode={bulkMode}
                selected={selectedIds.has(note.id)}
                onToggleSelect={toggleSelect}
              />
            ))}
          </div>
        </div>
      )}

      {quickCopies.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-yellow-500" />
            <h2 className="text-sm font-semibold text-foreground/80 uppercase tracking-wide">Quick Copy</h2>
            <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{unpinnedQuickCopies.length}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {unpinnedQuickCopies.map((note) => (
              <QuickCopyCard
                key={note.id}
                note={note}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onTogglePin={togglePin}
                onDuplicate={handleDuplicate}
                sharedByName={getSharedByName(note)}
                projectName={note.project_id ? (projectIdToName[note.project_id] ?? null) : null}
                bulkMode={bulkMode}
                selected={selectedIds.has(note.id)}
                onToggleSelect={toggleSelect}
              />
            ))}
          </div>
        </div>
      )}

      {regularNotes.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <FileText className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-foreground/80 uppercase tracking-wide">Notes</h2>
            <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{regularNotes.length}</span>
          </div>
          <div className="space-y-3">
            {sortedRegularNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onTogglePin={togglePin}
                sharedByName={getSharedByName(note)}
                projectName={note.project_id ? (projectIdToName[note.project_id] ?? null) : null}
                bulkMode={bulkMode}
                selected={selectedIds.has(note.id)}
                onToggleSelect={toggleSelect}
              />
            ))}
          </div>
        </div>
      )}

      <NoteDialog
        open={showDialog}
        onClose={() => { setShowDialog(false); setEditingNote(null); }}
        initial={editingNote}
        defaultType={defaultType}
        onSaved={load}
        workspaceId={workspaceId}
        userId={user.id}
        wsMembers={wsMembers}
        wsGroups={wsGroups}
        projects={projects}
        categories={categories}
      />

      <ConfirmDialog
        open={!!confirmDelete}
        title={`Delete "${confirmDelete?.title ?? 'this note'}"?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDelete) void doDelete(confirmDelete.id); setConfirmDelete(null); }}
        onCancel={() => setConfirmDelete(null)}
      />

      <ConfirmDialog
        open={!!confirmBulkDelete}
        title={`Delete ${confirmBulkDelete?.length ?? 0} selected notes?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleBulkDelete()}
        onCancel={() => setConfirmBulkDelete(null)}
      />
    </div>
  );
}
