import { Home, CheckSquare, FolderOpen, Bot, CalendarDays } from 'lucide-react';
import { useBrainDumpStore } from '@/store/useBrainDumpStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface BottomNavProps {
  currentScreen: string;
  onNavigate: (screen: string) => void;
}

const NAV_ITEMS = [
  { id: 'home',     label: 'Home',     icon: Home },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'tasks',    label: 'Tasks',    icon: CheckSquare },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
  { id: 'ai-chat',  label: 'AI',       icon: Bot },
];

export function BottomNav({ currentScreen, onNavigate }: BottomNavProps) {
  const { pendingCount } = useBrainDumpStore();
  const { tasks } = useTaskStore();
  const { currentWorkspace } = useWorkspaceStore();
  const activeWs = currentWorkspace();
  const todayStr = new Date().toISOString().slice(0, 10);
  const overdueCount = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (activeWs?.id && t.workspaceId && t.workspaceId !== activeWs.id) return false;
    if (!t.dueDate || t.dueDate === 'No due date') return false;
    if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
    return t.dueDate.slice(0, 10) < todayStr;
  }).length;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-sidebar border-t border-sidebar-border pb-safe md:hidden">
      <div className="flex items-stretch h-16">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = currentScreen === id;
          return (
            <button
              key={id}
              onClick={() => onNavigate(id)}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 relative transition-colors active:opacity-70
                ${isActive
                  ? 'text-primary'
                  : 'text-muted-foreground'
                }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 1.75} />
                {/* Overdue dot on Home */}
                {id === 'home' && overdueCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-2 h-2 bg-red-500 rounded-full border border-sidebar" />
                )}
                {/* Brain dump badge on tasks */}
                {id === 'tasks' && pendingCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-4 h-4 bg-primary text-primary-foreground text-[9px] font-bold rounded-full flex items-center justify-center">
                    {pendingCount > 9 ? '9+' : pendingCount}
                  </span>
                )}
              </div>
              <span className={`text-[10px] font-medium leading-none ${isActive ? 'text-primary' : 'text-muted-foreground'}`}>
                {label}
              </span>
              {/* Active indicator */}
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary rounded-full" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
