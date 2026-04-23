import { useState, useEffect, useRef } from 'react';
import { Plus, Copy, Check, Edit, Trash2, ChevronDown, ChevronRight, FileText, Zap, X, Pin, PinOff, Search, Users, Globe, Lock } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { supabase } from '@/lib/supabase';
import { ConfirmDialog } from './ui/confirm-dialog';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { toast } from 'sonner';

type NoteType = 'note' | 'quick-copy';
type NoteVisibility = 'private' | 'workspace' | 'shared';

interface NoteShare {
  id: string;
  shared_type: 'member' | 'group';
  shared_with_id: string;
  name: string;   // denormalized for display
  color?: string; // for groups
}

interface Note {
  id: string;
  type: NoteType;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  is_pinned?: boolean;
  visibility: NoteVisibility;
  shares?: NoteShare[]; // hydrated client-side
}

interface WsMember { id: string; name: string; avatar: string | null; user_id: string; }
interface WsGroup  { id: string; name: string; color: string; }

// ─── Quick Copy Card ─────────────────────────────────────────────────────────

function VisibilityBadge({ note }: { note: Note }) {
  if (note.visibility === 'private') return null;
  if (note.visibility === 'workspace') return (
    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 border border-blue-500/20">
      <Globe className="w-2.5 h-2.5" />Workspace
    </span>
  );
  if (note.visibility === 'shared' && note.shares && note.shares.length > 0) return (
    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-500 border border-purple-500/20">
      <Users className="w-2.5 h-2.5" />{note.shares.length} {note.shares.length === 1 ? 'person' : 'people'}
    </span>
  );
  return null;
}

function QuickCopyCard({
  note,
  onEdit,
  onDelete,
  onTogglePin,
}: {
  note: Note;
  onEdit: (note: Note) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string, pinned: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(note.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Card className={`p-4 bg-card group ${note.is_pinned ? 'ring-1 ring-primary/30' : ''}`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {note.is_pinned && <Pin className="w-3 h-3 text-primary flex-shrink-0" />}
          <Zap className="w-4 h-4 text-yellow-500 flex-shrink-0" />
          <h3 className="font-medium text-foreground truncate">{note.title}</h3>
          <VisibilityBadge note={note} />
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <Button
            size="sm"
            variant={copied ? 'default' : 'outline'}
            className={`h-8 px-3 text-xs transition-all ${copied ? 'bg-green-500 border-green-500 text-white' : ''}`}
            onClick={handleCopy}
          >
            {copied ? (
              <><Check className="w-3 h-3 mr-1" />Copied!</>
            ) : (
              <><Copy className="w-3 h-3 mr-1" />Copy</>
            )}
          </Button>
          <button
            onClick={() => onTogglePin(note.id, !note.is_pinned)}
            className={`p-1.5 rounded transition-colors opacity-0 group-hover:opacity-100 ${
              note.is_pinned ? 'text-primary hover:bg-primary/10' : 'text-muted-foreground/40 hover:text-primary hover:bg-primary/10'
            }`}
            title={note.is_pinned ? 'Unpin' : 'Pin to top'}
          >
            {note.is_pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => onEdit(note)}
            className="p-1.5 rounded text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted transition-colors opacity-0 group-hover:opacity-100"
            title="Edit"
          >
            <Edit className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onDelete(note.id)}
            className="p-1.5 rounded text-muted-foreground/40 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors opacity-0 group-hover:opacity-100"
            title="Delete"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Content preview — full text, monospace for code/templates */}
      <pre className="text-sm text-muted-foreground whitespace-pre-wrap font-sans leading-relaxed bg-muted/30 rounded-lg p-3 max-h-40 overflow-y-auto">
        {note.content || <span className="text-muted-foreground/40 italic">No content yet</span>}
      </pre>
    </Card>
  );
}

// ─── Note Card ───────────────────────────────────────────────────────────────

function NoteCard({
  note,
  onEdit,
  onDelete,
}: {
  note: Note;
  onEdit: (note: Note) => void;
  onDelete: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const PREVIEW_LENGTH = 160;
  const isLong = note.content.length > PREVIEW_LENGTH;

  return (
    <Card className="p-4 bg-card group">
      <div className="flex items-start justify-between gap-3 mb-2">
        <button
          className="flex items-center gap-2 flex-1 min-w-0 text-left"
          onClick={() => setExpanded((e) => !e)}
        >
          <FileText className="w-4 h-4 text-blue-400 flex-shrink-0" />
          <h3 className="font-medium text-foreground truncate">{note.title}</h3>
          <VisibilityBadge note={note} />
          {isLong && (
            expanded
              ? <ChevronDown className="w-4 h-4 text-muted-foreground/60 flex-shrink-0" />
              : <ChevronRight className="w-4 h-4 text-muted-foreground/60 flex-shrink-0" />
          )}
        </button>
        <div className="flex items-center gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={() => onEdit(note)}
            className="p-1.5 rounded text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted transition-colors"
            title="Edit"
          >
            <Edit className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onDelete(note.id)}
            className="p-1.5 rounded text-muted-foreground/40 hover:text-red-500 hover:bg-red-50 transition-colors"
            title="Delete"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {note.content && (
        <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
          {expanded || !isLong
            ? note.content
            : note.content.slice(0, PREVIEW_LENGTH) + '…'}
        </p>
      )}

      {isLong && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="text-xs text-primary hover:underline mt-1"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </Card>
  );
}

// ─── Create / Edit Dialog ────────────────────────────────────────────────────

interface NoteDialogProps {
  open: boolean;
  onClose: () => void;
  initial?: Note | null;
  defaultType?: NoteType;
  onSaved: () => void;
  workspaceId: string;
  userId: string;
  wsMembers: WsMember[];
  wsGroups: WsGroup[];
}

function NoteDialog({ open, onClose, initial, defaultType = 'note', onSaved, workspaceId, userId, wsMembers, wsGroups }: NoteDialogProps) {
  const [type, setType] = useState<NoteType>(initial?.type ?? defaultType);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [content, setContent] = useState(initial?.content ?? '');
  const [visibility, setVisibility] = useState<NoteVisibility>(initial?.visibility ?? 'private');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  // Reset when dialog opens
  useEffect(() => {
    if (open) {
      setType(initial?.type ?? defaultType);
      setTitle(initial?.title ?? '');
      setContent(initial?.content ?? '');
      setVisibility(initial?.visibility ?? 'private');
      // Pre-populate shares from existing note
      if (initial?.shares) {
        setSelectedMemberIds(initial.shares.filter((s) => s.shared_type === 'member').map((s) => s.shared_with_id));
        setSelectedGroupIds(initial.shares.filter((s) => s.shared_type === 'group').map((s) => s.shared_with_id));
      } else {
        setSelectedMemberIds([]);
        setSelectedGroupIds([]);
      }
      setTimeout(() => titleRef.current?.focus(), 50);
    }
  }, [open, initial, defaultType]);

  const toggleMember = (id: string) => setSelectedMemberIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const toggleGroup  = (id: string) => setSelectedGroupIds((p)  => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    const effectiveVisibility: NoteVisibility =
      visibility === 'shared' && selectedMemberIds.length === 0 && selectedGroupIds.length === 0
        ? 'private'  // nothing selected → treat as private
        : visibility;

    try {
      if (initial) {
        const { error } = await supabase
          .from('notes')
          .update({ type, title: title.trim(), content, visibility: effectiveVisibility, updated_at: new Date().toISOString() })
          .eq('id', initial.id);
        if (error) throw error;

        // Re-sync shares: delete all then re-insert
        if (effectiveVisibility === 'shared') {
          await supabase.from('note_shares').delete().eq('note_id', initial.id);
          const rows = [
            ...selectedMemberIds.map((id) => ({ note_id: initial.id, shared_type: 'member', shared_with_id: id })),
            ...selectedGroupIds.map((id)  => ({ note_id: initial.id, shared_type: 'group',  shared_with_id: id })),
          ];
          if (rows.length > 0) await supabase.from('note_shares').insert(rows);
        } else {
          await supabase.from('note_shares').delete().eq('note_id', initial.id);
        }
        toast.success('Note updated');
      } else {
        const { data, error } = await supabase
          .from('notes')
          .insert({ user_id: userId, workspace_id: workspaceId, type, title: title.trim(), content, visibility: effectiveVisibility })
          .select('id')
          .single();
        if (error) throw error;

        if (effectiveVisibility === 'shared' && data) {
          const noteId = (data as { id: string }).id;
          const rows = [
            ...selectedMemberIds.map((id) => ({ note_id: noteId, shared_type: 'member', shared_with_id: id })),
            ...selectedGroupIds.map((id)  => ({ note_id: noteId, shared_type: 'group',  shared_with_id: id })),
          ];
          if (rows.length > 0) await supabase.from('note_shares').insert(rows);
        }
        toast.success(type === 'quick-copy' ? 'Quick Copy created' : 'Note created');
      }

      onSaved();
      onClose();
    } catch {
      toast.error('Failed to save note');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? 'Edit' : 'New'} {type === 'quick-copy' ? 'Quick Copy' : 'Note'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Type toggle */}
          {!initial && (
            <div className="flex items-center gap-1 bg-muted p-1 rounded-lg w-fit">
              <button
                onClick={() => setType('note')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                  type === 'note' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground/80'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />Note
              </button>
              <button
                onClick={() => setType('quick-copy')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                  type === 'quick-copy' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground/80'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />Quick Copy
              </button>
            </div>
          )}

          <div>
            <label className="text-sm font-medium mb-1.5 block">Title</label>
            <Input
              ref={titleRef}
              placeholder={type === 'quick-copy' ? 'e.g., Slack Intro Template, Interview Script…' : 'e.g., Onboarding SOP, Q3 Strategy Notes…'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.shiftKey === false && !e.ctrlKey && titleRef.current?.blur()}
            />
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block">
              {type === 'quick-copy' ? 'Content to Copy' : 'Content'}
            </label>
            <Textarea
              placeholder={
                type === 'quick-copy'
                  ? 'Hey {name},\n\nThanks for applying…'
                  : 'Write your notes here…'
              }
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={type === 'quick-copy' ? 6 : 8}
              className={type === 'quick-copy' ? 'font-mono text-sm' : 'text-sm'}
            />
            {type === 'quick-copy' && (
              <p className="text-xs text-muted-foreground/60 mt-1">
                Tip: Use {'{'}<span>name</span>{'}'} style placeholders — they'll show up in the copied text as-is for you to fill in.
              </p>
            )}
          </div>

          {/* Visibility / sharing */}
          {(wsMembers.length > 0 || wsGroups.length > 0) && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Share with</label>
              <div className="flex gap-1 p-1 bg-muted rounded-lg mb-2">
                {(['private', 'workspace', 'shared'] as NoteVisibility[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVisibility(v)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      visibility === v ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {v === 'private'   && <><Lock className="w-3 h-3" />Just me</>}
                    {v === 'workspace' && <><Globe className="w-3 h-3" />Workspace</>}
                    {v === 'shared'    && <><Users className="w-3 h-3" />Specific</>}
                  </button>
                ))}
              </div>

              {visibility === 'shared' && (
                <div className="space-y-2">
                  {/* Members */}
                  {wsMembers.length > 0 && (
                    <div className="border border-border rounded-lg divide-y divide-border/50 max-h-32 overflow-y-auto">
                      {wsMembers.map((m) => {
                        const sel = selectedMemberIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleMember(m.id)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                              sel ? 'bg-primary/8' : 'hover:bg-muted/50'
                            }`}
                          >
                            <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center text-[9px] font-bold text-primary flex-shrink-0">
                              {m.name?.[0] ?? '?'}
                            </div>
                            <span className="text-sm flex-1">{m.name}</span>
                            {sel && <div className="w-3.5 h-3.5 rounded-full bg-primary flex-shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Groups */}
                  {wsGroups.length > 0 && (
                    <div className="border border-border rounded-lg divide-y divide-border/50">
                      {wsGroups.map((g) => {
                        const sel = selectedGroupIds.includes(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => toggleGroup(g.id)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                              sel ? 'bg-primary/8' : 'hover:bg-muted/50'
                            }`}
                          >
                            <div className={`w-4 h-4 rounded-md ${g.color} flex-shrink-0`} />
                            <span className="text-sm flex-1">{g.name}</span>
                            {sel && <div className="w-3.5 h-3.5 rounded-full bg-primary flex-shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedMemberIds.length === 0 && selectedGroupIds.length === 0 && (
                    <p className="text-xs text-amber-500">Select at least one person or group.</p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <Button onClick={handleSave} disabled={!title.trim() || saving} className="flex-1">
              {saving ? 'Saving…' : initial ? 'Save Changes' : `Create ${type === 'quick-copy' ? 'Quick Copy' : 'Note'}`}
            </Button>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main NotesView ──────────────────────────────────────────────────────────

interface NotesViewProps {
  openCreateOnMount?: boolean;
}

export function NotesView({ openCreateOnMount }: NotesViewProps = {}) {
  const { currentWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();
  const activeWorkspace = currentWorkspace();
  const workspaceId = activeWorkspace?.id ?? 'default';

  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(openCreateOnMount ?? false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [defaultType, setDefaultType] = useState<NoteType>('note');
  const [confirmDelete, setConfirmDelete] = useState<Note | null>(null);
  const [wsMembers, setWsMembers] = useState<WsMember[]>([]);
  const [wsGroups, setWsGroups] = useState<WsGroup[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const sq = searchQuery.toLowerCase();
  const filteredNotes = sq
    ? notes.filter((n) => n.title.toLowerCase().includes(sq) || n.content.toLowerCase().includes(sq))
    : notes;
  const pinnedQuickCopies = filteredNotes.filter((n) => n.type === 'quick-copy' && n.is_pinned);
  const unpinnedQuickCopies = filteredNotes.filter((n) => n.type === 'quick-copy' && !n.is_pinned);
  const quickCopies = filteredNotes.filter((n) => n.type === 'quick-copy');
  const regularNotes = filteredNotes.filter((n) => n.type === 'note');

  const load = async () => {
    // Load workspace members + groups for sharing UI
    const [membersRes, groupsRes] = await Promise.all([
      supabase.from('workspace_members').select('id, name, avatar, user_id').eq('workspace_id', workspaceId).eq('status', 'active').order('name'),
      supabase.from('workspace_groups').select('id, name, color').eq('workspace_id', workspaceId).order('name'),
    ]);
    const members = (membersRes.data ?? []) as WsMember[];
    const groups  = (groupsRes.data  ?? []) as WsGroup[];
    setWsMembers(members.filter((m) => m.user_id !== user.id)); // exclude self
    setWsGroups(groups);

    // Load notes: owned + shared with me
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('workspace_id', workspaceId)
      .is('meeting_id', null)
      .order('updated_at', { ascending: false });

    if (error) { console.error('[NotesView] load:', error); }
    const rawNotes = (data ?? []) as (Note & { visibility: NoteVisibility })[];

    // Hydrate shares for notes the user owns
    const ownedIds = rawNotes.filter((n) => !n.visibility || n.visibility).map((n) => n.id);
    let sharesMap: Record<string, NoteShare[]> = {};
    if (ownedIds.length > 0) {
      const { data: sharesData } = await supabase
        .from('note_shares')
        .select('id, note_id, shared_type, shared_with_id')
        .in('note_id', ownedIds);
      for (const s of sharesData ?? []) {
        const row = s as { id: string; note_id: string; shared_type: 'member' | 'group'; shared_with_id: string };
        const name = row.shared_type === 'member'
          ? (members.find((m) => m.id === row.shared_with_id)?.name ?? 'Unknown')
          : (groups.find((g) => g.id === row.shared_with_id)?.name ?? 'Unknown');
        const color = row.shared_type === 'group'
          ? (groups.find((g) => g.id === row.shared_with_id)?.color)
          : undefined;
        if (!sharesMap[row.note_id]) sharesMap[row.note_id] = [];
        sharesMap[row.note_id].push({ id: row.id, shared_type: row.shared_type, shared_with_id: row.shared_with_id, name, color });
      }
    }

    setNotes(rawNotes.map((n) => ({ ...n, shares: sharesMap[n.id] ?? [] })));
    setIsLoading(false);
  };

  useEffect(() => {
    setIsLoading(true);
    void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const handleEdit = (note: Note) => {
    setEditingNote(note);
    setShowDialog(true);
  };

  const handleDelete = (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (note) setConfirmDelete(note);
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
      // revert
      setNotes((prev) => prev.map((n) => n.id === id ? { ...n, is_pinned: !pinned } : n));
      toast.error('Failed to pin note');
    }
  };

  const openCreate = (type: NoteType) => {
    setEditingNote(null);
    setDefaultType(type);
    setShowDialog(true);
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-3 mb-8">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
          <input
            type="text"
            placeholder="Search notes and quick copies…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-foreground">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Notes</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {activeWorkspace?.name ?? 'Workspace'} · {notes.length} note{notes.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => openCreate('quick-copy')}>
            <Zap className="w-4 h-4 mr-2 text-yellow-500" />
            New Quick Copy
          </Button>
          <Button onClick={() => openCreate('note')}>
            <Plus className="w-4 h-4 mr-2" />
            New Note
          </Button>
        </div>
        </div>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-16">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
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
        <div className="text-center py-16">
          <FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
          <h3 className="font-semibold text-muted-foreground mb-2">No notes yet</h3>
          <p className="text-sm text-muted-foreground/60 mb-6 max-w-sm mx-auto">
            Notes keep your long-form context here. Quick Copies are your reusable Slack messages, templates, and scripts — one click to copy.
          </p>
          <div className="flex items-center gap-3 justify-center">
            <Button variant="outline" onClick={() => openCreate('quick-copy')}>
              <Zap className="w-4 h-4 mr-2 text-yellow-500" />New Quick Copy
            </Button>
            <Button onClick={() => openCreate('note')}>
              <Plus className="w-4 h-4 mr-2" />New Note
            </Button>
          </div>
        </div>
      )}

      {/* Pinned Quick Copies */}
      {pinnedQuickCopies.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <Pin className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground/80 uppercase tracking-wide">Pinned</h2>
            <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{pinnedQuickCopies.length}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pinnedQuickCopies.map((note) => (
              <QuickCopyCard key={note.id} note={note} onEdit={handleEdit} onDelete={handleDelete} onTogglePin={togglePin} />
            ))}
          </div>
        </div>
      )}

      {/* Quick Copies section */}
      {quickCopies.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-yellow-500" />
            <h2 className="text-sm font-semibold text-foreground/80 uppercase tracking-wide">Quick Copy</h2>
            <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{unpinnedQuickCopies.length}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {unpinnedQuickCopies.map((note) => (
              <QuickCopyCard key={note.id} note={note} onEdit={handleEdit} onDelete={handleDelete} onTogglePin={togglePin} />
            ))}
          </div>
        </div>
      )}

      {/* Notes section */}
      {regularNotes.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <FileText className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-foreground/80 uppercase tracking-wide">Notes</h2>
            <span className="text-xs text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">{regularNotes.length}</span>
          </div>
          <div className="space-y-3">
            {regularNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                onEdit={handleEdit}
                onDelete={handleDelete}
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
    </div>
  );
}
