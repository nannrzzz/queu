import { FolderOpen } from 'lucide-react';
import { Card } from '../ui/card';
import type { DbProject, ProjectSnapshot, ProjectStatus } from './projectUtils';

interface ProjectBoardLaneProps {
  status: ProjectStatus;
  projects: DbProject[];
  statsById: Map<string, ProjectSnapshot>;
  onOpen: (project: DbProject) => void;
}

const STATUS_LABELS: Record<ProjectStatus, string> = {
  active: 'Active',
  'on-hold': 'On Hold',
  completed: 'Completed',
};

export function ProjectBoardLane({ status, projects, statsById, onOpen }: ProjectBoardLaneProps) {
  return (
    <Card className="flex h-full flex-col border border-border/60 bg-card/80 p-4">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">{STATUS_LABELS[status]}</h3>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          {projects.length}
        </span>
      </div>

      <div className="space-y-2">
        {projects.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground/60">No projects</p>
        ) : (
          projects.map((project) => {
            const stats = statsById.get(project.id);
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => onOpen(project)}
                className="group w-full text-left"
              >
                <div className="relative overflow-hidden rounded-lg border border-border/60 bg-background/80 p-3 transition-colors group-hover:border-primary/30 group-hover:bg-background">
                  <div className={`absolute left-0 top-0 bottom-0 w-1 ${project.color}`} />
                  <div className="flex items-center gap-3 pl-1">
                    <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md ${project.color}`}>
                      <FolderOpen className="h-4 w-4 text-white" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{project.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {stats?.meetingCount ?? 0} meetings • {stats?.completedTaskCount ?? 0}/{stats?.taskCount ?? 0} tasks
                      </p>
                    </div>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </Card>
  );
}
