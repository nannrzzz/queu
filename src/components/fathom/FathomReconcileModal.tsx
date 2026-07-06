import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Check, ExternalLink, Loader2, Pencil, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { renderMarkdownToSafeHtml } from '@/lib/renderMarkdown';
import { supabase } from '@/lib/supabase';
import { type FathomImportDetail, type FathomSuggestion } from '@/lib/api';
import { useFathomStore } from '@/store/useFathomStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { toast } from 'sonner';

interface FathomReconcileModalProps {
  importId: string | null;
  onClose: () => void;
}

interface ProjectOption {
  id: string;
  name: string;
  color: string;
}

function formatRecordedAt(value: string | null): string {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function suggestionBadgeClasses(status: string): string {
  if (status === 'accepted') return 'bg-success/10 text-success border-success/30';
  if (status === 'dismissed') return 'bg-muted text-muted-foreground border-border';
  return 'bg-info/10 text-info border-info/30';
}

export function FathomReconcileModal({ importId, onClose }: FathomReconcileModalProps) {
  const { user } = useUserStore();
  const { workspaces, currentWorkspaceId } = useWorkspaceStore();
  const { loadFromSupabase: reloadMeetings } = useMeetingStore();
  const {
    getImport,
    assignImport,
    acceptSuggestion,
    dismissSuggestion,
    editSuggestion,
  } = useFathomStore();

  const [importDetail, setImportDetail] = useState<FathomImportDetail | null>(null);
  const [suggestions, setSuggestions] = useState<FathomSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('_none');
  const [activeProjects, setActiveProjects] = useState<ProjectOption[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [busySuggestionIds, setBusySuggestionIds] = useState<string[]>([]);
  const [editingSuggestionId, setEditingSuggestionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const openInFathomUrl = useMemo(
    () => importDetail?.fathom_url ?? importDetail?.share_url ?? null,
    [importDetail?.fathom_url, importDetail?.share_url]
  );

  const loadImportDetail = useCallback(async (id: string, opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
      setLoadingError(null);
    }
    try {
      const payload = await getImport(id);
      setImportDetail(payload.import);
      setSuggestions(payload.suggestions);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load import';
      if (opts?.silent) {
        toast.error(message);
      } else {
        setLoadingError(message);
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [getImport]);

  useEffect(() => {
    if (!importId) {
      setImportDetail(null);
      setSuggestions([]);
      setLoading(false);
      setLoadingError(null);
      setEditingSuggestionId(null);
      setEditingTitle('');
      return;
    }

    setSelectedWorkspaceId(currentWorkspaceId || workspaces[0]?.id || '');
    setSelectedProjectId('_none');
    void loadImportDetail(importId);
  }, [currentWorkspaceId, importId, loadImportDetail, workspaces]);

  useEffect(() => {
    if (!importId || !selectedWorkspaceId) {
      setActiveProjects([]);
      setSelectedProjectId('_none');
      return;
    }

    let cancelled = false;

    const loadProjects = async () => {
      const { data, error } = await supabase
        .from('projects')
        .select('id, name, color')
        .eq('workspace_id', selectedWorkspaceId)
        .eq('status', 'active')
        .order('name');

      if (cancelled) return;

      if (error) {
        console.error('[FathomReconcileModal] loadProjects:', error);
        setActiveProjects([]);
        setSelectedProjectId('_none');
        return;
      }

      const rows = (data ?? []) as ProjectOption[];
      setActiveProjects(rows);

      if (selectedProjectId !== '_none' && !rows.some((project) => project.id === selectedProjectId)) {
        setSelectedProjectId('_none');
      }
    };

    void loadProjects();

    return () => {
      cancelled = true;
    };
  }, [importId, selectedProjectId, selectedWorkspaceId]);

  const withBusySuggestion = async (suggestionId: string, fn: () => Promise<void>) => {
    setBusySuggestionIds((prev) => [...prev, suggestionId]);
    try {
      await fn();
    } finally {
      setBusySuggestionIds((prev) => prev.filter((id) => id !== suggestionId));
    }
  };

  const handleAcceptSuggestion = async (suggestion: FathomSuggestion) => {
    if (!importId || !selectedWorkspaceId) return;

    await withBusySuggestion(suggestion.id, async () => {
      try {
        await acceptSuggestion(suggestion.id, {
          workspace_id: selectedWorkspaceId,
          project_id: selectedProjectId === '_none' ? null : selectedProjectId,
          title: suggestion.title,
        });
        toast.success('Added to tasks');
        await loadImportDetail(importId, { silent: true });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to accept suggestion');
      }
    });
  };

  const handleDismissSuggestion = async (suggestion: FathomSuggestion) => {
    if (!importId) return;

    await withBusySuggestion(suggestion.id, async () => {
      try {
        await dismissSuggestion(suggestion.id);
        toast.success('Suggestion dismissed');
        await loadImportDetail(importId, { silent: true });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to dismiss suggestion');
      }
    });
  };

  const handleSaveSuggestionTitle = async (suggestionId: string) => {
    if (!importId) return;
    const title = editingTitle.trim();
    if (!title) {
      toast.error('Title is required');
      return;
    }

    await withBusySuggestion(suggestionId, async () => {
      try {
        await editSuggestion(suggestionId, { title });
        toast.success('Suggestion updated');
        setEditingSuggestionId(null);
        setEditingTitle('');
        await loadImportDetail(importId, { silent: true });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to update suggestion');
      }
    });
  };

  const handleAssignAndFile = async () => {
    if (!importId || !selectedWorkspaceId) {
      toast.error('Pick a workspace first');
      return;
    }

    setAssigning(true);
    try {
      await assignImport(importId, selectedWorkspaceId, selectedProjectId === '_none' ? null : selectedProjectId);
      if (user.id) {
        await reloadMeetings(user.id);
      }
      toast.success('Filed');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to assign import');
    } finally {
      setAssigning(false);
    }
  };

  return (
    <Dialog open={Boolean(importId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-3xl bg-background text-foreground flex flex-col max-h-[90dvh]">
        <DialogHeader>
          <DialogTitle>Reconcile Fathom Call</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading call details...
            </div>
          ) : loadingError ? (
            <Card className="p-4 border-destructive/40">
              <p className="text-sm text-destructive">{loadingError}</p>
              {importId && (
                <Button className="mt-3" variant="outline" size="sm" onClick={() => void loadImportDetail(importId)}>
                  Retry
                </Button>
              )}
            </Card>
          ) : importDetail ? (
            <>
              <Card className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">{importDetail.title}</h3>
                    <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      {formatRecordedAt(importDetail.recorded_at)}
                    </p>
                  </div>
                  {openInFathomUrl && (
                    <a
                      href={openInFathomUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                    >
                      Open in Fathom
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
                {importDetail.summary_markdown?.trim() ? (
                  <div
                    className="prose prose-sm dark:prose-invert max-w-none rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-sm prose-headings:text-foreground prose-strong:text-foreground prose-a:text-primary prose-li:my-0.5 prose-p:my-1.5"
                    dangerouslySetInnerHTML={{ __html: renderMarkdownToSafeHtml(importDetail.summary_markdown) }}
                  />
                ) : (
                  <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
                    No summary available.
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-semibold text-foreground">Suggestions</h4>
                  <p className="text-xs text-muted-foreground">{suggestions.length} total</p>
                </div>
                {suggestions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No suggestions found for this call.</p>
                ) : (
                  <div className="space-y-3">
                    {suggestions.map((suggestion) => {
                      const busy = busySuggestionIds.includes(suggestion.id);
                      const accepted = suggestion.status === 'accepted';
                      const dismissed = suggestion.status === 'dismissed';
                      const pending = !accepted && !dismissed;
                      const editing = editingSuggestionId === suggestion.id;

                      return (
                        <div
                          key={suggestion.id}
                          className={`rounded-lg border p-3 ${pending ? 'border-border/70' : accepted ? 'border-success/40 bg-success/5' : 'border-border bg-muted/20'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              {editing ? (
                                <div className="space-y-2">
                                  <Input
                                    value={editingTitle}
                                    onChange={(event) => setEditingTitle(event.target.value)}
                                    disabled={busy}
                                    autoFocus
                                  />
                                  <div className="flex items-center gap-2">
                                    <Button
                                      size="sm"
                                      onClick={() => void handleSaveSuggestionTitle(suggestion.id)}
                                      disabled={busy || !editingTitle.trim()}
                                    >
                                      Save
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setEditingSuggestionId(null);
                                        setEditingTitle('');
                                      }}
                                      disabled={busy}
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-sm font-medium text-foreground">{suggestion.title}</p>
                              )}
                            </div>
                            <Badge variant="outline" className={suggestionBadgeClasses(suggestion.status)}>
                              {accepted ? 'Accepted' : dismissed ? 'Dismissed' : 'Pending'}
                            </Badge>
                          </div>

                          {!editing && (
                            <div className="mt-3 flex items-center gap-2 flex-wrap">
                              <Button
                                size="sm"
                                onClick={() => void handleAcceptSuggestion(suggestion)}
                                disabled={!selectedWorkspaceId || !pending || busy}
                              >
                                <Check className="w-3.5 h-3.5 mr-1" />
                                Accept
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleDismissSuggestion(suggestion)}
                                disabled={!pending || busy}
                              >
                                <X className="w-3.5 h-3.5 mr-1" />
                                Dismiss
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingSuggestionId(suggestion.id);
                                  setEditingTitle(suggestion.title);
                                }}
                                disabled={!pending || busy}
                              >
                                <Pencil className="w-3.5 h-3.5 mr-1" />
                                Edit title
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <h4 className="font-semibold text-foreground">Assign this call</h4>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1 block">Workspace</label>
                    <Select value={selectedWorkspaceId} onValueChange={setSelectedWorkspaceId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Pick a workspace" />
                      </SelectTrigger>
                      <SelectContent>
                        {workspaces.map((workspace) => (
                          <SelectItem key={workspace.id} value={workspace.id}>
                            <div className="flex items-center gap-2">
                              <div className={`w-2.5 h-2.5 ${workspace.color} rounded-full`} />
                              {workspace.name}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1 block">Project</label>
                    <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                      <SelectTrigger>
                        <SelectValue placeholder={selectedWorkspaceId ? 'Pick a project' : 'Choose workspace first'} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="_none">No project</SelectItem>
                        {activeProjects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            <div className="flex items-center gap-2">
                              <div className={`w-2.5 h-2.5 ${project.color} rounded-full`} />
                              {project.name}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button onClick={() => void handleAssignAndFile()} disabled={!selectedWorkspaceId || assigning}>
                    {assigning && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    Assign &amp; file
                  </Button>
                </div>
              </Card>
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
