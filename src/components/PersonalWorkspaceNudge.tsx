import { useState, useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import { Button } from './ui/button';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { supabase } from '@/lib/supabase';
import type { Workspace } from '@/store/types';

const NUDGE_DISMISSED_KEY = 'queu_personal_nudge_dismissed';
const NUDGE_SHOWN_KEY = 'queu_personal_nudge_shown';

interface PersonalWorkspaceNudgeProps {
  /** Called when user clicks "Set up my space" — triggers personalization modal */
  onSetupPersonal: (workspaceId: string) => void;
}

/**
 * Shown after the user completes their first task in an invited workspace.
 * Surfaces their silently-created personal workspace.
 * Dismissible — won't show again once dismissed.
 */
export function PersonalWorkspaceNudge({ onSetupPersonal }: PersonalWorkspaceNudgeProps) {
  const [visible, setVisible] = useState(false);
  const [personalWsId, setPersonalWsId] = useState('');
  const [personalWsName, setPersonalWsName] = useState('');

  useEffect(() => {
    // Only show once, and only if dismissed flag isn't set
    if (
      localStorage.getItem(NUDGE_DISMISSED_KEY) ||
      sessionStorage.getItem(NUDGE_SHOWN_KEY)
    ) return;

    const wsId = sessionStorage.getItem('queu_personal_workspace_id');
    const wsName = sessionStorage.getItem('queu_personal_workspace_name');
    if (!wsId) return;

    setPersonalWsId(wsId);
    setPersonalWsName(wsName ?? 'My Workspace');
    setVisible(true);
    sessionStorage.setItem(NUDGE_SHOWN_KEY, 'true');
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    localStorage.setItem(NUDGE_DISMISSED_KEY, 'true');
  };

  const handleSetup = async () => {
    if (!personalWsId) return;
    setVisible(false);

    // Fetch the personal workspace from DB and add it to the store
    const { data } = await supabase
      .from('workspaces')
      .select('id, name, type, color')
      .eq('id', personalWsId)
      .single();

    if (data) {
      const ws = data as { id: string; name: string; type: string; color: string };
      const personalWorkspace: Workspace = {
        id: ws.id,
        name: ws.name,
        type: ws.type as Workspace['type'],
        color: ws.color,
        memberCount: 1,
      };
      useWorkspaceStore.setState((s) => ({
        workspaces: [...s.workspaces.filter((w) => w.id !== ws.id), personalWorkspace],
        currentWorkspaceId: ws.id,
      }));
    }

    // Clean up sessionStorage
    sessionStorage.removeItem('queu_personal_workspace_id');
    sessionStorage.removeItem('queu_personal_workspace_name');

    // Trigger personalization modal
    onSetupPersonal(personalWsId);
  };

  if (!visible) return null;

  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-full max-w-sm px-4 md:px-0 animate-in slide-in-from-bottom-4 duration-300">
      <div className="bg-card border border-border rounded-2xl shadow-xl p-4 flex items-start gap-3">
        <div className="w-9 h-9 bg-violet-500/15 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5">
          <Sparkles className="w-4 h-4 text-violet-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground leading-tight">
            Want a space just for you?
          </p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Your personal workspace is ready. Set it up when you have a moment.
          </p>
          <div className="flex items-center gap-2 mt-3">
            <Button
              size="sm"
              className="h-7 text-xs bg-violet-500 hover:bg-violet-600"
              onClick={() => void handleSetup()}
            >
              Set up {personalWsName}
            </Button>
            <button
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={handleDismiss}
            >
              Maybe later
            </button>
          </div>
        </div>
        <button
          onClick={handleDismiss}
          className="text-muted-foreground/50 hover:text-muted-foreground transition-colors flex-shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
