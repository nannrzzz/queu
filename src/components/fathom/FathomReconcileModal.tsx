import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Calendar, Check, ExternalLink, Loader2, Plus, X } from 'lucide-react';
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

interface ItemTaskForm {
  title: string;
  workspaceId: string;
  projectId: string; // '_none' or a project id
  priority: 'low' | 'medium' | 'high';
  dueDate: string; // '' or 'YYYY-MM-DD'
}

interface AcceptedDestination {
  workspaceId: string;
  workspaceName: string;
  projectName: string | null;
  taskId: string | null;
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
  const navigate = useNavigate();
  const { user } = useUserStore();
  const { workspaces, currentWorkspaceId, setCurrentWorkspace } = useWorkspaceStore();
  const { loadFromSupabase: reloadMeetings } = useMeetingStore();
  const {
    getImport,
    assignImport,
    acceptSuggestion,
    dismissSuggestion,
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
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [itemForms, setItemForms] = useState<Record<string, ItemTaskForm>>({});
  const [projectsByWorkspace, setProjectsByWorkspace] = useState<Record<string, ProjectOption[]>>({});
  const [acceptedDests, setAcceptedDests] = useState<Record<string, AcceptedDestination>>({});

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
      setExpandedId(null);
      setItemForms({});
      setAcceptedDests({});
      return;
    }

    setSelectedWorkspaceId(currentWorkspaceId || workspaces[0]?.id || '');
    setSelectedProjectId('_none');
    setExpandedId(null);
    setItemForms({});
    setAcceptedDests({});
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
      setProjectsByWorkspace((prev) => ({ ...prev, [selectedWorkspaceId]: rows }));

      if (selectedProjectId !== '_none' && !rows.some((project) => project.id === selectedProjectId)) {
        setSelectedProjectId('_none');
      }
    };

    void loadProjects();

    return () => {
      cancelled = true;
    };
  }, [importId, selectedProjectId, selectedWorkspaceId]);

  const loadProjectsFor = useCallback(async (workspaceId: string) => {
    if (!workspaceId) return;
    const { data, error } = await supabase
      .from('projects')
      .select('id, name, color')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active')
      .order('name');
    if (error) {
      console.error('[FathomReconcileModal] loadProjectsFor:', error);
      setProjectsByWorkspace((prev) => ({ ...prev, [workspaceId]: prev[workspaceId] ?? [] }));
      return;
    }
    setProjectsByWorkspace((prev) => ({ ...prev, [workspaceId]: (data ?? []) as ProjectOption[] }));
  }, []);

  const withBusySuggestion = async (suggestionId: string, fn: () => Promise<void>) => {
    setBusySuggestionIds((prev) => [...prev, suggestionId]);
    try {
      await fn();
    } finally {
      setBusySuggestionIds((prev) => prev.filter((id) => id !== suggestionId));
    }
  };

  const openItemForm = (suggestion: FathomSuggestion) => {
    const wsId = selectedWorkspaceId || currentWorkspaceId || workspaces[0]?.id || '';
    setItemForms((prev) => ({
      ...prev,
      [suggestion.id]: prev[suggestion.id] ?? {
        title: suggestion.title,
        workspaceId: wsId,
        projectId: '_none',
        priority: 'medium',
        dueDate: '',
      },
    }));
    setExpandedId(suggestion.id);
    if (wsId) void loadProjectsFor(wsId);
  };

  const updateItemForm = (id: string, patch: Partial<ItemTaskForm>) => {
    setItemForms((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const handleItemWorkspaceChange = (id: string, workspaceId: string) => {
    updateItemForm(id, { workspaceId, projectId: '_none' });
    if (workspaceId) void loadProjectsFor(workspaceId);
  };

  const handleAddToTasks = async (suggestion: FathomSuggestion) => {
    if (!importId) return;
    const form = itemForms[suggestion.id];
    if (!form) return;
    const title = form.title.trim();
    if (!title) {
      toast.error('Title is required');
      return;
    }
    if (!form.workspaceId) {
      toast.error('Pick a workspace');
      return;
    }

    await withBusySuggestion(suggestion.id, async () => {
      try {
        const { task } = await acceptSuggestion(suggestion.id, {
          workspace_id: form.workspaceId,
          project_id: form.projectId === '_none' ? null : form.projectId,
          title,
          priority: form.priority,
          due_date: form.dueDate ? form.dueDate : null,
        });
        const wsName = workspaces.find((w) => w.id === form.workspaceId)?.name ?? 'workspace';
        const projName =
          form.projectId === '_none'
            ? null
            : projectsByWorkspace[form.workspaceId]?.find((p) => p.id === form.projectId)?.name ?? null;
        const taskId = (task as { id?: string } | null)?.id ?? null;
        setAcceptedDests((prev) => ({
          ...prev,
          [suggestion.id]: { workspaceId: form.workspaceId, workspaceName: wsName, projectName: projName, taskId },
        }));
        toast.success(`Added to ${wsName}${projName ? ` › ${projName}` : ''}`);
        setExpandedId((cur) => (cur === suggestion.id ? null : cur));
        await loadImportDetail(importId, { silent: true });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to add task');
      }
    });
  };

  const handleDismissSuggestion = async (suggestion: FathomSuggestion) => {
    if (!importId) return;

    await withBusySuggestion(suggestion.id, async () => {
      try {
        await dismissSuggestion(suggestion.id);
        toast.success('Suggestion dismissed');
        setExpandedId((cur) => (cur === suggestion.id ? null : cur));
        await loadImportDetail(importId, { silent: true });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to dismiss suggestion');
      }
    });
  };

  const handleViewTask = (dest: AcceptedDestination) => {
    if (dest.workspaceId) setCurrentWorkspace(dest.workspaceId);
    onClose();
    navigate('/tasks');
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
                  <h4 className="font-semibold text-foreground">Action items</h4>
                  <p className="text-xs text-muted-foreground">{suggestions.length} total</p>
                </div>
                {suggestions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No action items found for this call.</p>
                ) : (
                  <div className="space-y-3">
                    {suggestions.map((suggestion) => {
                      const busy = busySuggestionIds.includes(suggestion.id);
                      const accepted = suggestion.status === 'accepted';
                      const dismissed = suggestion.status === 'dismissed';
                      const pending = !accepted && !dismissed;
                      const expanded = expandedId === suggestion.id;
                      const form = itemForms[suggestion.id];
                      const dest = acceptedDests[suggestion.id];
                      const formProjects = form ? projectsByWorkspace[form.workspaceId] ?? [] : [];

                      return (
                        <div
                          key={suggestion.id}
                          className={`rounded-lg border p-3 ${pending ? 'border-border/70' : accepted ? 'border-success/40 bg-success/5' : 'border-border bg-muted/20'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className={`text-sm font-medium ${dismissed ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                                {suggestion.title}
                              </p>
                              {accepted && dest && (
                                <p className="mt-1 text-xs text-success flex items-center gap-1 flex-wrap">
                                  <Check className="w-3.5 h-3.5" />
                                  Added to {dest.workspaceName}{dest.projectName ? ` › ${dest.projectName}` : ''}
                                </p>
                              )}
                            </div>
                            <Badge variant="outline" className={suggestionBadgeClasses(suggestion.status)}>
                              {accepted ? 'Added' : dismissed ? 'Dismissed' : 'Pending'}
                            </Badge>
                          </div>

                          {accepted && dest && (
                            <div className="mt-3">
                              <Button size="sm" variant="outline" onClick={() => handleViewTask(dest)}>
                                <ArrowUpRight className="w-3.5 h-3.5 mr-1" />
                                View in Tasks
                              </Button>
                            </div>
                          )}

                          {pending && !expanded && (
                            <div className="mt-3 flex items-center gap-2 flex-wrap">
                              <Button size="sm" onClick={() => openItemForm(suggestion)} disabled={busy}>
                                <Plus className="w-3.5 h-3.5 mr-1" />
                                Add to tasks
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleDismissSuggestion(suggestion)}
                                disabled={busy}
                              >
                                <X className="w-3.5 h-3.5 mr-1" />
                                Dismiss
                              </Button>
                            </div>
                          )}

                          {pending && expanded && form && (
                            <div className="mt-3 space-y-3 rounded-lg border border-border/60 bg-muted/10 p-3">
                              <div>
                                <label className="text-xs font-medium text-muted-foreground mb-1 block">Task title</label>
                                <Input
                                  value={form.title}
                                  onChange={(event) => updateItemForm(suggestion.id, { title: event.target.value })}
                                  disabled={busy}
                                  autoFocus
                                />
                              </div>

                              <div className="grid gap-3 md:grid-cols-2">
                                <div>
                                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Workspace</label>
                                  <Select
                                    value={form.workspaceId}
                                    onValueChange={(value) => handleItemWorkspaceChange(suggestion.id, value)}
                                  >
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
                                  <Select
                                    value={form.projectId}
                                    onValueChange={(value) => updateItemForm(suggestion.id, { projectId: value })}
                                  >
                                    <SelectTrigger>
                                      <SelectValue placeholder="No project" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="_none">No project</SelectItem>
                                      {formProjects.map((project) => (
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

                              <div className="grid gap-3 md:grid-cols-2">
                                <div>
                                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Priority</label>
                                  <Select
                                    value={form.priority}
                                    onValueChange={(value: ItemTaskForm['priority']) => updateItemForm(suggestion.id, { priority: value })}
                                  >
                                    <SelectTrigger>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="low">Low</SelectItem>
                                      <SelectItem value="medium">Medium</SelectItem>
                                      <SelectItem value="high">High</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>

                                <div>
                                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Due date</label>
                                  <div className="flex items-center gap-2">
                                    <Input
                                      type="date"
                                      value={form.dueDate}
                                      onChange={(event) => updateItemForm(suggestion.id, { dueDate: event.target.value })}
                                      disabled={busy}
                                    />
                                    {form.dueDate && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => updateItemForm(suggestion.id, { dueDate: '' })}
                                        disabled={busy}
                                      >
                                        Clear
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 pt-1">
                                <Button
                                  size="sm"
                                  onClick={() => void handleAddToTasks(suggestion)}
                                  disabled={busy || !form.title.trim() || !form.workspaceId}
                                >
                                  {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1" />}
                                  Add to tasks
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setExpandedId(null)} disabled={busy}>
                                  Cancel
                                </Button>
                              </div>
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
                <p className="text-xs text-muted-foreground">Files the call itself (summary + debrief) into a workspace. Action items above are added separately.</p>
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
