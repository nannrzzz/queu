import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { useTheme } from 'next-themes';
import { Sun, Moon, WifiOff } from 'lucide-react';
import { useAuth, useUser, useSession } from '@clerk/clerk-react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Sidebar } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { WorkspaceTabs } from './components/WorkspaceTabs';
import { HomeFeed } from './components/HomeFeed';
import { NotificationBell } from './components/NotificationBell';
import { Onboarding } from './components/Onboarding';
import { InvitedOnboarding } from './components/InvitedOnboarding';
import { AuthGate } from './components/AuthGate';
import { ADMIN_USER_IDS } from './lib/admins';
import { BrainDumpCapture } from './components/BrainDumpCapture';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalFAB, QuickAddTaskDialog, FeedbackDialog } from './components/GlobalFAB';
import { HelpDrawer } from './components/HelpDrawer';
import { WhatsNewPopup } from './components/WhatsNewPopup';
import { PersonalWorkspaceNudge } from './components/PersonalWorkspaceNudge';
import { PersonalWorkspaceSetup } from './components/PersonalWorkspaceSetup';
import { ActivityTicker } from './components/ActivityTicker';
import { CommandPalette } from './components/CommandPalette';
import { ShortcutHelpOverlay } from './components/ShortcutHelpOverlay';
import Spinner from './components/ui/Spinner';
import { useGlobalShortcuts } from './lib/useGlobalShortcuts';
import { useUserStore } from './store/useUserStore';
import { useTaskStore } from './store/useTaskStore';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { useBrainDumpStore } from './store/useBrainDumpStore';
import { usePreferencesStore } from './store/usePreferencesStore';
import { useCalendarSync } from './hooks/useCalendarSync';
import { useTrackPageviews } from './hooks/useTrackPageviews';
import { toast } from 'sonner';
import { setSupabaseToken } from './lib/supabase';
import { freshAuthHeaders, getApiClerkToken, setApiClerkToken, setApiClerkTokenGetter } from './lib/api';
import { clearPersistedClientState, rehydratePersistedClientState } from './lib/clientState';
import { setPersistedClientUserId } from './lib/clientStateScope';
import * as Sentry from '@sentry/react';
import { setSentryUser } from './lib/sentry';
import { identify } from './lib/posthog';
import { applyPalette } from './lib/colors';
import { customToPalette, getPalette, type CustomPalette } from './lib/theme/palettes';
import { useNativeAuth } from './lib/nativeAuth';
import { isNativePlatform } from './lib/platform';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

const CalendarView = lazy(() => import('./components/CalendarView').then((m) => ({ default: m.CalendarView })));
const AllTasksView = lazy(() => import('./components/AllTasksView').then((m) => ({ default: m.AllTasksView })));
const NotesView = lazy(() => import('./components/NotesView').then((m) => ({ default: m.NotesView })));
const ProjectsView = lazy(() => import('./components/ProjectsView').then((m) => ({ default: m.ProjectsView })));
const FriendsManager = lazy(() => import('./components/FriendsManager').then((m) => ({ default: m.FriendsManager })));
const Settings = lazy(() => import('./components/Settings').then((m) => ({ default: m.Settings })));
const ProjectAIChatbot = lazy(() => import('./components/ProjectAIChatbot').then((m) => ({ default: m.ProjectAIChatbot })));
const BrainDumpPage = lazy(() => import('./components/BrainDumpPage').then((m) => ({ default: m.BrainDumpPage })));
const AdminPage = lazy(() => import('./components/AdminPage').then((m) => ({ default: m.AdminPage })));
const WeeklyDigest = lazy(() => import('./components/WeeklyDigest').then((m) => ({ default: m.WeeklyDigest })));
const DebriefView = lazy(() => import('./components/DebriefView').then((m) => ({ default: m.DebriefView })));
const MeetingView = lazy(() => import('./components/MeetingView').then((m) => ({ default: m.MeetingView })));
const PreMeetingTab = lazy(() => import('./components/PreMeetingTab').then((m) => ({ default: m.PreMeetingTab })));
const GroupTodoList = lazy(() => import('./components/GroupTodoList').then((m) => ({ default: m.GroupTodoList })));
const TaskBurn = lazy(() => import('./components/TaskBurn').then((m) => ({ default: m.TaskBurn })));

function RouteFallback() {
  return (
    <div className="flex items-center justify-center py-24">
      <Spinner />
    </div>
  );
}



interface AppShellProps {
  getGoogleToken?: () => Promise<string | null>;
}

function PreMeetingRoute() {
  const navigate = useNavigate();
  const { meetingId } = useParams<{ meetingId: string }>();
  if (!meetingId) return <Navigate to="/" replace />;
  return (
    <ErrorBoundary key={`pre-meeting-${meetingId}`}>
      <PreMeetingTab
        meetingId={meetingId}
        onBack={() => navigate(`/meeting/${encodeURIComponent(meetingId)}`)}
        onViewTasks={() => navigate(`/todo-list/${encodeURIComponent(meetingId)}`)}
      />
    </ErrorBoundary>
  );
}

function DebriefRoute() {
  const navigate = useNavigate();
  const { meetingId } = useParams<{ meetingId: string }>();
  if (!meetingId) return <Navigate to="/" replace />;
  return (
    <ErrorBoundary key={`debrief-${meetingId}`}>
      <DebriefView
        meetingId={meetingId}
        onBack={() => navigate(`/meeting/${encodeURIComponent(meetingId)}`)}
      />
    </ErrorBoundary>
  );
}

function MeetingRoute() {
  const navigate = useNavigate();
  const { meetingId } = useParams<{ meetingId: string }>();
  if (!meetingId) return <Navigate to="/" replace />;
  return (
    <ErrorBoundary key={`meeting-${meetingId}`}>
      <MeetingView
        meetingId={meetingId}
        onBack={() => navigate('/')}
        onViewTasks={() => navigate(`/todo-list/${encodeURIComponent(meetingId)}`)}
      />
    </ErrorBoundary>
  );
}

interface TodoListRouteProps {
  onBrainDump: () => void;
  onMeetingSelect: (meetingId: string) => void;
}

function TodoListRoute({ onBrainDump, onMeetingSelect }: TodoListRouteProps) {
  const navigate = useNavigate();
  const { meetingId } = useParams<{ meetingId?: string }>();
  return (
    <ErrorBoundary key={`todo-list-${meetingId ?? 'none'}`}>
      <GroupTodoList
        onBack={() => {
          if (meetingId) {
            navigate(`/meeting/${encodeURIComponent(meetingId)}/prep`);
            return;
          }
          navigate('/');
        }}
        onAIHelp={() => navigate('/ai-chatbot')}
        onBrainDump={onBrainDump}
        onMeetingSelect={onMeetingSelect}
      />
    </ErrorBoundary>
  );
}

export function AppShell({ getGoogleToken }: AppShellProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  useTrackPageviews();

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

  const { workspaces, currentWorkspaceId, isLoaded: workspacesLoaded, loadError: workspaceLoadError } = useWorkspaceStore();

  const routeForScreen = useCallback((screen: string, meetingId?: string): string | null => {
    switch (screen) {
      case 'home': return '/';
      case 'calendar': return '/calendar';
      case 'tasks': return '/tasks';
      case 'notes': return '/notes';
      case 'friends': return '/friends';
      case 'ai-chat': return '/ai-chat';
      case 'settings': return '/settings';
      case 'projects': return '/projects';
      case 'brain-dump': return '/brain-dump';
      case 'admin': return '/admin';
      case 'weekly-digest': return '/weekly-digest';
      case 'ai-chatbot': return '/ai-chatbot';
      case 'pre-meeting':
        return meetingId ? `/meeting/${encodeURIComponent(meetingId)}/prep` : null;
      case 'debrief':
        return meetingId ? `/meeting/${encodeURIComponent(meetingId)}/debrief` : null;
      case 'todo-list':
        return meetingId ? `/todo-list/${encodeURIComponent(meetingId)}` : '/todo-list';
      default:
        return null;
    }
  }, []);

  const handleNavigate = useCallback((screen: string, meetingId?: string) => {
    const path = routeForScreen(screen, meetingId);
    if (!path) return;
    navigate(path);
  }, [navigate, routeForScreen]);

  const handleMeetingSelect = useCallback((meetingId: string) => {
    navigate(`/meeting/${encodeURIComponent(meetingId)}/prep`);
  }, [navigate]);

  const goBackOr = useCallback((fallback: string) => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(fallback);
  }, [navigate]);

  // Apply workspace palette whenever the active workspace changes
  useEffect(() => {
    const ws = workspaces.find((w) => w.id === currentWorkspaceId);
    if (ws?.paletteId === 'custom' && ws.customPalette) {
      applyPalette(customToPalette(ws.customPalette as CustomPalette));
    } else {
      applyPalette(getPalette(ws?.paletteId) ?? null);
    }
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
    onNavigate: (screen) => handleNavigate(screen),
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
      const screen = (e as CustomEvent<string>).detail;
      handleNavigate(screen);
    };
    window.addEventListener('navigate', handler);
    return () => window.removeEventListener('navigate', handler);
  }, [handleNavigate]);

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

  // Wait for Supabase load before deciding to show onboarding
  if (!workspacesLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Startup fetch failed (DNS blip, offline, flaky network). Previously the
  // store bailed without flipping `isLoaded`, hanging the spinner forever; now
  // we surface a real retry screen instead of either an infinite spinner or a
  // misleading "create your first workspace" onboarding.
  if (workspaceLoadError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10">
          <WifiOff className="h-6 w-6 text-amber-600" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground">Can’t reach the server</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            We couldn’t load your workspaces. This is usually a network or connection hiccup — your data is safe.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Retry
        </button>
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

  const wrap = (key: string, node: React.ReactNode) => <ErrorBoundary key={key}>{node}</ErrorBoundary>;

  const calendarLabel = calendarLoading ? '⟳ Syncing...'
    : calendarError ? '⚠ Calendar'
    : '⟳ Calendar';

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar — desktop only */}
      <div className="hidden md:flex">
        <Sidebar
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
        <div className="flex-1 overflow-auto pb-16 md:pb-0">
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route
                path="/"
                element={wrap(
                  `home-${location.pathname}`,
                  <HomeFeed
                    onMeetingSelect={handleMeetingSelect}
                    calendarError={calendarError}
                    hasGoogleToken={!!getGoogleToken}
                    onGoToSettings={() => navigate('/settings')}
                    onTaskBurn={() => setShowTaskBurn(true)}
                    onNavigate={handleNavigate}
                  />
                )}
              />
              <Route path="/calendar" element={wrap(
                'calendar',
                <CalendarView
                  onMeetingSelect={handleMeetingSelect}
                  onSync={() => sync()}
                  syncing={calendarLoading}
                  syncError={calendarError}
                  lastSynced={lastSynced}
                  hasGoogleToken={!!getGoogleToken}
                />
              )} />
              <Route path="/tasks" element={wrap(
                'tasks',
                <AllTasksView
                  onBack={() => navigate('/')}
                  onAIHelp={() => navigate('/ai-chatbot')}
                  onBrainDump={() => setShowBrainDumpCapture(true)}
                  onMeetingSelect={handleMeetingSelect}
                />
              )} />
              <Route path="/notes" element={wrap('notes', <NotesView />)} />
              <Route path="/projects" element={wrap(
                'projects',
                <ProjectsView onMeetingSelect={handleMeetingSelect} />
              )} />
              <Route path="/friends" element={wrap('friends', <FriendsManager />)} />
              <Route path="/settings" element={wrap('settings', <Settings getGoogleToken={getGoogleToken} />)} />
              <Route path="/ai-chat" element={wrap(
                'ai-chat',
                <ProjectAIChatbot onBack={() => navigate('/')} />
              )} />
              <Route path="/ai-chatbot" element={wrap(
                'ai-chatbot',
                <ProjectAIChatbot onBack={() => goBackOr('/tasks')} />
              )} />
              <Route path="/brain-dump" element={wrap('brain-dump', <BrainDumpPage />)} />
              <Route path="/admin" element={isAdmin ? wrap('admin', <AdminPage />) : <Navigate to="/" replace />} />
              <Route path="/weekly-digest" element={wrap(
                'weekly-digest',
                <WeeklyDigest
                  onBack={() => navigate('/')}
                  onMeetingSelect={handleMeetingSelect}
                />
              )} />
              <Route path="/meeting/:meetingId/prep" element={<PreMeetingRoute />} />
              <Route path="/meeting/:meetingId/debrief" element={<DebriefRoute />} />
              <Route path="/meeting/:meetingId" element={<MeetingRoute />} />
              <Route
                path="/todo-list/:meetingId?"
                element={(
                  <TodoListRoute
                    onBrainDump={() => setShowBrainDumpCapture(true)}
                    onMeetingSelect={handleMeetingSelect}
                  />
                )}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
      </div>

      {/* Bottom nav — mobile only */}
      <BottomNav
        isAdmin={isAdmin}
        onFeedback={() => setShowFeedback(true)}
        onHelp={() => setShowHelp(true)}
      />

      <BrainDumpCapture
        open={showBrainDumpCapture}
        onClose={() => setShowBrainDumpCapture(false)}
        onComplete={() => { setShowBrainDumpCapture(false); navigate('/brain-dump'); }}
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
      {showTaskBurn && (
        <Suspense fallback={null}>
          <TaskBurn open onClose={() => setShowTaskBurn(false)} onNavigate={handleNavigate} />
        </Suspense>
      )}
      <CommandPalette
        open={showCommandPalette}
        onOpenChange={setShowCommandPalette}
        onNavigate={handleNavigate}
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
    </div>
  );
}

function AuthenticatedApp() {
  const native = isNativePlatform();
  const { isLoaded: clerkIsLoaded, isSignedIn: clerkIsSignedIn } = useAuth();
  const { user } = useUser();
  const { session } = useSession();
  const nativeAuth = useNativeAuth();
  const nativeUser = nativeAuth.user;
  const isLoaded = native ? nativeAuth.isLoaded : clerkIsLoaded;
  const isSignedIn = native ? nativeAuth.isSignedIn : clerkIsSignedIn;
  const activeUserId = native ? nativeUser?.id : user?.id;
  const activeEmail = native ? nativeUser?.emailAddress ?? undefined : user?.primaryEmailAddress?.emailAddress;
  const activeName = native
    ? [nativeUser?.firstName, nativeUser?.lastName].filter((part): part is string => Boolean(part?.trim())).join(' ') || nativeUser?.username || undefined
    : user?.fullName ?? undefined;
  const activeAvatar = native ? nativeUser?.imageUrl ?? '' : user?.imageUrl;
  const { setUser } = useUserStore();
  const { loadFromSupabase: loadTasksFromSupabase } = useTaskStore();
  const { loadFromSupabase: loadWorkspacesFromSupabase, setCurrentWorkspace: switchWorkspace } = useWorkspaceStore();
  const { defaultWorkspaceId } = usePreferencesStore();
  const { loadPending: loadBrainDumpPending } = useBrainDumpStore();

  const cachedTokenRef = useRef<{ token: string; expiresAt: number } | null>(null);
  const getGoogleToken = useCallback(async (): Promise<string | null> => {
    try {
      if (native) {
        return await nativeAuth.getToken();
      }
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
  }, [native, nativeAuth, session]);

  useEffect(() => {
    if (!isSignedIn || !activeUserId) {
      setSentryUser(null);
      return;
    }

    setSentryUser({ id: activeUserId, email: activeEmail });
    identify(activeUserId, { email: activeEmail, name: activeName });
  }, [activeEmail, activeName, activeUserId, isSignedIn]);

  // Keep Supabase token in sync with Clerk session so RLS auth.uid() works.
  // After setting the token, immediately load user data so RLS resolves correctly.
  useEffect(() => {
    if (!isSignedIn || !activeUserId) {
      setSupabaseToken(null);
      setApiClerkToken(null);
      setApiClerkTokenGetter(null);
      return;
    }

    if (native) {
      setApiClerkTokenGetter(async () => {
        try {
          return (await nativeAuth.getToken()) ?? getApiClerkToken();
        } catch {
          return getApiClerkToken();
        }
      });

      const init = async () => {
        let token: string | null = null;
        try {
          token = await nativeAuth.getToken();
        } catch (err) {
          console.error('[Queu] Failed to get auth token from native bridge:', err);
        }

        if (!token) {
          console.warn('[Queu] Native auth returned a null token — RLS writes will be blocked until a valid token is obtained.');
        }

        setSupabaseToken(token);
        if (token) setApiClerkToken(token);

        const existingUserId = useUserStore.getState().user.id;
        if (existingUserId && existingUserId !== activeUserId) {
          clearPersistedClientState(existingUserId);
        }
        setPersistedClientUserId(activeUserId);
        await rehydratePersistedClientState();

        setUser({
          id: activeUserId,
          name: activeName ?? 'User',
          email: activeEmail ?? '',
          avatar: activeAvatar,
        });
        await loadWorkspacesFromSupabase(activeUserId);
        if (defaultWorkspaceId) {
          const exists = useWorkspaceStore.getState().workspaces.find((w) => w.id === defaultWorkspaceId);
          if (exists) switchWorkspace(defaultWorkspaceId);
        }
        void loadTasksFromSupabase();
        void loadBrainDumpPending(activeUserId);
      };

      void init();

      const interval = setInterval(() => {
        void nativeAuth.getToken().then((t) => {
          if (t) {
            setSupabaseToken(t);
            setApiClerkToken(t);
          }
        });
      }, 50_000);

      return () => {
        clearInterval(interval);
        setApiClerkTokenGetter(null);
      };
    }

    if (!session || !user) {
      setSupabaseToken(null);
      setApiClerkToken(null);
      setApiClerkTokenGetter(null);
      return;
    }

    setApiClerkTokenGetter(async () => {
      try {
        return (await session.getToken()) ?? getApiClerkToken();
      } catch {
        return getApiClerkToken();
      }
    });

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

    // Refresh the Clerk→Supabase JWT every 30 s (tokens expire in ~60 s).
    // 30s instead of 50s — Clerk JWTs default to ~60s lifetime, so 50s
    // could leave a stale-by-the-time-we-call cache window. 30s gives
    // a healthy safety margin.
    // Only update when we actually receive a token — never wipe a valid token
    // with null due to a transient Clerk error.
    const interval = setInterval(() => {
      void session.getToken({ template: 'supabase' }).then((t) => {
        if (t) setSupabaseToken(t);
      });
    }, 30_000);

    // Stash the raw Clerk token inside src/lib/api.ts so post() and the
    // brain-dump helpers can attach Authorization headers automatically. The
    // module-level cache is read by `freshAuthHeaders()` as a fallback when
    // the live session getter is unavailable. NEVER write to window — any
    // same-origin script could lift the JWT and impersonate the user.
    void session.getToken().then((t) => {
      if (t) setApiClerkToken(t);
    });
    const rawInterval = setInterval(() => {
      void session.getToken().then((t) => {
        if (t) setApiClerkToken(t);
      });
    }, 30_000);

    return () => {
      clearInterval(interval);
      clearInterval(rawInterval);
      setApiClerkTokenGetter(null);
    };
  }, [
    activeAvatar,
    activeEmail,
    activeName,
    activeUserId,
    defaultWorkspaceId,
    isSignedIn,
    loadBrainDumpPending,
    loadTasksFromSupabase,
    loadWorkspacesFromSupabase,
    native,
    nativeAuth,
    session,
    setUser,
    switchWorkspace,
    user,
  ]);

  // Accept meeting invite token from URL
  useEffect(() => {
    if (!activeUserId) return;
    const params = new URLSearchParams(window.location.search);
    const inviteToken = params.get('invite_token');
    if (!inviteToken) return;

    const url = new URL(window.location.href);
    url.searchParams.delete('invite_token');
    window.history.replaceState({}, '', url.toString());

    void (async () => {
      const authHeaders = await freshAuthHeaders({ 'Content-Type': 'application/json' });
      return fetch('/api/meetings/accept-invite', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ token: inviteToken }),
      });
    })()
      .then((r) => r.json())
      .then(() => {
        // Q-20260616-009: removed the stray [AcceptInvite] console.log
        // (the only console.log in src/). Errors are still reported below.
      })
      .catch((err: unknown) => {
        console.error('[AcceptInvite] Failed to accept meeting invite:', err);
        Sentry.captureException(err instanceof Error ? err : new Error(String(err)), {
          tags: { op: 'accept-meeting-invite' },
        });
        toast.error('Couldn’t accept meeting invite. Try opening the link again.');
      });
  }, [activeUserId]);

  // Accept workspace invite token from URL — handles both:
  //   a) Existing users who click an invite link while already signed in
  //   b) New users who just signed up via Clerk (token stashed in sessionStorage)
  useEffect(() => {
    if (!activeUserId) return;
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

    void (async () => {
      const authHeaders = await freshAuthHeaders({ 'Content-Type': 'application/json' });
      return fetch('/api/workspace/accept-invite', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ token: wsToken }),
      });
    })()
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
        Sentry.captureException(err instanceof Error ? err : new Error(String(err)), {
          tags: { op: 'accept-workspace-invite' },
        });
        toast.error('Couldn’t accept workspace invite. Try opening the link again.');
      });
  }, [activeUserId]);

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isSignedIn) return <AuthGate />;

  // Pass U6 (2026-06-10): BetaGate removed — signups go straight to the app.
  // The waitlist + beta_invites flow only made sense pre-Stripe-live; now
  // anyone can sign up and start on the Free tier.
  return <AppShell getGoogleToken={getGoogleToken} />;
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
