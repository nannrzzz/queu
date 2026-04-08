import { useState } from 'react';
import { Check, ChevronDown, Plus, Building, Home, Church, Users, Edit, Trash2 } from 'lucide-react';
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
  church: Church,
  hobby: Users,
  other: Users,
};

const colorOptions = [
  { label: 'Blue', value: 'bg-blue-500' },
  { label: 'Green', value: 'bg-green-500' },
  { label: 'Purple', value: 'bg-purple-500' },
  { label: 'Orange', value: 'bg-orange-500' },
  { label: 'Red', value: 'bg-red-500' },
  { label: 'Pink', value: 'bg-pink-500' },
  { label: 'Indigo', value: 'bg-indigo-500' },
  { label: 'Teal', value: 'bg-teal-500' },
];

export function WorkspaceSwitcher() {
  const { workspaces, currentWorkspaceId, currentWorkspace, setCurrentWorkspace, addWorkspace, updateWorkspace, deleteWorkspace } =
    useWorkspaceStore();
  const { user } = useUserStore();
  const active = currentWorkspace();

  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editTarget, setEditTarget] = useState<Workspace | null>(null);

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<Workspace['type']>('work');
  const [newColor, setNewColor] = useState('bg-blue-500');

  const getIcon = (type: Workspace['type']) => {
    const Icon = workspaceIcons[type];
    return <Icon className="w-4 h-4" />;
  };

  const handleCreate = async () => {
    if (!newName.trim() || !user.id) return;
    try {
      const ws = await addWorkspace({ name: newName.trim(), type: newType, color: newColor, memberCount: 1 }, user.id);
      setCurrentWorkspace(ws.id);
      setNewName('');
      setNewType('work');
      setNewColor('bg-blue-500');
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
      }, user.id);
      setShowEditDialog(false);
      setEditTarget(null);
    } catch (err) {
      console.error('[WorkspaceSwitcher] update failed:', err);
    }
  };

  const [confirmDeleteWs, setConfirmDeleteWs] = useState<Workspace | null>(null);

  const handleDelete = (ws: Workspace, e: React.MouseEvent) => {
    e.stopPropagation();
    if (workspaces.length <= 1) return;
    setConfirmDeleteWs(ws);
  };

  // Fallback when no workspaces exist yet
  if (!active || !active.id) {
    return (
      <>
        <Button variant="outline" onClick={() => setShowCreateDialog(true)} className="w-60 justify-start gap-2">
          <Plus className="w-4 h-4" />
          Create a workspace
        </Button>
        <CreateWorkspaceDialog
          open={showCreateDialog}
          onOpenChange={setShowCreateDialog}
          name={newName}
          onNameChange={setNewName}
          type={newType}
          onTypeChange={setNewType}
          color={newColor}
          onColorChange={setNewColor}
          onSubmit={() => void handleCreate()}
          getIcon={getIcon}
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
              <div className={`w-6 h-6 ${active.color} rounded flex items-center justify-center text-white`}>
                {getIcon(active.type)}
              </div>
              <div className="text-left">
                <p className="font-medium truncate max-w-32">{active.name}</p>
                <p className="text-xs text-muted-foreground">{active.memberCount} members</p>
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
                <div className={`w-8 h-8 ${ws.color} rounded flex items-center justify-center text-white flex-shrink-0`}>
                  {getIcon(ws.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{ws.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{ws.type}</p>
                </div>
                {ws.id === currentWorkspaceId && <Check className="w-4 h-4 text-primary flex-shrink-0" />}
                <button
                  className="p-1 rounded hover:bg-muted text-muted-foreground/60 hover:text-foreground/80 flex-shrink-0"
                  onClick={(e) => openEdit(ws, e)}
                >
                  <Edit className="w-3 h-3" />
                </button>
                {workspaces.length > 1 && (
                  <button
                    className="p-1 rounded hover:bg-red-50 text-muted-foreground/60 hover:text-red-600 flex-shrink-0"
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
      <CreateWorkspaceDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        name={newName}
        onNameChange={setNewName}
        type={newType}
        onTypeChange={setNewType}
        color={newColor}
        onColorChange={setNewColor}
        onSubmit={() => void handleCreate()}
        getIcon={getIcon}
      />

      {/* Edit Dialog */}
      <Dialog open={showEditDialog} onOpenChange={(open) => { if (!open) { setShowEditDialog(false); setEditTarget(null); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Workspace</DialogTitle>
          </DialogHeader>
          {editTarget && (
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Workspace Name</label>
                <Input
                  value={editTarget.name}
                  onChange={(e) => setEditTarget({ ...editTarget, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Type</label>
                <Select
                  value={editTarget.type}
                  onValueChange={(v: Workspace['type']) => setEditTarget({ ...editTarget, type: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="work"><div className="flex items-center gap-2"><Building className="w-4 h-4" />Work</div></SelectItem>
                    <SelectItem value="personal"><div className="flex items-center gap-2"><Home className="w-4 h-4" />Personal</div></SelectItem>
                    <SelectItem value="church"><div className="flex items-center gap-2"><Church className="w-4 h-4" />Church</div></SelectItem>
                    <SelectItem value="hobby"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Hobby/Club</div></SelectItem>
                    <SelectItem value="other"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Other</div></SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Color</label>
                <div className="flex flex-wrap gap-2">
                  {colorOptions.map((c) => (
                    <button
                      key={c.value}
                      className={`w-8 h-8 ${c.value} rounded-full border-2 ${editTarget.color === c.value ? 'border-gray-800 scale-110' : 'border-transparent'} transition-transform`}
                      onClick={() => setEditTarget({ ...editTarget, color: c.value })}
                      title={c.label}
                    />
                  ))}
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <Button onClick={() => void handleEdit()} className="flex-1">Save Changes</Button>
                <Button variant="outline" onClick={() => { setShowEditDialog(false); setEditTarget(null); }}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDeleteWs}
        title={`Delete "${confirmDeleteWs?.name ?? ''}"?`}
        description="This cannot be undone. All workspace data will be lost."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDeleteWs && user.id) void deleteWorkspace(confirmDeleteWs.id, user.id); setConfirmDeleteWs(null); }}
        onCancel={() => setConfirmDeleteWs(null)}
      />
    </>
  );
}

// ─── Extracted create dialog (used in two places above) ──────────────────────

interface CreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onNameChange: (v: string) => void;
  type: Workspace['type'];
  onTypeChange: (v: Workspace['type']) => void;
  color: string;
  onColorChange: (v: string) => void;
  onSubmit: () => void;
  getIcon: (type: Workspace['type']) => React.ReactNode;
}

function CreateWorkspaceDialog({ open, onOpenChange, name, onNameChange, type, onTypeChange, color, onColorChange, onSubmit, getIcon }: CreateDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create New Workspace</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">Workspace Name</label>
            <Input
              placeholder="e.g., Work, Personal, Football Team..."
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
                <SelectItem value="church"><div className="flex items-center gap-2"><Church className="w-4 h-4" />Church</div></SelectItem>
                <SelectItem value="hobby"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Hobby/Club</div></SelectItem>
                <SelectItem value="other"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Other</div></SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Color</label>
            <div className="flex flex-wrap gap-2">
              {colorOptions.map((c) => (
                <button
                  key={c.value}
                  className={`w-8 h-8 ${c.value} rounded-full border-2 ${color === c.value ? 'border-gray-800 scale-110' : 'border-transparent'} transition-transform`}
                  onClick={() => onColorChange(c.value)}
                  title={c.label}
                />
              ))}
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <Button onClick={onSubmit} className="flex-1" disabled={!name.trim()}>
              <div className={`w-4 h-4 ${color} rounded mr-2 flex items-center justify-center text-white`}>
                {getIcon(type)}
              </div>
              Create Workspace
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
