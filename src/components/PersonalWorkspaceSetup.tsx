import { useState } from 'react';
import { Sparkles, Building, Home, Users, ChevronRight } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { supabase } from '@/lib/supabase';
import type { Workspace } from '@/store/types';

const colorOptions = [
  { label: 'Violet',  value: 'bg-violet-500' },
  { label: 'Blue',    value: 'bg-blue-500' },
  { label: 'Green',   value: 'bg-green-500' },
  { label: 'Orange',  value: 'bg-orange-500' },
  { label: 'Pink',    value: 'bg-pink-500' },
  { label: 'Teal',    value: 'bg-teal-500' },
];

const typeOptions: { value: Workspace['type']; label: string; icon: typeof Building; hint: string }[] = [
  { value: 'personal', label: 'Personal',  icon: Home,     hint: 'Personal goals, side projects, life admin' },
  { value: 'work',     label: 'Work',      icon: Building, hint: 'Your own projects outside of shared workspaces' },
  { value: 'hobby',    label: 'Hobby',     icon: Users,    hint: 'A team, club, or passion project' },
];

// ─── Step components ──────────────────────────────────────────────────────────

type Step = 'personalize' | 'tour';

interface PersonalWorkspaceSetupProps {
  open: boolean;
  workspaceId: string;
  onComplete: () => void;
}

/**
 * Shown once when an invited user first clicks "Set up my space".
 * Step 1: personalize (name, type, color, description).
 * Step 2: quick tour callout (3 key things to try).
 */
export function PersonalWorkspaceSetup({ open, workspaceId, onComplete }: PersonalWorkspaceSetupProps) {
  const [step, setStep] = useState<Step>('personalize');
  const [name, setName] = useState('My Workspace');
  const [type, setType] = useState<Workspace['type']>('personal');
  const [color, setColor] = useState('bg-violet-500');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!name.trim() || !workspaceId) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('workspaces')
        .update({
          name: name.trim(),
          type,
          color,
          description: description.trim() || null,
        })
        .eq('id', workspaceId);

      if (error) throw error;

      // Update store with new name/color/type
      useWorkspaceStore.setState((s) => ({
        workspaces: s.workspaces.map((w) =>
          w.id === workspaceId
            ? { ...w, name: name.trim(), type, color }
            : w
        ),
      }));

      setStep('tour');
    } catch (err) {
      console.error('[PersonalWorkspaceSetup] save error:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onComplete(); }}>
      <DialogContent className="sm:max-w-md">
        {step === 'personalize' ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-violet-400" />
                Make it yours
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 pt-1">
              {/* Name */}
              <div>
                <label className="text-sm font-medium mb-1.5 block">Workspace name</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="My Workspace"
                  autoFocus
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && void handleSave()}
                />
              </div>

              {/* Type */}
              <div>
                <label className="text-sm font-medium mb-2 block">What's it for?</label>
                <div className="space-y-2">
                  {typeOptions.map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.value}
                        onClick={() => setType(opt.value)}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                          type === opt.value
                            ? 'border-primary bg-primary/5'
                            : 'border-border hover:border-primary/40 hover:bg-muted/30'
                        }`}
                      >
                        <div className={`w-8 h-8 ${color} rounded-lg flex items-center justify-center flex-shrink-0`}>
                          <Icon className="w-4 h-4 text-white" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">{opt.label}</p>
                          <p className="text-xs text-muted-foreground">{opt.hint}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Color */}
              <div>
                <label className="text-sm font-medium mb-2 block">Color</label>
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

              {/* Description */}
              <div>
                <label className="text-sm font-medium mb-1.5 block">
                  Description
                  <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-purple-400 bg-purple-400/10 px-1.5 py-0.5 rounded">
                    <Sparkles className="w-3 h-3" />AI context
                  </span>
                </label>
                <Textarea
                  placeholder="What do you use this space for? The AI will use this to give you better answers…"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  className="resize-none"
                />
              </div>

              <Button
                onClick={() => void handleSave()}
                disabled={!name.trim() || saving}
                className="w-full"
              >
                {saving ? 'Saving…' : 'Looks good →'}
              </Button>
            </div>
          </>
        ) : (
          // ── Tour step ──
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span>🎉</span> You're all set
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-3 pt-1">
              <p className="text-sm text-muted-foreground">
                Here are three things worth trying in your personal workspace:
              </p>

              <div className="space-y-2">
                {[
                  {
                    emoji: '📅',
                    title: 'Connect your calendar',
                    desc: 'Sync Google Calendar and Queu will prep you for every meeting automatically.',
                  },
                  {
                    emoji: '✅',
                    title: 'Create a task',
                    desc: 'Hit the + button anywhere to add tasks. Organize them by project or meeting.',
                  },
                  {
                    emoji: '🧠',
                    title: 'Try Brain Dump',
                    desc: 'Offload everything on your mind in one go — Queu sorts it out for you.',
                  },
                ].map((item) => (
                  <div key={item.title} className="flex items-start gap-3 p-3 bg-muted/30 rounded-xl">
                    <span className="text-xl flex-shrink-0 mt-0.5">{item.emoji}</span>
                    <div>
                      <p className="text-sm font-medium text-foreground">{item.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <Button onClick={onComplete} className="w-full mt-2">
                <ChevronRight className="w-4 h-4 mr-1" />
                Start exploring
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
