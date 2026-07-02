import { useCallback, useEffect, useMemo, useState } from 'react';
import { FolderOpen, Plus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useFathomStore } from '@/store/useFathomStore';
import { useUIStore } from '@/store/useUIStore';
import { Button } from './ui/button';
import { CreateProjectModal } from './projects/CreateProjectModal';

interface SidebarProject {
  id: string;
  name: string;
  color: string;
  status: string;
}

export function SidebarProjects() {
  const workspaceId = useWorkspaceStore((state) => state.currentWorkspaceId);
  const { tasks } = useTaskStore();
  const unreconciledCount = useFathomStore((state) => state.unreconciledCount());
  const { selectedProjectId, setSelectedProjectId, clearProjectFilter } = useUIStore();
  const location = useLocation();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<SidebarProject[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  const loadProjects = useCallback(async () => {
    if (!workspaceId) {
      setProjects([]);
      return;
    }

    const { data, error } = await supabase
      .from('projects')
      .select('id, name, color, status')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active')
      .order('name', { ascending: true });

    if (error) {
      console.error('[SidebarProjects] load failed:', error.message);
      setProjects([]);
      return;
    }

    setProjects((data ?? []) as SidebarProject[]);
  }, [workspaceId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (
      selectedProjectId &&
      selectedProjectId !== 'unassigned' &&
      !projects.some((project) => project.id === selectedProjectId)
    ) {
      clearProjectFilter();
    }
  }, [clearProjectFilter, projects, selectedProjectId]);

  const openCountByProject = useMemo(() => {
    const counts = new Map<string, number>();
    const projectNameToId = new Map(projects.map((project) => [project.name, project.id]));

    for (const task of tasks) {
      if (task.workspaceId !== workspaceId) continue;
      if (task.status === 'completed') continue;

      const mappedProjectId = task.projectId ?? (task.project ? projectNameToId.get(task.project) : undefined);
      if (!mappedProjectId) continue;
      counts.set(mappedProjectId, (counts.get(mappedProjectId) ?? 0) + 1);
    }

    return counts;
  }, [projects, tasks, workspaceId]);

  return (
    <div className="hidden border-t border-sidebar-border pt-4 md:block">
      <div className="mb-2 flex items-center justify-between px-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Projects</p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-foreground"
          onClick={() => setShowCreate(true)}
          title="New project"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="space-y-1">
        <button
          type="button"
          onClick={() => {
            clearProjectFilter();
            navigate('/projects');
          }}
          className={`flex h-9 w-full items-center gap-2 rounded-md px-3 text-sm transition-colors ${
            location.pathname === '/projects'
              ? 'bg-primary/15 font-semibold text-primary'
              : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
          }`}
        >
          <FolderOpen className="h-4 w-4" />
          <span className="flex-1 text-left">All Projects</span>
        </button>

        <button
          type="button"
          onClick={() => {
            // Pass 74b — click the active row again to clear the filter.
            if (selectedProjectId === 'unassigned') {
              clearProjectFilter();
              return;
            }
            setSelectedProjectId('unassigned');
            if (location.pathname === '/projects') navigate('/');
          }}
          className={`flex h-9 w-full items-center gap-2 rounded-md px-3 text-sm transition-colors ${
            selectedProjectId === 'unassigned'
              ? 'bg-primary/15 font-semibold text-primary'
              : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
          }`}
        >
          <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/40" />
          <span className="flex-1 text-left">Unassigned</span>
          {unreconciledCount > 0 && (
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${selectedProjectId === 'unassigned' ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'}`}>
              {unreconciledCount}
            </span>
          )}
        </button>

        {projects.map((project) => {
          const count = openCountByProject.get(project.id) ?? 0;
          const isActive = selectedProjectId === project.id;
          return (
            <button
              key={project.id}
              type="button"
              onClick={() => {
                // Pass 74b — click the active row again to clear the filter.
                if (isActive) {
                  clearProjectFilter();
                  return;
                }
                setSelectedProjectId(project.id);
                if (location.pathname === '/projects') navigate('/');
              }}
              className={`flex h-9 w-full items-center gap-2 rounded-md px-3 text-sm transition-colors ${
                isActive
                  ? 'bg-primary/15 font-semibold text-primary'
                  : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${project.color || 'bg-blue-500'}`} />
              <span className="flex-1 truncate text-left">{project.name}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${isActive ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <CreateProjectModal
        open={showCreate}
        onOpenChange={setShowCreate}
        workspaceId={workspaceId}
        onCreated={() => {
          void loadProjects();
          clearProjectFilter();
          navigate('/projects');
        }}
      />
    </div>
  );
}
