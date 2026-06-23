import React, { useMemo } from 'react';
import {
  Home,
  Calendar,
  FolderOpen,
  CheckSquare,
  StickyNote,
  Users,
  Bot,
  Activity,
  BarChart2,
  Settings,
  Plus,
  RefreshCw,
  Sun,
  Moon,
  MessageSquare,
  HelpCircle,
  ShieldAlert,
  Brain,
} from 'lucide-react';
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
} from './ui/command';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { scopedClientKey } from '@/lib/clientStateScope';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (screen: string) => void;
  onMeetingSelect: (meetingId: string) => void;
  onSyncCalendar: () => void;
  onNewTask: () => void;
  onNewMeeting: () => void;
  onOpenFeedback: () => void;
  onOpenHelp: () => void;
  onToggleTheme: () => void;
  isAdmin: boolean;
}

type RecentItem = { id: string; type: 'meeting'; label: string };
const storageKey = () => scopedClientKey('queu-cmdk-recent');

function getRecent(): RecentItem[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(storageKey());
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function pushRecent(item: RecentItem) {
  try {
    if (typeof window === 'undefined') return;
    const cur = getRecent().filter((r) => r.id !== item.id);
    const next = [item, ...cur].slice(0, 5);
    localStorage.setItem(storageKey(), JSON.stringify(next));
  } catch {
    // ignore storage failures
  }
}

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
  onMeetingSelect,
  onSyncCalendar,
  onNewTask,
  onNewMeeting,
  onOpenFeedback,
  onOpenHelp,
  onToggleTheme,
  isAdmin,
}: CommandPaletteProps) {
  const meetings = useMeetingStore((state) => state.meetings);
  const tasks = useTaskStore((state) => state.tasks);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const currentWorkspaceId = useWorkspaceStore((state) => state.currentWorkspaceId);
  const setCurrentWorkspace = useWorkspaceStore((state) => state.setCurrentWorkspace);

  const recent = useMemo(() => getRecent(), [open]);
  const sortedMeetings = useMemo(() => {
    const toTime = (value?: string) => (value ? new Date(value).getTime() : 0);
    return [...meetings].sort((a, b) => toTime(b.rawStart) - toTime(a.rawStart)).slice(0, 8);
  }, [meetings]);
  const incompleteTasks = useMemo(
    () => tasks.filter((task) => task.status !== 'completed').slice(0, 8),
    [tasks]
  );
  const visibleWorkspaces = useMemo(
    () => workspaces.filter((workspace) => workspace.id !== currentWorkspaceId),
    [workspaces, currentWorkspaceId]
  );

  const navItems = [
    { label: 'Home', icon: Home, screen: 'home' },
    { label: 'Calendar', icon: Calendar, screen: 'calendar' },
    { label: 'Projects', icon: FolderOpen, screen: 'projects' },
    { label: 'All Tasks', icon: CheckSquare, screen: 'tasks' },
    { label: 'Notes', icon: StickyNote, screen: 'notes' },
    { label: 'Members', icon: Users, screen: 'members' },
    { label: 'AI Assistant', icon: Bot, screen: 'ai-chat' },
    { label: 'Activity', icon: Activity, screen: 'activity' },
    { label: 'Weekly Digest', icon: BarChart2, screen: 'weekly-digest' },
    { label: 'Brain Dump', icon: Brain, screen: 'brain-dump' },
    { label: 'Settings', icon: Settings, screen: 'settings' },
    ...(isAdmin ? [{ label: 'Admin', icon: ShieldAlert, screen: 'admin' }] : []),
  ];

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search meetings, tasks, or jump to a screen..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        {recent.length > 0 && (
          <>
            <CommandGroup heading="Recent">
              {recent.map((item) => (
              <CommandItem
                  key={`recent-${item.id}`}
                  value={`meeting ${item.label}`}
                  onSelect={() => {
                    onMeetingSelect(item.id);
                    onOpenChange(false);
                  }}
                >
                  <Calendar className="mr-2 h-4 w-4" />
                  <span>{item.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}

        <CommandGroup heading="Actions">
          <CommandItem
            value="new task action create"
            onSelect={() => {
              onNewTask();
              onOpenChange(false);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            <span>New task</span>
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="new meeting action create event"
            onSelect={() => {
              onNewMeeting();
              onOpenChange(false);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            <span>New meeting</span>
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="sync calendar refresh google"
            onSelect={() => {
              onSyncCalendar();
              onOpenChange(false);
            }}
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            <span>Sync calendar</span>
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="toggle theme dark light mode"
            onSelect={() => {
              onToggleTheme();
              onOpenChange(false);
            }}
          >
            <Sun className="mr-2 h-4 w-4 dark:hidden" />
            <Moon className="mr-2 hidden h-4 w-4 dark:block" />
            <span>Toggle theme</span>
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="open help shortcuts keyboard"
            onSelect={() => {
              onOpenHelp();
              onOpenChange(false);
            }}
          >
            <HelpCircle className="mr-2 h-4 w-4" />
            <span>Open help</span>
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="send feedback bug report"
            onSelect={() => {
              onOpenFeedback();
              onOpenChange(false);
            }}
          >
            <MessageSquare className="mr-2 h-4 w-4" />
            <span>Send feedback</span>
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          {navItems.map((item) => (
            <CommandItem
              key={item.label}
              value={`nav ${item.label}`}
              onSelect={() => {
                onNavigate(item.screen);
                onOpenChange(false);
              }}
            >
              <item.icon className="mr-2 h-4 w-4" />
              <span>{item.label}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        {visibleWorkspaces.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Workspaces">
              {visibleWorkspaces.map((workspace) => (
                <CommandItem
                  key={workspace.id}
                  value={`workspace switch ${workspace.name}`}
                  onSelect={() => {
                    setCurrentWorkspace(workspace.id);
                    onOpenChange(false);
                  }}
                >
                  <FolderOpen className="mr-2 h-4 w-4" />
                  <span>{`Switch to ${workspace.name}`}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {sortedMeetings.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Meetings">
              {sortedMeetings.map((meeting) => (
                <CommandItem
                  key={meeting.id}
                  value={`meeting ${meeting.title}`}
                  onSelect={() => {
                    pushRecent({ id: meeting.id, type: 'meeting', label: meeting.title });
                    onMeetingSelect(meeting.id);
                    onOpenChange(false);
                  }}
                >
                  <Calendar className="mr-2 h-4 w-4" />
                  <span>{meeting.title}</span>
                  <CommandShortcut>
                    {meeting.rawStart
                      ? new Date(meeting.rawStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                      : ''}
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {incompleteTasks.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Tasks">
              {incompleteTasks.map((task) => (
                <CommandItem
                  key={task.id}
                  value={`task ${task.title}${task.assignee?.name ? ' ' + task.assignee.name : ''}`}
                  onSelect={() => {
                    onNavigate('tasks');
                    onOpenChange(false);
                  }}
                >
                  <CheckSquare className="mr-2 h-4 w-4" />
                  <span>{task.title}</span>
                  {task.assignee?.name ? <CommandShortcut>{task.assignee.name}</CommandShortcut> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
