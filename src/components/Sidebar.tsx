import { Home, Users, Settings, Bot, CheckSquare, FolderOpen, LogOut, StickyNote } from 'lucide-react';
import { useClerk } from '@clerk/clerk-react';
import { Button } from './ui/button';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { useUserStore } from '@/store/useUserStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

interface SidebarProps {
  currentScreen: string;
  onNavigate: (screen: string) => void;
}

const navigationItems = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
  { id: 'tasks', label: 'All Tasks', icon: CheckSquare },
  { id: 'notes', label: 'Notes', icon: StickyNote },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'ai-chat', label: 'AI Assistant', icon: Bot },
  { id: 'settings', label: 'Settings', icon: Settings },
];

// Only rendered when inside ClerkProvider (PUBLISHABLE_KEY is set)
function SignOutButton() {
  const { signOut } = useClerk();
  return (
    <Button
      variant="ghost"
      className="w-full justify-start gap-3 h-10 text-gray-500 hover:text-red-600 hover:bg-red-50"
      onClick={() => signOut()}
    >
      <LogOut className="w-4 h-4" />
      Sign Out
    </Button>
  );
}

export function Sidebar({ currentScreen, onNavigate }: SidebarProps) {
  const { user } = useUserStore();
  const { tasks } = useTaskStore();
  const { currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();

  // Count tasks that are overdue or due today (using ISO date strings)
  const urgentCount = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (!t.workspaceId || t.workspaceId !== activeWorkspace?.id) return false;
    if (!t.dueDate || t.dueDate === 'No due date') return false;
    // Only count if dueDate looks like an ISO date (YYYY-MM-DD)
    if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
    const due = new Date(t.dueDate);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    return due <= today;
  }).length;

  return (
    <div className="w-64 h-screen bg-white border-r border-gray-200 flex flex-col">
      {/* Logo */}
      <div className="p-6 border-b border-gray-200">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-8 h-8 bg-gradient-to-r from-primary to-secondary rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">Q</span>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Queu</h1>
        </div>
        <div className="flex items-center gap-3">
          <Avatar className="w-10 h-10">
            <AvatarImage src={user.avatar} />
            <AvatarFallback>{user.name.split(' ').map((n) => n[0]).join('')}</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="font-medium text-gray-900 truncate">{user.name}</p>
            <p className="text-sm text-gray-500 truncate">{user.email}</p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-4">
        <div className="space-y-1">
          {navigationItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentScreen === item.id;
            return (
              <Button
                key={item.id}
                variant={isActive ? 'default' : 'ghost'}
                title={item.label}
                className={`w-full justify-start gap-3 h-11 ${
                  isActive ? 'bg-primary/10 text-primary font-semibold' : 'text-gray-700 hover:bg-gray-100'
                }`}
                onClick={() => onNavigate(item.id)}
              >
                <Icon className="w-5 h-5" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'tasks' && urgentCount > 0 && (
                  <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                    isActive ? 'bg-white/20 text-white' : 'bg-red-100 text-red-600'
                  }`}>
                    {urgentCount}
                  </span>
                )}
              </Button>
            );
          })}
        </div>
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-gray-200 space-y-2">
        {PUBLISHABLE_KEY && <SignOutButton />}
        <p className="text-xs text-gray-400 text-center">Queu v1.0 • Made with ❤️</p>
      </div>
    </div>
  );
}
