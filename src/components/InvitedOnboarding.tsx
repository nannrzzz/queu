import { useState, useEffect } from 'react';
import { Loader2, Users, Sparkles } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { supabase } from '@/lib/supabase';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import type { Workspace } from '@/store/types';

interface InvitedOnboardingProps {
  token: string;
}

type State = 'loading' | 'ready' | 'joining' | 'error';

interface InviteInfo {
  workspaceId: string;
  workspaceName: string;
  workspaceType: string;
  workspaceColor: string;
  status?: string;
  inviterName?: string;
}

export function InvitedOnboarding({ token }: InvitedOnboardingProps) {
  const { user } = useUserStore();
  const { addWorkspace: _addWorkspace, setCurrentWorkspace, workspaces } = useWorkspaceStore();
  const getFreshToken = useGetFreshClerkToken();

  const [state, setState] = useState<State>('loading');
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [displayName, setDisplayName] = useState(user?.name ?? '');
  const [errorMsg, setErrorMsg] = useState('');

  // Pre-fetch invite info so we can show the workspace name
  useEffect(() => {
    if (!token) return;

    fetch(`/api/workspace/invite/${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((data: unknown) => {
        const d = data as { workspaceId?: string; workspaceName?: string; workspaceType?: string; workspaceColor?: string; status?: string; inviterName?: string; error?: string };
        if (d.error) {
          setErrorMsg(d.error);
          setState('error');
        } else {
          setInviteInfo({
            workspaceId: d.workspaceId ?? '',
            workspaceName: d.workspaceName ?? 'Unknown Workspace',
            workspaceType: d.workspaceType ?? 'work',
            workspaceColor: d.workspaceColor ?? 'bg-blue-500',
            status: d.status,
            inviterName: d.inviterName,
          });
          setState('ready');
        }
      })
      .catch(() => {
        setErrorMsg('Could not load invite details. The link may be invalid or expired.');
        setState('error');
      });
  }, [token]);

  const handleJoin = async () => {
    if (!user?.id || !inviteInfo) return;
    setState('joining');

    const email = user.email ?? '';
    const clerkToken = (await getFreshToken()) ?? '';
    const authHeaders = new Headers({ 'Content-Type': 'application/json' });
    if (clerkToken) {
      authHeaders.set('Authorization', `Bearer ${clerkToken}`);
    }

    try {
      const res = await fetch('/api/workspace/accept-invite', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          token,
          name: displayName.trim() || email.split('@')[0],
        }),
      });

      const data = await res.json() as {
        workspaceId?: string;
        workspaceName?: string;
        workspaceType?: string;
        workspaceColor?: string;
        error?: string;
      };

      if (!res.ok || data.error) {
        throw new Error(data.error ?? 'Failed to join workspace');
      }

      // Add the joined workspace to the local store so the app can switch to it
      const joinedWorkspace: Workspace = {
        id: data.workspaceId ?? inviteInfo.workspaceId,
        name: data.workspaceName ?? inviteInfo.workspaceName,
        type: (data.workspaceType ?? inviteInfo.workspaceType) as Workspace['type'],
        color: data.workspaceColor ?? inviteInfo.workspaceColor,
        memberCount: 1,
      };

      // Silently create a personal workspace in the background.
      // Don't show it yet — it surfaces via the first-task-complete nudge.
      // We insert directly to Supabase so it exists, but don't add to store nav yet.
      if (user?.id) {
        void (async () => {
          try {
            const { data: personalWs } = await supabase
              .from('workspaces')
              .insert({
                name: `${displayName.trim() || 'My'} Workspace`,
                type: 'personal',
                color: 'bg-violet-500',
                owner_id: user.id,
                user_id: user.id,
                description: 'Your personal workspace.',
              })
              .select('id, name, type, color')
              .single();
            if (personalWs) {
              // Stash the personal workspace ID so the nudge can reveal it later
              const ws = personalWs as { id: string; name: string; type: string; color: string };
              sessionStorage.setItem('queu_personal_workspace_id', ws.id);
              sessionStorage.setItem('queu_personal_workspace_name', ws.name);
            }
          } catch {
            // Non-fatal — user can create a personal workspace manually later
          }
        })();
      }

      // Switch to the invited workspace immediately
      useWorkspaceStore.setState((s) => ({
        workspaces: [...s.workspaces, joinedWorkspace],
        currentWorkspaceId: joinedWorkspace.id,
      }));

      // Remove token from URL
      const url = new URL(window.location.href);
      url.searchParams.delete('workspace_invite_token');
      window.history.replaceState({}, '', url.toString());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong');
      setState('ready');
    }
  };

  // ── Loading ──
  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  // ── Error ──
  if (state === 'error') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 bg-red-100 dark:bg-red-900/30 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <span className="text-2xl">⚠️</span>
        </div>
        <h1 className="text-xl font-bold text-foreground mb-2">Invite unavailable</h1>
        <p className="text-muted-foreground text-sm max-w-xs mb-6">{errorMsg}</p>
        <Button variant="outline" onClick={() => window.location.replace('/')}>
          Go to Queu
        </Button>
      </div>
    );
  }

  // ── Ready / Joining ──
  const colorClass = inviteInfo?.workspaceColor ?? 'bg-blue-500';

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
      {/* Logo */}
      <div className="mb-10 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center">
          <img src="/queu-icon-light.svg" alt="" aria-hidden="true" className="h-16 w-16 dark:hidden" />
          <img src="/queu-icon-dark.svg" alt="" aria-hidden="true" className="hidden h-16 w-16 dark:block" />
        </div>
        <h1 className="text-3xl font-bold text-foreground">You're invited</h1>
        <p className="text-muted-foreground mt-2">
          You've been invited to join a workspace on Queu.
        </p>
      </div>

      {/* Card */}
      <div className="bg-card rounded-2xl shadow-xl p-8 w-full max-w-md">
        {/* Workspace badge */}
        <div className="flex items-center gap-3 mb-6">
          <div className={`w-12 h-12 ${colorClass} rounded-xl flex items-center justify-center text-white flex-shrink-0 shadow-sm`}>
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Joining</p>
            <h2 className="font-bold text-lg text-foreground leading-tight">
              {inviteInfo?.workspaceName}
            </h2>
          </div>
        </div>

        <div className="space-y-4">
          {/* Display name */}
          <div>
            <label className="text-sm font-medium text-foreground/80 mb-1.5 block">
              Your display name
            </label>
            <Input
              placeholder="How should teammates see you?"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleJoin()}
              autoFocus
            />
          </div>

          {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}

          <Button
            onClick={() => void handleJoin()}
            disabled={state === 'joining' || !user?.id}
            className="w-full h-11 text-base"
          >
            {state === 'joining' ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Joining…</>
            ) : (
              `Join ${inviteInfo?.workspaceName ?? 'Workspace'}`
            )}
          </Button>
        </div>
      </div>

      {/* Subtle personal workspace hint */}
      <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground/50">
        <Sparkles className="w-3 h-3 flex-shrink-0" />
        <span>We'll set up a personal workspace for you too — you'll find it when you're ready.</span>
      </div>
    </div>
  );
}
