import { ArrowLeft, Bot, LayoutGrid, List, CheckSquare } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Progress } from '../ui/progress';

export function TasksHeader({
  onBack,
  onAIHelp,
  workspaceName,
  taskCount,
  viewMode,
  onViewModeChange,
  bulkMode,
  onToggleBulk,
  completed,
  total,
  progress,
  members,
}: {
  onBack: () => void;
  onAIHelp: () => void;
  workspaceName: string;
  taskCount: number;
  viewMode: 'list' | 'kanban';
  onViewModeChange: (mode: 'list' | 'kanban') => void;
  bulkMode: boolean;
  onToggleBulk: () => void;
  completed: number;
  total: number;
  progress: number;
  members: { id: string; name: string; avatar: string | null }[];
}) {
  return (
    <div className="bg-card shadow-sm sticky top-0 z-10">
      <div className="px-3 py-3 md:px-5 md:py-5 max-w-screen-xl mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <Button variant="ghost" size="sm" onClick={onBack} className="rounded-full w-10 h-10 p-0">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex-1">
            <h1 className="font-bold text-foreground">
              {workspaceName} Tasks
            </h1>
            <p className="text-sm text-muted-foreground">
              {taskCount} tasks
            </p>
          </div>
          <div className="flex items-center gap-2">
            {viewMode === 'list' && (
              <Button
                variant={bulkMode ? 'default' : 'outline'}
                size="sm"
                onClick={onToggleBulk}
                className="rounded-full h-9 px-3 gap-1.5"
              >
                <CheckSquare className="w-4 h-4" />
                {bulkMode ? 'Selecting' : 'Select'}
              </Button>
            )}
            <div className="flex items-center bg-muted rounded-lg p-1 gap-1">
              <button
                onClick={() => onViewModeChange('list')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${viewMode === 'list' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground/80'}`}
              >
                <List className="w-4 h-4" /> List
              </button>
              <button
                onClick={() => onViewModeChange('kanban')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${viewMode === 'kanban' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground/80'}`}
              >
                <LayoutGrid className="w-4 h-4" /> Board
              </button>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={onAIHelp} className="rounded-full">
            <Bot className="w-4 h-4 mr-2" />AI Help
          </Button>
        </div>

        <Card className="bg-gradient-to-r from-primary/10 to-secondary/10 border-0 p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-medium text-foreground">Progress</h3>
              <p className="text-sm text-muted-foreground">
                {completed} of {total} tasks complete
              </p>
            </div>
            <span className="text-2xl font-bold text-primary">{Math.round(progress)}%</span>
          </div>
          <Progress value={progress} className="h-2" />
        </Card>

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
  );
}
