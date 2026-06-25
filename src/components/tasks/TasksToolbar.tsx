import { Filter, RefreshCw, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

export function TasksToolbar({
  searchQuery,
  onSearchQueryChange,
  sortBy,
  onSortByChange,
  filterStatus,
  onFilterStatusChange,
  filterPriority,
  onFilterPriorityChange,
  filterGroup,
  onFilterGroupChange,
  filterCategory = 'all',
  onFilterCategoryChange = () => {},
  groups,
  categories = [],
  onRefresh,
  lastRefreshedAt = null,
  isRefreshing = false,
}: {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  sortBy: 'default' | 'due-date' | 'priority' | 'recently-updated' | 'recently-created';
  onSortByChange: (value: 'default' | 'due-date' | 'priority' | 'recently-updated' | 'recently-created') => void;
  filterStatus: 'all' | 'not-started' | 'in-progress' | 'completed';
  onFilterStatusChange: (value: 'all' | 'not-started' | 'in-progress' | 'completed') => void;
  filterPriority: 'all' | 'high' | 'medium' | 'low';
  onFilterPriorityChange: (value: 'all' | 'high' | 'medium' | 'low') => void;
  filterGroup: string;
  onFilterGroupChange: (value: string) => void;
  filterCategory?: string;
  onFilterCategoryChange?: (value: string) => void;
  groups: { id: string; name: string; color: string }[];
  categories?: { id: string; name: string; color: string }[];
  onRefresh?: () => void;
  lastRefreshedAt?: number | null;
  isRefreshing?: boolean;
}) {
  const activeFilterCount = (filterStatus !== 'all' ? 1 : 0)
    + (filterPriority !== 'all' ? 1 : 0)
    + (filterGroup !== 'all' ? 1 : 0)
    + (filterCategory !== 'all' ? 1 : 0)
    + (searchQuery.trim() ? 1 : 0);

  return (
    <div className="px-4 pt-4 pb-2 bg-card border-b border-border/50">
      <div className="flex items-center gap-2 mb-3">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-background text-foreground placeholder:text-muted-foreground"
          />
          <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
        </div>
        {activeFilterCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onFilterStatusChange('all');
              onFilterPriorityChange('all');
              onFilterGroupChange('all');
              onFilterCategoryChange('all');
              onSearchQueryChange('');
            }}
            className="h-9 px-3 text-sm gap-1"
          >
            <X className="w-4 h-4" />
            Clear filters
          </Button>
        )}
        {onRefresh && (
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="h-8 w-8 rounded-lg"
              aria-label="Refresh tasks"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </Button>
            {lastRefreshedAt !== null && (
              <span className="text-xs text-muted-foreground">
                Updated {new Date(lastRefreshedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Sort:</span>
          <Select value={sortBy} onValueChange={(value) => onSortByChange(value as typeof sortBy)}>
            <SelectTrigger className="h-7 text-xs w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Default</SelectItem>
              <SelectItem value="due-date">Due date</SelectItem>
              <SelectItem value="priority">Priority</SelectItem>
              <SelectItem value="recently-updated">Recently updated</SelectItem>
              <SelectItem value="recently-created">Recently created</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
          <span className="text-xs font-medium text-muted-foreground">Filters</span>
          {activeFilterCount > 0 && (
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
              •{activeFilterCount}
            </span>
          )}
        </div>
        {(['all', 'not-started', 'in-progress', 'completed'] as const).map((s) => (
          <button
            key={s}
            onClick={() => onFilterStatusChange(s)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
              filterStatus === s ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
            }`}
          >
            {s === 'all' ? 'All' : s === 'not-started' ? 'Not Started' : s === 'in-progress' ? 'In Progress' : 'Completed'}
          </button>
        ))}
        <span className="text-muted-foreground/40">|</span>
        {(['all', 'high', 'medium', 'low'] as const).map((p) => (
          <button
            key={p}
            onClick={() => onFilterPriorityChange(p)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
              filterPriority === p ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
            }`}
          >
            {p === 'all' ? 'All Priority' : p.charAt(0).toUpperCase() + p.slice(1)}
          </button>
        ))}

        {groups.length > 0 && (
          <>
            <span className="text-muted-foreground/40">|</span>
            <button
              onClick={() => onFilterGroupChange('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                filterGroup === 'all' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              All Groups
            </button>
            {groups.map((g) => (
              <button
                key={g.id}
                onClick={() => onFilterGroupChange(filterGroup === g.id ? 'all' : g.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                  filterGroup === g.id ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
                }`}
              >
                <div className={`w-2 h-2 rounded-full ${g.color} flex-shrink-0 ${filterGroup === g.id ? 'opacity-80' : ''}`} />
                {g.name}
              </button>
            ))}
          </>
        )}

        {categories.length > 0 && (
          <>
            <span className="text-muted-foreground/40">|</span>
            <button
              onClick={() => onFilterCategoryChange('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                filterCategory === 'all' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => onFilterCategoryChange(filterCategory === cat.name ? 'all' : cat.name)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                  filterCategory === cat.name ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
                }`}
              >
                <div className={`w-2 h-2 rounded-full ${cat.color} flex-shrink-0`} />
                {cat.name}
              </button>
            ))}
            <button
              onClick={() => onFilterCategoryChange(filterCategory === '__uncategorized__' ? 'all' : '__uncategorized__')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                filterCategory === '__uncategorized__' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              Uncategorized
            </button>
          </>
        )}
      </div>
    </div>
  );
}
