import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, FolderOpen } from 'lucide-react';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/EmptyState';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceVisibility } from '@/hooks/useWorkspaceVisibility';
import { toast } from 'sonner';
import type { Meeting, Task } from '@/store/types';
import {
  DbProject,
  MeetingRule,
  PROJECT_STATUSES,
  type ProjectSort,
  type ProjectStatus,
  type ProjectSnapshot,
  type ProjectViewMode,
} from './projectUtils';
import { QuickAssignWidget } from './QuickAssignWidget';
import { ProjectPanel } from './ProjectPanel';
import { UnassignedPanel } from './UnassignedPanel';
import { RulesList } from './RulesList';
import { CreateProjectModal } from './CreateProjectModal';
import { ProjectsToolbar } from './ProjectsToolbar';
import { ProjectGridTile } from './ProjectGridTile';
import { ProjectBoardLane } from './ProjectBoardLane';

interface ProjectsViewProps {
  onMeetingSelect: (id: string) => void;
}

const FILTER_STORAGE_KEY = 'queu-projects-filter';
const SORT_STORAGE_KEY = 'queu-projects-sort';
const VIEW_MODE_STORAGE_KEY = 'queu-projects-view-mode';

function getLastActivity(project: DbProject, meetings: Meeting[], tasks: Task[]): number {
  let latest = 0;
  meetings.filter((m) => m.projectId === project.id).forEach((m) => {
    const t = m.rawStart ? new Date(m.rawStart).getTime() : 0;
    if (t > latest) latest = t;
  });
  tasks.filter((t) => t.projectId === project.id).forEach((t) => {
    const updated = t.updatedAt ? new Date(t.updatedAt).getTime() : 0;
    if (updated > latest) latest = updated;
  });
  return latest;
}

function buildProjectSnapshot(project: DbProject, meetings: Meeting[], tasks: Task[]): ProjectSnapshot {
  const projectMeetings = meetings.filter((m) => m.projectId === project.id);
  const projectTasks = tasks.filter(
    (t) =>
      t.projectId === project.id ||
      (!t.projectId && t.project === project.name) ||
      (t.meetingId !== undefined && projectMeetings.some((m) => m.id === t.meetingId))
  );
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const completedTaskCount = projectTasks.filter((t) => t.status === 'completed').length;
  const completedThisWeek = projectTasks.filter(
    (t) => t.status === 'completed' && !!t.updatedAt && new Date(t.updatedAt).getTime() >= sevenDaysAgo
  ).length;
  const openBlockers = projectTasks.filter((t) => t.priority === 'high' && t.status !== 'completed').length;
  const lastMeetingRaw = projectMeetings
    .filter((m) => m.rawStart)
    .sort((a, b) => (b.rawStart ?? '').localeCompare(a.rawStart ?? ''))[0]?.rawStart;

  return {
    meetingCount: projectMeetings.length,
    taskCount: projectTasks.length,
    completedTaskCount,
    completedThisWeek,
    openBlockers,
    lastMeetingRaw,
    lastActivity: getLastActivity(project, meetings, tasks),
  };
}

function readStoredStatuses(): ProjectStatus[] {
  if (typeof window === 'undefined') return [...PROJECT_STATUSES];
  try {
    const raw = window.localStorage.getItem(FILTER_STORAGE_KEY);
    if (!raw) return [...PROJECT_STATUSES];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...PROJECT_STATUSES];
    const valid = parsed.filter((value): value is ProjectStatus => PROJECT_STATUSES.includes(value as ProjectStatus));
    return valid.length > 0 ? valid : [...PROJECT_STATUSES];
  } catch {
    return [...PROJECT_STATUSES];
  }
}

function readStoredSort(): ProjectSort {
  if (typeof window === 'undefined') return 'recent-activity';
  const raw = window.localStorage.getItem(SORT_STORAGE_KEY);
  if (raw === 'name-asc' || raw === 'project-age' || raw === 'recent-activity') return raw;
  return 'recent-activity';
}

function readStoredViewMode(): ProjectViewMode {
  if (typeof window === 'undefined') return 'cards';
  const raw = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
  if (raw === 'cards' || raw === 'grid' || raw === 'board') return raw;
  return 'cards';
}

export function ProjectsView({ onMeetingSelect }: ProjectsViewProps) {
  // Reactive selector — re-renders when workspace changes or store loads
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const activeWorkspace = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0]);
  const { user } = useUserStore();
  const { meetings } = useMeetingStore();
  const { tasks } = useTaskStore();
  const { canSeeAll } = useWorkspaceVisibility(wsId || undefined);
  const isPersonal = activeWorkspace?.type === 'personal';

  const [projects, setProjects] = useState<DbProject[]>([]);
  const [rules, setRules] = useState<MeetingRule[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [confirmDeleteRuleId, setConfirmDeleteRuleId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatuses, setSelectedStatuses] = useState<ProjectStatus[]>(readStoredStatuses);
  const [sort, setSort] = useState<ProjectSort>(readStoredSort);
  const [viewMode, setViewMode] = useState<ProjectViewMode>(readStoredViewMode);

  // Derive display name for header
  const workspaceName = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.name ?? 'Workspace';
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(selectedStatuses));
    } catch {
      // ignore storage failures
    }
  }, [selectedStatuses]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, sort);
    } catch {
      // ignore storage failures
    }
  }, [sort]);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // ignore storage failures
    }
  }, [viewMode]);

  const loadProjects = useCallback(async () => {
    if (!wsId) { setProjects([]); return; }
    const { data } = await supabase
      .from('projects')
      .select('id, name, color, description, status, created_at')
      .eq('workspace_id', wsId)
      .order('created_at', { ascending: true });
    const allProjects = (data ?? []) as DbProject[];

    // Check ownership directly against DB inside the load to avoid a state-race
    // between the dedicated owner useEffect and the load useEffect.
    // (The separate `isOwner` state + its useEffect still drives downstream
    //  features like the members panel — but this load doesn't trust it.)
    const { data: wsRow } = await supabase
      .from('workspaces')
      .select('owner_id')
      .eq('id', wsId)
      .maybeSingle();
    const ownerNow = (wsRow as { owner_id: string } | null)?.owner_id === user.id;

    if (ownerNow || canSeeAll) {
      setProjects(allProjects);
    } else {
      // Members only see projects they are explicitly added to via project_members
      const { data: memberRow } = await supabase
        .from('workspace_members')
        .select('id')
        .eq('workspace_id', wsId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (!memberRow) {
        setProjects([]);
        return;
      }

      const memberId = (memberRow as { id: string }).id;
      const { data: projectMemberRows } = await supabase
        .from('project_members')
        .select('project_id')
        .eq('member_id', memberId);

      const visibleIds = new Set(
        (projectMemberRows ?? []).map((r) => (r as { project_id: string }).project_id)
      );
      setProjects(allProjects.filter((p) => visibleIds.has(p.id)));
    }
  }, [wsId, user.id, canSeeAll]);

  const loadRules = useCallback(async () => {
    if (!wsId) { setRules([]); return; }
    const { data } = await supabase
      .from('meeting_rules')
      .select('id, name_pattern, project_id, projects(name)')
      .eq('user_id', user.id)
      .eq('workspace_id', wsId)
      .order('created_at', { ascending: true });

    if (!data) return;

    setRules(
      (data as unknown as Array<{ id: string; name_pattern: string; project_id: string | null; projects?: { name: string; description: string | null } | null }>).map((r) => {
        const projectRow = Array.isArray(r.projects) ? r.projects[0] : r.projects;
        return {
          id: r.id as string,
          name_pattern: r.name_pattern as string,
          project_id: r.project_id as string,
          project_name: projectRow?.name,
        };
      })
    );
  }, [wsId, user.id]);

  useEffect(() => {
    if (!wsId) {
      setIsOwner(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from('workspaces').select('owner_id').eq('id', wsId).maybeSingle();
      if (cancelled) return;
      setIsOwner((data as { owner_id: string } | null)?.owner_id === user.id);
    })();
    return () => {
      cancelled = true;
    };
  }, [wsId, user.id]);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      await Promise.all([loadProjects(), loadRules()]);
      setIsLoading(false);
    }
    void load();
  }, [loadProjects, loadRules]);

  const handleDeleteRule = async (id: string) => {
    const { error } = await supabase.from('meeting_rules').delete().eq('id', id);
    if (error) { toast.error('Failed to delete rule'); return; }
    toast.success('Rule deleted');
    await loadRules();
  };

  const projectSnapshots = useMemo(() => {
    const map = new Map<string, ProjectSnapshot>();
    projects.forEach((project) => {
      map.set(project.id, buildProjectSnapshot(project, meetings as Meeting[], tasks as Task[]));
    });
    return map;
  }, [projects, meetings, tasks]);

  const visibleProjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = projects
      .filter((project) => selectedStatuses.includes(project.status))
      .filter((project) => {
        if (!query) return true;
        const haystack = `${project.name} ${project.description ?? ''}`.toLowerCase();
        return haystack.includes(query);
      });

    const next = [...filtered];
    next.sort((a, b) => {
      switch (sort) {
        case 'name-asc':
          return a.name.localeCompare(b.name);
        case 'project-age':
          return (b.created_at ? new Date(b.created_at).getTime() : 0) - (a.created_at ? new Date(a.created_at).getTime() : 0);
        case 'recent-activity':
        default:
          return (projectSnapshots.get(b.id)?.lastActivity ?? 0) - (projectSnapshots.get(a.id)?.lastActivity ?? 0);
      }
    });
    return next;
  }, [projectSnapshots, projects, searchQuery, selectedStatuses, sort]);

  const filtersActive = searchQuery.trim().length > 0 || selectedStatuses.length !== PROJECT_STATUSES.length;
  const projectCountLabel = filtersActive
    ? `${visibleProjects.length} of ${projects.length} project${projects.length !== 1 ? 's' : ''}`
    : `${projects.length} project${projects.length !== 1 ? 's' : ''}`;

  const handleToggleStatus = (status: ProjectStatus) => {
    setSelectedStatuses((current) =>
      current.includes(status)
        ? current.filter((value) => value !== status)
        : [...current, status]
    );
  };

  const handleOpenProject = (project: DbProject) => {
    setSearchQuery(project.name);
    setViewMode('cards');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-screen-xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Projects</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {workspaceName} · {projectCountLabel}
          </p>
        </div>
        <Button variant="outline" onClick={() => setShowCreateModal(true)}>
          <Plus className="w-4 h-4 mr-2" />
          New Project
        </Button>
      </div>

      <ProjectsToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        selectedStatuses={selectedStatuses}
        onToggleStatus={handleToggleStatus}
        sort={sort}
        onSortChange={setSort}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {viewMode === 'cards' && (
        <>
          <QuickAssignWidget
            projects={visibleProjects}
            workspaceId={wsId}
            onRuleCreated={loadRules}
          />

          <RulesList rules={rules} onDelete={(id) => setConfirmDeleteRuleId(id)} />
        </>
      )}

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No projects yet"
          description={
            isPersonal
              ? 'Group personal goals — like "Q3 Reading List" or "Home Renovation" — to keep related tasks together.'
              : 'Group meetings and tasks under a single initiative. Examples: "Q3 Launch", "Hiring Plan", "Website Redesign".'
          }
          primaryAction={{
            label: 'Create your first project',
            onClick: () => setShowCreateModal(true),
          }}
        />
      ) : visibleProjects.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No matching projects"
          description="Try a different search, status filter, or sort."
        />
      ) : viewMode === 'cards' ? (
        <div className="space-y-4">
          {visibleProjects.map((project, i) => (
            <ProjectPanel
              key={project.id}
              project={project}
              onMeetingSelect={onMeetingSelect}
              defaultOpen={i === 0}
              workspaceId={wsId}
              isOwner={isOwner}
              onProjectChanged={loadProjects}
            />
          ))}
          <UnassignedPanel projects={visibleProjects} onMeetingSelect={onMeetingSelect} />
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleProjects.map((project) => (
            <ProjectGridTile
              key={project.id}
              project={project}
              stats={projectSnapshots.get(project.id) ?? {
                meetingCount: 0,
                taskCount: 0,
                completedTaskCount: 0,
                completedThisWeek: 0,
                openBlockers: 0,
                lastActivity: 0,
              }}
              onOpen={handleOpenProject}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PROJECT_STATUSES.map((status) => (
            <ProjectBoardLane
              key={status}
              status={status}
              projects={visibleProjects.filter((project) => project.status === status)}
              statsById={projectSnapshots}
              onOpen={handleOpenProject}
            />
          ))}
        </div>
      )}

      <CreateProjectModal
        open={showCreateModal}
        onOpenChange={setShowCreateModal}
        workspaceId={wsId}
        onCreated={loadProjects}
      />

      <ConfirmDialog
        open={!!confirmDeleteRuleId}
        title="Delete auto-assign rule?"
        description="Future meetings with this title won't be auto-assigned."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDeleteRuleId) void handleDeleteRule(confirmDeleteRuleId); setConfirmDeleteRuleId(null); }}
        onCancel={() => setConfirmDeleteRuleId(null)}
      />
    </div>
  );
}
