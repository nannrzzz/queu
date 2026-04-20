import { useState } from 'react';
import { Home, CheckSquare, FolderOpen, Bot, CalendarDays, Users, Settings, MessageSquare, ShieldAlert, MoreHorizontal, X, Building, HelpCircle } from 'lucide-react';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { useBrainDumpStore } from '@/store/useBrainDumpStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface BottomNavProps {
  currentScreen: string;
  onNavigate: (screen: string) => void;
  isAdmin?: boolean;
  onFeedback?: () => void;
  onHelp?: () => void;
}

const PRIMARY_NAV = [
  { id: 'home',     label: 'Home',     icon: Home },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'tasks',    label: 'Tasks',    icon: CheckSquare },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
];

export function BottomNav({ currentScreen, onNavigate, isAdmin = false, onFeedback, onHelp }: BottomNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);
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

  const moreScreens = ['friends', 'ai-chat', 'settings', 'admin'];
  const isMoreActive = moreScreens.includes(currentScreen);

  return (
    <>
      {/* "More" tray — slides up from bottom */}
      {moreOpen && (
        <div className="fixed inset-0 z-40 md:hidden" onClick={() => setMoreOpen(false)}>
          <div
            className="absolute bottom-16 left-0 right-0 bg-sidebar border-t border-sidebar-border shadow-xl rounded-t-2xl p-4 pb-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-foreground">More</span>
              <button onClick={() => setMoreOpen(false)} className="text-muted-foreground hover:text-foreground p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Workspace switcher — mobile only */}
            <div className="mb-4" onClick={(e) => e.stopPropagation()}>
              <WorkspaceSwitcher />
            </div>
            <div className="grid grid-cols-4 gap-3">
              {[
                { id: 'friends',  label: 'Friends',  icon: Users },
                { id: 'ai-chat',  label: 'AI',       icon: Bot },
                { id: 'settings', label: 'Settings', icon: Settings },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => { onNavigate(id); setMoreOpen(false); }}
                  className={`flex flex-col items-center gap-1.5 p-3 rounded-xl transition-colors ${
                    currentScreen === id
                      ? 'bg-primary/10 text-primary'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] font-medium">{label}</span>
                </button>
              ))}
              {/* Help */}
              <button
                onClick={() => { setMoreOpen(false); onHelp?.(); }}
                className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-muted text-muted-foreground hover:text-foreground transition-colors"
              >
                <HelpCircle className="w-5 h-5" />
                <span className="text-[10px] font-medium">Help</span>
              </button>
              {/* Feedback */}
              <button
                onClick={() => { setMoreOpen(false); onFeedback?.(); }}
                className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-destructive/10 text-destructive hover:bg-destructive/15 transition-colors"
              >
                <MessageSquare className="w-5 h-5" />
                <span className="text-[10px] font-medium">Feedback</span>
              </button>
              {/* Admin — only shown to admins */}
              {isAdmin && (
                <button
                  onClick={() => { onNavigate('admin'); setMoreOpen(false); }}
                  className={`flex flex-col items-center gap-1.5 p-3 rounded-xl transition-colors ${
                    currentScreen === 'admin'
                      ? 'bg-primary/10 text-primary'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <ShieldAlert className="w-5 h-5" />
                  <span className="text-[10px] font-medium">Admin</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <nav className="fixed bottom-0 left-0 right-0 z-50 bg-sidebar border-t border-sidebar-border pb-safe md:hidden">
        <div className="flex items-stretch h-16">
          {PRIMARY_NAV.map(({ id, label, icon: Icon }) => {
            const isActive = currentScreen === id;
            return (
              <button
                key={id}
                onClick={() => { onNavigate(id); setMoreOpen(false); }}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 relative transition-colors active:opacity-70 ${
                  isActive ? 'text-primary' : 'text-muted-foreground'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 1.75} />
                  {id === 'home' && overdueCount > 0 && (
                    <span className="absolute -top-1 -right-1.5 w-2 h-2 bg-red-500 rounded-full border border-sidebar" />
                  )}
                  {id === 'tasks' && pendingCount > 0 && (
                    <span className="absolute -top-1 -right-1.5 w-4 h-4 bg-primary text-primary-foreground text-[9px] font-bold rounded-full flex items-center justify-center">
                      {pendingCount > 9 ? '9+' : pendingCount}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] font-medium leading-none ${isActive ? 'text-primary' : 'text-muted-foreground'}`}>
                  {label}
                </span>
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary rounded-full" />
                )}
              </button>
            );
          })}

          {/* More button */}
          <button
            onClick={() => setMoreOpen((v) => !v)}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 relative transition-colors active:opacity-70 ${
              isMoreActive || moreOpen ? 'text-primary' : 'text-muted-foreground'
            }`}
          >
            <MoreHorizontal className="w-5 h-5" strokeWidth={isMoreActive || moreOpen ? 2.5 : 1.75} />
            <span className={`text-[10px] font-medium leading-none ${isMoreActive || moreOpen ? 'text-primary' : 'text-muted-foreground'}`}>
              More
            </span>
            {(isMoreActive || moreOpen) && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary rounded-full" />
            )}
          </button>
        </div>
      </nav>
    </>
  );
}
