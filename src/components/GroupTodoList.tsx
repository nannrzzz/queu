import { useState, useEffect } from 'react';
import { ArrowLeft, Plus, Calendar, MoreVertical, Bot, Trash2, Edit, Search, Filter, List, LayoutGrid, AlertCircle, ChevronDown, ChevronUp, CheckSquare } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Progress } from './ui/progress';
import { Checkbox } from './ui/checkbox';
import { Badge } from './ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { ConfirmDialog } from './ui/confirm-dialog';
import { EmptyState } from './ui/EmptyState';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { useWorkspaceVisibility } from '@/hooks/useWorkspaceVisibility';
import { RequestedTasksWidget } from './RequestedTasksWidget';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { KanbanBoard } from './KanbanBoard';
import { HorizonPicker } from './HorizonPicker';
import { getTaskStatusStripe, getTaskPriorityBorder } from '@/lib/cardClassNames';
import { isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import { TaskProgressCard } from './TaskProgressCard';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import type { Task } from '@/store/types';

interface WorkspaceMember {
  id: string;
  name: string;
  avatar: string | null;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

interface GroupTodoListProps {
  onBack: () => void;
  onAIHelp: () => void;
  onBrainDump?: () => void;
  onMeetingSelect?: (meetingId: string) => void;
}

export function GroupTodoList({ onBack, onAIHelp, onBrainDump, onMeetingSelect }: GroupTodoListProps) {
  const { tasks, addTask, updateTask, toggleTaskStatus, deleteTask } = useTaskStore();
  const { getMeeting } = useMeetingStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();
  const isPersonal = activeWorkspace?.type === 'personal';
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const { canSeeAll } = useWorkspaceVisibility(activeWorkspace?.id);

  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const defaultView = usePreferencesStore((s) => s.tasksDefaultView);
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>(defaultView);
  const [showAddTask, setShowAddTask] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | Task['status']>('all');
  const [filterPriority, setFilterPriority] = useState<'all' | Task['priority']>('all');
  const [filterGroup, setFilterGroup] = useState<string>('all');
  const [groups, setGroups] = useState<{ id: string; name: string; color: string }[]>([]);
  const [memberGroups, setMemberGroups] = useState<{ member_id: string; group_id: string }[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskAssigneeId, setNewTaskAssigneeId] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskStatus, setNewTaskStatus] = useState<Task['status']>('not-started');
  const [newTaskPriority, setNewTaskPriority] = useState<Task['priority']>('medium');
  const [newTaskCategory, setNewTaskCategory] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskProject, setNewTaskProject] = useState('');
  const [projects, setProjects] = useState<{id: string, name: string}[]>([]);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null);

  const getTaskProjectLabel = (task: Task) =>
    projects.find((p) => p.id === task.projectId)?.name ?? task.project ?? null;

  // Tasks scoped to active workspace
  const workspaceTasks = activeWorkspace?.id
    ? tasks.filter((t) => {
        if (t.workspaceId !== activeWorkspace.id) return false;
        // Members only see tasks assigned to them
        if (!canSeeAll) {
          return (
            t.assignee?.name?.toLowerCase() === user.name.toLowerCase() ||
            t.assignedBy?.name?.toLowerCase() === user.name.toLowerCase() ||
            t.assigneeUserId === user.id
          );
        }
        return true;
      })
    : tasks;

  // Requested tasks are shown in the widget, excluded from main list/kanban
  const nonRequestedTasks = workspaceTasks.filter((t) => t.status !== 'requested');

  // Resolve member IDs in the selected group (for group filter)
  const groupMemberIds = filterGroup === 'all' ? null : new Set(
    memberGroups.filter((mg) => mg.group_id === filterGroup).map((mg) => mg.member_id)
  );

  // Apply search + filters (excludes requested — those go to the widget)
  const filteredTasks = nonRequestedTasks
    .filter((t) => {
      const matchesSearch = !searchQuery || t.title.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = filterStatus === 'all' || t.status === filterStatus;
      const matchesPriority = filterPriority === 'all' || t.priority === filterPriority;
      const matchesGroup = !groupMemberIds || (() => {
        // Match if any assignee (task_assignees) or legacy assignee is in the group
        if (t.taskAssignees && t.taskAssignees.length > 0) {
          return t.taskAssignees.some((a) => {
            const wsMember = members.find((m) => m.id === a.memberId);
            return wsMember && groupMemberIds.has(wsMember.id);
          });
        }
        // Legacy: match via assignedToMemberId
        if (t.assignedToMemberId) return groupMemberIds.has(t.assignedToMemberId);
        return false;
      })();
      return matchesSearch && matchesStatus && matchesPriority && matchesGroup;
    })
    .sort((a, b) => {
      const aCompleted = a.status === 'completed' ? 1 : 0;
      const bCompleted = b.status === 'completed' ? 1 : 0;
      return aCompleted - bCompleted;
    });

  const completed = nonRequestedTasks.filter((t) => t.status === 'completed').length;
  const progress = nonRequestedTasks.length > 0 ? (completed / nonRequestedTasks.length) * 100 : 0;

  // Load workspace members, categories, and projects
  useEffect(() => {
    async function load() {
      const [membersRes, categoriesRes, projectsRes, groupsRes, mgRes] = await Promise.all([
        supabase.from('workspace_members').select('id, name, avatar').eq('workspace_id', wsId).eq('status', 'active'),
        supabase.from('categories').select('id, name, color').eq('workspace_id', wsId).order('name'),
        supabase.from('projects').select('id, name').eq('workspace_id', wsId).order('name'),
        supabase.from('workspace_groups').select('id, name, color').eq('workspace_id', wsId).order('name'),
        supabase.from('workspace_member_groups').select('member_id, group_id'),
      ]);
      if (!membersRes.error) setMembers((membersRes.data ?? []) as WorkspaceMember[]);
      if (!categoriesRes.error) setCategories((categoriesRes.data ?? []) as Category[]);
      // [DEBUG] temporary
      console.log('[GroupTodoList.debug] projects load', { wsId, error: projectsRes.error, count: projectsRes.data?.length ?? 0, data: projectsRes.data });
      if (!projectsRes.error) setProjects((projectsRes.data ?? []) as {id: string, name: string}[]);
      if (!groupsRes.error) setGroups((groupsRes.data ?? []) as { id: string; name: string; color: string }[]);
      if (!mgRes.error) setMemberGroups((mgRes.data ?? []) as { member_id: string; group_id: string }[]);
    }
    if (!wsId) return;
    void load();
  }, [wsId]);

  const selectedMember = members.find((m) => m.id === newTaskAssigneeId);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'text-green-600 bg-green-100';
      case 'in-progress': return 'text-yellow-600 bg-yellow-100';
      default: return 'text-muted-foreground bg-muted';
    }
  };

  const handleSaveEdit = () => {
    if (!editingTask || !editingTask.title.trim()) return;
    void updateTask(editingTask.id, {
      title: editingTask.title,
      description: editingTask.description,
      dueDate: editingTask.dueDate,
      priority: editingTask.priority,
      status: editingTask.status,
      category: editingTask.category,
      project: editingTask.project,
    }, user.id);
    toast.success('Task updated');
    setEditingTask(null);
  };

  const handleAddTask = () => {
    if (!newTaskTitle.trim()) return;
    void addTask(
      {
        title: newTaskTitle,
        description: newTaskDescription || undefined,
        assignedBy: { name: user.name, avatar: user.avatar },
        assignee: selectedMember
          ? { name: selectedMember.name, avatar: selectedMember.avatar ?? '' }
          : undefined,
        dueDate: newTaskDueDate || '',
        priority: newTaskPriority,
        status: newTaskStatus,
        category: newTaskCategory || undefined,
        project: newTaskProject || undefined,
        workspaceId: activeWorkspace?.id,
      },
      user.id,
      activeWorkspace?.id
    );
    setNewTaskTitle('');
    setNewTaskDescription('');
    setNewTaskAssigneeId('');
    setNewTaskDueDate('');
    setNewTaskPriority('medium');
    setNewTaskCategory('');
    setNewTaskProject('');
    setNewTaskStatus('not-started');
    setShowAddTask(false);
    toast.success('Task added');
  };

  const handleDelete = (id: string, title: string) => {
    setConfirmDelete({ id, title });
  };

  return (
    <div className="min-h-screen bg-muted/30">
      {/* Header */}
      <div className="bg-card shadow-sm sticky top-0 z-10">
        <div className="px-3 py-3 md:px-5 md:py-5 max-w-screen-xl mx-auto">
          <div className="flex items-center gap-3 mb-4">
            <Button variant="ghost" size="sm" onClick={onBack} className="rounded-full w-10 h-10 p-0">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div className="flex-1">
              <h1 className="font-bold text-foreground">
                {activeWorkspace?.name ?? 'All'} Tasks
              </h1>
              <p className="text-sm text-muted-foreground">
                {nonRequestedTasks.length} tasks
              </p>
            </div>
            <div className="flex items-center bg-muted rounded-lg p-1 gap-1">
              <button
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${viewMode === 'list' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground/80'}`}
              >
                <List className="w-4 h-4" /> List
              </button>
              <button
                onClick={() => setViewMode('kanban')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${viewMode === 'kanban' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground/80'}`}
              >
                <LayoutGrid className="w-4 h-4" /> Board
              </button>
            </div>
            <Button variant="outline" size="sm" onClick={onAIHelp} className="rounded-full">
              <Bot className="w-4 h-4 mr-2" />AI Help
            </Button>
          </div>

          {/* Progress */}
          <Card className="bg-gradient-to-r from-primary/10 to-secondary/10 border-0 p-4 mb-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-medium text-foreground">Progress</h3>
                <p className="text-sm text-muted-foreground">
                  {completed} of {nonRequestedTasks.length} tasks complete
                </p>
              </div>
              <span className="text-2xl font-bold text-primary">{Math.round(progress)}%</span>
            </div>
            <Progress value={progress} className="h-2" />
          </Card>

          {/* Active members */}
          {members.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-foreground/80">Team:</span>
              <div className="flex -space-x-2">
                {members.slice(0, 5).map((m) => (
                  <Avatar key={m.id} className="w-8 h-8 border-2 border-card">
                    <AvatarImage src={m.avatar ?? undefined} alt={m.name} />
                    <AvatarFallback>{m.name?.[0] ?? '?'}</AvatarFallback>
                  </Avatar>
                ))}
                {members.length > 5 && (
                  <div className="w-8 h-8 bg-muted/70 border-2 border-card rounded-full flex items-center justify-center text-xs font-medium text-muted-foreground">
                    +{members.length - 5}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Search + Filters */}
      <div className="px-4 pt-4 pb-2 bg-card border-b border-border/50">
        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
            <input
              type="text"
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-background text-foreground placeholder:text-muted-foreground"
            />
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
          {(['all', 'not-started', 'in-progress', 'completed'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                filterStatus === s
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              {s === 'all' ? 'All' : s === 'not-started' ? 'Not Started' : s === 'in-progress' ? 'In Progress' : 'Completed'}
            </button>
          ))}
          <span className="text-muted-foreground/40">|</span>
          {(['all', 'high', 'medium', 'low'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setFilterPriority(p)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                filterPriority === p
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              {p === 'all' ? 'All Priority' : p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}

          {/* Group filter — only render if workspace has groups */}
          {groups.length > 0 && (
            <>
              <span className="text-muted-foreground/40">|</span>
              <button
                onClick={() => setFilterGroup('all')}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                  filterGroup === 'all'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/70'
                }`}
              >
                All Groups
              </button>
              {groups.map((g) => (
                <button
                  key={g.id}
                  onClick={() => setFilterGroup(filterGroup === g.id ? 'all' : g.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                    filterGroup === g.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/70'
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full ${g.color} flex-shrink-0 ${
                    filterGroup === g.id ? 'opacity-80' : ''
                  }`} />
                  {g.name}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Requested Tasks widget — shown above both list and kanban views */}
      <div className="px-4 pt-4 md:px-6">
        <RequestedTasksWidget tasks={workspaceTasks} workspaceId={wsId} />
      </div>

      {/* Kanban view — full width on desktop, small padding on mobile */}
      {viewMode === 'kanban' && (
        <div className="px-2 py-4 md:px-6 md:py-5">
          {nonRequestedTasks.length === 0 ? (
            <EmptyState
              icon={CheckSquare}
              title="No tasks yet"
              description={
                isPersonal
                  ? 'Keep your personal backlog moving. Try the / command palette and type "new task" to create one fast.'
                  : 'Keep the team moving. Try the / command palette and type "new task" to create one fast.'
              }
              primaryAction={{ label: 'New Task', onClick: () => setShowAddTask(true), icon: Plus }}
              className="py-10"
            />
          ) : (
            <KanbanBoard
              tasks={nonRequestedTasks.filter((t) =>
                !searchQuery || t.title.toLowerCase().includes(searchQuery.toLowerCase())
              )}
              projects={projects}
              onStatusChange={(id, status) => void updateTask(id, { status }, user.id)}
              onTaskClick={(task) => setDetailTask({ ...task })}
            />
          )}
        </div>
      )}

      {/* List view */}
      {viewMode === 'list' && (
      <div className="px-4 py-4 space-y-3">
        {nonRequestedTasks.length === 0 && (
          <EmptyState
            icon={CheckSquare}
            title="No tasks yet"
            description={
              isPersonal
                ? 'Keep your personal backlog moving. Try the / command palette and type "new task" to create one fast.'
                : 'Keep the team moving. Try the / command palette and type "new task" to create one fast.'
            }
            primaryAction={{ label: 'New Task', onClick: () => setShowAddTask(true), icon: Plus }}
            className="py-10"
          />
        )}
        {nonRequestedTasks.length > 0 && filteredTasks.length === 0 && (
          <p className="text-muted-foreground/60 text-sm text-center py-10">
            No tasks match your filters.
          </p>
        )}
        {filteredTasks.map((task) => {
          const displayDate = isoToDisplayLabel(task.dueDate);
          const overdue = isOverdue(task.dueDate) && task.status !== 'completed';
          return (
          <Card
            key={task.id}
            className={`bg-card rounded-xl p-4 shadow-sm border-l-4 ${getTaskStatusStripe(task)} ${getTaskPriorityBorder(task.priority)} transition-all duration-200 hover:shadow-md`}
          >
            <div className="flex items-start gap-3">
              <Checkbox
                checked={task.status === 'completed'}
                onCheckedChange={() => void toggleTaskStatus(task.id, user.id)}
                className="mt-1"
              />
              <div className="flex-1">
                <div className="flex items-start justify-between mb-2">
                  <h3
                    className={`font-medium flex items-center gap-1 cursor-pointer ${task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}
                    onClick={() => setDetailTask({ ...task })}
                  >
                    {task.title}
                    {task.description && (
                      expandedTaskId === task.id
                        ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
                        : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
                    )}
                  </h3>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="w-8 h-8 p-0 flex-shrink-0">
                        <MoreVertical className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setEditingTask({ ...task })}>
                        <Edit className="w-4 h-4 mr-2" />
                        Edit Task
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-red-600"
                        onClick={() => handleDelete(task.id, task.title)}
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Delete Task
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div className="flex items-center gap-4 mb-2 flex-wrap">
                  {/* Assignee display — legacy single assignee OR multi-assignee stack */}
                  {task.taskAssignees && task.taskAssignees.length > 0 ? (
                    <TaskProgressCard
                      assignees={task.taskAssignees}
                      mode={task.assignmentMode ?? 'shared'}
                      isCreator={task.user_id === user.id}
                    />
                  ) : task.assignee ? (
                    <div className="flex items-center gap-2">
                      <Avatar className="w-6 h-6">
                        <AvatarImage src={task.assignee.avatar} alt={task.assignee.name} />
                        <AvatarFallback>{task.assignee.name?.[0] ?? '?'}</AvatarFallback>
                      </Avatar>
                      <span className="text-sm text-muted-foreground">{task.assignee.name}</span>
                    </div>
                  ) : null}
                  <div className={`flex items-center gap-1 text-sm ${overdue ? 'text-red-500' : 'text-muted-foreground'}`}>
                    {overdue ? <AlertCircle className="w-4 h-4" /> : <Calendar className="w-4 h-4" />}
                    <span>{displayDate || 'No due date'}</span>
                  </div>
                  <Badge variant="secondary" className={`text-xs ${getStatusColor(task.status)}`}>
                    {task.status.replace('-', ' ')}
                  </Badge>
                  {task.category && (
                    <Badge variant="outline" className="text-xs">{task.category}</Badge>
                  )}
                  {getTaskProjectLabel(task) && (
                    <Badge variant="outline" className="text-xs text-blue-600 border-blue-200">{getTaskProjectLabel(task)}</Badge>
                  )}
                </div>
                {expandedTaskId === task.id && task.description && (
                  <div className="mt-2 pt-2 border-t border-border/50 text-sm text-muted-foreground whitespace-pre-wrap">
                    {task.description}
                  </div>
                )}
                {task.meetingId && getMeeting(task.meetingId) && (
                  <button
                    className="text-xs text-muted-foreground/60 hover:text-primary flex items-center gap-1 cursor-pointer mt-1"
                    onClick={(e) => { e.stopPropagation(); onMeetingSelect?.(task.meetingId!); }}
                  >
                    <Calendar className="w-3 h-3" />
                    From: {getMeeting(task.meetingId)?.title}
                  </button>
                )}
              </div>
            </div>
          </Card>
        );
        })}
      </div>
      )}

      {/* Add Task Dialog */}
      <Dialog open={showAddTask} onOpenChange={setShowAddTask}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add New Task</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Task Title</label>
              <Input
                placeholder="Enter task title..."
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddTask()}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Description</label>
              <Textarea
                placeholder="Add details (optional)..."
                value={newTaskDescription}
                onChange={(e) => setNewTaskDescription(e.target.value)}
                rows={3}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Assign to</label>
              <Select value={newTaskAssigneeId} onValueChange={setNewTaskAssigneeId}>
                <SelectTrigger>
                  <SelectValue placeholder={members.length > 0 ? 'Select member' : 'No members yet'} />
                </SelectTrigger>
                <SelectContent>
                  {members.length === 0 && (
                    <SelectItem value="_none" disabled>
                      Add members in Friends & Members
                    </SelectItem>
                  )}
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      <div className="flex items-center gap-2">
                        <Avatar className="w-6 h-6">
                          <AvatarImage src={m.avatar ?? undefined} />
                          <AvatarFallback>{m.name?.[0] ?? '?'}</AvatarFallback>
                        </Avatar>
                        {m.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">When</label>
              <HorizonPicker value={newTaskDueDate} onChange={setNewTaskDueDate} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Priority</label>
                <Select
                  value={newTaskPriority}
                  onValueChange={(v: Task['priority']) => setNewTaskPriority(v)}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Column</label>
                <Select
                  value={newTaskStatus}
                  onValueChange={(v: Task['status']) => setNewTaskStatus(v)}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="backlog">Backlog</SelectItem>
                    <SelectItem value="not-started">To Do</SelectItem>
                    <SelectItem value="in-progress">In Progress</SelectItem>
                    <SelectItem value="completed">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Category</label>
              <Select value={newTaskCategory} onValueChange={setNewTaskCategory}>
                <SelectTrigger>
                  <SelectValue placeholder="Select category (optional)" />
                </SelectTrigger>
                <SelectContent>
                  {categories.length === 0 && (
                    <SelectItem value="_none" disabled>
                      No categories - add some in Settings
                    </SelectItem>
                  )}
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.name}>
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 ${cat.color} rounded-full`} />
                        {cat.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Project</label>
              <Select value={newTaskProject} onValueChange={setNewTaskProject}>
                <SelectTrigger><SelectValue placeholder="Assign to project (optional)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No project</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2 pt-4">
              <Button onClick={handleAddTask} className="flex-1" disabled={!newTaskTitle.trim()}>
                Add Task
              </Button>
              <Button variant="outline" onClick={() => setShowAddTask(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Task Detail Drawer */}
      <TaskDetailDrawer
        task={detailTask}
        currentUserId={user.id}
        onClose={() => setDetailTask(null)}
        onEdit={(task) => { setDetailTask(null); setEditingTask({ ...task }); }}
        onDelete={(task) => { setDetailTask(null); handleDelete(task.id, task.title); }}
        onToggleComplete={(task) => { void toggleTaskStatus(task.id, user.id); setDetailTask(null); }}
      />

      {/* Edit Task Dialog */}
      <Dialog open={!!editingTask} onOpenChange={(open) => { if (!open) setEditingTask(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Edit Task</DialogTitle></DialogHeader>
          {editingTask && (
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Title</label>
                <Input
                  value={editingTask.title}
                  onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Description</label>
                <Input
                  value={editingTask.description ?? ''}
                  onChange={(e) => setEditingTask({ ...editingTask, description: e.target.value })}
                  placeholder="Optional details..."
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">When</label>
                <HorizonPicker
                  value={editingTask.dueDate && editingTask.dueDate !== 'No due date' ? editingTask.dueDate : ''}
                  onChange={(iso) => setEditingTask({ ...editingTask, dueDate: iso || '' })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium mb-2 block">Priority</label>
                  <Select
                    value={editingTask.priority}
                    onValueChange={(v: Task['priority']) => setEditingTask({ ...editingTask, priority: v })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Status</label>
                <Select
                  value={editingTask.status}
                  onValueChange={(v: Task['status']) => setEditingTask({ ...editingTask, status: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="backlog">Backlog</SelectItem>
                    <SelectItem value="not-started">To Do</SelectItem>
                    <SelectItem value="in-progress">In Progress</SelectItem>
                    <SelectItem value="completed">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Category</label>
                <Select
                  value={editingTask.category ?? ''}
                  onValueChange={(v) => setEditingTask({ ...editingTask, category: v || undefined })}
                >
                  <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.name}>
                        <div className="flex items-center gap-2">
                          <div className={`w-3 h-3 ${cat.color} rounded-full`} />
                          {cat.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Project</label>
                <Select
                  value={editingTask.project ?? '_none'}
                  onValueChange={(v) => setEditingTask({ ...editingTask, project: v === '_none' ? undefined : v })}
                >
                  <SelectTrigger><SelectValue placeholder="Assign to project (optional)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">No project</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2 pt-2">
                <Button onClick={handleSaveEdit} className="flex-1" disabled={!editingTask.title.trim()}>Save Changes</Button>
                <Button variant="outline" onClick={() => setEditingTask(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDelete}
        title={`Delete "${confirmDelete?.title ?? ''}"?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (confirmDelete) { void deleteTask(confirmDelete.id, user.id); toast.success('Task deleted'); }
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
