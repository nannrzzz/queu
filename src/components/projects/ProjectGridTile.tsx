import { FolderOpen } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';
import type { DbProject, ProjectSnapshot } from './projectUtils';

interface ProjectGridTileProps {
  project: DbProject;
  stats: ProjectSnapshot;
  onOpen: (project: DbProject) => void;
}

export function ProjectGridTile({ project, stats, onOpen }: ProjectGridTileProps) {
  const completionRate = stats.taskCount > 0 ? stats.completedTaskCount / stats.taskCount : 0;
  const recentActivity = stats.lastActivity > 0 && Date.now() - stats.lastActivity < 7 * 24 * 60 * 60 * 1000;

  const healthSlots = [
    {
      label: `${stats.meetingCount} meetings`,
      className: stats.meetingCount > 0 ? 'bg-blue-500' : 'bg-muted',
    },
    {
      label: `${stats.taskCount} tasks`,
      className: stats.taskCount > 0 ? 'bg-violet-500' : 'bg-muted',
    },
    {
      label: completionRate >= 0.75 ? 'High completion' : completionRate > 0 ? 'In progress' : 'No task progress',
      className: completionRate >= 0.75 ? 'bg-emerald-500' : completionRate > 0 ? 'bg-amber-500' : 'bg-muted',
    },
    {
      label: stats.openBlockers === 0 ? 'No blockers' : `${stats.openBlockers} blockers`,
      className: stats.openBlockers === 0 ? 'bg-emerald-500' : 'bg-red-500',
    },
    {
      label: recentActivity ? 'Recent activity' : 'Quiet',
      className: recentActivity ? 'bg-sky-500' : 'bg-muted',
    },
  ];

  return (
    <button type="button" onClick={() => onOpen(project)} className="group w-full text-left">
      <Card className="relative h-full overflow-hidden border border-border/60 bg-card/80 p-4 transition-all group-hover:border-primary/30 group-hover:shadow-sm">
        <div className={`absolute left-0 top-0 bottom-0 w-1 ${project.color}`} />
        <div className="flex items-start gap-3 pl-1">
          <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg ${project.color}`}>
            <FolderOpen className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="truncate font-semibold text-foreground">{project.name}</h3>
              <Badge
                variant="secondary"
                className={
                  project.status === 'active'
                    ? 'bg-green-500/15 text-green-400'
                    : project.status === 'on-hold'
                      ? 'bg-yellow-500/15 text-yellow-400'
                      : 'bg-muted text-muted-foreground'
                }
              >
                {project.status.replace('-', ' ')}
              </Badge>
            </div>
            {project.description && (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{project.description}</p>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-5 gap-1.5 pl-1">
          {healthSlots.map((slot) => (
            <span
              key={slot.label}
              title={slot.label}
              className={`h-1.5 rounded-full ${slot.className} opacity-90`}
            />
          ))}
        </div>
      </Card>
    </button>
  );
}
