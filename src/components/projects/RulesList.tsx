import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Repeat, Trash2 } from 'lucide-react';
import { MeetingRule } from './projectUtils';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface RulesListProps {
  rules: MeetingRule[];
  onDelete: (id: string) => void;
}

export function RulesList({ rules, onDelete }: RulesListProps) {
  const [open, setOpen] = useState(false);
  const { workspaces } = useWorkspaceStore();
  const [workspaceByRuleId, setWorkspaceByRuleId] = useState<Record<string, string>>({});
  const [workspaceNameByRuleId, setWorkspaceNameByRuleId] = useState<Record<string, string>>({});

  const workspaceNameById = useMemo(() => {
    return new Map(workspaces.map((ws) => [ws.id, ws.name]));
  }, [workspaces]);

  useEffect(() => {
    if (rules.length === 0) {
      setWorkspaceByRuleId({});
      setWorkspaceNameByRuleId({});
      return;
    }

    let cancelled = false;

    const loadRuleWorkspaces = async () => {
      const ids = rules.map((rule) => rule.id);
      const { data, error } = await supabase
        .from('meeting_rules')
        .select('id, workspace_id, target_workspace_id, target_workspace:workspaces!target_workspace_id(name)')
        .in('id', ids);

      if (cancelled || error || !data) return;

      const next: Record<string, string> = {};
      const nextNames: Record<string, string> = {};
      for (const row of data as Array<{
        id: string;
        workspace_id: string;
        target_workspace_id: string | null;
        target_workspace?: { name?: string } | Array<{ name?: string }> | null;
      }>) {
        const targetWorkspace = Array.isArray(row.target_workspace)
          ? row.target_workspace[0]
          : row.target_workspace;
        next[row.id] = row.target_workspace_id ?? row.workspace_id;
        if (targetWorkspace?.name) {
          nextNames[row.id] = targetWorkspace.name;
        }
      }
      setWorkspaceByRuleId(next);
      setWorkspaceNameByRuleId(nextNames);
    };

    void loadRuleWorkspaces();
    return () => {
      cancelled = true;
    };
  }, [rules]);

  if (rules.length === 0) return null;

  return (
    <div className="mb-4">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="w-full bg-muted/30 hover:bg-muted/50 px-4 py-2.5 rounded-lg flex items-center justify-between"
      >
        <span className="text-sm font-medium text-foreground flex items-center gap-2">
          <Repeat className="w-3.5 h-3.5 text-purple-400" />
          Auto-Assign Rules ({rules.length})
        </span>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="mt-3 space-y-2">
          {rules.map((rule) => {
            const targetWorkspaceId = rule.target_workspace_id ?? workspaceByRuleId[rule.id];
            const targetWorkspaceName =
              rule.target_workspace_name ??
              workspaceNameByRuleId[rule.id] ??
              (targetWorkspaceId ? workspaceNameById.get(targetWorkspaceId) : undefined);
            return (
              <div
                key={rule.id}
                className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/50"
              >
                <Repeat className="w-4 h-4 text-purple-400 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-foreground/80 flex items-center gap-2 flex-wrap">
                    <span className="font-medium">"{rule.name_pattern}"</span>
                    <span className="text-muted-foreground/60 mx-2">→</span>
                    {targetWorkspaceName && (
                      <span className="inline-flex items-center rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 text-xs text-muted-foreground">
                        {targetWorkspaceName}
                      </span>
                    )}
                    {targetWorkspaceName && <span className="text-muted-foreground/60">/</span>}
                    <span>{rule.project_name ?? 'Unknown project'}</span>
                  </div>
                </div>
                <button
                  onClick={() => onDelete(rule.id)}
                  className="p-1 text-muted-foreground/40 hover:text-red-500 transition-colors flex-shrink-0"
                  title="Delete rule"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
