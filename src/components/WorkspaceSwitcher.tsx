import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Plus, Building, Home, Users, Edit, Trash2, Star } from 'lucide-react';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { ConfirmDialog } from './ui/confirm-dialog';
import type { Workspace } from '@/store/types';

const workspaceIcons = {
  work: Building,
  personal: Home,
  hobby: Users,
  other: Users,
};

const colorOptions = [
  // Blues
  { label: 'Sky', value: 'bg-sky-400' },
  { label: 'Blue', value: 'bg-blue-500' },
  { label: 'Blue Dark', value: 'bg-blue-700' },
  // Purples
  { label: 'Violet', value: 'bg-violet-500' },
  { label: 'Purple', value: 'bg-purple-500' },
  { label: 'Indigo', value: 'bg-indigo-500' },
  // Pinks / Reds
  { label: 'Pink', value: 'bg-pink-500' },
  { label: 'Rose', value: 'bg-rose-500' },
  { label: 'Red', value: 'bg-red-500' },
  // Warm
  { label: 'Orange', value: 'bg-orange-500' },
  { label: 'Amber', value: 'bg-amber-500' },
  { label: 'Yellow', value: 'bg-yellow-400' },
  // Greens
  { label: 'Lime', value: 'bg-lime-500' },
  { label: 'Green', value: 'bg-green-500' },
  { label: 'Emerald', value: 'bg-emerald-500' },
  { label: 'Teal', value: 'bg-teal-500' },
  { label: 'Cyan', value: 'bg-cyan-500' },
  // Neutrals
  { label: 'Slate', value: 'bg-slate-500' },
  { label: 'Gray', value: 'bg-gray-500' },
  { label: 'Zinc', value: 'bg-zinc-700' },
];

function getIcon(type: Workspace['type']) {
  const Icon = workspaceIcons[type] ?? Users;
  return <Icon className="w-4 h-4" />;
}

/** Returns className and style props for a color that may be a Tailwind bg-* class or a hex string */
function colorProps(color: string): { className: string; style?: React.CSSProperties } {
  if (color.startsWith('#')) return { className: '', style: { backgroundColor: color } };
  return { className: color, style: undefined };
}

export function WorkspaceSwitcher() {
  const { workspaces, currentWorkspaceId, currentWorkspace, setCurrentWorkspace, addWorkspace, updateWorkspace, deleteWorkspace } =
    useWorkspaceStore();
  const { user } = useUserStore();
  const { defaultWorkspaceId, setDefaultWorkspace } = usePreferencesStore();
  const active = currentWorkspace();

  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editTarget, setEditTarget] = useState<Workspace | null>(null);
  const [confirmDeleteWs, setConfirmDeleteWs] = useState<Workspace | null>(null);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<Workspace['type']>('work');
  const [newColor, setNewColor] = useState('bg-blue-500');
  const [newEventLabel, setNewEventLabel] = useState('');

  const handleCreate = async () => {
    if (!newName.trim() || !user.id) return;
    try {
      const ws = await addWorkspace({
        name: newName.trim(),
        type: newType,
        color: newColor,
        memberCount: 1,
        eventLabel: newType === 'other' && newEventLabel.trim() ? newEventLabel.trim() : undefined,
      }, user.id);
      setCurrentWorkspace(ws.id);
      setNewName(''); setNewType('work'); setNewColor('bg-blue-500'); setNewEventLabel('');
      setShowCreateDialog(false);
    } catch (err) {
      console.error('[WorkspaceSwitcher] create failed:', err);
    }
  };

  const openEdit = (ws: Workspace, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditTarget({ ...ws });
    setShowEditDialog(true);
  };

  const handleEdit = async () => {
    if (!editTarget || !editTarget.name.trim() || !user.id) return;
    try {
      await updateWorkspace(editTarget.id, {
        name: editTarget.name.trim(),
        type: editTarget.type,
        color: editTarget.color,
        eventLabel: editTarget.type === 'other' ? (editTarget.eventLabel ?? undefined) : undefined,
      }, user.id);
      setShowEditDialog(false);
      setEditTarget(null);
    } catch (err) {
      console.error('[WorkspaceSwitcher] update failed:', err);
    }
  };

  const handleDelete = (ws: Workspace, e: React.MouseEvent) => {
    e.stopPropagation();
    if (workspaces.length <= 1) return;
    setConfirmDeleteWs(ws);
  };

  // Fallback: no workspace yet
  if (!active || !active.id) {
    return (
      <>
        <Button variant="outline" onClick={() => setShowCreateDialog(true)} className="w-60 justify-start gap-2">
          <Plus className="w-4 h-4" />Create a workspace
        </Button>
        <WorkspaceFormDialog
          open={showCreateDialog}
          onOpenChange={setShowCreateDialog}
          title="Create New Workspace"
          name={newName} onNameChange={setNewName}
          type={newType} onTypeChange={setNewType}
          color={newColor} onColorChange={setNewColor}
          eventLabel={newEventLabel} onEventLabelChange={setNewEventLabel}
          onSubmit={() => void handleCreate()}
          submitLabel="Create Workspace"
        />
      </>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="w-60 justify-between">
            <div className="flex items-center gap-3">
              <div className={`w-6 h-6 ${colorProps(active.color).className} rounded flex items-center justify-center text-white flex-shrink-0`} style={colorProps(active.color).style}>
                {getIcon(active.type)}
              </div>
              <div className="text-left min-w-0">
                <p className="font-medium truncate max-w-32">{active.name}</p>
                <p className="text-xs text-muted-foreground">{active.memberCount} member{active.memberCount !== 1 ? 's' : ''}</p>
              </div>
            </div>
            <ChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent className="w-80" align="start">
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {workspaces.map((ws) => (
            <DropdownMenuItem
              key={ws.id}
              className="p-3 cursor-pointer"
              onClick={() => setCurrentWorkspace(ws.id)}
            >
              <div className="flex items-center gap-3 w-full">
                <div className={`w-8 h-8 ${colorProps(ws.color).className} rounded flex items-center justify-center text-white flex-shrink-0`} style={colorProps(ws.color).style}>
                  {getIcon(ws.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="font-medium truncate">{ws.name}</p>
                    {ws.id === defaultWorkspaceId && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400/15 text-amber-500 font-medium flex-shrink-0">default</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground capitalize">{ws.type}</p>
                </div>
                {ws.id === currentWorkspaceId && <Check className="w-4 h-4 text-primary flex-shrink-0" />}
                {/* Set as default */}
                <button
                  className={`p-1 rounded flex-shrink-0 transition-colors ${
                    ws.id === defaultWorkspaceId
                      ? 'text-amber-400'
                      : 'text-muted-foreground/30 hover:text-amber-400'
                  }`}
                  title={ws.id === defaultWorkspaceId ? 'Remove default' : 'Set as default workspace'}
                  onClick={(e) => { e.stopPropagation(); setDefaultWorkspace(ws.id === defaultWorkspaceId ? null : ws.id); }}
                >
                  <Star className={`w-3.5 h-3.5 ${ws.id === defaultWorkspaceId ? 'fill-amber-400' : ''}`} />
                </button>
                <button
                  className="p-1 rounded hover:bg-muted text-muted-foreground/60 hover:text-foreground/80 flex-shrink-0"
                  onClick={(e) => openEdit(ws, e)}
                >
                  <Edit className="w-3 h-3" />
                </button>
                {workspaces.length > 1 && (
                  <button
                    className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-muted-foreground/60 hover:text-red-600 flex-shrink-0"
                    onClick={(e) => handleDelete(ws, e)}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="p-3 cursor-pointer text-primary"
            onSelect={(e) => { e.preventDefault(); setShowCreateDialog(true); }}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 border-2 border-dashed border-border/70 rounded flex items-center justify-center">
                <Plus className="w-4 h-4 text-muted-foreground/60" />
              </div>
              <span>Create New Workspace</span>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Create Dialog */}
      <WorkspaceFormDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        title="Create New Workspace"
        name={newName} onNameChange={setNewName}
        type={newType} onTypeChange={setNewType}
        color={newColor} onColorChange={setNewColor}
        eventLabel={newEventLabel} onEventLabelChange={setNewEventLabel}
        onSubmit={() => void handleCreate()}
        submitLabel="Create Workspace"
      />

      {/* Edit Dialog */}
      {editTarget && (
        <WorkspaceFormDialog
          open={showEditDialog}
          onOpenChange={(open) => { if (!open) { setShowEditDialog(false); setEditTarget(null); } }}
          title="Edit Workspace"
          name={editTarget.name}
          onNameChange={(v) => setEditTarget({ ...editTarget, name: v })}
          type={editTarget.type}
          onTypeChange={(v) => setEditTarget({ ...editTarget, type: v })}
          color={editTarget.color}
          onColorChange={(v) => setEditTarget({ ...editTarget, color: v })}
          eventLabel={editTarget.eventLabel ?? ''}
          onEventLabelChange={(v) => setEditTarget({ ...editTarget, eventLabel: v })}
          onSubmit={() => void handleEdit()}
          submitLabel="Save Changes"
        />
      )}

      <ConfirmDialog
        open={!!confirmDeleteWs}
        title={`Delete "${confirmDeleteWs?.name ?? ''}"?`}
        description="This cannot be undone. All workspace data will be lost."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (confirmDeleteWs && user.id) void deleteWorkspace(confirmDeleteWs.id, user.id);
          setConfirmDeleteWs(null);
        }}
        onCancel={() => setConfirmDeleteWs(null)}
      />
    </>
  );
}

// ─── Shared workspace form dialog ─────────────────────────────────────────────

interface WorkspaceFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  name: string; onNameChange: (v: string) => void;
  type: Workspace['type']; onTypeChange: (v: Workspace['type']) => void;
  color: string; onColorChange: (v: string) => void;
  eventLabel: string; onEventLabelChange: (v: string) => void;
  onSubmit: () => void;
  submitLabel: string;
}

function WorkspaceFormDialog({
  open, onOpenChange, title,
  name, onNameChange,
  type, onTypeChange,
  color, onColorChange,
  eventLabel, onEventLabelChange,
  onSubmit, submitLabel,
}: WorkspaceFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">Workspace Name</label>
            <Input
              placeholder="e.g., Work, Personal, Football Team…"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Type</label>
            <Select value={type} onValueChange={(v: Workspace['type']) => onTypeChange(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="work"><div className="flex items-center gap-2"><Building className="w-4 h-4" />Work</div></SelectItem>
                <SelectItem value="personal"><div className="flex items-center gap-2"><Home className="w-4 h-4" />Personal</div></SelectItem>
                <SelectItem value="hobby"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Hobby / Club</div></SelectItem>
                <SelectItem value="other"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Other</div></SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Custom terminology for Other type */}
          {type === 'other' && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">What do you call your gatherings?</label>
              <Input
                placeholder="e.g., Session, Practice, Rehearsal…"
                value={eventLabel}
                onChange={(e) => onEventLabelChange(e.target.value)}
              />
              <p className="text-xs text-muted-foreground/60 mt-1">Used instead of "Meeting" throughout the app</p>
            </div>
          )}

          <div>
            <label className="text-sm font-medium mb-2 block">Color</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {colorOptions.map((c) => (
                <button
                  key={c.value}
                  className={`w-7 h-7 ${c.value} rounded-full border-2 transition-transform hover:scale-110 ${
                    color === c.value ? 'border-foreground scale-110 ring-2 ring-foreground/20' : 'border-transparent'
                  }`}
                  onClick={() => onColorChange(c.value)}
                  title={c.label}
                />
              ))}
            </div>
            {/* Custom hex fallback */}
            <div className="flex items-center gap-2 mt-1">
              <div
                className="w-7 h-7 rounded-full border border-border flex-shrink-0"
                style={color.startsWith('#') ? { backgroundColor: color } : undefined}
              />
              <input
                type="text"
                placeholder="Custom hex e.g. #4f46e5"
                className="flex-1 h-8 text-xs px-2 rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                value={color.startsWith('#') ? color : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '' || /^#[0-9a-fA-F]{0,6}$/.test(v)) onColorChange(v || 'bg-blue-500');
                }}
              />
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={onSubmit} className="flex-1" disabled={!name.trim()}>
              {submitLabel}
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Inline workspace switcher (for sidebar) ────────────────────────────────────────────────────
// A compact workspace list that expands inline inside the sidebar.
// No floating dropdown — easier to tap on mobile.

export function WorkspaceSwitcherInline() {
  const {
    workspaces, currentWorkspaceId, currentWorkspace, setCurrentWorkspace,
    addWorkspace, updateWorkspace, deleteWorkspace,
  } = useWorkspaceStore();
  const { user } = useUserStore();
  const { defaultWorkspaceId, setDefaultWorkspace } = usePreferencesStore();
  const active = currentWorkspace();

  const [expanded, setExpanded] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editTarget, setEditTarget] = useState<Workspace | null>(null);
  const [confirmDeleteWs, setConfirmDeleteWs] = useState<Workspace | null>(null);

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<Workspace['type']>('work');
  const [newColor, setNewColor] = useState('bg-blue-500');
  const [newEventLabel, setNewEventLabel] = useState('');

  const handleCreate = async () => {
    if (!newName.trim() || !user.id) return;
    try {
      const ws = await addWorkspace({
        name: newName.trim(), type: newType, color: newColor, memberCount: 1,
        eventLabel: newType === 'other' && newEventLabel.trim() ? newEventLabel.trim() : undefined,
      }, user.id);
      setCurrentWorkspace(ws.id);
      setNewName(''); setNewType('work'); setNewColor('bg-blue-500'); setNewEventLabel('');
      setShowCreateDialog(false);
      setExpanded(false);
    } catch (err) { console.error('[WorkspaceSwitcherInline] create failed:', err); }
  };

  const openEdit = (ws: Workspace, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditTarget({ ...ws });
    setShowEditDialog(true);
  };

  const handleEdit = async () => {
    if (!editTarget || !editTarget.name.trim() || !user.id) return;
    try {
      await updateWorkspace(editTarget.id, {
        name: editTarget.name.trim(), type: editTarget.type, color: editTarget.color,
        eventLabel: editTarget.type === 'other' ? (editTarget.eventLabel ?? undefined) : undefined,
      }, user.id);
      setShowEditDialog(false); setEditTarget(null);
    } catch (err) { console.error('[WorkspaceSwitcherInline] update failed:', err); }
  };

  const handleDelete = (ws: Workspace, e: React.MouseEvent) => {
    e.stopPropagation();
    if (workspaces.length <= 1) return;
    setConfirmDeleteWs(ws);
  };

  if (!active?.id) {
    return (
      <>
        <button
          onClick={() => setShowCreateDialog(true)}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border border-dashed border-border/60 text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors text-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          Create a workspace
        </button>
        <WorkspaceFormDialog
          open={showCreateDialog} onOpenChange={setShowCreateDialog}
          title="Create New Workspace"
          name={newName} onNameChange={setNewName}
          type={newType} onTypeChange={setNewType}
          color={newColor} onColorChange={setNewColor}
          eventLabel={newEventLabel} onEventLabelChange={setNewEventLabel}
          onSubmit={() => void handleCreate()} submitLabel="Create Workspace"
        />
      </>
    );
  }

  return (
    <>
      {/* Active workspace button */}
      <button
        onClick={() => setExpanded((e) => !e)}
        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg bg-muted/50 hover:bg-muted transition-colors group"
      >
        <div className={`w-5 h-5 ${colorProps(active.color).className} rounded flex items-center justify-center flex-shrink-0`} style={colorProps(active.color).style}>
          {getIcon(active.type)}
        </div>
        <span className="flex-1 text-left text-xs font-medium text-sidebar-foreground truncate">{active.name}</span>
        {expanded
          ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
          : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />}
      </button>

      {/* Inline expanded list */}
      {expanded && (
        <div className="mt-1 rounded-lg border border-border/50 bg-card overflow-hidden">
          {workspaces.map((ws) => (
            <div
              key={ws.id}
              className={`flex items-center gap-2 px-2 py-2 cursor-pointer hover:bg-muted/40 transition-colors ${
                ws.id === currentWorkspaceId ? 'bg-primary/5' : ''
              }`}
              onClick={() => { setCurrentWorkspace(ws.id); setExpanded(false); }}
            >
              <div className={`w-5 h-5 ${colorProps(ws.color).className} rounded flex items-center justify-center flex-shrink-0`} style={colorProps(ws.color).style}>
                {getIcon(ws.type)}
              </div>
              <span className="flex-1 text-xs text-foreground truncate">{ws.name}</span>
              {ws.id === defaultWorkspaceId && (
                <Star className="w-3 h-3 text-amber-400 fill-amber-400 flex-shrink-0" />
              )}
              {ws.id === currentWorkspaceId && <Check className="w-3 h-3 text-primary flex-shrink-0" />}
              <button
                className={`p-0.5 rounded flex-shrink-0 transition-colors ${
                  ws.id === defaultWorkspaceId ? 'text-amber-400' : 'text-muted-foreground/30 hover:text-amber-400'
                }`}
                title={ws.id === defaultWorkspaceId ? 'Remove default' : 'Set as default'}
                onClick={(e) => { e.stopPropagation(); setDefaultWorkspace(ws.id === defaultWorkspaceId ? null : ws.id); }}
              >
                <Star className={`w-3 h-3 ${ws.id === defaultWorkspaceId ? 'fill-amber-400' : ''}`} />
              </button>
              <button
                className="p-0.5 rounded text-muted-foreground/40 hover:text-foreground/70 flex-shrink-0"
                onClick={(e) => openEdit(ws, e)}
              >
                <Edit className="w-3 h-3" />
              </button>
              {workspaces.length > 1 && (
                <button
                  className="p-0.5 rounded text-muted-foreground/40 hover:text-red-500 flex-shrink-0"
                  onClick={(e) => handleDelete(ws, e)}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={(e) => { e.stopPropagation(); setShowCreateDialog(true); }}
            className="w-full flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground hover:bg-muted/40 border-t border-border/50 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />New workspace
          </button>
        </div>
      )}

      {/* Create Dialog */}
      <WorkspaceFormDialog
        open={showCreateDialog} onOpenChange={setShowCreateDialog}
        title="Create New Workspace"
        name={newName} onNameChange={setNewName}
        type={newType} onTypeChange={setNewType}
        color={newColor} onColorChange={setNewColor}
        eventLabel={newEventLabel} onEventLabelChange={setNewEventLabel}
        onSubmit={() => void handleCreate()} submitLabel="Create Workspace"
      />

      {/* Edit Dialog */}
      {editTarget && (
        <WorkspaceFormDialog
          open={showEditDialog}
          onOpenChange={(open) => { if (!open) { setShowEditDialog(false); setEditTarget(null); } }}
          title="Edit Workspace"
          name={editTarget.name} onNameChange={(v) => setEditTarget({ ...editTarget, name: v })}
          type={editTarget.type} onTypeChange={(v) => setEditTarget({ ...editTarget, type: v })}
          color={editTarget.color} onColorChange={(v) => setEditTarget({ ...editTarget, color: v })}
          eventLabel={editTarget.eventLabel ?? ''} onEventLabelChange={(v) => setEditTarget({ ...editTarget, eventLabel: v })}
          onSubmit={() => void handleEdit()} submitLabel="Save Changes"
        />
      )}

      <ConfirmDialog
        open={!!confirmDeleteWs}
        title={`Delete "${confirmDeleteWs?.name ?? ''}"?`}
        description="This cannot be undone. All workspace data will be lost."
        confirmLabel="Delete" destructive
        onConfirm={() => {
          if (confirmDeleteWs && user.id) void deleteWorkspace(confirmDeleteWs.id, user.id);
          setConfirmDeleteWs(null);
        }}
        onCancel={() => setConfirmDeleteWs(null)}
      />
    </>
  );
}
