import { CheckSquare, Plus, Search, X, Zap } from 'lucide-react';
import { Button } from '../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import type { Project } from '@/hooks/useWorkspaceReferenceData';

type NotesFilter = 'all' | 'mine' | 'shared' | 'pinned';

const FILTER_LABELS: Record<NotesFilter, string> = {
  all: 'All',
  mine: 'Mine',
  shared: 'Shared with me',
  pinned: 'Pinned',
};

interface NotesHeaderProps {
  workspaceName: string;
  noteCount: number;
  filter: NotesFilter;
  filterCounts: Record<NotesFilter, number>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onFilterChange: (value: NotesFilter) => void;
  projects: Project[];
  projectFilter: string | null;
  onProjectFilterChange: (value: string | null) => void;
  bulkMode: boolean;
  onToggleBulk: () => void;
  onNewNote: () => void;
  onNewQuickCopy: () => void;
}

export function NotesHeader({
  workspaceName,
  noteCount,
  filter,
  filterCounts,
  searchQuery,
  onSearchChange,
  onClearSearch,
  onFilterChange,
  projects,
  projectFilter,
  onProjectFilterChange,
  bulkMode,
  onToggleBulk,
  onNewNote,
  onNewQuickCopy,
}: NotesHeaderProps) {
  return (
    <div className="sticky top-0 z-10 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 pt-2 pb-4 mb-8">
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
          <input
            type="text"
            placeholder="Search notes and quick copies…"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          {searchQuery && (
            <button onClick={onClearSearch} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-foreground">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(Object.keys(FILTER_LABELS) as NotesFilter[]).map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onFilterChange(key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted text-muted-foreground border-border hover:bg-muted/70'
                }`}
              >
                {FILTER_LABELS[key]} ({filterCounts[key] ?? 0})
              </button>
            );
          })}
          {projects.length > 0 && (
            <Select value={projectFilter ?? '_all'} onValueChange={(v) => onProjectFilterChange(v === '_all' ? null : v)}>
              <SelectTrigger className="h-8 text-xs w-auto"><SelectValue placeholder="All projects" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="_all">All projects</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Notes</h1>
            <p className="text-muted-foreground text-sm mt-1">
              {workspaceName} · {noteCount} note{noteCount !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onToggleBulk}>
              {bulkMode ? <X className="w-4 h-4 mr-2" /> : <CheckSquare className="w-4 h-4 mr-2" />}
              {bulkMode ? 'Done' : 'Select'}
            </Button>
            <Button variant="outline" onClick={onNewQuickCopy}>
              <Zap className="w-4 h-4 mr-2 text-yellow-500" />
              New Quick Copy
            </Button>
            <Button onClick={onNewNote}>
              <Plus className="w-4 h-4 mr-2" />
              New Note
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
