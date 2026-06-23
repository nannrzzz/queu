import { Home, Users, Settings, Bot, CheckSquare, LogOut, StickyNote, MessageSquare, ShieldAlert, BarChart2, CalendarDays, HelpCircle, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useClerk } from '@clerk/clerk-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Button } from './ui/button';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { useUserStore } from '@/store/useUserStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUIStore } from '@/store/useUIStore';
import { clearPersistedClientState } from '@/lib/clientState';
import { resetPostHog } from '@/lib/posthog';
import { SidebarProjects } from './SidebarProjects';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

interface SidebarProps {
  brainDumpPendingCount?: number;
  isAdmin?: boolean;
  onFeedback?: () => void;
  onHelp?: () => void;
}

const navigationItems = [
  { path: '/', label: 'Home', icon: Home },
  { path: '/calendar', label: 'Calendar', icon: CalendarDays },
  { path: '/tasks', label: 'All Tasks', icon: CheckSquare },
  { path: '/notes', label: 'Notes', icon: StickyNote },
  { path: '/members', label: 'Members', icon: Users },
  { path: '/ai-chat', label: 'AI Assistant', icon: Bot },
  { path: '/weekly-digest', label: 'Weekly Digest', icon: BarChart2 },
  { path: '/settings', label: 'Settings', icon: Settings },
];

function SignOutButton({ collapsed = false }: { collapsed?: boolean }) {
  const { signOut } = useClerk();
  const handleSignOut = () => {
    clearPersistedClientState();
    resetPostHog();
    void signOut();
  };
  return (
    <Button
      variant="ghost"
      title="Sign Out"
      className={`w-full h-10 text-muted-foreground hover:text-destructive hover:bg-destructive/10 ${
        collapsed ? 'justify-center px-0' : 'justify-start gap-3'
      }`}
      onClick={handleSignOut}
    >
      <LogOut className="w-4 h-4" />
      {!collapsed && 'Sign Out'}
    </Button>
  );
}

export function Sidebar({ brainDumpPendingCount = 0, isAdmin = false, onFeedback, onHelp }: SidebarProps) {
  const { user } = useUserStore();
  const { tasks } = useTaskStore();
  const { currentWorkspace } = useWorkspaceStore();
  const location = useLocation();
  const navigate = useNavigate();
  const activeWorkspace = currentWorkspace();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);

  const { meetings } = useMeetingStore();
  const todayDateStr = new Date().toISOString().slice(0, 10);
  const todayMeetingCount = meetings.filter((m) => m.rawStart && m.rawStart.slice(0, 10) === todayDateStr).length;

  const urgentCount = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (!t.workspaceId || t.workspaceId !== activeWorkspace?.id) return false;
    if (!t.dueDate || t.dueDate === 'No due date') return false;
    if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
    const due = new Date(t.dueDate);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    return due <= today;
  }).length;

  return (
    <div className={`${sidebarCollapsed ? 'w-16' : 'w-64'} h-screen bg-sidebar border-r border-sidebar-border flex flex-col transition-[width] duration-200`}>
      {/* Logo + User info */}
      <div className="p-4 border-b border-sidebar-border">
        <div className={`mb-4 flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
          {/* Wordmark — swap variant by theme so the ink-toned mark reads on light
              tint and the light-toned mark reads on dark night backgrounds. */}
          {/* SVG filenames follow the brand-guide convention: `-light.svg`
              is the variant intended for light backgrounds (paints in dark
              ink-violet #7C3AED), `-dark.svg` is for dark backgrounds (paints
              in light-violet #A78BFA). */}
          {!sidebarCollapsed && (
            <div className="flex items-center">
              <img
                src="/queu-wordmark-light.svg"
                alt="Queu"
                className="h-7 dark:hidden"
              />
              <img
                src="/queu-wordmark-dark.svg"
                alt="Queu"
                className="hidden h-7 dark:block"
              />
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </Button>
        </div>
        <div className={`flex items-center mb-4 ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
          <Avatar className="w-9 h-9">
            <AvatarImage src={user.avatar} />
            <AvatarFallback>{user.name.split(' ').map((n) => n[0]).join('')}</AvatarFallback>
          </Avatar>
          {!sidebarCollapsed && (
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sidebar-foreground truncate text-sm">{user.name}</p>
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
            </div>
          )}
        </div>
      </div>

      {/* Nav */}
      <nav className={`flex-1 ${sidebarCollapsed ? 'p-2' : 'p-4'}`}>
        <div className="space-y-1">
          {navigationItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.path === '/' ? location.pathname === '/' : location.pathname === item.path;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                title={item.label}
                className={`flex h-11 w-full items-center rounded-md px-3 transition-colors ${
                  sidebarCollapsed ? 'justify-center' : 'gap-3'
                } ${
                  isActive
                    ? 'bg-primary/15 text-primary font-semibold hover:bg-primary/20'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                }`}
              >
                <Icon className="w-5 h-5" />
                {!sidebarCollapsed && <span className="flex-1 text-left">{item.label}</span>}
                {!sidebarCollapsed && item.path === '/tasks' && urgentCount > 0 && (
                  <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                    isActive ? 'bg-primary/20 text-primary' : 'bg-destructive/15 text-destructive'
                  }`}>
                    {urgentCount}
                  </span>
                )}
                {!sidebarCollapsed && item.path === '/calendar' && todayMeetingCount > 0 && (
                  <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                    isActive ? 'bg-primary/20 text-primary' : 'bg-blue-500/15 text-blue-500'
                  }`}>
                    {todayMeetingCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
        {!sidebarCollapsed && <SidebarProjects />}
      </nav>

      {/* Footer */}
      <div className={`p-4 border-t border-sidebar-border space-y-2 ${sidebarCollapsed ? 'px-2' : ''}`}>
        {PUBLISHABLE_KEY && <SignOutButton collapsed={sidebarCollapsed} />}
        {brainDumpPendingCount > 0 && (
          <button
            title="Brain Dump pending"
            onClick={() => navigate('/brain-dump')}
            className={`w-full flex items-center px-3 py-2 rounded-lg bg-yellow-500/10 hover:bg-yellow-500/15 transition-colors ${
              sidebarCollapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            <div className={`flex items-center ${sidebarCollapsed ? '' : 'gap-2'}`}>
              <span className="text-sm">⚡</span>
              {!sidebarCollapsed && <span className="text-xs font-medium text-yellow-500">Brain Dump pending</span>}
            </div>
            {!sidebarCollapsed && <span className="text-xs font-bold bg-yellow-500 text-white px-1.5 py-0.5 rounded-full">
              {brainDumpPendingCount}
            </span>}
          </button>
        )}

        {/* Help button */}
        <button
          title="Help & What's New"
          onClick={onHelp}
          className={`w-full flex items-center px-3 py-2 rounded-lg hover:bg-accent transition-colors text-muted-foreground hover:text-foreground ${
            sidebarCollapsed ? 'justify-center' : 'gap-2'
          }`}
        >
          <HelpCircle className="w-4 h-4" />
          {!sidebarCollapsed && <span className="text-xs font-medium">Help & What's New</span>}
        </button>

        {/* Feedback button — always visible for beta users */}
        <button
          title="Submit Feedback"
          onClick={onFeedback}
          className={`w-full flex items-center px-3 py-2 rounded-lg bg-destructive/10 hover:bg-destructive/15 transition-colors ${
            sidebarCollapsed ? 'justify-center' : 'gap-2'
          }`}
        >
          <MessageSquare className="w-4 h-4 text-destructive" />
          {!sidebarCollapsed && <span className="text-xs font-bold text-destructive">Submit Feedback</span>}
        </button>

        {/* Admin link — only visible to admins */}
        {isAdmin && (
          <button
            title="Admin"
            onClick={() => navigate('/admin')}
            className={`w-full flex items-center px-3 py-2 rounded-lg transition-colors ${
              sidebarCollapsed ? 'justify-center' : 'gap-2'
            } ${
              location.pathname === '/admin'
                ? 'bg-primary/15 text-primary'
                : 'hover:bg-accent text-muted-foreground hover:text-foreground'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            {!sidebarCollapsed && <span className="text-xs font-medium">Admin</span>}
          </button>
        )}

        {!sidebarCollapsed && <p className="text-xs text-muted-foreground text-center">Queu v1.0 • Made with ❤️</p>}
      </div>
    </div>
  );
}
