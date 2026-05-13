import { useEffect, useMemo, useState } from 'react';
import { Check, CheckSquare, ChevronDown, ChevronUp, Copy, Edit, FileText, Files, FolderOpen, Pin, PinOff, Square, Trash2, Zap } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { VisibilityBadge } from './VisibilityBadge';
import type { Note } from './types';
import { relativeShort } from '@/lib/relativeTime';
import { extractVariables, fillTemplate, loadRecentValues, loadUsage, recordFill, recordUsage } from '@/lib/quickCopyVariables';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface QuickCopyCardProps {
  note: Note;
  onEdit: (note: Note) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string, pinned: boolean) => void;
  onDuplicate?: (note: Note) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  sharedByName?: string | null;
  projectName?: string | null;
  bulkMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
}

export function QuickCopyCard({
  note,
  onEdit,
  onDelete,
  onTogglePin,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  sharedByName,
  projectName,
  bulkMode = false,
  selected = false,
  onToggleSelect,
}: QuickCopyCardProps) {
  const [copied, setCopied] = useState(false);
  const variables = useMemo(() => extractVariables(note.content), [note.content]);
  const hasVariables = variables.length > 0;
  const wsId = useWorkspaceStore((s) => s.currentWorkspaceId ?? '');
  const [fillExpanded, setFillExpanded] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [recents, setRecents] = useState(() => loadRecentValues(wsId));
  const [usage, setUsage] = useState(() => loadUsage(wsId));
  const handleCardClick = bulkMode && onToggleSelect ? () => onToggleSelect(note.id) : undefined;
  const hasAnyValue = Object.values(values).some((v) => v.trim().length > 0);

  useEffect(() => {
    setRecents(loadRecentValues(wsId));
    setUsage(loadUsage(wsId));
  }, [wsId]);

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  useEffect(() => {
    if (!fillExpanded) return;
    const timeout = window.setTimeout(() => {
      const first = document.querySelector<HTMLInputElement>(`input[data-quickcopy-first="${note.id}"]`);
      first?.focus();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [fillExpanded, note.id]);

  const doCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };

  const handleCopy = async () => {
    if (bulkMode) return;
    if (hasVariables && !fillExpanded) {
      setFillExpanded(true);
      return;
    }
    const text = hasVariables ? fillTemplate(note.content, values) : note.content;
    await doCopy(text);
    if (hasVariables) {
      recordFill(wsId, values);
      setRecents(loadRecentValues(wsId));
    }
    setUsage(recordUsage(wsId, note.id));
    if (hasVariables) {
      window.setTimeout(() => {
        setFillExpanded(false);
        setValues({});
      }, 1000);
    }
  };

  const cancelFill = () => {
    setFillExpanded(false);
    setValues({});
  };

  return (
    <Card
      className={`p-4 bg-card group ${note.is_pinned ? 'ring-1 ring-primary/30' : ''} ${bulkMode ? 'cursor-pointer' : ''} ${selected ? 'ring-2 ring-primary' : ''}`}
      onClick={handleCardClick}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        {bulkMode && onToggleSelect ? (
          <div className="flex items-start gap-2 flex-1 min-w-0">
            {selected ? <CheckSquare className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" /> : <Square className="w-4 h-4 text-muted-foreground/50 flex-shrink-0 mt-0.5" />}
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {note.is_pinned && <Pin className="w-3 h-3 text-primary flex-shrink-0" />}
              <Zap className="w-4 h-4 text-yellow-500 flex-shrink-0" />
              <h3 className="font-medium text-foreground truncate">{note.title}</h3>
              {hasVariables && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">{variables.length} var{variables.length !== 1 ? 's' : ''}</span>}
              {projectName && <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 border border-blue-500/20"><FolderOpen className="w-2.5 h-2.5" />{projectName}</span>}
              {note.category && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{note.category}</Badge>}
              <VisibilityBadge note={note} />
              {sharedByName && <span className="text-[10px] text-muted-foreground/70 whitespace-nowrap">from {sharedByName}</span>}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {note.is_pinned && <Pin className="w-3 h-3 text-primary flex-shrink-0" />}
            <Zap className="w-4 h-4 text-yellow-500 flex-shrink-0" />
            <h3 className="font-medium text-foreground truncate">{note.title}</h3>
            {hasVariables && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                {variables.length} var{variables.length !== 1 ? 's' : ''}
              </span>
            )}
            {projectName && <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 border border-blue-500/20"><FolderOpen className="w-2.5 h-2.5" />{projectName}</span>}
            {note.category && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{note.category}</Badge>}
            <VisibilityBadge note={note} />
            {sharedByName && <span className="text-[10px] text-muted-foreground/70 whitespace-nowrap">from {sharedByName}</span>}
          </div>
        )}
        {!bulkMode && (
          <div className="flex items-center gap-1 flex-shrink-0 opacity-60 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
            {note.is_pinned && onMoveUp && onMoveDown && (
              <>
                <button
                  onClick={onMoveUp}
                  disabled={!canMoveUp}
                  className="p-1.5 rounded text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                  title="Move up"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={onMoveDown}
                  disabled={!canMoveDown}
                  className="p-1.5 rounded text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                  title="Move down"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <Button
              size="sm"
              variant={copied ? 'default' : 'outline'}
              className={`h-8 px-3 text-xs transition-all ${copied ? 'bg-green-500 border-green-500 text-white' : ''}`}
              onClick={handleCopy}
            >
              {copied ? (
                <><Check className="w-3 h-3 mr-1" />Copied!</>
              ) : hasVariables && fillExpanded ? (
                <><Copy className="w-3 h-3 mr-1" />{hasAnyValue ? 'Copy filled' : 'Copy'}</>
              ) : (
                <><Copy className="w-3 h-3 mr-1" />Copy</>
              )}
            </Button>
            {onDuplicate && (
              <button
                onClick={() => onDuplicate(note)}
                className="p-1.5 rounded text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted transition-colors"
                title="Duplicate"
              >
                <Files className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={() => onTogglePin(note.id, !note.is_pinned)}
              className={`p-1.5 rounded transition-colors ${
                note.is_pinned ? 'text-primary hover:bg-primary/10' : 'text-muted-foreground/40 hover:text-primary hover:bg-primary/10'
              }`}
              title={note.is_pinned ? 'Unpin' : 'Pin to top'}
            >
              {note.is_pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => onEdit(note)}
              className="p-1.5 rounded text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted transition-colors"
              title="Edit"
            >
              <Edit className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onDelete(note.id)}
              className="p-1.5 rounded text-muted-foreground/40 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              title="Delete"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <pre className="text-sm text-muted-foreground whitespace-pre-wrap font-sans leading-relaxed bg-muted/30 rounded-lg p-3 max-h-40 overflow-y-auto">
        {note.content || <span className="text-muted-foreground/40 italic">No content yet</span>}
      </pre>

      {hasVariables && fillExpanded && !bulkMode && (
        <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Fill in variables</span>
            <button onClick={cancelFill} className="text-[10px] text-muted-foreground hover:text-foreground">Cancel</button>
          </div>
          {variables.map((v, index) => {
            const recentForVar = (recents[v.name] ?? []).slice(0, 3);
            return (
              <div key={v.name} className="space-y-1">
                <label className="text-xs text-muted-foreground/80 block">{v.name}</label>
                <Input
                  value={values[v.name] ?? ''}
                  onChange={(e) => setValues((p) => ({ ...p, [v.name]: e.target.value }))}
                  placeholder={`Enter ${v.name}…`}
                  className="h-8 text-sm"
                  autoFocus={index === 0}
                  data-quickcopy-first={index === 0 ? note.id : undefined}
                />
                {recentForVar.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {recentForVar.map((rv) => (
                      <button
                        key={rv}
                        onClick={() => setValues((p) => ({ ...p, [v.name]: rv }))}
                        className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted hover:bg-muted/80 text-muted-foreground"
                      >
                        {rv}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-3 text-[10px] text-muted-foreground/60 flex flex-wrap gap-x-2 gap-y-1 items-center">
        <span>Updated {relativeShort(note.updated_at)}</span>
        {usage[note.id]?.count > 0 && (
          <span className="text-[10px] text-muted-foreground/60">
            Used {usage[note.id].count} time{usage[note.id].count !== 1 ? 's' : ''}
          </span>
        )}
      </div>
    </Card>
  );
}
