import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/api';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { PROJECT_STATUSES, type ProjectStatus } from './projectUtils';

interface CreateProjectModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  onCreated: () => void;
}

const COLOR_OPTIONS = [
  'bg-blue-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-violet-500',
  'bg-rose-500',
  'bg-cyan-500',
  'bg-pink-500',
  'bg-indigo-500',
  'bg-teal-500',
  'bg-orange-500',
] as const;

const STATUS_META: Record<ProjectStatus, { label: string; className: string }> = {
  active: { label: 'Active', className: 'bg-green-500/15 text-green-400' },
  'on-hold': { label: 'On Hold', className: 'bg-yellow-500/15 text-yellow-400' },
  completed: { label: 'Completed', className: 'bg-muted text-muted-foreground' },
};

function initialColor() {
  return COLOR_OPTIONS[0];
}

export function CreateProjectModal({ open, onOpenChange, workspaceId, onCreated }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string>(initialColor());
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [saving, setSaving] = useState(false);

  const canSubmit = name.trim().length > 0 && !saving;

  const resetForm = () => {
    setName('');
    setDescription('');
    setColor(initialColor());
    setStatus('active');
    setSaving(false);
  };

  useEffect(() => {
    if (open) resetForm();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const selectedStatusMeta = useMemo(() => STATUS_META[status], [status]);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    const trimmedName = name.trim();

    const { data: createdProject, error } = await supabase
      .from('projects')
      .insert({
        workspace_id: workspaceId,
        name: trimmedName,
        description: description.trim() || null,
        color,
        status,
      })
      .select('id')
      .single();

    if (error) {
      toast.error('Failed to create project');
      setSaving(false);
      return;
    }

    void logActivity({
      workspaceId,
      eventType: 'project_created',
      entityId: createdProject?.id,
      entityTitle: trimmedName,
      projectId: createdProject?.id ?? null,
    });

    toast.success('Project created');
    onCreated();
    resetForm();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create project</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="space-y-2">
            <label htmlFor="project-name" className="text-sm font-medium text-foreground">Project Name</label>
            <Input
              id="project-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Q3 Launch"
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="project-description" className="text-sm font-medium text-foreground">Description</label>
            <Textarea
              id="project-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of what this project covers"
              rows={2}
            />
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Color</p>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-label={option}
                  onClick={() => setColor(option)}
                  className={`h-8 w-8 rounded-full ${option} transition-all ${
                    color === option ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : 'ring-1 ring-transparent'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Status</p>
            <div className="grid grid-cols-3 gap-2">
              {PROJECT_STATUSES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setStatus(option)}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    status === option
                      ? `${STATUS_META[option].className} border-primary/30`
                      : 'border-border bg-muted/30 text-muted-foreground hover:bg-muted/50'
                  }`}
                >
                  {STATUS_META[option].label}
                </button>
              ))}
            </div>
            <p className={`text-xs ${selectedStatusMeta.className}`}>Selected: {selectedStatusMeta.label}</p>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={!canSubmit}>
              {saving ? 'Creating…' : 'Create Project'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
