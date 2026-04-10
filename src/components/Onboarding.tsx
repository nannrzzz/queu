import { useState } from 'react';
import { Building, Home, Users, Sparkles } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Textarea } from './ui/textarea';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { injectSampleData } from '@/lib/sampleData';
import type { Workspace } from '@/store/types';

const colorOptions = [
  { label: 'Blue', value: 'bg-blue-500' },
  { label: 'Green', value: 'bg-green-500' },
  { label: 'Purple', value: 'bg-purple-500' },
  { label: 'Orange', value: 'bg-orange-500' },
  { label: 'Red', value: 'bg-red-500' },
  { label: 'Teal', value: 'bg-teal-500' },
];

const typeIcons = {
  work: Building,
  personal: Home,
  hobby: Users,
  other: Users,
};

export function Onboarding() {
  const { addWorkspace, setCurrentWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();

  const [name, setName] = useState('');
  const [type, setType] = useState<Workspace['type']>('work');
  const [color, setColor] = useState('bg-blue-500');
  const [description, setDescription] = useState('');
  const [customTerminology, setCustomTerminology] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const Icon = typeIcons[type];

  const handleCreate = async () => {
    if (!name.trim() || !user.id) return;
    setSaving(true);
    setError('');
    try {
      const ws = await addWorkspace(
        {
          name: name.trim(),
          type,
          color,
          memberCount: 1,
          description: description.trim() || undefined,
          eventLabel: type === 'other' && customTerminology.trim() ? customTerminology.trim() : undefined,
        },
        user.id
      );
      setCurrentWorkspace(ws.id);
      // Best-effort sample data — doesn't block onboarding
      void injectSampleData(user.id, ws.id);
    } catch (err) {
      setError('Failed to create workspace. Please try again.');
      console.error('[Onboarding]', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
      {/* Logo */}
      <div className="mb-10 text-center">
        <div className="w-16 h-16 bg-gradient-to-r from-primary to-secondary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
          <span className="text-white font-bold text-2xl">Q</span>
        </div>
        <h1 className="text-3xl font-bold text-foreground">Welcome to Queu</h1>
        <p className="text-muted-foreground mt-2 max-w-sm">
          Queu keeps your meetings, tasks, and team organized in one place. Let's create your first workspace.
        </p>
      </div>

      {/* Card */}
      <div className="bg-card rounded-2xl shadow-xl p-8 w-full max-w-md">
        <div className="flex items-center gap-3 mb-6">
          <div className={`w-10 h-10 ${color} rounded-xl flex items-center justify-center text-white flex-shrink-0`}>
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-foreground">Create your workspace</h2>
            <p className="text-sm text-muted-foreground">You can add more workspaces later</p>
          </div>
        </div>

        <div className="space-y-4">
          {/* Name */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">
              Workspace name <span className="text-red-500">*</span>
            </label>
            <Input
              placeholder="e.g., Work, Personal, Football Team…"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
              autoFocus
            />
          </div>

          {/* Type */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">Type</label>
            <Select value={type} onValueChange={(v: Workspace['type']) => setType(v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="work">
                  <div className="flex items-center gap-2"><Building className="w-4 h-4" />Work</div>
                </SelectItem>
                <SelectItem value="personal">
                  <div className="flex items-center gap-2"><Home className="w-4 h-4" />Personal</div>
                </SelectItem>
                <SelectItem value="hobby">
                  <div className="flex items-center gap-2"><Users className="w-4 h-4" />Hobby / Club</div>
                </SelectItem>
                <SelectItem value="other">
                  <div className="flex items-center gap-2"><Users className="w-4 h-4" />Other</div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Color */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">Color</label>
            <div className="flex gap-2">
              {colorOptions.map((c) => (
                <button
                  key={c.value}
                  className={`w-8 h-8 ${c.value} rounded-full border-2 transition-transform ${
                    color === c.value ? 'border-foreground scale-110' : 'border-transparent'
                  }`}
                  onClick={() => setColor(c.value)}
                  title={c.label}
                />
              ))}
            </div>
          </div>

          {/* Custom terminology for Other workspaces */}
          {type === 'other' && (
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 block">
                What do you call your gatherings?
              </label>
              <Input
                placeholder="e.g., Session, Practice, Rehearsal…"
                value={customTerminology}
                onChange={(e) => setCustomTerminology(e.target.value)}
              />
              <p className="text-xs text-muted-foreground/60 mt-1">Used instead of "Meeting" throughout the app</p>
            </div>
          )}

          {/* Description — feeds AI context */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">
              Description
              <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-purple-400 bg-purple-400/10 px-1.5 py-0.5 rounded">
                <Sparkles className="w-3 h-3" />AI context
              </span>
            </label>
            <Textarea
              placeholder="What is this workspace for? The AI assistant will use this to give you better answers…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
          <Button
            onClick={() => void handleCreate()}
            disabled={!name.trim() || saving || !user.id}
            className="w-full h-11 text-base"
          >
            {saving ? 'Creating…' : 'Create Workspace & Get Started'}
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground/60 mt-6">You can always change these settings later</p>
    </div>
  );
}
