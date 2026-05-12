import { useState } from 'react';
import { ChevronDown, Repeat, Trash2 } from 'lucide-react';
import { MeetingRule } from './projectUtils';

interface RulesListProps {
  rules: MeetingRule[];
  onDelete: (id: string) => void;
}

export function RulesList({ rules, onDelete }: RulesListProps) {
  const [open, setOpen] = useState(false);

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
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/50"
            >
              <Repeat className="w-4 h-4 text-purple-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="text-sm text-foreground/80">
                  <span className="font-medium">"{rule.name_pattern}"</span>
                  <span className="text-muted-foreground/60 mx-2">→</span>
                  <span>{rule.project_name ?? 'Unknown project'}</span>
                </span>
              </div>
              <button
                onClick={() => onDelete(rule.id)}
                className="p-1 text-muted-foreground/40 hover:text-red-500 transition-colors flex-shrink-0"
                title="Delete rule"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
