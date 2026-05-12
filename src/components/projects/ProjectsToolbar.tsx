import { Columns3, LayoutGrid, LayoutList, Search } from 'lucide-react';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { PROJECT_STATUSES, type ProjectSort, type ProjectStatus, type ProjectViewMode } from './projectUtils';

interface ProjectsToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  selectedStatuses: ProjectStatus[];
  onToggleStatus: (status: ProjectStatus) => void;
  sort: ProjectSort;
  onSortChange: (value: ProjectSort) => void;
  viewMode: ProjectViewMode;
  onViewModeChange: (value: ProjectViewMode) => void;
}

const SORT_LABELS: Record<ProjectSort, string> = {
  'recent-activity': 'Recent activity',
  'name-asc': 'Name (A→Z)',
  'project-age': 'Project age (newest first)',
};

export function ProjectsToolbar({
  search,
  onSearchChange,
  selectedStatuses,
  onToggleStatus,
  sort,
  onSortChange,
  viewMode,
  onViewModeChange,
}: ProjectsToolbarProps) {
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border border-border/60 bg-card/50 p-3 md:flex-row md:items-center md:justify-between">
      <div className="relative w-full md:max-w-[240px]">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
        <Input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search projects..."
          className="pl-9"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 md:flex-1 md:justify-center">
        {PROJECT_STATUSES.map((status) => {
          const on = selectedStatuses.includes(status);
          const label = status === 'active' ? 'Active' : status === 'on-hold' ? 'On Hold' : 'Completed';
          return (
            <button
              key={status}
              type="button"
              aria-pressed={on}
              onClick={() => onToggleStatus(status)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                on
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-transparent bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="flex w-full items-center gap-2 md:w-auto md:shrink-0">
        <div className="inline-flex items-center rounded-lg border border-border/60 bg-muted p-0.5">
          <button
            type="button"
            aria-pressed={viewMode === 'cards'}
            onClick={() => onViewModeChange('cards')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'cards'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Cards"
          >
            <LayoutList className="h-3.5 w-3.5" />
            Cards
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'grid'}
            onClick={() => onViewModeChange('grid')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'grid'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Grid"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Grid
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'board'}
            onClick={() => onViewModeChange('board')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'board'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Board"
          >
            <Columns3 className="h-3.5 w-3.5" />
            Board
          </button>
        </div>

        <div className="flex w-full items-center gap-2 md:w-[240px] md:shrink-0">
          <span className="hidden whitespace-nowrap text-sm text-muted-foreground md:inline">Sort:</span>
          <Select value={sort} onValueChange={(value) => onSortChange(value as ProjectSort)}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={SORT_LABELS[sort]} />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="recent-activity">Recent activity</SelectItem>
              <SelectItem value="name-asc">Name (A→Z)</SelectItem>
              <SelectItem value="project-age">Project age (newest first)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
