import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Plus, Building, Home, Users, Star } from 'lucide-react';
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
import type { Workspace } from '@/store/types';

// ─── Constants ────────────────────────────────────────────────────────────────

const workspaceIcons = {
  work: Building,
  personal: Home,
  hobby: Users,
  other: Users,
};

export const colorOptions = [
  // Blues
  { label: 'Sky',        value: 'bg-sky-400' },
  { label: 'Blue',       value: 'bg-blue-500' },
  { label: 'Blue Dark',  value: 'bg-blue-700' },
  // Purples
  { label: 'Violet',     value: 'bg-violet-500' },
  { label: 'Purple',     value: 'bg-purple-500' },
  { label: 'Indigo',     value: 'bg-indigo-500' },
  // Pinks / Reds
  { label: 'Pink',       value: 'bg-pink-500' },
  { label: 'Rose',       value: 'bg-rose-500' },
  { label: 'Red',        value: 'bg-red-500' },
  // Warm
  { label: 'Orange',     value: 'bg-orange-500' },
  { label: 'Amber',      value: 'bg-amber-500' },
  { label: 'Yellow',     value: 'bg-yellow-400' },
  // Greens
  { label: 'Lime',       value: 'bg-lime-500' },
  { label: 'Green',      value: 'bg-green-500' },
  { label: 'Emerald',    value: 'bg-emerald-500' },
  { label: 'Teal',       value: 'bg-teal-500' },
  { label: 'Cyan',       value: 'bg-cyan-500' },
  // Neutrals
  { label: 'Slate',      value: 'bg-slate-500' },
  { label: 'Gray',       value: 'bg-gray-500' },
  { label: 'Zinc',       value: 'bg-zinc-700' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getIcon(type: Workspace['type']) {
  const Icon = workspaceIcons[type] ?? Users;
  return <Icon className="w-4 h-4" />;
}

/** Handles both Tailwind bg-* classes and raw hex strings */
export function colorProps(color: string): { className: string; style?: React.CSSProperties } {
  if (color.startsWith('#')) return { className: '', style: { backgroundColor: color } };
  return { className: color, style: undefined };
}

// ─── Create-only form dialog (used by both switchers) ─────────────────────────

interface CreateDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

function CreateWorkspaceDialog({ open, onOpenChange }: CreateDialogProps) {
  const { addWorkspace, setCurrentWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();

  const [name, setName] = useState('');
  const [type, setType] = useState<Workspace['type']>('work');
  const [color, setColor] = useState('bg-blue-500');
  const [eventLabel, setEventLabel] = useState('');

  const reset = () => { setName(''); setType('work'); setColor('bg-blue-500'); setEventLabel(''); };

  const handleCreate = async () => {
    if (!name.trim() || !user.id) return;
    const ws = await addWorkspace({
      name: name.trim(), type, color, memberCount: 1,
      eventLabel: type === 'other' && eventLabel.trim() ? eventLabel.trim() : undefined,
    }, user.id);
    setCurrentWorkspace(ws.id);
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Create New Workspace</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">Name</label>
            <Input
              placeholder="e.g., Work, Personal, Football Team…"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Type</label>
            <Select value={type} onValueChange={(v: Workspace['type']) => setType(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="work"><div className="flex items-center gap-2"><Building className="w-4 h-4" />Work</div></SelectItem>
                <SelectItem value="personal"><div className="flex items-center gap-2"><Home className="w-4 h-4" />Personal</div></SelectItem>
                <SelectItem value="hobby"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Hobby / Club</div></SelectItem>
                <SelectItem value="other"><div className="flex items-center gap-2"><Users className="w-4 h-4" />Other</div></SelectItem>
              </SelectContent>
            </Select>
          </div>
          {type === 'other' && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">What do you call your gatherings?</label>
              <Input
                placeholder="e.g., Session, Practice, Rehearsal…"
                value={eventLabel}
                onChange={(e) => setEventLabel(e.target.value)}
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
                  onClick={() => setColor(c.value)}
                  title={c.label}
                />
              ))}
            </div>
            <div className="flex items-center gap-2 mt-1">
              <div className="w-7 h-7 rounded-full border border-border flex-shrink-0"
                style={color.startsWith('#') ? { backgroundColor: color } : undefined} />
              <input
                type="text"
                placeholder="Custom hex e.g. #4f46e5"
                className="flex-1 h-8 text-xs px-2 rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                value={color.startsWith('#') ? color : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '' || /^#[0-9a-fA-F]{0,6}$/.test(v)) setColor(v || 'bg-blue-500');
                }}
              />
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <Button onClick={() => void handleCreate()} className="flex-1" disabled={!name.trim()}>
              Create Workspace
            </Button>
            <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Dropdown switcher (header) ───────────────────────────────────────────────

export function WorkspaceSwitcher() {
  const { workspaces, currentWorkspaceId, currentWorkspace, setCurrentWorkspace } = useWorkspaceStore();
  const { defaultWorkspaceId, setDefaultWorkspace } = usePreferencesStore();
  const active = currentWorkspace();

  const [showCreate, setShowCreate] = useState(false);

  if (!active || !active.id) {
    return (
      <>
        <Button variant="outline" onClick={() => setShowCreate(true)} className="w-60 justify-start gap-2">
          <Plus className="w-4 h-4" />Create a workspace
        </Button>
        <CreateWorkspaceDialog open={showCreate} onOpenChange={setShowCreate} />
      </>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="w-60 justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`w-6 h-6 ${colorProps(active.color).className} rounded flex items-center justify-center text-white flex-shrink-0`}
                style={colorProps(active.color).style}
              >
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

        <DropdownMenuContent className="w-72" align="start">
          <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">Switch workspace</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {workspaces.map((ws) => (
            <DropdownMenuItem
              key={ws.id}
              className="p-3 cursor-pointer"
              onClick={() => setCurrentWorkspace(ws.id)}
            >
              <div className="flex items-center gap-3 w-full">
                <div
                  className={`w-8 h-8 ${colorProps(ws.color).className} rounded flex items-center justify-center text-white flex-shrink-0`}
                  style={colorProps(ws.color).style}
                >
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
                <button
                  className={`p-1 rounded flex-shrink-0 transition-colors ${
                    ws.id === defaultWorkspaceId ? 'text-amber-400' : 'text-muted-foreground/30 hover:text-amber-400'
                  }`}
                  title={ws.id === defaultWorkspaceId ? 'Remove default' : 'Set as default'}
                  onClick={(e) => { e.stopPropagation(); setDefaultWorkspace(ws.id === defaultWorkspaceId ? null : ws.id); }}
                >
                  <Star className={`w-3.5 h-3.5 ${ws.id === defaultWorkspaceId ? 'fill-amber-400' : ''}`} />
                </button>
              </div>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="p-3 cursor-pointer text-primary"
            onSelect={(e) => { e.preventDefault(); setShowCreate(true); }}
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

      <CreateWorkspaceDialog open={showCreate} onOpenChange={setShowCreate} />
    </>
  );
}

// ─── Inline switcher (sidebar) ────────────────────────────────────────────────

export function WorkspaceSwitcherInline() {
  const { workspaces, currentWorkspaceId, currentWorkspace, setCurrentWorkspace } = useWorkspaceStore();
  const { defaultWorkspaceId, setDefaultWorkspace } = usePreferencesStore();
  const active = currentWorkspace();

  const [expanded, setExpanded] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  if (!active?.id) {
    return (
      <>
        <button
          onClick={() => setShowCreate(true)}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border border-dashed border-border/60 text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors text-xs"
        >
          <Plus className="w-3.5 h-3.5" />Create a workspace
        </button>
        <CreateWorkspaceDialog open={showCreate} onOpenChange={setShowCreate} />
      </>
    );
  }

  return (
    <>
      <button
        onClick={() => setExpanded((e) => !e)}
        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
      >
        <div
          className={`w-5 h-5 ${colorProps(active.color).className} rounded flex items-center justify-center flex-shrink-0 text-white`}
          style={colorProps(active.color).style}
        >
          {getIcon(active.type)}
        </div>
        <span className="flex-1 text-left text-xs font-medium text-sidebar-foreground truncate">{active.name}</span>
        {expanded
          ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
          : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />}
      </button>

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
              <div
                className={`w-5 h-5 ${colorProps(ws.color).className} rounded flex items-center justify-center flex-shrink-0 text-white`}
                style={colorProps(ws.color).style}
              >
                {getIcon(ws.type)}
              </div>
              <span className="flex-1 text-xs text-foreground truncate">{ws.name}</span>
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
            </div>
          ))}
          <button
            onClick={(e) => { e.stopPropagation(); setShowCreate(true); setExpanded(false); }}
            className="w-full flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground hover:bg-muted/40 border-t border-border/50 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />New workspace
          </button>
        </div>
      )}

      <CreateWorkspaceDialog open={showCreate} onOpenChange={setShowCreate} />
    </>
  );
}
