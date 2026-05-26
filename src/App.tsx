import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTheme } from 'next-themes';
import { Sun, Moon } from 'lucide-react';
import { useAuth, useUser, useSession } from '@clerk/clerk-react';
import { Sidebar } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { WorkspaceTabs } from './components/WorkspaceTabs';
import { HomeFeed } from './components/HomeFeed';
import { PreMeetingTab } from './components/PreMeetingTab';
import { GroupTodoList } from './components/GroupTodoList';
import { AllTasksView } from './components/AllTasksView';
import { ProjectAIChatbot } from './components/ProjectAIChatbot';
import { FriendsManager } from './components/FriendsManager';
import { Settings } from './components/Settings';
import { ProjectsView } from './components/ProjectsView';
import { NotesView } from './components/NotesView';
import { DebriefView } from './components/DebriefView';
import { MeetingView } from './components/MeetingView';
import { NotificationBell } from './components/NotificationBell';
import { Onboarding } from './components/Onboarding';
import { InvitedOnboarding } from './components/InvitedOnboarding';
import { AuthGate } from './components/AuthGate';
import { BetaGate } from './components/BetaGate';
import { ADMIN_USER_IDS } from './lib/admins';
import { BrainDumpCapture } from './components/BrainDumpCapture';
import { BrainDumpPage } from './components/BrainDumpPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalFAB, QuickAddTaskDialog, FeedbackDialog } from './components/GlobalFAB';
import { AdminPage } from './components/AdminPage';
import { WeeklyDigest } from './components/WeeklyDigest';
import { CalendarView } from './components/CalendarView';
import { HelpDrawer } from './components/HelpDrawer';
import { WhatsNewPopup } from './components/WhatsNewPopup';
import { TaskBurn } from './components/TaskBurn';
import { PersonalWorkspaceNudge } from './components/PersonalWorkspaceNudge';
import { PersonalWorkspaceSetup } from './components/PersonalWorkspaceSetup';
import { ActivityTicker } from './components/ActivityTicker';
import { CommandPalette } from './components/CommandPalette';
import { ShortcutHelpOverlay } from './components/ShortcutHelpOverlay';
import { useGlobalShortcuts } from './lib/useGlobalShortcuts';
import { useUserStore } from './store/useUserStore';
import { useTaskStore } from './store/useTaskStore';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { useMeetingStore } from './store/useMeetingStore';
import { useBrainDumpStore } from './store/useBrainDumpStore';
import { usePreferencesStore } from './store/usePreferencesStore';
import { useCalendarSync } from './hooks/useCalendarSync';
import { toast } from 'sonner';
import { setSupabaseToken } from './lib/supabase';
import { setApiClerkToken } from './lib/api';
import { clearPersistedClientState, rehydratePersistedClientState } from './lib/clientState';
import { setPersistedClientUserId } from './lib/clientStateScope';
import { setSentryUser } from './lib/sentry';
import { identify, track } from './lib/posthog';
import { SentryTestButton } from './components/SentryTestButton';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

type Screen =
  | 'home' | 'friends' | 'tasks' | 'projects' | 'notes' | 'calendar'
  | 'ai-chat' | 'settings' | 'pre-meeting' | 'todo-list' | 'ai-chatbot' | 'debrief' | 'brain-dump' | 'admin' | 'weekly-digest';



interface AppShellProps {
  getGoogleToken?: () => Promise<string | null>;
}

export function AppShell({ getGoogleToken }: AppShellProps = {}) {
  // Persist current screen + meeting across page refreshes
  const [currentScreen, setCurrentScreenRaw] = useState<Screen>(() => {
    const saved = sessionStorage.getItem('queu-screen') as Screen | null;
    const validScreens: Screen[] = [
      'home', 'friends', 'tasks', 'projects', 'notes', 'calendar',
      'ai-chat', 'settings', 'pre-meeting', 'todo-list', 'ai-chatbot',
      'debrief', 'brain-dump', 'admin', 'weekly-digest',
    ];
    return saved && validScreens.includes(saved) ? saved : 'home';
  });
  const [selectedMeetingId, setSelectedMeetingIdRaw] = useState<string>(
    () => sessionStorage.getItem('queu-meeting-id') ?? ''
  );

  const setCurrentScreen = (screen: Screen) => {
    setCurrentScreenRaw(screen);
    sessionStorage.setItem('queu-screen', screen);
  };
  const setSelectedMeetingId = (id: string) => {
    setSelectedMeetingIdRaw(id);
    if (id) sessionStorage.setItem('queu-meeting-id', id);
    else sessionStorage.removeItem('queu-meeting-id');
  };
  const [showBrainDumpCapture, setShowBrainDumpCapture] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  const [showTaskBurn, setShowTaskBurn] = useState(false);
  const [showPersonalSetup, setShowPersonalSetup] = useState(false);
  const [personalSetupWsId, setPersonalSetupWsId] = useState('');
  // Tracks whether the nudge should be visible — triggered by first task complete
  const [showPersonalNudge, setShowPersonalNudge] = useState(false);
  const { theme, setTheme } = useTheme();
  const { pendingCount } = useBrainDumpStore();
  const { user } = useUserStore();
  const isAdmin = ADMIN_USER_IDS.has(user.id);

  const { workspaces, currentWorkspaceId, isLoaded: workspacesLoaded } = useWorkspaceStore();
  const { getMeeting } = useMeetingStore();

  // Apply workspace accent color whenever the active workspace changes
  useEffect(() => {
    const accentEnabled = localStorage.getItem('queu-accent-enabled') === 'true';
    if (!accentEnabled) return;
    const ws = workspaces.find((w) => w.id === currentWorkspaceId);
    if (!ws?.color) return;
    const tailwindToHex: Record<string, string> = {
      'bg-sky-400': '#38bdf8', 'bg-blue-500': '#3b82f6', 'bg-blue-700': '#1d4ed8',
      'bg-violet-500': '#8b5cf6', 'bg-purple-500': '#a855f7', 'bg-indigo-500': '#6366f1',
      'bg-pink-500': '#ec4899', 'bg-rose-500': '#f43f5e', 'bg-red-500': '#ef4444',
      'bg-orange-500': '#f97316', 'bg-amber-500': '#f59e0b', 'bg-yellow-400': '#facc15',
      'bg-lime-500': '#84cc16', 'bg-green-500': '#22c55e', 'bg-emerald-500': '#10b981',
      'bg-teal-500': '#14b8a6', 'bg-cyan-500': '#06b6d4',
      'bg-slate-500': '#64748b', 'bg-gray-500': '#6b7280', 'bg-zinc-700': '#3f3f46',
    };
    const hex = ws.color.startsWith('#') ? ws.color : (tailwindToHex[ws.color] ?? null);
    if (hex) document.documentElement.style.setProperty('--workspace-primary', hex);
  }, [currentWorkspaceId, workspaces]);

  const { sync, isLoading: calendarLoading, error: calendarError, lastSynced } =
    useCalendarSync({ getGoogleToken });

  useEffect(() => {
    const handler = () => sync();
    window.addEventListener('queu-trigger-calendar-sync', handler);
    return () => window.removeEventListener('queu-trigger-calendar-sync', handler);
  }, [sync]);

  useGlobalShortcuts({
    onOpenShortcutHelp: () => setShowShortcutHelp(true),
    onNewTask: () => window.dispatchEvent(new CustomEvent('queu:open-quick-task')),
    onNewMeeting: () => window.dispatchEvent(new CustomEvent('open-create-meeting')),
    onFocusSearch: () => {
      // Open the palette as the canonical search surface.
      setShowCommandPalette(true);
    },
    onNavigate: (screen) => setCurrentScreen(screen as Screen),
  });

  // Trigger personal workspace nudge after first task is completed.
  // Only fires if there's a pending personal workspace (invited user flow).
  useEffect(() => {
    const hasPendingPersonal = !!sessionStorage.getItem('queu_personal_workspace_id');
    const alreadyDismissed = !!localStorage.getItem('queu_personal_nudge_dismissed');
    if (!hasPendingPersonal || alreadyDismissed) return;

    const handler = () => {
      // Show nudge on first task status toggle to completed
      setShowPersonalNudge(true);
    };
    window.addEventListener('queu:task-completed', handler);
    return () => window.removeEventListener('queu:task-completed', handler);
  }, []);

  // Listen for workspace-join toast events (from the existing-user invite accept flow)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ message: string; type: string }>).detail;
      if (detail.type === 'success') toast.success(detail.message);
      else toast(detail.message);
    };
    window.addEventListener('queu:toast', handler);
    return () => window.removeEventListener('queu:toast', handler);
  }, []);

  // Listen for navigate events dispatched from child components (e.g. ProjectsView)
  useEffect(() => {
    const handler = (e: Event) => {
      const screen = (e as CustomEvent<string>).detail as Screen;
      setCurrentScreen(screen);
    };
    window.addEventListener('navigate', handler);
    return () => window.removeEventListener('navigate', handler);
  }, []);

  // Listen for global brain-dump open event (from any FAB)
  useEffect(() => {
    const handler = () => setShowBrainDumpCapture(true);
    window.addEventListener('open-brain-dump', handler);
    return () => window.removeEventListener('open-brain-dump', handler);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    track('$pageview', { screen: currentScreen });
  }, [currentScreen]);

  const handleMeetingSelect = (id: string) => {
    setSelectedMeetingId(id);
    setCurrentScreen('pre-meeting'); // MeetingView handles prep/debrief tab internally
  };
  const handleBackToHome = () => {
    setCurrentScreen('home');
    setSelectedMeetingId('');
  };
  const handleNavigate = (screen: string) => setCurrentScreen(screen as Screen);

  // Wait for Supabase load before deciding to show onboarding
  if (!workspacesLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // First-run: no workspaces yet
  if (workspaces.length === 0) {
    // If the user arrived via a workspace invite link, skip "create workspace" and
    // show the invite-join screen instead.
    const urlParams = new URLSearchParams(window.location.search);
    const workspaceInviteToken = urlParams.get('workspace_invite_token');
    if (workspaceInviteToken) {
      return <InvitedOnboarding token={workspaceInviteToken} />;
    }
    return <Onboarding />;
  }

  const renderContent = () => {
    const wrap = (node: React.ReactNode) => <ErrorBoundary key={currentScreen}>{node}</ErrorBoundary>;
    switch (currentScreen) {
      case 'home':
        return <HomeFeed onMeetingSelect={handleMeetingSelect} calendarError={calendarError} hasGoogleToken={!!getGoogleToken} onGoToSettings={() => handleNavigate('settings')} onTaskBurn={() => setShowTaskBurn(true)} onNavigate={handleNavigate} />;
      case 'friends':
        return <FriendsManager />;
      case 'tasks':
        return <AllTasksView onBack={handleBackToHome} onAIHelp={() => setCurrentScreen('ai-chatbot')} onBrainDump={() => setShowBrainDumpCapture(true)} onMeetingSelect={handleMeetingSelect} />;
      case 'projects':
        return <ProjectsView onMeetingSelect={handleMeetingSelect} />;
      case 'calendar':
        return wrap(
          <CalendarView
            onMeetingSelect={handleMeetingSelect}
            onSync={() => sync()}
            syncing={calendarLoading}
            syncError={calendarError}
            lastSynced={lastSynced}
            hasGoogleToken={!!getGoogleToken}
          />
        );
      case 'notes':
        return <NotesView />
      case 'ai-chat':
        return <ProjectAIChatbot onBack={handleBackToHome} />;
      case 'settings':
        return <Settings getGoogleToken={getGoogleToken} />;
      case 'admin':
        return wrap(<AdminPage />);
      case 'weekly-digest':
        return wrap(
          <WeeklyDigest
            onBack={handleBackToHome}
            onMeetingSelect={handleMeetingSelect}
          />
        );
      case 'brain-dump':
        return wrap(<BrainDumpPage />);
      case 'debrief': // keep for any direct nav, redirect to unified view
      case 'pre-meeting':
        return wrap(
          <MeetingView
            meetingId={selectedMeetingId}
            onBack={handleBackToHome}
            onViewTasks={() => setCurrentScreen('todo-list')}
          />
        );
      case 'todo-list':
        return wrap(
          <GroupTodoList
            onBack={() => setCurrentScreen('pre-meeting')}
            onAIHelp={() => setCurrentScreen('ai-chatbot')}
            onBrainDump={() => setShowBrainDumpCapture(true)}
            onMeetingSelect={handleMeetingSelect}
          />
        );
      case 'ai-chatbot':
        return wrap(<ProjectAIChatbot onBack={() => setCurrentScreen('todo-list')} />);
      default:
        return wrap(<HomeFeed onMeetingSelect={handleMeetingSelect} calendarError={calendarError} hasGoogleToken={!!getGoogleToken} onGoToSettings={() => handleNavigate('settings')} onTaskBurn={() => setShowTaskBurn(true)} onNavigate={handleNavigate} />);
    }
  };

  const calendarLabel = calendarLoading ? '⟳ Syncing...'
    : calendarError ? '⚠ Calendar'
    : lastSynced ? '⟳ Calendar'
    : '⟳ Calendar';

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar — desktop only */}
      <div className="hidden md:flex">
        <Sidebar
          currentScreen={currentScreen}
          onNavigate={handleNavigate}
          brainDumpPendingCount={pendingCount}
          isAdmin={isAdmin}
          onFeedback={() => setShowFeedback(true)}
          onHelp={() => setShowHelp(true)}
        />
      </div>

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top header */}
        <div className="bg-background border-b border-border p-3 md:p-4">
          <div className="flex items-center justify-between gap-2">
            {/* Activity ticker — center of header, desktop only */}
            <div className="flex-1 flex justify-center">
              <ActivityTicker />
            </div>
            <div className="flex items-center gap-2">
              {/* Header pill: date + calendar sync + theme toggle */}
              <div className="flex items-center gap-2 md:gap-3 px-3 py-1.5 rounded-full bg-muted border border-border shadow-sm">
                {/* Date — hidden on small screens */}
                <span className="hidden sm:block text-xs font-medium text-foreground/70">
                  {new Date().toLocaleDateString('en-US', {
                    weekday: 'short', month: 'short', day: 'numeric',
                  })}
                </span>
                {getGoogleToken && (
                  <>
                    <span className="hidden sm:block w-px h-3 bg-border" />
                    <button
                      onClick={sync}
                      disabled={calendarLoading}
                      title={calendarError ?? (lastSynced ? `Last synced: ${lastSynced.toLocaleTimeString()}` : 'Sync calendar')}
                      className="text-xs font-medium text-muted-foreground hover:text-primary transition-colors disabled:opacity-50"
                    >
                      {calendarLabel}
                    </button>
                  </>
                )}
                <span className="w-px h-3 bg-border" />
                <button
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  title="Toggle theme"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <span className="w-px h-3 bg-border" />
                <NotificationBell onMeetingSelect={handleMeetingSelect} />
              </div>
            </div>
          </div>
        </div>

        <WorkspaceTabs />

        {/* Main content — pad bottom for mobile nav */}
        <div className="flex-1 overflow-auto pb-16 md:pb-0">{renderContent()}</div>
      </div>

      {/* Bottom nav — mobile only */}
      <BottomNav
        currentScreen={currentScreen}
        onNavigate={handleNavigate}
        isAdmin={isAdmin}
        onFeedback={() => setShowFeedback(true)}
        onHelp={() => setShowHelp(true)}
      />

      <BrainDumpCapture
        open={showBrainDumpCapture}
        onClose={() => setShowBrainDumpCapture(false)}
        onComplete={() => { setShowBrainDumpCapture(false); setCurrentScreen('brain-dump'); }}
      />

      <GlobalFAB
        onBrainDump={() => setShowBrainDumpCapture(true)}
        onNavigate={handleNavigate}
        onTaskBurn={() => setShowTaskBurn(true)}
      />

      <FeedbackDialog
        open={showFeedback}
        onClose={() => setShowFeedback(false)}
      />

      <HelpDrawer open={showHelp} onClose={() => setShowHelp(false)} />
      <WhatsNewPopup />
      <TaskBurn open={showTaskBurn} onClose={() => setShowTaskBurn(false)} />
      <CommandPalette
        open={showCommandPalette}
        onOpenChange={setShowCommandPalette}
        onNavigate={(screen) => setCurrentScreen(screen as any)}
        onMeetingSelect={handleMeetingSelect}
        onSyncCalendar={() => sync()}
        onNewTask={() => {
          window.dispatchEvent(new CustomEvent('queu:open-quick-task'));
        }}
        onNewMeeting={() => {
          window.dispatchEvent(new CustomEvent('open-create-meeting'));
        }}
        onOpenFeedback={() => setShowFeedback(true)}
        onOpenHelp={() => setShowHelp(true)}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        isAdmin={isAdmin}
      />
      <ShortcutHelpOverlay
        open={showShortcutHelp}
        onOpenChange={setShowShortcutHelp}
      />

      {/* Personal workspace nudge — fires after first task complete (invited users) */}
      {showPersonalNudge && (
        <PersonalWorkspaceNudge
          onSetupPersonal={(wsId) => {
            setShowPersonalNudge(false);
            setPersonalSetupWsId(wsId);
            setShowPersonalSetup(true);
          }}
        />
      )}

      {/* Personal workspace personalization modal + tour */}
      <PersonalWorkspaceSetup
        open={showPersonalSetup}
        workspaceId={personalSetupWsId}
        onComplete={() => setShowPersonalSetup(false)}
      />

      {/* Sentry install verification button. Dev-only or ?sentry-test=1. */}
      <SentryTestButton />
    </div>
  );
}

function AuthenticatedApp() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { session } = useSession();
  const { setUser } = useUserStore();
  const { loadFromSupabase: loadTasksFromSupabase } = useTaskStore();
  const { loadFromSupabase: loadWorkspacesFromSupabase, setCurrentWorkspace: switchWorkspace } = useWorkspaceStore();
  const { defaultWorkspaceId } = usePreferencesStore();
  const { loadPending: loadBrainDumpPending } = useBrainDumpStore();

  const cachedTokenRef = useRef<{ token: string; expiresAt: number } | null>(null);
  const getGoogleToken = useCallback(async (): Promise<string | null> => {
    try {
      if (!session) return null;
      const now = Date.now();
      if (cachedTokenRef.current && cachedTokenRef.current.expiresAt > now) {
        return cachedTokenRef.current.token;
      }
      const clerkToken = await session.getToken();
      if (!clerkToken) return null;
      cachedTokenRef.current = { token: clerkToken, expiresAt: now + 50000 };
      return clerkToken;
    } catch (e) {
      console.error('[getGoogleToken]', e);
      return null;
    }
  }, [session]);

  useEffect(() => {
    if (!session || !user) {
      setSentryUser(null);
      return;
    }

    const email = user.primaryEmailAddress?.emailAddress;
    const name = user.fullName ?? undefined;
    setSentryUser({ id: user.id, email });
    identify(user.id, { email, name });
  }, [session, user]);

  // Keep Supabase token in sync with Clerk session so RLS auth.uid() works.
  // After setting the token, immediately load user data so RLS resolves correctly.
  useEffect(() => {
    if (!session || !user) { setSupabaseToken(null); setApiClerkToken(null); return; }

    const init = async () => {
      // Must use the 'supabase' JWT template so the token is signed with the
      // Supabase JWT secret and auth.uid() resolves correctly in RLS policies.
      let token: string | null = null;
      try {
        token = await session.getToken({ template: 'supabase' });
      } catch (err) {
        console.error('[Queu] Failed to get Supabase JWT from Clerk — check that the "supabase" JWT template exists in your Clerk dashboard:', err);
      }

      if (!token) {
        console.warn('[Queu] Clerk returned a null Supabase JWT — RLS writes will be blocked until a valid token is obtained.');
      }

      setSupabaseToken(token);

      const existingUserId = useUserStore.getState().user.id;
      if (existingUserId && existingUserId !== user.id) {
        clearPersistedClientState(existingUserId);
      }
      setPersistedClientUserId(user.id);
      await rehydratePersistedClientState();

      // Now that the token is live, load data
      setUser({
        id: user.id,
        name: user.fullName ?? 'User',
        email: user.primaryEmailAddress?.emailAddress ?? '',
        avatar: user.imageUrl,
      });
      await loadWorkspacesFromSupabase(user.id);
      // After workspaces load, honour the user's default workspace preference
      if (defaultWorkspaceId) {
        const exists = useWorkspaceStore.getState().workspaces.find((w) => w.id === defaultWorkspaceId);
        if (exists) switchWorkspace(defaultWorkspaceId);
      }
      void loadTasksFromSupabase();
      void loadBrainDumpPending(user.id);
    };

    void init();

    // Refresh the Clerk→Supabase JWT every 50 s (tokens expire in ~60 s).
    // Only update when we actually receive a token — never wipe a valid token
    // with null due to a transient Clerk error.
    const interval = setInterval(() => {
      void session.getToken({ template: 'supabase' }).then((t) => {
        if (t) setSupabaseToken(t);
      });
    }, 50_000);

    // Expose a raw Clerk token globally so non-hook components (e.g. Automations tab)
    // can authenticate API calls without prop-drilling, AND stash it inside src/lib/api.ts
    // so post() and the brain-dump helpers can attach Authorization headers automatically.
    void session.getToken().then((t) => {
      if (t) {
        (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token = t;
        setApiClerkToken(t);
      }
    });
    const rawInterval = setInterval(() => {
      void session.getToken().then((t) => {
        if (t) {
          (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token = t;
          setApiClerkToken(t);
        }
      });
    }, 50_000);

    return () => { clearInterval(interval); clearInterval(rawInterval); };
  }, [session, user]);

  // Accept meeting invite token from URL
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const inviteToken = params.get('invite_token');
    if (!inviteToken) return;

    const url = new URL(window.location.href);
    url.searchParams.delete('invite_token');
    window.history.replaceState({}, '', url.toString());

    const clerkToken = (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token ?? '';
    const authHeaders = new Headers({ 'Content-Type': 'application/json' });
    if (clerkToken) {
      authHeaders.set('Authorization', `Bearer ${clerkToken}`);
    }

    fetch('/api/meetings/accept-invite', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ token: inviteToken }),
    })
      .then((r) => r.json())
      .then((data: unknown) => {
        const result = data as { meetingTitle?: string; meetingId?: string };
        if (result.meetingTitle) {
          console.log('[AcceptInvite] Joined meeting:', result.meetingTitle);
        }
      })
      .catch((err: unknown) => {
        console.error('[AcceptInvite] Failed to accept meeting invite:', err);
      });
  }, [user]);

  // Accept workspace invite token from URL — handles both:
  //   a) Existing users who click an invite link while already signed in
  //   b) New users who just signed up via Clerk (token stashed in sessionStorage)
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const wsToken =
      params.get('workspace_invite_token') ??
      sessionStorage.getItem('queu_pending_workspace_invite');
    if (!wsToken) return;

    // Clean up from both URL and sessionStorage
    sessionStorage.removeItem('queu_pending_workspace_invite');
    const url = new URL(window.location.href);
    url.searchParams.delete('workspace_invite_token');
    window.history.replaceState({}, '', url.toString());

    const clerkToken = (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token ?? '';
    const authHeaders = new Headers({ 'Content-Type': 'application/json' });
    if (clerkToken) {
      authHeaders.set('Authorization', `Bearer ${clerkToken}`);
    }

    fetch('/api/workspace/accept-invite', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ token: wsToken }),
    })
      .then((r) => r.json())
      .then((data: unknown) => {
        const result = data as {
          workspaceId?: string;
          workspaceName?: string;
          workspaceType?: string;
          workspaceColor?: string;
          alreadyAccepted?: boolean;
          error?: string;
        };
        if (result.error) {
          console.error('[WorkspaceInvite] Error:', result.error);
          return;
        }
        if (result.workspaceId && result.workspaceName) {
          // Add joined workspace to store and switch to it
          const { workspaces: currentWs } = useWorkspaceStore.getState();
          const alreadyInStore = currentWs.some((w) => w.id === result.workspaceId);
          if (!alreadyInStore) {
            useWorkspaceStore.setState((s) => ({
              workspaces: [
                ...s.workspaces,
                {
                  id: result.workspaceId!,
                  name: result.workspaceName!,
                  type: (result.workspaceType ?? 'work') as import('./store/types').Workspace['type'],
                  color: result.workspaceColor ?? 'bg-blue-500',
                  memberCount: 1,
                },
              ],
              currentWorkspaceId: result.workspaceId!,
            }));
          } else {
            useWorkspaceStore.getState().setCurrentWorkspace(result.workspaceId!);
          }
          // Toast confirmation — dispatch a custom event that any toast listener can pick up
          window.dispatchEvent(
            new CustomEvent('queu:toast', {
              detail: { message: `You've joined ${result.workspaceName}`, type: 'success' },
            })
          );
        }
      })
      .catch((err: unknown) => {
        console.error('[WorkspaceInvite] Failed to accept invite:', err);
      });
  }, [user]);

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isSignedIn) return <AuthGate />;

  return (
    <BetaGate>
      <AppShell getGoogleToken={getGoogleToken} />
    </BetaGate>
  );
}

export default function App() {
  // Persist workspace invite token through Clerk's sign-in redirect.
  // If a token is in the URL, stash it in sessionStorage before Clerk
  // potentially wipes the query string during its hash-routing flow.
  // AuthenticatedApp reads from sessionStorage as a fallback.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('workspace_invite_token');
    if (token) {
      sessionStorage.setItem('queu_pending_workspace_invite', token);
    }
  }, []);

  if (PUBLISHABLE_KEY) return <AuthenticatedApp />;
  return <AppShell />;
}
