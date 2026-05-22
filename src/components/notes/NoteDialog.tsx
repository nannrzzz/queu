import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Globe, Lock, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useMeetingStore } from '@/store/useMeetingStore';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import type { Category, Project } from '@/hooks/useWorkspaceReferenceData';
import type { Note, NoteType, NoteVisibility, WorkspaceGroup, WorkspaceMember } from './types';

const NoteEditor = lazy(() => import('./NoteEditor').then((m) => ({ default: m.NoteEditor })));

interface NoteDialogProps {
  open: boolean;
  onClose: () => void;
  initial?: Note | null;
  defaultType?: NoteType;
  onSaved: () => void;
  workspaceId: string;
  userId: string;
  wsMembers: WorkspaceMember[];
  wsGroups: WorkspaceGroup[];
  projects: Project[];
  categories: Category[];
}

export function NoteDialog({
  open,
  onClose,
  initial,
  defaultType = 'note',
  onSaved,
  workspaceId,
  userId,
  wsMembers,
  wsGroups,
  projects,
  categories,
}: NoteDialogProps) {
  const [type, setType] = useState<NoteType>(initial?.type ?? defaultType);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [content, setContent] = useState(initial?.content ?? '');
  const [visibility, setVisibility] = useState<NoteVisibility>(initial?.visibility ?? 'private');
  const [projectId, setProjectId] = useState<string | null>(initial?.project_id ?? null);
  const [category, setCategory] = useState<string | null>(initial?.category ?? null);
  const [meetingId, setMeetingId] = useState<string | null>(initial?.meeting_id ?? null);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const { getUpcoming } = useMeetingStore();

  useEffect(() => {
    if (open) {
      setType(initial?.type ?? defaultType);
      setTitle(initial?.title ?? '');
      setContent(initial?.content ?? '');
      setVisibility(initial?.visibility ?? 'private');
      setProjectId(initial?.project_id ?? null);
      setCategory(initial?.category ?? null);
      setMeetingId(initial?.meeting_id ?? null);
      if (initial?.shares) {
        setSelectedMemberIds(initial.shares.filter((s) => s.shared_type === 'member').map((s) => s.shared_with_id));
        setSelectedGroupIds(initial.shares.filter((s) => s.shared_type === 'group').map((s) => s.shared_with_id));
      } else {
        setSelectedMemberIds([]);
        setSelectedGroupIds([]);
      }
      setMemberSearch('');
      setTimeout(() => titleRef.current?.focus(), 50);
    }
  }, [open, initial, defaultType]);

  const toggleMember = (id: string) => setSelectedMemberIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const toggleGroup = (id: string) => setSelectedGroupIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    const effectiveVisibility: NoteVisibility =
      visibility === 'shared' && selectedMemberIds.length === 0 && selectedGroupIds.length === 0
        ? 'private'
        : visibility;

    try {
      if (initial) {
        const { error } = await supabase
          .from('notes')
          .update({ type, title: title.trim(), content, visibility: effectiveVisibility, project_id: projectId, category, meeting_id: meetingId, updated_at: new Date().toISOString() })
          .eq('id', initial.id);
        if (error) throw error;

        if (effectiveVisibility === 'shared') {
          await supabase.from('note_shares').delete().eq('note_id', initial.id);
          const rows: Array<{ note_id: string; shared_type: 'member' | 'group'; shared_with_id: string }> = [
            ...selectedMemberIds.map((id): { note_id: string; shared_type: 'member'; shared_with_id: string } => ({ note_id: initial.id, shared_type: 'member' as const, shared_with_id: id })),
            ...selectedGroupIds.map((id): { note_id: string; shared_type: 'group'; shared_with_id: string } => ({ note_id: initial.id, shared_type: 'group' as const, shared_with_id: id })),
          ];
          if (rows.length > 0) await supabase.from('note_shares').insert(rows);
        } else {
          await supabase.from('note_shares').delete().eq('note_id', initial.id);
        }
        toast.success('Note updated');
      } else {
        const { data, error } = await supabase
          .from('notes')
          .insert({ user_id: userId, workspace_id: workspaceId, type, title: title.trim(), content, visibility: effectiveVisibility, project_id: projectId, category, meeting_id: meetingId })
          .select('id')
          .single();
        if (error) throw error;

        if (effectiveVisibility === 'shared' && data) {
          const noteId = (data as { id: string }).id;
          const rows: Array<{ note_id: string; shared_type: 'member' | 'group'; shared_with_id: string }> = [
            ...selectedMemberIds.map((id): { note_id: string; shared_type: 'member'; shared_with_id: string } => ({ note_id: noteId, shared_type: 'member' as const, shared_with_id: id })),
            ...selectedGroupIds.map((id): { note_id: string; shared_type: 'group'; shared_with_id: string } => ({ note_id: noteId, shared_type: 'group' as const, shared_with_id: id })),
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
          <div>
            <label className="text-sm font-medium mb-1.5 block">Title</label>
            <Input
              ref={titleRef}
              placeholder={type === 'quick-copy' ? 'e.g., Slack Intro Template, Interview Script…' : 'e.g., Onboarding SOP, Q3 Strategy Notes…'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && title.trim() && !saving) {
                  e.preventDefault();
                  void handleSave();
                }
                if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
                  titleRef.current?.blur();
                }
              }}
            />
          </div>

          {projects.length > 0 && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Project (optional)</label>
              <Select value={projectId ?? '_none'} onValueChange={(v) => setProjectId(v === '_none' ? null : v)}>
                <SelectTrigger><SelectValue placeholder="No project" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No project</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {categories.length > 0 && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Category (optional)</label>
              <Select value={category ?? '_none'} onValueChange={(v) => setCategory(v === '_none' ? null : v)}>
                <SelectTrigger><SelectValue placeholder="No category" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No category</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.name}>
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 ${c.color} rounded-full`} />
                        {c.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {getUpcoming().length > 0 && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">Attach to meeting (optional)</label>
              <Select value={meetingId ?? '_none'} onValueChange={(v) => setMeetingId(v === '_none' ? null : v)}>
                <SelectTrigger><SelectValue placeholder="No meeting" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No meeting</SelectItem>
                  {getUpcoming().map((m) => (
                    <SelectItem key={m.id} value={m.id}>{m.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <label className="text-sm font-medium mb-1.5 block">
              {type === 'quick-copy' ? 'Template (use {var_name} for fill-in placeholders)' : 'Content'}
            </label>
            {type === 'note' ? (
              <Suspense fallback={<div className="min-h-[180px] rounded-lg border border-border bg-muted/20" />}>
                <NoteEditor
                  initialContent={content}
                  onChange={setContent}
                  placeholder="Start writing... use ** for bold, /h for heading, etc."
                  onSubmit={handleSave}
                />
              </Suspense>
            ) : (
              <Textarea
                placeholder={type === 'quick-copy' ? 'Hey {name},\n\nThanks for applying…' : 'Write your notes here…'}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={type === 'quick-copy' ? 6 : 8}
                className={type === 'quick-copy' ? 'font-mono text-sm' : 'text-sm'}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && title.trim() && !saving) {
                    e.preventDefault();
                    void handleSave();
                  }
                }}
              />
            )}
            {type === 'quick-copy' && (
              <p className="text-xs text-muted-foreground/60 mt-1">
                Tip: Use {'{'}<span>name</span>{'}'} style placeholders — they'll show up in the copied text as-is for you to fill in.
              </p>
            )}
          </div>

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
                    {v === 'private' && <><Lock className="w-3 h-3" />Just me</>}
                    {v === 'workspace' && <><Globe className="w-3 h-3" />Workspace</>}
                    {v === 'shared' && <><Users className="w-3 h-3" />Specific</>}
                  </button>
                ))}
              </div>

              {visibility === 'shared' && (
                <div className="space-y-2">
                  {wsMembers.length > 0 && (
                    <div className="space-y-2">
                      {wsMembers.length > 5 && (
                        <Input
                          placeholder="Search members..."
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                        />
                      )}
                      <div className="border border-border rounded-lg divide-y divide-border/50 max-h-32 overflow-y-auto">
                        {wsMembers
                          .filter((m) => !memberSearch || m.name.toLowerCase().includes(memberSearch.toLowerCase()))
                          .map((m) => {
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
                    </div>
                  )}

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

          <div className="flex flex-col gap-1 pt-1">
            <div className="flex gap-2">
              <Button onClick={handleSave} disabled={!title.trim() || saving} className="flex-1">
                {saving ? 'Saving…' : initial ? 'Save Changes' : `Create ${type === 'quick-copy' ? 'Quick Copy' : 'Note'}`}
              </Button>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
            </div>
            <p className="text-[10px] text-muted-foreground/60">Ctrl+Enter to save</p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
