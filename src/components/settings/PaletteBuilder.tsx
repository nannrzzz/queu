import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ColorWheelPicker } from '@/components/ui/color-wheel-picker';
import { useIsWorkspaceOwner } from '@/hooks/useWorkspaceRole';
import { tailwindClassToHex, applyPalette } from '@/lib/colors';
import { contrastRatio } from '@/lib/theme/contrast';
import {
  customToPalette,
  DEFAULT_CUSTOM,
  deriveDark,
  getPalette,
  type CustomPalette,
  type PaletteColors,
} from '@/lib/theme/palettes';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface PaletteBuilderProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
}

type PaletteChannel = keyof PaletteColors;
type Mode = 'light' | 'dark';

interface SnapshotState {
  paletteId: string | null | undefined;
  customPalette: unknown | null;
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-fA-F]{6}$/.test(value);
}

function isPaletteColors(value: unknown): value is PaletteColors {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PaletteColors>;
  return isHexColor(candidate.primary) && isHexColor(candidate.accent1) && isHexColor(candidate.accent2);
}

function asCustomPalette(value: unknown): CustomPalette | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<CustomPalette>;
  if (!isPaletteColors(candidate.light) || !isPaletteColors(candidate.dark)) return null;
  return {
    light: {
      primary: candidate.light.primary,
      accent1: candidate.light.accent1,
      accent2: candidate.light.accent2,
    },
    dark: {
      primary: candidate.dark.primary,
      accent1: candidate.dark.accent1,
      accent2: candidate.dark.accent2,
    },
  };
}

function clonePalette(custom: CustomPalette): CustomPalette {
  return {
    light: { ...custom.light },
    dark: { ...custom.dark },
  };
}

function normalizeToHex(raw: string, fallback: string): string {
  const mapped = tailwindClassToHex(raw) ?? raw;
  if (/^#[\da-fA-F]{6}$/.test(mapped)) return mapped.toLowerCase();
  if (/^#[\da-fA-F]{3}$/.test(mapped)) {
    const [r, g, b] = mapped.slice(1).split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function PaletteBuilder({ open, onOpenChange, workspaceId }: PaletteBuilderProps) {
  const { workspaces, updateWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();
  const isOwner = useIsWorkspaceOwner(workspaceId);
  const active = workspaces.find((workspace) => workspace.id === workspaceId);

  const [snapshot, setSnapshot] = useState<SnapshotState | null>(null);
  const [draft, setDraft] = useState<CustomPalette>(clonePalette(DEFAULT_CUSTOM));
  const [mode, setMode] = useState<Mode>('light');
  const [saving, setSaving] = useState(false);
  const darkTouchedRef = useRef<Set<PaletteChannel>>(new Set());

  const restoreSnapshot = (state: SnapshotState | null) => {
    if (!state) {
      applyPalette(getPalette(active?.paletteId) ?? null);
      return;
    }
    const savedCustom = asCustomPalette(state.customPalette);
    if (state.paletteId === 'custom' && savedCustom) {
      applyPalette(customToPalette(savedCustom));
      return;
    }
    applyPalette(getPalette(state.paletteId) ?? null);
  };

  useEffect(() => {
    if (!open || !active) return;

    const current: SnapshotState = {
      paletteId: active.paletteId ?? null,
      customPalette: active.customPalette ?? null,
    };
    setSnapshot(current);
    setMode('light');
    darkTouchedRef.current = new Set();

    const savedCustom = active.paletteId === 'custom' ? asCustomPalette(active.customPalette) : null;
    setDraft(clonePalette(savedCustom ?? DEFAULT_CUSTOM));
  }, [open, active?.id, active?.paletteId, active?.customPalette]);

  useEffect(() => {
    if (!open) return;
    applyPalette(customToPalette(draft));
  }, [open, draft]);

  const lowContrastWarning = useMemo(() => contrastRatio(draft[mode].primary, '#FFFFFF') < 3, [draft, mode]);

  const updateChannel = (channel: PaletteChannel, raw: string) => {
    if (mode === 'dark') darkTouchedRef.current.add(channel);
    setDraft((prev) => {
      const next = clonePalette(prev);
      const nextHex = normalizeToHex(raw, next[mode][channel]);
      next[mode][channel] = nextHex;
      if (mode === 'light' && !darkTouchedRef.current.has(channel)) {
        next.dark[channel] = deriveDark(nextHex);
      }
      return next;
    });
  };

  const handleDialogChange = (nextOpen: boolean) => {
    if (!nextOpen) restoreSnapshot(snapshot);
    onOpenChange(nextOpen);
  };

  const handleSave = async () => {
    if (!active?.id || !user.id) return;
    setSaving(true);
    try {
      await updateWorkspace(active.id, { paletteId: 'custom', customPalette: draft }, user.id);
      setSnapshot({ paletteId: 'custom', customPalette: clonePalette(draft) });
      toast.success('Custom theme saved');
      onOpenChange(false);
    } catch {
      restoreSnapshot(snapshot);
      toast.error('Failed to save custom theme');
    } finally {
      setSaving(false);
    }
  };

  if (!isOwner || !active) return null;

  return (
    <Dialog open={open} onOpenChange={handleDialogChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Build Custom Theme</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="inline-flex rounded-lg border border-border bg-muted/30 p-1">
            <button
              type="button"
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${mode === 'light' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              onClick={() => setMode('light')}
            >
              Light
            </button>
            <button
              type="button"
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${mode === 'dark' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              onClick={() => setMode('dark')}
            >
              Dark
            </button>
          </div>

          {([
            { key: 'primary', label: 'Primary' },
            { key: 'accent1', label: 'AI Agenda' },
            { key: 'accent2', label: 'AI Summary' },
          ] as Array<{ key: PaletteChannel; label: string }>).map((entry) => (
            <div key={entry.key} className="rounded-xl border border-border p-4">
              <p className="mb-3 text-sm font-medium text-foreground">{entry.label}</p>
              <ColorWheelPicker
                value={draft[mode][entry.key]}
                onChange={(nextValue) => updateChannel(entry.key, nextValue)}
              />
            </div>
          ))}

          {lowContrastWarning && (
            <p className="text-xs text-amber-600">
              Low contrast - white button text may be hard to read on this primary.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => handleDialogChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void handleSave()} disabled={saving}>
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
