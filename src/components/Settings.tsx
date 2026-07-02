import { useState, useEffect, useMemo, useId } from 'react';
import { bestEffort } from '@/lib/bestEffort';
import { useAuth, useClerk } from '@clerk/clerk-react';
import { Plus, Edit, Trash2, Save, FolderOpen, Tag, Calendar, Check, Video, GripVertical, Kanban, Clock, UserPlus, X, Building, Home, HelpCircle, Sparkles, ChevronUp, ChevronDown, KeyRound, Download } from 'lucide-react';
import { colorOptions, colorProps } from './WorkspaceSwitcher';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Badge } from './ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Switch } from './ui/switch';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { calendar, logActivity, zoom, fathom, tokens, type CalendarListItem, type CalendarEvent } from '@/lib/api';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { loadSelectedCalendarIds, saveSelectedCalendarIds } from '@/lib/calendarSelections';
import { scopedClientKey } from '@/lib/clientStateScope';
import { AlertCircle } from 'lucide-react';
import { ProjectMembersPanel } from './ProjectMembersPanel';
import type { Meeting, Workspace } from '@/store/types';
import { ConfirmDialog } from './ui/confirm-dialog';
import { EmptyState } from './ui/EmptyState';
import { useKanbanColumnsStore, useKanbanColumns, type KanbanColumn } from '@/store/useKanbanColumnsStore';
import { useIsWorkspaceOwner } from '@/hooks/useWorkspaceRole';
import { usePreferencesStore, type DigestSchedule } from '@/store/usePreferencesStore';
import { useTaskStore } from '@/store/useTaskStore';
import { emailApi } from '@/lib/api';
import { defaultLayoutFor, mergeLayout, WIDGET_REGISTRY, type HomeWidgetConfig, type HomeWidgetId } from '@/lib/homeWidgets';
import { applyPalette } from '@/lib/colors';
import { APP_VERSION, BUILD_ID } from '@/lib/version';
import { DEFAULT_CUSTOM, getPalette, PALETTES, type CustomPalette } from '@/lib/theme/palettes';
import { BillingTab } from '@/components/settings/BillingTab';
import { PaletteBuilder } from '@/components/settings/PaletteBuilder';

interface Category {
  id: string;
  name: string;
  color: string;
  description?: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  category_id: string | null;
  color: string;
  status: 'active' | 'completed' | 'on-hold';
}

function SectionHeader({ title, description, tooltip }: { title: string; description: string; tooltip?: string }) {
  return (
    <div className="mb-4">
      <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide inline-flex items-center gap-1.5">
        <span>{title}</span>
        {tooltip && (
          <span
            tabIndex={0}
            aria-label={tooltip}
            className="group relative inline-flex items-center cursor-help text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:text-foreground"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span
              role="tooltip"
              className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 rounded-md border border-border bg-popover px-3 py-2 text-xs font-normal normal-case tracking-normal text-popover-foreground shadow-lg opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus:opacity-100"
            >
              {tooltip}
            </span>
          </span>
        )}
      </h3>
      <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
    </div>
  );
}

function SectionDivider() {
  return <div className="border-t border-border" />;
}

function HomeLayoutEditor({ workspaceId }: { workspaceId: string }) {
  const { workspaces, updateHomeLayout } = useWorkspaceStore();
  const workspace = workspaces.find((w) => w.id === workspaceId) ?? workspaces[0];
  const [saving, setSaving] = useState(false);

  const layout = useMemo(
    () => mergeLayout(workspace?.homeWidgetLayout, workspace?.type ?? 'work'),
    [workspace?.homeWidgetLayout, workspace?.type]
  );

  const persist = async (nextLayout: HomeWidgetConfig[]) => {
    if (!workspaceId) return;
    setSaving(true);
    try {
      await updateHomeLayout(workspaceId, nextLayout);
    } catch {
      toast.error('Failed to save home layout');
    } finally {
      setSaving(false);
    }
  };

  const updateEntry = (id: HomeWidgetId, updater: (entry: HomeWidgetConfig) => HomeWidgetConfig) => {
    const next = layout.map((entry) => (entry.id === id ? updater(entry) : entry));
    void persist(next);
  };

  const moveWidget = (id: HomeWidgetId, delta: -1 | 1) => {
    const enabledIds = layout.filter((entry) => entry.enabled).map((entry) => entry.id);
    const idxInEnabled = enabledIds.indexOf(id);
    const nextIdxInEnabled = idxInEnabled + delta;
    if (idxInEnabled < 0 || nextIdxInEnabled < 0 || nextIdxInEnabled >= enabledIds.length) return;
    const targetId = enabledIds[nextIdxInEnabled];

    const next = [...layout];
    const fromIndex = next.findIndex((entry) => entry.id === id);
    const toIndex = next.findIndex((entry) => entry.id === targetId);
    [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
    void persist(next);
  };

  const resetToDefaults = () => {
    void persist(defaultLayoutFor(workspace?.type ?? 'work'));
  };

  if (!workspace) {
    return <p className="text-sm text-muted-foreground">No active workspace.</p>;
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Active on home ({layout.filter((entry) => entry.enabled).length})</p>
        <div className="space-y-2">
          {layout.filter((entry) => entry.enabled).length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm italic text-muted-foreground">
              No widgets enabled. Your home page will be empty.
            </p>
          ) : (
            layout
              .filter((entry) => entry.enabled)
              .map((entry) => renderRow(entry, layout.indexOf(entry), true))
          )}
        </div>
      </div>

      {layout.filter((entry) => !entry.enabled).length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hidden ({layout.filter((entry) => !entry.enabled).length})</p>
          <div className="space-y-2">
            {layout
              .filter((entry) => !entry.enabled)
              .map((entry) => renderRow(entry, layout.indexOf(entry), false))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <p className="text-xs text-muted-foreground">{saving ? 'Saving…' : 'Changes save automatically.'}</p>
        <Button variant="outline" size="sm" onClick={resetToDefaults} disabled={saving}>
          Reset to defaults
        </Button>
      </div>
    </div>
  );

  function renderRow(entry: HomeWidgetConfig, index: number, active: boolean) {
    const meta = WIDGET_REGISTRY[entry.id];
    const enabledIds = layout.filter((item) => item.enabled).map((item) => item.id);
    const idxInEnabled = enabledIds.indexOf(entry.id);
    const atTop = idxInEnabled === 0;
    const atBottom = idxInEnabled === enabledIds.length - 1;

    return (
      <Card
        key={entry.id}
        className={`p-4 transition-colors ${entry.enabled ? '' : 'opacity-60'} ${!meta.required ? 'cursor-pointer hover:bg-muted/30' : ''}`}
        onClick={() => {
          if (meta.required) return;
          updateEntry(entry.id, (current) => ({ ...current, enabled: !current.enabled }));
        }}
      >
        <div className="flex items-start gap-3">
          <div className="mt-1 text-muted-foreground/60">
            <GripVertical className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{meta.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{meta.description}</p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                {active && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); moveWidget(entry.id, -1); }}
                      disabled={atTop || saving}
                      className="p-1 rounded hover:bg-muted disabled:opacity-30"
                      aria-label={`Move ${meta.label} up`}
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); moveWidget(entry.id, 1); }}
                      disabled={atBottom || saving}
                      className="p-1 rounded hover:bg-muted disabled:opacity-30"
                      aria-label={`Move ${meta.label} down`}
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </>
                )}
                {!meta.required && (
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch
                      checked={entry.enabled}
                      onCheckedChange={(checked) => updateEntry(entry.id, (current) => ({ ...current, enabled: checked }))}
                      disabled={saving}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </Card>
    );
  }
}

function ApiTab() {
  const NO_DEFAULT_WORKSPACE = '__none__';
  const { getToken } = useAuth();
  const { user } = useUserStore();
  const { workspaces } = useWorkspaceStore();
  const [tokenList, setTokenList] = useState<Array<{
    id: string; name: string; workspace_id: string | null; default_workspace_id: string | null; token_prefix: string;
    scope: string | null; last_used_at: string | null; created_at: string;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWorkspaceId, setNewWorkspaceId] = useState(NO_DEFAULT_WORKSPACE);
  const [newScope, setNewScope] = useState<'read+write' | 'read' | 'write'>('read+write');
  const [creating, setCreating] = useState(false);
  const [justCreatedRaw, setJustCreatedRaw] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [confirmRotate, setConfirmRotate] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);

  const getStoredScopeLabel = (scope: string | null | undefined): string => {
    if (!scope?.trim()) return 'Full (legacy)';
    if (scope === 'read write') return 'Read + Write';
    if (scope === 'read') return 'Read only';
    if (scope === 'write') return 'Write only';
    return 'Full (legacy)';
  };

  const loadClerkToken = async () => {
    const token = await getToken();
    if (!token) throw new Error('Could not get auth token');
    return token;
  };

  const loadTokens = async () => {
    if (!user.id) {
      setTokenList([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await ((supabase.from('personal_access_tokens') as any)
        .select('id, name, workspace_id, default_workspace_id, token_prefix, scope, last_used_at, created_at, revoked_at')
        .eq('user_id', user.id)
        .is('revoked_at', null)
        .order('created_at', { ascending: false }));
      if (error) throw new Error(error.message);
      setTokenList((data ?? []).map((row: any) => ({
        id: String(row.id),
        name: String(row.name),
        workspace_id: row.workspace_id ? String(row.workspace_id) : null,
        default_workspace_id: row.default_workspace_id ? String(row.default_workspace_id) : null,
        token_prefix: String(row.token_prefix),
        scope: row.scope ? String(row.scope) : null,
        last_used_at: row.last_used_at ? String(row.last_used_at) : null,
        created_at: String(row.created_at),
      })));
    } catch (err) {
      console.error('[ApiTab] loadTokens', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadTokens(); }, [user.id]);

  const handleCreate = async () => {
    if (!newName.trim() || !user.id) return;
    setCreating(true);
    try {
      const selectedDefaultWorkspaceId = newWorkspaceId === NO_DEFAULT_WORKSPACE ? null : newWorkspaceId;
      const fallbackWorkspaceId = selectedDefaultWorkspaceId ?? workspaces[0]?.id ?? null;
      if (!fallbackWorkspaceId) {
        toast.error('No workspace available for token creation');
        return;
      }
      const clerkToken = await loadClerkToken();
      const result = await tokens.create({
        authToken: clerkToken,
        workspaceId: fallbackWorkspaceId,
        name: newName.trim(),
        scope: newScope,
      });
      const { error: updateErr } = await ((supabase.from('personal_access_tokens') as any)
        .update({ default_workspace_id: selectedDefaultWorkspaceId })
        .eq('id', result.token.id)
        .eq('user_id', user.id));
      if (updateErr) throw new Error(updateErr.message);
      setJustCreatedRaw(result.raw);
      setNewName('');
      setNewWorkspaceId(NO_DEFAULT_WORKSPACE);
      setNewScope('read+write');
      setShowCreate(false);
      await loadTokens();
    } catch {
      toast.error('Failed to create token');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!user.id) return;
    try {
      const clerkToken = await loadClerkToken();
      await tokens.revoke(id, clerkToken);
      toast.success('Token revoked');
      setConfirmRevoke(null);
      await loadTokens();
    } catch {
      toast.error('Failed to revoke token');
    }
  };

  const handleRotate = async (id: string) => {
    if (!user.id || rotating) return;
    setRotating(true);
    try {
      const clerkToken = await loadClerkToken();
      const result = await tokens.rotate(id, clerkToken);
      setJustCreatedRaw(result.raw);
      setConfirmRotate(null);
      await loadTokens();
      toast.success('Token rotated — copy the new token now');
    } catch {
      toast.error('Failed to rotate token');
    } finally {
      setRotating(false);
    }
  };

  const handleCopy = (text: string) => {
    void navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  };

  return (
    <div className="space-y-6">
      <section>
        <SectionHeader
          title="Personal Access Tokens"
          description="Connect AI assistants like Claude Desktop or OpenClaw to your whole Queu account via MCP. The AI gets access to all your workspaces and infers the right one from context."
          tooltip="Tokens give AI assistants permission to read and write your tasks, meetings, and notes through the Model Context Protocol."
        />

        <div className="bg-violet-500/5 border border-violet-500/20 rounded-xl p-4 mb-4">
          <div className="flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-violet-500 mt-0.5 flex-shrink-0" />
            <div className="space-y-2 min-w-0 flex-1">
              <div>
                <p className="text-sm font-medium text-foreground">What is MCP?</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Model Context Protocol lets AI assistants talk directly to Queu. Create a token, paste it into your assistant's config, and ask things like <em>"Create these as Queu tasks with priorities and due dates"</em> — your AI does the rest.
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-foreground mb-1.5">Works with</p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-full px-2 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Claude Desktop
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-full px-2 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Claude.ai (Pro)
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-full px-2 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />OpenClaw
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-full px-2 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Cursor
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-full px-2 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Zed
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-full px-2 py-0.5" title="ChatGPT web/desktop Connectors are rolling out for Pro/Team. Mobile support is on OpenAI's roadmap.">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />ChatGPT (coming soon)
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  Any client that speaks the open <a href="https://modelcontextprotocol.io" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">Model Context Protocol</a> standard can connect.
                </p>
              </div>

              <div className="text-xs text-muted-foreground pt-1 space-y-1">
                <p>
                  <strong>Server URL:</strong> <code className="text-[11px] bg-muted px-1.5 py-0.5 rounded">{typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp</code>
                </p>
                <p className="text-[11px]">
                  Two ways to connect: (1) create a token below and paste it into your client's config, or (2) use the "Add Custom Connector" flow in Claude — Queu will handle authorization securely (no token needed).
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end mb-4">
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="w-4 h-4 mr-2" />New Token
          </Button>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : tokenList.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="No tokens yet"
            description="Create a token to let AI assistants connect to your whole Queu account via MCP."
            primaryAction={{ label: 'Create Token', onClick: () => setShowCreate(true), icon: Plus }}
          />
        ) : (
          <div className="space-y-3">
            {tokenList.map((t) => {
              const defaultWs = workspaces.find((w) => w.id === t.default_workspace_id);
              const lastUsed = t.last_used_at
                ? new Date(t.last_used_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : 'Never';
              const created = new Date(t.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
              return (
                <Card key={t.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <KeyRound className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                        <p className="font-medium text-sm text-foreground truncate">{t.name}</p>
                        <Badge variant="secondary" className="text-[10px] font-medium">
                          {getStoredScopeLabel(t.scope)}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground font-mono">{t.token_prefix}…</p>
                      <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground flex-wrap">
                        <span
                          className="flex items-center gap-1"
                          title="Tokens are account-wide. This is the workspace used as a fallback when the AI cannot infer one from context."
                        >
                          <FolderOpen className="w-3 h-3" />
                          {`Default: ${defaultWs?.name ?? 'No default'}`}
                        </span>
                        <span>Created {created}</span>
                        <span>Last used: {lastUsed}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmRotate(t.id)}
                        disabled={rotating}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        Rotate
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmRevoke(t.id)}
                        className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                      >
                        Revoke
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {user.id && <UsageStatsPanel userId={user.id} />}
      </section>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Personal Access Token</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 block">Name</label>
              <Input
                placeholder="e.g. Claude Desktop, OpenClaw mobile"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
              />
              <p className="text-xs text-muted-foreground mt-1">Helps you remember which assistant uses this token.</p>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 block">Default workspace (optional)</label>
              <Select value={newWorkspaceId} onValueChange={setNewWorkspaceId}>
                <SelectTrigger><SelectValue placeholder="None / no default" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_DEFAULT_WORKSPACE}>None / no default</SelectItem>
                  {workspaces.map((w) => (
                    <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">Tokens give the AI access to your whole Queu account. The AI figures out workspace from context — this default is only used when it can&apos;t tell.</p>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground/80 mb-1.5 block">Scope</label>
              <Select
                value={newScope}
                onValueChange={(value) => setNewScope(value as 'read+write' | 'read' | 'write')}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="read+write">Read + Write</SelectItem>
                  <SelectItem value="read">Read only</SelectItem>
                  <SelectItem value="write">Write only</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">Choose what this token can access through MCP.</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button onClick={() => void handleCreate()} disabled={!newName.trim() || creating}>
                {creating ? 'Creating…' : 'Create Token'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!justCreatedRaw} onOpenChange={(o) => { if (!o) setJustCreatedRaw(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-500" />
              Your new token
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Copy this token now — you won't see it again. If you lose it, revoke it and create a new one.
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block uppercase tracking-wide">
                Server URL
              </label>
              <div className="flex gap-2">
                <code className="flex-1 px-3 py-2 bg-muted rounded-lg text-xs font-mono break-all">
                  {typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp'}
                </code>
                <Button
                  variant="outline"
                  onClick={() => typeof window !== 'undefined' && handleCopy(`${window.location.origin}/api/mcp`)}
                >
                  Copy
                </Button>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block uppercase tracking-wide">
                Authorization Token
              </label>
              <div className="flex gap-2">
                <code className="flex-1 px-3 py-2 bg-muted rounded-lg text-xs font-mono break-all">{justCreatedRaw}</code>
                <Button
                  variant="outline"
                  onClick={() => justCreatedRaw && handleCopy(justCreatedRaw)}
                >
                  Copy
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1.5">
                When a client asks for an "Authorization" header, paste: <code className="text-[10px] bg-muted px-1 py-0.5 rounded">Bearer {justCreatedRaw?.slice(0, 14) ?? 'queu_pat_...'}…</code>
              </p>
            </div>
            <div className="border-t border-border pt-3 space-y-3">
              <p className="text-xs font-medium text-foreground">Quick setup guides</p>

              <details className="group" open>
                <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5">
                  <ChevronDown className="w-3 h-3 transition-transform group-open:rotate-180" />
                  Claude.ai or Claude Desktop (Connectors — recommended)
                </summary>
                <div className="mt-2 pl-4 space-y-1 text-[11px] text-muted-foreground">
                  <p>This is how Anthropic actually wants you to set it up. No config files, no JSON — you'll be guided through Queu's secure OAuth login.</p>
                  <p>1. In Claude, open <strong>Settings → Connectors</strong></p>
                  <p>2. Click <strong>Add Custom Connector</strong> (or <strong>Browse connectors</strong> on Claude Desktop)</p>
                  <p>3. For the URL, paste: <code className="bg-muted px-1 py-0.5 rounded">{typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp'}</code></p>
                  <p>4. Click <strong>Add</strong>. You'll be redirected to Queu, asked to choose a workspace + scopes, then bounced back to Claude.</p>
                  <p className="italic">No token from this page needed for the Connectors flow. The token below is only for clients that don't support Connectors (Cursor, Zed, etc.).</p>
                </div>
              </details>

              <details className="group">
                <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5">
                  <ChevronDown className="w-3 h-3 transition-transform group-open:rotate-180" />
                  Cursor / Zed / Continue / generic MCP client
                </summary>
                <div className="mt-2 pl-4 space-y-1 text-[11px] text-muted-foreground">
                  <p>Most clients ask for a <strong>Server URL</strong> and an <strong>Authorization Header</strong> separately. Use:</p>
                  <p>URL: <code className="bg-muted px-1 py-0.5 rounded">{typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp'}</code></p>
                  <p>Header name: <code className="bg-muted px-1 py-0.5 rounded">Authorization</code></p>
                  <p>Header value: <code className="bg-muted px-1 py-0.5 rounded text-[9px] break-all">Bearer {justCreatedRaw}</code></p>
                </div>
              </details>
            </div>
            <div className="flex justify-end pt-2">
              <Button onClick={() => setJustCreatedRaw(null)}>Done</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmRevoke} onOpenChange={(o) => { if (!o) setConfirmRevoke(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke this token?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            This will immediately disconnect any AI assistant using this token. You can create a new one anytime.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setConfirmRevoke(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => confirmRevoke && void handleRevoke(confirmRevoke)}
            >
              Revoke
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmRotate} onOpenChange={(o) => { if (!o) setConfirmRotate(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rotate this token?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Rotating revokes the current token immediately. Any client using it will stop working until you paste the new one.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setConfirmRotate(null)} disabled={rotating}>Cancel</Button>
            <Button
              onClick={() => confirmRotate && void handleRotate(confirmRotate)}
              disabled={rotating}
            >
              {rotating ? 'Rotating…' : 'Rotate token'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UsageStatsPanel({ userId }: { userId: string }) {
  const { getToken } = useAuth();
  const [stats, setStats] = useState<{ total: number; success: number; errors: number; rateLimited: number; byTool: Record<string, number>; windowDays: number } | null>(null);
  const [entries, setEntries] = useState<Array<{ id: string; tool_name: string; result_status: string; error_message: string | null; duration_ms: number | null; created_at: string }>>([]);
  const [showLog, setShowLog] = useState(false);

  const relativeTime = (iso: string): string => {
    const diffMs = Date.now() - new Date(iso).getTime();
    const sec = Math.floor(diffMs / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const day = Math.floor(hr / 24);
    return `${day}d ago`;
  };

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    void (async () => {
      try {
        const clerkToken = await getToken();
        if (!clerkToken || cancelled) return;

        const [statsResult, auditResult] = await Promise.all([
          tokens.stats(clerkToken),
          tokens.audit(clerkToken, 50),
        ]);

        if (cancelled) return;
        setStats(statsResult);
        setEntries(auditResult.entries ?? []);
      } catch {
        // keep panel quiet if auth/token fetch fails
      }
    })();

    return () => { cancelled = true; };
  }, [userId, getToken]);

  if (!stats) return null;

  return (
    <div className="mt-8 space-y-4">
      {(() => {
        const latestSuccess = entries.find((entry) => entry.result_status === 'success' && Date.now() - new Date(entry.created_at).getTime() <= 30 * 24 * 60 * 60 * 1000);
        const isFresh = latestSuccess ? Date.now() - new Date(latestSuccess.created_at).getTime() <= 24 * 60 * 60 * 1000 : false;
        return (
          <Card className="p-3">
            <div className="flex items-start gap-2">
              <span className={`mt-1.5 h-2.5 w-2.5 rounded-full ${latestSuccess ? (isFresh ? 'bg-emerald-500' : 'bg-muted-foreground/50') : 'bg-muted-foreground/50'}`} />
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">Connected Clients</p>
                <p className="text-xs text-muted-foreground mt-0.5 truncate">
                  {latestSuccess
                    ? `Last activity: ${latestSuccess.tool_name} · ${relativeTime(latestSuccess.created_at)}`
                    : 'No recent MCP activity'}
                </p>
              </div>
            </div>
          </Card>
        );
      })()}

      <SectionHeader title="Usage (last 7 days)" description="MCP API activity for this account." />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Total calls</p>
          <p className="text-xl font-semibold text-foreground">{stats.total}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Success</p>
          <p className="text-xl font-semibold text-emerald-500">{stats.success}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Errors</p>
          <p className="text-xl font-semibold text-red-500">{stats.errors}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Rate-limited</p>
          <p className="text-xl font-semibold text-amber-500">{stats.rateLimited}</p>
        </Card>
      </div>

      {Object.keys(stats.byTool).length > 0 && (
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-3">Top tools</p>
          <div className="space-y-1.5">
            {Object.entries(stats.byTool)
              .sort(([, a], [, b]) => b - a)
              .slice(0, 6)
              .map(([tool, count]) => (
                <div key={tool} className="flex items-center justify-between text-sm">
                  <code className="text-xs">{tool}</code>
                  <span className="text-muted-foreground">{count}</span>
                </div>
              ))}
          </div>
        </Card>
      )}

      <button
        onClick={() => setShowLog((v) => !v)}
        className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
      >
        {showLog ? 'Hide' : 'Show'} recent activity log
      </button>

      {showLog && entries.length > 0 && (
        <div className="space-y-1.5 text-xs font-mono max-h-64 overflow-y-auto border border-border rounded-lg p-3 bg-muted/30">
          {entries.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-3 py-0.5">
              <span className="flex items-center gap-2 min-w-0 truncate">
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                  e.result_status === 'success' ? 'bg-emerald-500' :
                  e.result_status === 'rate_limited' ? 'bg-amber-500' : 'bg-red-500'
                }`} />
                <span>{e.tool_name}</span>
                {e.duration_ms != null && <span className="text-muted-foreground">{e.duration_ms}ms</span>}
              </span>
              <span className="text-muted-foreground flex-shrink-0">
                {new Date(e.created_at).toLocaleString('en-US', {
                  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Profile Tab ──────────────────────────────────────────────────────────────

function ProfileTab() {
  const { user, setUser } = useUserStore();
  const [displayName, setDisplayName] = useState(user.name);
  const [role, setRole] = useState(user.role ?? '');
  const [company, setCompany] = useState(user.company ?? '');
  const [workStyle, setWorkStyle] = useState(user.workStyle ?? '');
  const [saved, setSaved] = useState(false);
  const displayNameId = useId();
  const emailId = useId();
  const roleId = useId();
  const companyId = useId();
  const workStyleId = useId();

  const handleSave = () => {
    if (!displayName.trim()) return;
    setUser({
      name: displayName.trim(),
      role: role.trim() || undefined,
      company: company.trim() || undefined,
      workStyle: workStyle.trim() || undefined,
    });
    setSaved(true);
    toast.success('Profile updated');
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h3 className="font-medium text-foreground mb-4">Profile</h3>
        <div className="space-y-4">
          {/* Avatar — display only, comes from Clerk */}
          <div className="flex items-center gap-4">
            <Avatar className="w-16 h-16">
              <AvatarImage src={user.avatar} alt={user.name} />
              <AvatarFallback className="text-lg">
                {user.name.split(' ').map((n) => n[0]).join('')}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-medium text-foreground">{user.name}</p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
              <p className="text-xs text-muted-foreground/60 mt-1">
                Profile photo managed via your Google account
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
          {/* Display name override */}
          <div>
            <label htmlFor={displayNameId} className="text-sm font-medium mb-2 block">Display Name</label>
            <Input
              id={displayNameId}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
            />
            <p className="text-xs text-muted-foreground/60 mt-1">
              This is how your name appears inside Queu
            </p>
          </div>

          {/* Email — read only */}
          <div>
            <label htmlFor={emailId} className="text-sm font-medium mb-2 block">Email</label>
            <Input id={emailId} value={user.email || '—'} disabled className="bg-muted/30" />
          </div>
          </div>

          <Button onClick={handleSave} disabled={!displayName.trim()}>
            <Save className="w-4 h-4 mr-2" />
            {saved ? 'Saved!' : 'Save Changes'}
          </Button>
        </div>
      </Card>

      {/* About Me */}
      <Card className="p-6">
        <h3 className="font-medium text-foreground mb-1">About Me</h3>
        <p className="text-xs text-muted-foreground mb-4">
          This helps AI give you more relevant context in meetings
        </p>
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor={roleId} className="text-sm font-medium mb-2 block">Role / Title</label>
            <Input
              id={roleId}
              placeholder="e.g. COO, Product Manager"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={companyId} className="text-sm font-medium mb-2 block">Company</label>
            <Input
              id={companyId}
              placeholder="e.g. Acme Inc"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            />
          </div>
          </div>
          <div>
            <label htmlFor={workStyleId} className="text-sm font-medium mb-1.5 block">Work style / How I communicate</label>
            <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-600 dark:text-purple-400 mb-1.5">
              <Sparkles className="w-3 h-3" /> AI Context
            </span>
            <p className="text-xs text-muted-foreground mb-2">
              The AI uses this to match your tone and give better answers. Be direct — describe how you think and communicate.
            </p>
            <Textarea
              id={workStyleId}
              rows={3}
              placeholder={'Examples:\n• "Direct. Give me the bottom line first, details after."\n• "I\'m a COO — I think in systems and tradeoffs."\n• "Skip the preamble. Just tell me what to do next."'}
              value={workStyle}
              onChange={(e) => setWorkStyle(e.target.value)}
            />
            {!workStyle && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  'Direct communicator',
                  'Prefer data over opinions',
                  'Think in systems',
                  'Brief answers only',
                  'Context before decisions',
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    onClick={() => setWorkStyle((prev) => prev ? `${prev}. ${suggestion}` : suggestion)}
                    className="text-[10px] px-2 py-1 rounded-full border border-border text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                  >
                    + {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button onClick={handleSave} disabled={!displayName.trim()}>
            <Save className="w-4 h-4 mr-2" />
            {saved ? 'Saved!' : 'Save Changes'}
          </Button>
        </div>
      </Card>
      <p className="px-1 text-xs text-muted-foreground/70">Queu v{APP_VERSION} · {BUILD_ID}</p>
    </div>
  );
}

// ─── Calendar Tab ─────────────────────────────────────────────────────────────

interface CalendarTabProps {
  getGoogleToken?: () => Promise<string | null>;
}

function CalendarTab({ getGoogleToken }: CalendarTabProps) {
  const [calendars, setCalendars] = useState<CalendarListItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const stored = localStorage.getItem(scopedClientKey('queu-selected-calendars'));
    return stored ? (JSON.parse(stored) as string[]) : [];
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    async function fetchCalendars() {
      if (!getGoogleToken) return;
      const token = await getGoogleToken();
      if (!token) return;
      setIsLoading(true);
      try {
        const { calendars: list } = await calendar.listCalendars(token);
        setCalendars(list);
      } catch (err) {
        console.error('[CalendarTab] fetchCalendars error:', err);
      } finally {
        setIsLoading(false);
      }
    }
    void fetchCalendars();
  }, [getGoogleToken]);

  useEffect(() => {
    const uid = useUserStore.getState().user.id;
    if (!uid) return;
    void loadSelectedCalendarIds(uid).then((ids) => {
      if (ids) setSelectedIds(ids);
    });
  }, []);

  function toggleCalendar(id: string) {
    setSelectedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      void saveSelectedCalendarIds(useUserStore.getState().user.id, next);
      return next;
    });
  }

  async function handleSyncNow() {
    if (!getGoogleToken) return;
    setIsSyncing(true);
    try {
      const token = await getGoogleToken();
      if (!token) return;
      const calendarIds = await loadSelectedCalendarIds(useUserStore.getState().user.id);
      const { events } = await calendar.getEvents(token, 14, 7, calendarIds);
      const { setMeetings } = useMeetingStore.getState();
      const { user } = useUserStore.getState();
      setMeetings(events.map((e: CalendarEvent): Meeting => ({
        id: e.id, title: e.title, date: e.date, time: e.time,
        project: e.project, projectColor: e.projectColor,
        isPast: e.isPast, attendees: e.attendees,
        additionalAttendees: e.additionalAttendees, rawStart: e.rawStart,
      })), user.id);
    } catch (err) {
      console.error('[CalendarTab] handleSyncNow error:', err);
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Calendar Sync</h2>
          <p className="text-sm text-muted-foreground">Select which calendars to include in your meeting sync</p>
        </div>
        <Button onClick={handleSyncNow} disabled={isSyncing || !getGoogleToken}>
          <Calendar className="w-4 h-4 mr-2" />
          {isSyncing ? 'Syncing…' : 'Sync Now'}
        </Button>
      </div>

      {!getGoogleToken && (
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">Connect Google Calendar in your account to manage calendars.</p>
        </Card>
      )}
      {getGoogleToken && isLoading && <p className="text-sm text-muted-foreground">Loading calendars…</p>}
      {getGoogleToken && !isLoading && calendars.length === 0 && (
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">No calendars found. Make sure Google Calendar is connected.</p>
        </Card>
      )}

      {/* Multi-account guide */}
      <Card className="p-4 border-blue-500/20 bg-blue-500/5">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center flex-shrink-0 mt-0.5">
            <span className="text-base">📅</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground mb-1">Want to sync a different Google account?</p>
            <p className="text-sm text-muted-foreground mb-2">
              Queu syncs with the Google account you signed in with. To include calendars from another account (e.g. a work email), share those calendars to your primary Google account — they'll appear here automatically.
            </p>
            <div className="space-y-1 text-xs text-muted-foreground mb-3">
              <p className="font-medium text-foreground/80">How to share a calendar from another Google account:</p>
              <ol className="list-decimal list-inside space-y-1 pl-1">
                <li>Sign into the <em>other</em> Google account at calendar.google.com</li>
                <li>Find the calendar you want → click the three dots → <strong>Settings and sharing</strong></li>
                <li>Under <strong>Share with specific people</strong>, add your primary email</li>
                <li>Set permission to <strong>See all event details</strong> (or higher)</li>
                <li>Accept the sharing invite in your primary account, then sync here</li>
              </ol>
            </div>
            <a
              href="https://support.google.com/calendar/answer/37082"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-blue-500 hover:text-blue-400 underline underline-offset-2"
            >
              Google's official guide → share calendars between accounts ↗
            </a>
          </div>
        </div>
      </Card>

      {calendars.length > 0 && (
        <Card className="p-6">
          <div className="space-y-3">
            {calendars.map((cal) => (
              <label key={cal.id} className="flex items-center gap-3 p-2 hover:bg-muted/30 rounded cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(cal.id)}
                  onChange={() => toggleCalendar(cal.id)}
                  className="rounded"
                />
                <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: cal.backgroundColor }} />
                <span className="text-sm flex-1">{cal.summary}</span>
                {cal.selected && <Check className="w-3 h-3 text-muted-foreground/60" />}
              </label>
            ))}
          </div>
          {selectedIds.length > 0 && (
            <p className="text-xs text-muted-foreground mt-4">
              {selectedIds.length} calendar{selectedIds.length !== 1 ? 's' : ''} selected for sync
            </p>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── Integrations Tab ─────────────────────────────────────────────────────────

function IntegrationsTab() {
  const { user } = useUserStore();
  const [zoomStatus, setZoomStatus] = useState<{ connected: boolean; displayName?: string; email?: string }>({ connected: false });
  const [fathomStatus, setFathomStatus] = useState<{ connected: boolean; connectedAt?: string }>({ connected: false });
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [fathomConnecting, setFathomConnecting] = useState(false);
  const [fathomDisconnecting, setFathomDisconnecting] = useState(false);

  useEffect(() => {
    if (!user.id) return;
    setLoadingStatus(true);
    zoom.getStatus(user.id)
      .then((status) => setZoomStatus(status))
      .catch(() => setZoomStatus({ connected: false }))
      .finally(() => setLoadingStatus(false));
  }, [user.id]);

  useEffect(() => {
    if (!user.id) return;
    fathom.getStatus(user.id)
      .then((status) => setFathomStatus(status))
      .catch(() => setFathomStatus({ connected: false }));
  }, [user.id]);

  // Handle ?zoom=connected / ?zoom=error redirect from OAuth callback
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const zoomParam = params.get('zoom');
    if (!zoomParam) return;
    if (zoomParam === 'connected') {
      toast.success('Zoom connected successfully!');
      // Refresh status immediately
      zoom.getStatus(user.id)
        .then((status) => setZoomStatus(status))
        .catch(bestEffort('[Settings] status load'));
    } else if (zoomParam === 'error') {
      toast.error('Zoom connection failed. Please try again.');
    }
    // Clean param from URL
    params.delete('zoom');
    const newUrl = [window.location.pathname, params.toString()].filter(Boolean).join('?');
    window.history.replaceState({}, '', newUrl);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle ?fathom=connected / ?fathom=error redirect from OAuth callback
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fathomParam = params.get('fathom');
    if (!fathomParam) return;
    if (fathomParam === 'connected') {
      toast.success('Fathom connected successfully!');
      if (user.id) {
        fathom.getStatus(user.id)
          .then((status) => setFathomStatus(status))
          .catch(bestEffort('[Settings] fathom status load'));
      }
    } else if (fathomParam === 'error') {
      toast.error('Fathom connection failed. Please try again.');
    }
    params.delete('fathom');
    const newUrl = [window.location.pathname, params.toString()].filter(Boolean).join('?');
    window.history.replaceState({}, '', newUrl);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      await zoom.disconnect(user.id);
      setZoomStatus({ connected: false });
      toast.success('Zoom disconnected');
    } catch {
      toast.error('Failed to disconnect Zoom');
    } finally {
      setDisconnecting(false);
    }
  }

  async function handleFathomConnect() {
    setFathomConnecting(true);
    try {
      const { url } = await fathom.connect();
      window.location.href = url;
    } catch {
      toast.error('Could not start Fathom connection');
      setFathomConnecting(false);
    }
  }

  async function handleFathomDisconnect() {
    setFathomDisconnecting(true);
    try {
      await fathom.disconnect(user.id);
      setFathomStatus({ connected: false });
      toast.success('Fathom disconnected');
    } catch {
      toast.error('Failed to disconnect Fathom');
    } finally {
      setFathomDisconnecting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Integrations</h2>
        <p className="text-sm text-muted-foreground">Connect third-party services to enhance your meeting workflow</p>
      </div>

      <Card className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-blue-500 rounded-lg flex items-center justify-center flex-shrink-0">
              <Video className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-medium text-foreground">Zoom</h3>
                {loadingStatus ? (
                  <span className="text-xs text-muted-foreground/60">Checking…</span>
                ) : zoomStatus.connected ? (
                  <Badge variant="secondary" className="bg-green-100 text-green-700 text-xs">Connected</Badge>
                ) : null}
              </div>
              {zoomStatus.connected ? (
                <div className="text-sm text-muted-foreground mt-0.5">
                  {zoomStatus.displayName && <span>{zoomStatus.displayName}</span>}
                  {zoomStatus.displayName && zoomStatus.email && <span> · </span>}
                  {zoomStatus.email && <span>{zoomStatus.email}</span>}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground mt-0.5">
                  Connect Zoom to pull meeting transcripts for AI-powered debriefs.
                </p>
              )}
            </div>
          </div>
          <div className="flex-shrink-0">
            {zoomStatus.connected ? (
              <Button
                variant="outline"
                size="sm"
                onClick={handleDisconnect}
                disabled={disconnecting}
              >
                {disconnecting ? 'Disconnecting…' : 'Disconnect'}
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled>
                Coming Soon
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-violet-500 rounded-lg flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-medium text-foreground">Fathom</h3>
                {fathomStatus.connected ? (
                  <Badge variant="secondary" className="bg-green-100 text-green-700 text-xs">Connected</Badge>
                ) : null}
              </div>
              {fathomStatus.connected ? (
                <div className="text-sm text-muted-foreground mt-0.5">
                  Connected
                  {fathomStatus.connectedAt ? ` · ${new Date(fathomStatus.connectedAt).toLocaleDateString()}` : ''}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground mt-0.5">
                  Connect Fathom to auto-import meeting summaries, transcripts, and action items.
                </p>
              )}
            </div>
          </div>
          <div className="flex-shrink-0">
            {fathomStatus.connected ? (
              <Button
                variant="outline"
                size="sm"
                onClick={handleFathomDisconnect}
                disabled={fathomDisconnecting}
              >
                {fathomDisconnecting ? 'Disconnecting…' : 'Disconnect'}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={handleFathomConnect}
                disabled={fathomConnecting}
              >
                {fathomConnecting ? 'Connecting…' : 'Connect'}
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

// ─── Main Settings ────────────────────────────────────────────────────────────

interface SettingsProps {
  getGoogleToken?: () => Promise<string | null>;
}

// ─── Customize Tab ───────────────────────────────────────────────────────────
function CustomizeTab() {
  const {
    confettiOnComplete, tasksDefaultView, setConfettiOnComplete, setTasksDefaultView,
    digestSchedule, setDigestSchedule,
  } = usePreferencesStore();
  const { user } = useUserStore();
  const { tasks } = useTaskStore();
  const { meetings } = useMeetingStore();
  const [sendingDigest, setSendingDigest] = useState(false);

  const handleSendDigest = async () => {
    if (!user.email) { toast.error('No email on your account'); return; }
    setSendingDigest(true);
    try {
      const now = new Date();
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const todayStr = now.toISOString().slice(0, 10);

      const completedTasks = tasks.filter((t) => t.status === 'completed').slice(0, 10).map((t) => t.title);
      const overdueTasks = tasks.filter((t) => {
        if (t.status === 'completed') return false;
        if (!t.dueDate || t.dueDate === 'No due date') return false;
        if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
        return t.dueDate.slice(0, 10) < todayStr;
      }).map((t) => t.title);
      const openTasks = tasks.filter((t) => t.status !== 'completed' && !overdueTasks.includes(t.title)).slice(0, 8).map((t) => t.title);
      const meetingsThisWeek = meetings.filter((m) => m.rawStart && new Date(m.rawStart) >= weekAgo && new Date(m.rawStart) <= now).map((m) => `${m.title} (${m.date})`);
      const upcomingMeetings = meetings.filter((m) => m.rawStart && new Date(m.rawStart) > now).slice(0, 5).map((m) => `${m.title} — ${m.date} ${m.time}`);

      // emailApi already imported at top of file
      await emailApi.sendDigest({ toEmail: user.email, userName: user.name, completedTasks, openTasks, overdueTasks, meetingsThisWeek, upcomingMeetings });
      toast.success(`Digest sent to ${user.email}`);
    } catch {
      toast.error('Failed to send digest — check RESEND_API_KEY is configured');
    } finally {
      setSendingDigest(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-foreground mb-1">Customization</h3>
        <p className="text-sm text-muted-foreground">Adjust how Queu looks and behaves for you.</p>
      </div>

      {/* Tasks default view */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium text-foreground text-sm">Tasks default view</p>
            <p className="text-xs text-muted-foreground mt-0.5">What view opens when you tap Tasks</p>
          </div>
          <div className="flex items-center rounded-lg border border-border overflow-hidden text-sm">
            <button
              onClick={() => setTasksDefaultView('kanban')}
              className={`px-3 py-1.5 transition-colors ${
                tasksDefaultView === 'kanban'
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              Kanban
            </button>
            <button
              onClick={() => setTasksDefaultView('list')}
              className={`px-3 py-1.5 transition-colors ${
                tasksDefaultView === 'list'
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              List
            </button>
          </div>
        </div>
      </Card>

      {/* Completion animation */}
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium text-foreground text-sm">Completion animation</p>
            <p className="text-xs text-muted-foreground mt-0.5">Pulse effect when you check off a task</p>
          </div>
          <button
            onClick={() => setConfettiOnComplete(!confettiOnComplete)}
            className={`relative w-11 h-6 rounded-full transition-colors ${
              confettiOnComplete ? 'bg-primary' : 'bg-muted'
            }`}
            role="switch"
            aria-checked={confettiOnComplete}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                confettiOnComplete ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </Card>

      {/* Digest schedule */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium text-foreground text-sm">Weekly digest email</p>
            <p className="text-xs text-muted-foreground mt-0.5">Get a summary of your week delivered to {user.email || 'your inbox'}</p>
          </div>
          <button
            onClick={() => setDigestSchedule({ ...digestSchedule, enabled: !digestSchedule.enabled })}
            className={`relative w-11 h-6 rounded-full transition-colors ${digestSchedule.enabled ? 'bg-primary' : 'bg-muted'}`}
            role="switch"
            aria-checked={digestSchedule.enabled}
          >
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${digestSchedule.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
          </button>
        </div>
        {digestSchedule.enabled && (
          <div className="space-y-3 pt-2 border-t border-border">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Day</label>
                <Select
                  value={digestSchedule.day}
                  onValueChange={(v) => setDigestSchedule({ ...digestSchedule, day: v as DigestSchedule['day'] })}
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(['monday','tuesday','wednesday','thursday','friday','saturday','sunday'] as const).map((d) => (
                      <SelectItem key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Time</label>
                <input
                  type="time"
                  value={digestSchedule.time}
                  onChange={(e) => setDigestSchedule({ ...digestSchedule, time: e.target.value })}
                  className="w-full h-8 text-xs border border-border rounded-md px-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleSendDigest()}
              disabled={sendingDigest}
              className="w-full text-xs h-8"
            >
              {sendingDigest ? 'Sending…' : 'Send a test digest now'}
            </Button>
            <p className="text-[10px] text-muted-foreground/50">Scheduled delivery requires RESEND_API_KEY. Contact support to enable automated sends.</p>
          </div>
        )}
      </Card>

      <p className="text-xs text-muted-foreground/50">More customization options (themes, workspace colors, background photos) coming soon.</p>
    </div>
  );
}

export function Settings({ getGoogleToken }: SettingsProps = {}) {
  const { currentWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();
  const activeWorkspace = currentWorkspace();
  const workspaceId = activeWorkspace?.id ?? 'default';
  const isOwner = useIsWorkspaceOwner(activeWorkspace?.id);
  const isPersonal = activeWorkspace?.type === 'personal';

  const [categories, setCategories] = useState<Category[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  const [showCreateCategoryDialog, setShowCreateCategoryDialog] = useState(false);
  const [showCreateProjectDialog, setShowCreateProjectDialog] = useState(false);
  const [confirmDeleteCategory, setConfirmDeleteCategory] = useState<Category | null>(null);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState<Project | null>(null);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDescription, setNewCategoryDescription] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState('bg-blue-500');

  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDescription, setNewProjectDescription] = useState('');
  const [newProjectCategory, setNewProjectCategory] = useState('');
  const [newProjectColor, setNewProjectColor] = useState('bg-blue-500');

  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  // ─── Load (re-runs when active workspace changes) ─────────────────────────

  async function loadCategories() {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: true });
    if (error) { console.error('[Settings] loadCategories:', error); return; }
    setCategories((data ?? []) as Category[]);
  }

  async function loadProjects() {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: true });
    if (error) { console.error('[Settings] loadProjects:', error); return; }
    setProjects((data ?? []) as Project[]);
  }

  useEffect(() => {
    void loadCategories();
    void loadProjects();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  // ─── Categories CRUD ──────────────────────────────────────────────────────

  async function createCategory() {
    if (!newCategoryName.trim()) return;
    const { error } = await supabase.from('categories').insert({
      workspace_id: workspaceId,
      name: newCategoryName.trim(),
      description: newCategoryDescription.trim() || null,
      color: newCategoryColor,
    });
    if (error) { toast.error('Failed to create category'); return; }
    setNewCategoryName(''); setNewCategoryDescription(''); setNewCategoryColor('bg-blue-500');
    setShowCreateCategoryDialog(false);
    toast.success('Category created');
    await loadCategories();
  }

  async function updateCategory() {
    if (!editingCategory || !editingCategory.name.trim()) return;
    const { error } = await supabase.from('categories').update({
      name: editingCategory.name,
      description: editingCategory.description ?? null,
      color: editingCategory.color,
    }).eq('id', editingCategory.id);
    if (error) { toast.error('Failed to update category'); return; }
    setEditingCategory(null);
    toast.success('Category updated');
    await loadCategories();
  }

  async function deleteCategory(id: string) {
    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) { toast.error('Failed to delete category'); return; }
    toast.success('Category deleted');
    await loadCategories();
  }

  // ─── Projects CRUD ────────────────────────────────────────────────────────

  async function createProject() {
    if (!newProjectName.trim()) return;
    const trimmedName = newProjectName.trim();
    const { data: createdProject, error } = await supabase
      .from('projects')
      .insert({
        workspace_id: workspaceId,
        user_id: user.id,
        name: trimmedName,
        description: newProjectDescription.trim() || null,
        category_id: newProjectCategory || null,
        color: newProjectColor,
        status: 'active',
      })
      .select('id')
      .single();
    if (error) { toast.error('Failed to create project'); return; }
    void logActivity({
      workspaceId,
      eventType: 'project_created',
      entityId: createdProject?.id,
      entityTitle: trimmedName,
      projectId: createdProject?.id ?? null,
    });
    setNewProjectName(''); setNewProjectDescription(''); setNewProjectCategory(''); setNewProjectColor('bg-blue-500');
    setShowCreateProjectDialog(false);
    toast.success('Project created');
    await loadProjects();
  }

  async function updateProject() {
    if (!editingProject || !editingProject.name.trim()) return;
    const { error } = await supabase.from('projects').update({
      name: editingProject.name,
      description: editingProject.description ?? null,
      category_id: editingProject.category_id,
      color: editingProject.color,
      status: editingProject.status,
    }).eq('id', editingProject.id);
    if (error) { toast.error('Failed to update project'); return; }
    setEditingProject(null);
    toast.success('Project updated');
    await loadProjects();
  }

  async function deleteProject(id: string) {
    const { error } = await supabase.from('projects').delete().eq('id', id);
    if (error) { toast.error('Failed to delete project'); return; }
    toast.success('Project deleted');
    await loadProjects();
  }

  const getStatusColor = (status: Project['status']) => {
    switch (status) {
      case 'active': return 'bg-green-500/15 text-green-400';
      case 'completed': return 'bg-blue-100 text-blue-800';
      case 'on-hold': return 'bg-yellow-500/15 text-yellow-400';
      default: return 'bg-muted text-foreground';
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="mb-4 md:mb-6">
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-muted-foreground">
          {activeWorkspace?.id
            ? `Managing: ${activeWorkspace.name}`
            : 'Manage your profile and workspace'}
        </p>
      </div>

      <Tabs defaultValue="profile" className="space-y-4 md:space-y-6">
        {/* Scrollable tab strip on mobile */}
        <div className="overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
        <TabsList className="grid w-max md:w-full grid-cols-7 max-w-5xl min-w-full">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="workspace">Workspace</TabsTrigger>
          <TabsTrigger value="connections">Connections</TabsTrigger>
          <TabsTrigger value="personalize">Personalize</TabsTrigger>
          <TabsTrigger value="automations">Automations</TabsTrigger>
          <TabsTrigger value="api">API</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
        </TabsList>
        </div>

        {/* ─── Profile Tab ────────────────────────────────────────────────── */}
        <TabsContent value="profile">
          <ProfileTab />
        </TabsContent>

        {/* ─── Workspace Tab ─────────────────────────────────────────────── */}
        <TabsContent value="workspace" className="space-y-6">
          <section>
            <WorkspaceSettingsTab workspaceId={workspaceId} workspaceName={activeWorkspace?.name} />
          </section>

          <SectionDivider />

          <section>
            <SectionHeader
              title="Categories"
              description={`Organize tasks in ${activeWorkspace?.name ?? 'this workspace'}`}
              tooltip={
                isPersonal
                  ? 'Tag tasks by life area. Example: Home, Health, Family, Hobbies.'
                  : 'Tag tasks by type. Example: Sales, Ops, R&D, Marketing.'
              }
            />
            {!activeWorkspace?.id && (
              <div className="flex items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-lg">
                <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                <p className="text-sm text-amber-700">Create a workspace first to add categories.</p>
              </div>
            )}
            <div className="flex items-center justify-end mb-4">
              <Dialog open={showCreateCategoryDialog} onOpenChange={setShowCreateCategoryDialog}>
                <DialogTrigger asChild>
                  <Button disabled={!activeWorkspace?.id}><Plus className="w-4 h-4 mr-2" />Add Category</Button>
                </DialogTrigger>
              </Dialog>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {categories.map((category) => (
                <Card key={category.id} className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 ${category.color} rounded-lg flex items-center justify-center`}>
                        <Tag className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <h3 className="font-medium text-foreground">{category.name}</h3>
                        {category.description && (
                          <p className="text-sm text-muted-foreground mt-0.5">{category.description}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" className="w-8 h-8 p-0" onClick={() => setEditingCategory(category)}>
                        <Edit className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="sm" className="w-8 h-8 p-0 text-red-600 hover:text-red-700" onClick={() => setConfirmDeleteCategory(category)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
              {categories.length === 0 && (
                <EmptyState
                  icon={Tag}
                  title="No categories yet"
                  description={
                    isPersonal
                      ? 'Tag tasks by area of life — Errands, Health, Finance, Home. Examples come pre-loaded for new workspaces.'
                      : 'Tag tasks by type — Sales, Operations, R&D, Admin. Examples come pre-loaded for new workspaces.'
                  }
                  primaryAction={{
                    label: 'Add your first category',
                    onClick: () => setShowCreateCategoryDialog(true),
                    icon: Plus,
                  }}
                  className="col-span-3"
                />
              )}
            </div>
          </section>

          <SectionDivider />

          <section>
            <SectionHeader
              title="Projects"
              description={`Projects in ${activeWorkspace?.name ?? 'this workspace'}`}
              tooltip={
                isPersonal
                  ? 'Group meetings + tasks under a personal goal. Example: Move Apartment, Marathon Training, Vacation Planning.'
                  : 'Group meetings + tasks under a single initiative. Example: Q3 Launch, Website Redesign.'
              }
            />
            <div className="flex items-center justify-end mb-4">
              <Dialog open={showCreateProjectDialog} onOpenChange={setShowCreateProjectDialog}>
                <DialogTrigger asChild>
                  <Button><Plus className="w-4 h-4 mr-2" />Add Project</Button>
                </DialogTrigger>
              </Dialog>
            </div>

            <div className="space-y-4">
              {projects.map((project) => {
                const category = categories.find((c) => c.id === project.category_id);
                return (
                  <Card key={project.id} className="p-6">
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-4 flex-1">
                        <div className={`w-12 h-12 ${project.color} rounded-lg flex items-center justify-center flex-shrink-0`}>
                          <FolderOpen className="w-6 h-6 text-white" />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2 flex-wrap">
                            <h3 className="font-medium text-foreground">{project.name}</h3>
                            <Badge variant="secondary" className={getStatusColor(project.status)}>
                              {project.status.replace('-', ' ')}
                            </Badge>
                            {category && (
                              <Badge variant="outline">
                                <div className={`w-2 h-2 ${category.color} rounded-full mr-1`} />
                                {category.name}
                              </Badge>
                            )}
                          </div>
                          {project.description && (
                            <p className="text-sm text-muted-foreground">{project.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" className="w-8 h-8 p-0" onClick={() => setEditingProject(project)}>
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="sm" className="w-8 h-8 p-0 text-red-600 hover:text-red-700" onClick={() => setConfirmDeleteProject(project)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                    <ProjectMembersPanel
                      projectId={project.id}
                      workspaceId={workspaceId}
                      isOwner={isOwner}
                    />
                  </Card>
                );
              })}
              {projects.length === 0 && (
                <EmptyState
                  icon={FolderOpen}
                  title="No projects yet"
                  description={
                    isPersonal
                      ? 'Group personal goals — like "Q3 Reading List" or "Home Renovation" — to keep related tasks together.'
                      : 'Group meetings and tasks under a single initiative. Examples: "Q3 Launch", "Hiring Plan", "Website Redesign".'
                  }
                  primaryAction={{
                    label: 'Add your first project',
                    onClick: () => setShowCreateProjectDialog(true),
                    icon: Plus,
                  }}
                />
              )}
            </div>
          </section>

          <SectionDivider />

          <section>
            <SectionHeader
              title="Templates"
              description="Custom meeting templates for this workspace."
              tooltip={
                isPersonal
                  ? 'Reusable meeting agendas. Example: Family Sync, Doctor Visit, Trip Planning.'
                  : 'Reusable meeting agendas. Example: 1-on-1 Check-In, Sales Discovery Call.'
              }
            />
            <TemplatesTab />
          </section>
        </TabsContent>

        {/* ─── Connections Tab ───────────────────────────────────────────── */}
        <TabsContent value="connections" className="space-y-6">
          <section>
            <SectionHeader title="Calendar" description="Google Calendar sync and selection." />
            <CalendarTab getGoogleToken={getGoogleToken} />
          </section>

          <SectionDivider />

          <section>
            <SectionHeader title="Integrations" description="Zoom and other connected services." />
            <IntegrationsTab />
          </section>
        </TabsContent>

        {/* ─── Personalize Tab ───────────────────────────────────────────── */}
        <TabsContent value="personalize" className="space-y-6">
          <section>
            <SectionHeader title="Board" description="Kanban columns moved" />
            <p className="text-sm text-muted-foreground">Kanban columns are now managed directly on the Kanban board — click the gear icon on the board header to customize columns.</p>
          </section>

          <SectionDivider />

          <section>
            <SectionHeader title="Home Layout" description="Choose what shows up on your home page and in what order." />
            <HomeLayoutEditor workspaceId={workspaceId} />
          </section>

          <SectionDivider />

          <section>
            <SectionHeader title="Customize" description="Theme, density, and visual preferences." />
            <CustomizeTab />
          </section>
        </TabsContent>

        {/* ─── Automations Tab ───────────────────────────────────────────── */}
        <TabsContent value="automations" className="space-y-6">
          <AutomationsTab workspaceId={workspaceId} />
        </TabsContent>

        {/* ─── API Tab ───────────────────────────────────────────────────── */}
        <TabsContent value="api" className="space-y-6">
          <ApiTab />
        </TabsContent>

        {/* ─── Billing Tab ──────────────────────────────────────────────── */}
        <TabsContent value="billing" className="space-y-6">
          <BillingTab />
        </TabsContent>
      </Tabs>

      {/* ─── Dialogs ──────────────────────────────────────────────────────── */}

      {/* Create Category */}
      <Dialog open={showCreateCategoryDialog} onOpenChange={setShowCreateCategoryDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Create Category</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Name</label>
              <Input placeholder="e.g., Marketing, Engineering…" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && createCategory()} />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Description (optional)</label>
              <Textarea placeholder="What this category is for…" value={newCategoryDescription} onChange={(e) => setNewCategoryDescription(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Color</label>
              <ColorPicker value={newCategoryColor} onChange={setNewCategoryColor} />
            </div>
            <div className="flex gap-2 pt-2">
              <Button onClick={createCategory} className="flex-1" disabled={!newCategoryName.trim()}>Create Category</Button>
              <Button variant="outline" onClick={() => setShowCreateCategoryDialog(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Category */}
      <Dialog open={!!editingCategory} onOpenChange={(open) => { if (!open) setEditingCategory(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Edit Category</DialogTitle></DialogHeader>
          {editingCategory && (
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Name</label>
                <Input value={editingCategory.name} onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })} />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Description</label>
                <Textarea value={editingCategory.description ?? ''} onChange={(e) => setEditingCategory({ ...editingCategory, description: e.target.value })} />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Color</label>
                <ColorPicker value={editingCategory.color} onChange={(c) => setEditingCategory({ ...editingCategory, color: c })} />
              </div>
              <div className="flex gap-2 pt-2">
                <Button onClick={updateCategory} className="flex-1">Save Changes</Button>
                <Button variant="outline" onClick={() => setEditingCategory(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Create Project */}
      <Dialog open={showCreateProjectDialog} onOpenChange={setShowCreateProjectDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Create Project</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Name</label>
              <Input placeholder="e.g., Website Redesign…" value={newProjectName} onChange={(e) => setNewProjectName(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Description (optional)</label>
              <Textarea placeholder="What this project is about…" value={newProjectDescription} onChange={(e) => setNewProjectDescription(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Category</label>
              <Select value={newProjectCategory} onValueChange={setNewProjectCategory}>
                <SelectTrigger><SelectValue placeholder="Select a category (optional)" /></SelectTrigger>
                <SelectContent>
                  {categories.length === 0 && <SelectItem value="_none" disabled>No categories yet</SelectItem>}
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      <div className="flex items-center gap-2"><div className={`w-3 h-3 ${c.color} rounded-full`} />{c.name}</div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Color</label>
              <ColorPicker value={newProjectColor} onChange={setNewProjectColor} />
            </div>
            <div className="flex gap-2 pt-2">
              <Button onClick={createProject} className="flex-1" disabled={!newProjectName.trim()}>Create Project</Button>
              <Button variant="outline" onClick={() => setShowCreateProjectDialog(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Project */}
      <Dialog open={!!editingProject} onOpenChange={(open) => { if (!open) setEditingProject(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Edit Project</DialogTitle></DialogHeader>
          {editingProject && (
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Name</label>
                <Input value={editingProject.name} onChange={(e) => setEditingProject({ ...editingProject, name: e.target.value })} />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Description</label>
                <Textarea value={editingProject.description ?? ''} onChange={(e) => setEditingProject({ ...editingProject, description: e.target.value })} />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Status</label>
                <Select value={editingProject.status} onValueChange={(v) => setEditingProject({ ...editingProject, status: v as Project['status'] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="on-hold">On Hold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Color</label>
                <ColorPicker value={editingProject.color} onChange={(c) => setEditingProject({ ...editingProject, color: c })} />
              </div>
              <div className="flex gap-2 pt-2">
                <Button onClick={updateProject} className="flex-1">Save Changes</Button>
                <Button variant="outline" onClick={() => setEditingProject(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDeleteCategory}
        title={`Delete "${confirmDeleteCategory?.name ?? ''}"?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDeleteCategory) void deleteCategory(confirmDeleteCategory.id); setConfirmDeleteCategory(null); }}
        onCancel={() => setConfirmDeleteCategory(null)}
      />
      <ConfirmDialog
        open={!!confirmDeleteProject}
        title={`Delete "${confirmDeleteProject?.name ?? ''}"?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDeleteProject) void deleteProject(confirmDeleteProject.id); setConfirmDeleteProject(null); }}
        onCancel={() => setConfirmDeleteProject(null)}
      />
    </div>
  );
}

// ─── Board Tab (Kanban column config — owner only) ────────────────────────────

interface BoardTabProps {
  workspaceId: string;
  userId: string;
}

function BoardTab({ workspaceId, userId }: BoardTabProps) {
  const { loadColumns, addColumn, updateColumn, deleteColumn, reorderColumns } =
    useKanbanColumnsStore();
  const isOwner = useIsWorkspaceOwner(workspaceId);

  const [loading, setLoading] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColColor, setNewColColor] = useState('bg-blue-400');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  useEffect(() => {
    if (workspaceId) void loadColumns(workspaceId);
  }, [workspaceId]);

  // Reactive — re-renders whenever columns change
  const columns = useKanbanColumns(workspaceId);

  const handleAdd = async () => {
    if (!newColName.trim() || !isOwner) return;
    setLoading(true);
    try {
      await addColumn(workspaceId, userId, newColName.trim(), newColColor);
      setNewColName('');
      setNewColColor('bg-blue-400');
      toast.success('Column added');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add column');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveEdit = async (col: KanbanColumn) => {
    try {
      await updateColumn(workspaceId, col.id, userId, {
        name: editName.trim() || col.name,
        color: editColor || col.color,
      });
      setEditingId(null);
      toast.success('Column updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update column');
    }
  };

  const handleDelete = async (col: KanbanColumn) => {
    try {
      await deleteColumn(workspaceId, col.id, userId);
      setDeletingId(null);
      toast.success('Column deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete column');
    }
  };

  // Drag-to-reorder
  const handleDragStart = (id: string) => setDraggingId(id);
  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    setDragOverId(id);
  };
  const handleDrop = async (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const ids = columns.map((c) => c.id);
    const fromIdx = ids.indexOf(draggingId);
    const toIdx = ids.indexOf(targetId);
    const reordered = [...ids];
    reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, draggingId);
    setDraggingId(null);
    setDragOverId(null);
    try {
      await reorderColumns(workspaceId, userId, reordered);
    } catch (err) {
      toast.error('Failed to reorder columns');
    }
  };

  const boardColorOptions = [
    'bg-gray-400', 'bg-blue-400', 'bg-indigo-400', 'bg-purple-400',
    'bg-pink-400', 'bg-red-400', 'bg-orange-400', 'bg-yellow-400',
    'bg-green-400', 'bg-teal-400',
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Kanban className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">Kanban Columns</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Customize the columns on your board. Drag to reorder.
          {!isOwner && <span className="ml-1 text-amber-500">(Owner only — view mode)</span>}
        </p>
      </div>

      {/* Column list */}
      <div className="space-y-2">
        {columns.map((col) => (
          <div
            key={col.id}
            draggable={isOwner}
            onDragStart={() => handleDragStart(col.id)}
            onDragOver={(e) => handleDragOver(e, col.id)}
            onDrop={() => void handleDrop(col.id)}
            onDragEnd={() => { setDraggingId(null); setDragOverId(null); }}
            className={`flex items-center gap-3 p-3 rounded-xl border bg-card transition-all ${
              dragOverId === col.id ? 'border-primary bg-primary/5' : 'border-border'
            } ${draggingId === col.id ? 'opacity-40' : ''}`}
          >
            {isOwner && (
              <GripVertical className="w-4 h-4 text-muted-foreground/40 cursor-grab flex-shrink-0" />
            )}
            <div className={`w-3 h-3 ${col.color} rounded-full flex-shrink-0`} />

            {editingId === col.id ? (
              <>
                <Input
                  className="h-8 text-sm flex-1"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void handleSaveEdit(col)}
                  autoFocus
                />
                <div className="flex gap-1">
                  {boardColorOptions.map((c) => (
                    <button
                      key={c}
                      className={`w-5 h-5 ${c} rounded-full border-2 transition-transform ${
                        editColor === c ? 'border-foreground scale-110' : 'border-transparent'
                      }`}
                      onClick={() => setEditColor(c)}
                    />
                  ))}
                </div>
                <Button size="sm" onClick={() => void handleSaveEdit(col)}>
                  <Check className="w-3.5 h-3.5" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
              </>
            ) : (
              <>
                <span className="flex-1 text-sm font-medium text-foreground">{col.name}</span>
                {col.is_default && (
                  <Badge variant="secondary" className="text-xs">default</Badge>
                )}
                {isOwner && (
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm" variant="ghost"
                      onClick={() => { setEditingId(col.id); setEditName(col.name); setEditColor(col.color); }}
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm" variant="ghost"
                      className="text-red-500 hover:text-red-600"
                      onClick={() => setDeletingId(col.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>

      {/* Add column — owner only */}
      {isOwner && (
        <Card className="p-4 space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Add Column</h3>
          <div className="flex gap-2">
            <Input
              placeholder="Column name…"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleAdd()}
              className="flex-1"
            />
            <Button onClick={() => void handleAdd()} disabled={!newColName.trim() || loading}>
              <Plus className="w-4 h-4 mr-1" />Add
            </Button>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-2">Color</p>
            <div className="flex flex-wrap gap-1.5">
              {boardColorOptions.map((c) => (
                <button
                  key={c}
                  className={`w-6 h-6 ${c} rounded-full border-2 transition-transform ${
                    newColColor === c ? 'border-foreground scale-110' : 'border-transparent'
                  }`}
                  onClick={() => setNewColColor(c)}
                />
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Delete confirm */}
      {deletingId && (
        <ConfirmDialog
          open={!!deletingId}
          title="Delete column?"
          description={`This will permanently delete the "${columns.find((c) => c.id === deletingId)?.name ?? ''}" column. Any tasks in this column must be moved first.`}
          confirmLabel="Delete"
          destructive
          onConfirm={() => {
            const col = columns.find((c) => c.id === deletingId);
            if (col) void handleDelete(col);
          }}
          onCancel={() => setDeletingId(null)}
        />
      )}
    </div>
  );
}

// ─── Workspace Settings Tab ───────────────────────────────────────────────────

interface WorkspaceSettingsTabProps {
  workspaceId: string;
  workspaceName?: string;
}

interface AccountDeletionPreviewMember {
  memberId: string;
  userId: string;
  name: string;
  email: string;
}

interface AccountDeletionPreviewWorkspace {
  id: string;
  name: string;
  requiresChoice: boolean;
  otherActiveMembers: AccountDeletionPreviewMember[];
}

interface AccountDeletionPreview {
  ownedWorkspaces: AccountDeletionPreviewWorkspace[];
  hasStripeSubscription: boolean;
}

interface AccountDeletionChoice {
  action: 'transfer' | 'delete';
  newOwnerMemberId: string;
}

function WorkspaceSettingsTab({ workspaceId }: WorkspaceSettingsTabProps) {
  const { updateWorkspace, deleteWorkspace, currentWorkspace, workspaces, setBrainDumpDefaultDue, applyPaletteLocal } = useWorkspaceStore();
  const { user, accountBilling } = useUserStore();
  const { getToken } = useAuth();
  const { signOut } = useClerk();
  const getFreshToken = useGetFreshClerkToken();
  const isOwner = useIsWorkspaceOwner(workspaceId);
  const isPaid = !!accountBilling?.tier && accountBilling.tier !== 'free';
  const active = currentWorkspace();

  const [name, setName] = useState(active?.name ?? '');
  const [type, setType] = useState<'work' | 'personal'>(active?.type ?? 'work');
  const [color, setColor] = useState(active?.color ?? 'bg-blue-500');
  const [eventLabel, setEventLabel] = useState(active?.eventLabel ?? '');
  const [brainDumpDefaultDue, setBrainDumpDefaultDueLocal] = useState<NonNullable<Workspace['brainDumpDefaultDue']>>(active?.brainDumpDefaultDue ?? 'this_week');
  const [description, setDescription] = useState(active?.description ?? '');
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletionPreview, setDeletionPreview] = useState<AccountDeletionPreview | null>(null);
  const [deletionPreviewLoading, setDeletionPreviewLoading] = useState(false);
  const [deletionChoices, setDeletionChoices] = useState<Record<string, AccountDeletionChoice>>({});
  const [deleteAccountConfirmText, setDeleteAccountConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [customBuilderOpen, setCustomBuilderOpen] = useState(false);
  const selectedPaletteId = active?.paletteId ?? null;
  const paletteOptions = useMemo(() => ([
    {
      id: null as string | null,
      name: 'Default',
      premium: false,
      swatch: { primary: '#7C3AED', accent1: '#4F46E5', accent2: '#9333EA' },
    },
    ...PALETTES.map((palette) => ({
      id: palette.id,
      name: palette.name,
      premium: palette.premium,
      swatch: palette.light,
    })),
  ]), []);
  const customSwatch = ((active?.customPalette as CustomPalette | null)?.light) ?? DEFAULT_CUSTOM.light;

  // Re-sync when workspace switches
  useEffect(() => {
    setName(active?.name ?? '');
    setType(active?.type ?? 'work');
    setColor(active?.color ?? 'bg-blue-500');
    setEventLabel(active?.eventLabel ?? '');
    setBrainDumpDefaultDueLocal(active?.brainDumpDefaultDue ?? 'this_week');
    setDescription(active?.description ?? '');
  }, [active?.id, active?.brainDumpDefaultDue]);

  const handleSave = async () => {
    if (!name.trim() || !active?.id || !user.id) return;
    await updateWorkspace(active.id, {
      name: name.trim(),
      type,
      color,
      description: description.trim() || undefined,
    }, user.id);
    setSaved(true);
    toast.success('Workspace updated');
    setTimeout(() => setSaved(false), 2000);
  };

  const handleBrainDumpDefaultDueChange = async (value: NonNullable<Workspace['brainDumpDefaultDue']>) => {
    if (!active?.id) return;
    setBrainDumpDefaultDueLocal(value);
    try {
      await setBrainDumpDefaultDue(active.id, value);
      toast.success('Brain Dump default due date saved');
    } catch {
      toast.error('Failed to save Brain Dump default due date');
      setBrainDumpDefaultDueLocal(active?.brainDumpDefaultDue ?? 'this_week');
    }
  };

  const handleDelete = async () => {
    if (!active?.id || !user.id || workspaces.length <= 1) return;
    await deleteWorkspace(active.id, user.id);
    toast.success('Workspace deleted');
    setConfirmDelete(false);
  };

  const handleDataExport = async () => {
    if (exporting) return;

    setExporting(true);
    try {
      const token = await getFreshToken();
      if (!token) {
        toast.error('Could not authenticate — try again');
        return;
      }

      const res = await fetch('/api/account/export', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        toast.error('Export failed — try again');
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `queu-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Your data export has downloaded');
    } catch {
      toast.error('Export failed — try again');
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    if (!deleteAccountOpen) return;
    let cancelled = false;

    const loadDeletionPreview = async () => {
      setDeletionPreviewLoading(true);
      setDeletionPreview(null);
      setDeletionChoices({});
      setDeleteAccountConfirmText('');

      try {
        const token = await getFreshToken();
        if (!token) {
          toast.error('Could not authenticate — try again');
          return;
        }

        const res = await fetch('/api/account/deletion-preview', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          toast.error('Failed to load deletion preview');
          return;
        }

        const payload = (await res.json()) as AccountDeletionPreview;
        if (cancelled) return;
        setDeletionPreview(payload);
      } catch {
        if (!cancelled) toast.error('Failed to load deletion preview');
      } finally {
        if (!cancelled) setDeletionPreviewLoading(false);
      }
    };

    void loadDeletionPreview();
    return () => {
      cancelled = true;
    };
  }, [deleteAccountOpen, getFreshToken]);

  const requiresChoiceWorkspaces = deletionPreview?.ownedWorkspaces.filter((workspace) => workspace.requiresChoice) ?? [];
  const soloOwnedWorkspaces = deletionPreview?.ownedWorkspaces.filter((workspace) => !workspace.requiresChoice) ?? [];
  const unresolvedChoiceCount = requiresChoiceWorkspaces.filter((workspace) => {
    const choice = deletionChoices[workspace.id];
    if (!choice) return true;
    if (choice.action === 'transfer' && !choice.newOwnerMemberId) return true;
    return false;
  }).length;
  const canSubmitAccountDeletion =
    !!deletionPreview &&
    !deletingAccount &&
    unresolvedChoiceCount === 0 &&
    deleteAccountConfirmText === 'DELETE';

  const workspacesToBeDeleted = [
    ...soloOwnedWorkspaces.map((workspace) => workspace.name),
    ...requiresChoiceWorkspaces
      .filter((workspace) => deletionChoices[workspace.id]?.action === 'delete')
      .map((workspace) => workspace.name),
  ];

  const updateDeletionChoice = (
    workspaceId: string,
    nextChoice: Partial<AccountDeletionChoice> & Pick<AccountDeletionChoice, 'action'>
  ) => {
    setDeletionChoices((prev) => {
      const current = prev[workspaceId] ?? { action: nextChoice.action, newOwnerMemberId: '' };
      return {
        ...prev,
        [workspaceId]: {
          action: nextChoice.action,
          newOwnerMemberId: nextChoice.newOwnerMemberId ?? current.newOwnerMemberId ?? '',
        },
      };
    });
  };

  const handleDeleteAccount = async () => {
    if (!canSubmitAccountDeletion) return;

    const dispositions = requiresChoiceWorkspaces.map((workspace) => {
      const choice = deletionChoices[workspace.id]!;
      return choice.action === 'transfer'
        ? {
            workspaceId: workspace.id,
            action: 'transfer' as const,
            newOwnerMemberId: choice.newOwnerMemberId,
          }
        : {
            workspaceId: workspace.id,
            action: 'delete' as const,
          };
    });

    setDeletingAccount(true);
    try {
      const token = await getFreshToken();
      if (!token) {
        toast.error('Could not authenticate — try again');
        return;
      }

      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirm: 'DELETE', dispositions }),
      });

      if (res.status === 400) {
        const body = await res.json().catch(() => null);
        if ((body as { error?: string } | null)?.error === 'unresolved_workspaces') {
          toast.error('Resolve ownership choices for all shared workspaces');
        } else {
          toast.error('Account deletion request is invalid');
        }
        return;
      }

      if (!res.ok) {
        toast.error('Failed to delete account');
        return;
      }

      toast.success('Your account has been deleted');
      setDeleteAccountOpen(false);
      await signOut();
    } catch {
      toast.error('Failed to delete account');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handlePaletteSelect = async (paletteId: string | null, isLocked: boolean) => {
    if (!active?.id) return;
    if (isLocked) {
      toast('Upgrade to Pro to unlock more palettes');
      return;
    }
    if (!isOwner || !user.id) return;
    if (paletteId === selectedPaletteId) return;

    const previousPaletteId = selectedPaletteId;
    applyPalette(getPalette(paletteId) ?? null);

    try {
      const clerkToken = await getToken();
      if (!clerkToken) throw new Error('missing_clerk_token');

      const response = await fetch(`/api/workspace/${active.id}/palette`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${clerkToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ paletteId }),
      });

      if (response.status === 402) {
        applyPalette(getPalette(previousPaletteId) ?? null);
        toast.error('Upgrade to Pro to use premium themes');
        return;
      }

      if (!response.ok) {
        throw new Error(`palette_update_failed_${response.status}`);
      }

      applyPaletteLocal(active.id, { paletteId });
      toast.success('Theme updated');
    } catch {
      applyPalette(getPalette(previousPaletteId) ?? null);
      toast.error('Failed to update theme');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2 items-start">
      {/* ── Name, type, terminology ── */}
      <Card className="p-6 space-y-4">
        <h3 className="font-semibold text-foreground">Workspace Settings</h3>
        <div>
          <label className="text-sm font-medium mb-2 block">Name</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Workspace name" />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Type</label>
          <Select value={type} onValueChange={(v: typeof type) => setType(v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="work"><div className="flex items-center gap-2"><Building className="w-4 h-4" />Work</div></SelectItem>
              <SelectItem value="personal"><div className="flex items-center gap-2"><Home className="w-4 h-4" />Personal</div></SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">
            Description
            <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-purple-400 bg-purple-400/10 px-1.5 py-0.5 rounded">✦ AI context</span>
          </label>
          <Textarea
            placeholder="What is this workspace for? Goals, team, context… The AI will use this to give better answers."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="resize-none"
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Brain Dump default due date</label>
          <Select value={brainDumpDefaultDue} onValueChange={(v) => void handleBrainDumpDefaultDueChange(v as NonNullable<Workspace['brainDumpDefaultDue']>)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No default (leave blank)</SelectItem>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="tomorrow">Tomorrow</SelectItem>
              <SelectItem value="this_week">End of this week</SelectItem>
              <SelectItem value="next_week">End of next week</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground mt-1">
            When the AI can't infer a due date for an item, fall back to this so it shows up on your home screen and doesn't get forgotten.
          </p>
        </div>
        <Button onClick={() => void handleSave()} disabled={!name.trim()}>
          <Save className="w-4 h-4 mr-2" />{saved ? 'Saved!' : 'Save Changes'}
        </Button>
      </Card>

      {/* ── Theme ── */}
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="font-semibold text-foreground">Theme</h3>
          <p className="text-xs text-muted-foreground/70 mt-0.5">Choose a workspace palette. Changes apply instantly in light and dark mode.</p>
          {!isOwner && <p className="text-xs text-amber-500 mt-1">(Owner only — view mode)</p>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {paletteOptions.map((preset) => {
            const isSelected = selectedPaletteId === preset.id;
            const isLocked = preset.premium && !isPaid;
            return (
              <button
                key={preset.id ?? 'default'}
                type="button"
                disabled={!isOwner}
                onClick={() => void handlePaletteSelect(preset.id, isLocked)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  isSelected ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'
                } ${!isOwner ? 'cursor-not-allowed opacity-70' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">{preset.name}</span>
                  <div className="flex items-center gap-2">
                    {isLocked && (
                      <Badge variant="secondary" className="text-[10px] uppercase tracking-wide">
                        Pro
                      </Badge>
                    )}
                    {isSelected && (
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: preset.swatch.primary }} />
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: preset.swatch.accent1 }} />
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: preset.swatch.accent2 }} />
                </div>
              </button>
            );
          })}
          {(() => {
            const isSelected = selectedPaletteId === 'custom';
            const isLocked = !isPaid;
            const handleCustomClick = () => {
              if (!isOwner) return;
              if (isLocked) {
                toast('Upgrade to Pro to unlock more palettes');
                return;
              }
              setCustomBuilderOpen(true);
            };

            return (
              <button
                key="custom"
                type="button"
                disabled={!isOwner}
                onClick={handleCustomClick}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  isSelected ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'
                } ${!isOwner ? 'cursor-not-allowed opacity-70' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">Custom...</span>
                  <div className="flex items-center gap-2">
                    {isLocked && (
                      <Badge variant="secondary" className="text-[10px] uppercase tracking-wide">
                        Pro
                      </Badge>
                    )}
                    {isSelected && (
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: customSwatch.primary }} />
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: customSwatch.accent1 }} />
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: customSwatch.accent2 }} />
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: customSwatch.neutral ?? '#FFFFFF' }} />
                </div>
              </button>
            );
          })()}
        </div>
      </Card>

      <PaletteBuilder
        open={customBuilderOpen}
        onOpenChange={setCustomBuilderOpen}
        workspaceId={workspaceId}
        accountBilling={accountBilling}
      />

      <Card className="p-6 lg:col-span-2">
        <h3 className="font-semibold text-foreground mb-1">Your data</h3>
        <p className="text-sm text-muted-foreground mb-4">
          Download everything Queu stores about your account as a JSON file.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleDataExport()}
          disabled={exporting}
        >
          {exporting ? (
            <div className="w-4 h-4 mr-2 border-2 border-current border-t-transparent rounded-full animate-spin" />
          ) : (
            <Download className="w-4 h-4 mr-2" />
          )}
          {exporting ? 'Preparing export…' : 'Download my data'}
        </Button>
      </Card>

      <Card className="p-6 border-destructive/30 lg:col-span-2">
        <h3 className="font-semibold text-foreground mb-1">Delete account</h3>
        <p className="text-sm text-muted-foreground mb-4">
          Permanently delete your account and data. This cannot be undone.
        </p>
        <Button variant="destructive" size="sm" onClick={() => setDeleteAccountOpen(true)}>
          <Trash2 className="w-4 h-4 mr-2" />
          Delete account…
        </Button>
      </Card>

      <Dialog
        open={deleteAccountOpen}
        onOpenChange={(open) => {
          setDeleteAccountOpen(open);
          if (!open) {
            setDeleteAccountConfirmText('');
            setDeletingAccount(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
          </DialogHeader>

          {deletionPreviewLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              Loading deletion preview...
            </div>
          ) : (
            <div className="space-y-5">
              {requiresChoiceWorkspaces.length > 0 ? (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Choose transfer or delete for each shared workspace you own.
                  </p>
                  {requiresChoiceWorkspaces.map((workspace) => {
                    const choice = deletionChoices[workspace.id];
                    return (
                      <Card key={workspace.id} className="p-4">
                        <p className="text-sm font-semibold text-foreground">{workspace.name}</p>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => updateDeletionChoice(workspace.id, { action: 'transfer' })}
                            className={`rounded-md border px-3 py-2 text-sm text-left transition-colors ${
                              choice?.action === 'transfer'
                                ? 'border-primary bg-primary/10'
                                : 'border-border hover:border-primary/40'
                            }`}
                          >
                            Transfer ownership
                          </button>
                          <button
                            type="button"
                            onClick={() => updateDeletionChoice(workspace.id, { action: 'delete', newOwnerMemberId: '' })}
                            className={`rounded-md border px-3 py-2 text-sm text-left transition-colors ${
                              choice?.action === 'delete'
                                ? 'border-destructive bg-destructive/10'
                                : 'border-border hover:border-destructive/40'
                            }`}
                          >
                            Delete workspace
                          </button>
                        </div>

                        {choice?.action === 'transfer' && (
                          <div className="mt-3">
                            <label className="text-xs font-medium text-muted-foreground block mb-1">
                              New owner
                            </label>
                            <select
                              value={choice.newOwnerMemberId}
                              onChange={(e) => updateDeletionChoice(workspace.id, {
                                action: 'transfer',
                                newOwnerMemberId: e.target.value,
                              })}
                              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                            >
                              <option value="">Select a member</option>
                              {workspace.otherActiveMembers.map((member) => (
                                <option key={member.memberId} value={member.memberId}>
                                  {member.name} ({member.email})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No shared owned workspaces need transfer choices.
                </p>
              )}

              <Card className="p-4 border-destructive/30 bg-destructive/5">
                <p className="text-sm font-medium text-foreground">Workspaces that will be deleted entirely</p>
                {workspacesToBeDeleted.length > 0 ? (
                  <ul className="mt-2 list-disc list-inside text-sm text-muted-foreground space-y-1">
                    {workspacesToBeDeleted.map((name, index) => (
                      <li key={`${name}-${index}`}>{name}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">None selected for deletion.</p>
                )}
              </Card>

              {deletionPreview?.hasStripeSubscription && (
                <p className="text-sm text-muted-foreground">
                  Your active Stripe subscription will be canceled.
                </p>
              )}

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Type DELETE to confirm</label>
                <Input
                  value={deleteAccountConfirmText}
                  onChange={(e) => setDeleteAccountConfirmText(e.target.value)}
                  placeholder="DELETE"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDeleteAccountOpen(false)} disabled={deletingAccount}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => void handleDeleteAccount()}
                  disabled={!canSubmitAccountDeletion}
                >
                  {deletingAccount ? 'Deleting account…' : 'Delete account'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Danger zone ── */}
      {workspaces.length > 1 && (
        <Card className="p-6 border-destructive/30 lg:col-span-2">
          <h3 className="font-semibold text-foreground mb-1">Delete Workspace</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Permanently deletes <strong>{active?.name}</strong> and all its data. This cannot be undone.
          </p>
          <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="w-4 h-4 mr-2" />Delete Workspace
          </Button>
        </Card>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete "${active?.name ?? ''}"?`}
        description="All workspace data will be permanently deleted. This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

// ─── Project Members Panel ────────────────────────────────────────────────────
// Imported from src/components/ProjectMembersPanel.tsx (shared with ProjectsView)
// Keeping interfaces here for local type compatibility
interface WsMember { id: string; name: string; email: string; avatar: string | null; }
interface ProjMember { id: string; member_id: string; name: string; avatar: string | null; }


// ─── Templates Tab ───────────────────────────────────────────────────────────

interface UserTemplate {
  id: string;
  name: string;
  icon: string;
  description: string;
  default_duration: number;
  questions: string[];
}

function TemplatesTab() {
  const { user } = useUserStore();
  const [templates, setTemplates] = useState<UserTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<UserTemplate | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form state
  const [formName, setFormName] = useState('');
  const [formIcon, setFormIcon] = useState('📋');
  const [formDescription, setFormDescription] = useState('');
  const [formDuration, setFormDuration] = useState(60);
  const [formQuestions, setFormQuestions] = useState<string[]>(['']);

  const ICON_OPTIONS = ['📋', '🤝', '⚡', '🚀', '🔁', '🗺️', '💡', '📊', '🏈', '🎯', '🏋️', '🎸', '🎓', '🏠', '🧪'];
  const DURATION_OPTIONS = [
    { label: '15 min', value: 15 }, { label: '30 min', value: 30 },
    { label: '45 min', value: 45 }, { label: '1 hr', value: 60 },
    { label: '1.5 hrs', value: 90 }, { label: '2 hrs', value: 120 },
  ];

  const load = async () => {
    if (!user.id) return;
    const { data } = await supabase
      .from('user_templates')
      .select('id, name, icon, description, default_duration, questions')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });
    setTemplates((data ?? []) as UserTemplate[]);
    setLoading(false);
  };

  useEffect(() => { void load(); }, [user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetForm = () => {
    setFormName(''); setFormIcon('📋'); setFormDescription('');
    setFormDuration(60); setFormQuestions(['']);
  };

  const openCreate = () => { resetForm(); setEditingTemplate(null); setShowDialog(true); };

  const openEdit = (t: UserTemplate) => {
    setFormName(t.name); setFormIcon(t.icon); setFormDescription(t.description);
    setFormDuration(t.default_duration); setFormQuestions(t.questions.length ? t.questions : ['']);
    setEditingTemplate(t); setShowDialog(true);
  };

  const handleSave = async () => {
    if (!formName.trim() || !user.id) return;
    const cleanQuestions = formQuestions.map((q) => q.trim()).filter(Boolean);
    if (editingTemplate) {
      const { error } = await supabase.from('user_templates').update({
        name: formName.trim(), icon: formIcon, description: formDescription.trim(),
        default_duration: formDuration, questions: cleanQuestions,
        updated_at: new Date().toISOString(),
      }).eq('id', editingTemplate.id);
      if (error) { toast.error('Failed to update template'); return; }
      toast.success('Template updated');
    } else {
      const { error } = await supabase.from('user_templates').insert({
        user_id: user.id, name: formName.trim(), icon: formIcon,
        description: formDescription.trim(), default_duration: formDuration,
        questions: cleanQuestions,
      });
      if (error) { toast.error('Failed to create template'); return; }
      toast.success('Template created');
    }
    setShowDialog(false); resetForm(); setEditingTemplate(null);
    await load();
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('user_templates').delete().eq('id', id);
    if (error) { toast.error('Failed to delete template'); return; }
    toast.success('Template deleted');
    await load();
  };

  const updateQuestion = (i: number, val: string) => {
    setFormQuestions((prev) => prev.map((q, idx) => idx === i ? val : q));
  };

  const addQuestion = () => setFormQuestions((prev) => [...prev, '']);
  const removeQuestion = (i: number) => setFormQuestions((prev) => prev.filter((_, idx) => idx !== i));

  if (loading) return <div className="flex items-center justify-center py-12"><div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4 mr-2" />Add Template
        </Button>
      </div>

      {templates.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <span className="text-4xl block mb-3">📋</span>
          <h3 className="font-semibold text-muted-foreground mb-2">No custom templates yet</h3>
          <p className="text-sm text-muted-foreground/60 mb-4">
            Create templates for things like team standups, 1:1s, or baseball practice — with preset duration and prep questions.
          </p>
          <Button variant="outline" onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />Create your first template
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.map((t) => (
            <Card key={t.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <span className="text-2xl flex-shrink-0">{t.icon}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{t.name}</p>
                    {t.description && <p className="text-xs text-muted-foreground mt-0.5 truncate">{t.description}</p>}
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground/60">
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{DURATION_OPTIONS.find((d) => d.value === t.default_duration)?.label ?? `${t.default_duration} min`}</span>
                      {t.questions.length > 0 && <span>{t.questions.length} prep question{t.questions.length !== 1 ? 's' : ''}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button variant="ghost" size="sm" className="w-8 h-8 p-0" onClick={() => openEdit(t)}>
                    <Edit className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="ghost" size="sm" className="w-8 h-8 p-0 text-red-500 hover:text-red-600" onClick={() => setConfirmDeleteId(t.id)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={showDialog} onOpenChange={(o) => { if (!o) { setShowDialog(false); resetForm(); setEditingTemplate(null); } }}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTemplate ? 'Edit Template' : 'Create Template'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            {/* Icon */}
            <div>
              <label className="text-sm font-medium mb-2 block">Icon</label>
              <div className="flex flex-wrap gap-2">
                {ICON_OPTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => setFormIcon(emoji)}
                    className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center border-2 transition-colors ${
                      formIcon === emoji ? 'border-primary bg-primary/10' : 'border-border hover:border-border/70'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Name */}
            <div>
              <label className="text-sm font-medium mb-2 block">Template Name</label>
              <Input
                placeholder="e.g., Baseball Practice, Weekly Sync"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                autoFocus
              />
            </div>

            {/* Description */}
            <div>
              <label className="text-sm font-medium mb-2 block">Description <span className="text-xs text-muted-foreground">(optional)</span></label>
              <Input
                placeholder="What's this meeting for?"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
              />
            </div>

            {/* Duration */}
            <div>
              <label className="text-sm font-medium mb-2 block">Default Duration</label>
              <Select value={String(formDuration)} onValueChange={(v) => setFormDuration(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DURATION_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={String(opt.value)}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Prep Questions */}
            <div>
              <label className="text-sm font-medium mb-2 block">Prep Questions <span className="text-xs text-muted-foreground">(optional)</span></label>
              <div className="space-y-2">
                {formQuestions.map((q, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      placeholder={`Question ${i + 1}`}
                      value={q}
                      onChange={(e) => updateQuestion(i, e.target.value)}
                    />
                    {formQuestions.length > 1 && (
                      <Button variant="ghost" size="sm" className="w-8 h-8 p-0 text-muted-foreground/60 hover:text-red-500 flex-shrink-0" onClick={() => removeQuestion(i)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={addQuestion} className="mt-1">
                  <Plus className="w-3.5 h-3.5 mr-1" />Add Question
                </Button>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button onClick={() => void handleSave()} className="flex-1" disabled={!formName.trim()}>
                {editingTemplate ? 'Save Changes' : 'Create Template'}
              </Button>
              <Button variant="outline" onClick={() => { setShowDialog(false); resetForm(); setEditingTemplate(null); }}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDeleteId}
        title="Delete template?"
        description="This template will be permanently removed."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDeleteId) void handleDelete(confirmDeleteId); setConfirmDeleteId(null); }}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  );
}

// ─── Automations Tab ─────────────────────────────────────────────────────────

interface TaskTemplateForm {
  id?: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  status_key: string;
  assignee_member_id: string;
  category_id: string;
  due_offset_days: string;
  due_time: string;
}

interface RuleForm {
  id?: string;
  name_pattern: string;
  is_active: boolean;
  templates: TaskTemplateForm[];
}

const emptyTemplate = (): TaskTemplateForm => ({
  title: '', description: '', priority: 'medium', status_key: 'not-started',
  assignee_member_id: '', category_id: '', due_offset_days: '', due_time: '',
});

const emptyRule = (): RuleForm => ({
  name_pattern: '', is_active: true, templates: [emptyTemplate()],
});

function AutomationsTab({ workspaceId }: { workspaceId: string }) {
  const { user } = useUserStore();
  const getFreshToken = useGetFreshClerkToken();
  const [rules, setRules] = useState<RuleForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingRule, setEditingRule] = useState<RuleForm | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState<number | null>(null);
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string; color: string }[]>([]);

  const load = async () => {
    if (!workspaceId) return;
    setLoading(true);
    try {
      const token = (await getFreshToken()) ?? '';
      // Pass 64: send Clerk JWT via Authorization header instead of ?clerkToken=
      // query string (tokens in URLs leak through access logs / Referer).
      const [rulesRes, membersRes, catsRes] = await Promise.all([
        fetch(`/api/task-rules?workspaceId=${workspaceId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
        supabase.from('workspace_members').select('id, name').eq('workspace_id', workspaceId).eq('status', 'active').order('name'),
        supabase.from('categories').select('id, name, color').eq('workspace_id', workspaceId).order('name'),
      ]);
      if (rulesRes.ok) {
        const { rules: raw } = await rulesRes.json() as { rules: Array<{
          id: string; name_pattern: string; is_active: boolean;
          meeting_task_templates: Array<{
            id: string; title: string; description: string | null;
            priority: string; status_key: string;
            assignee_member_id: string | null; category_id: string | null;
            due_offset_days: number | null; due_time: string | null;
          }>;
        }> };
        setRules(raw.map((r) => ({
          id: r.id, name_pattern: r.name_pattern, is_active: r.is_active,
          templates: r.meeting_task_templates.map((t) => ({
            id: t.id, title: t.title, description: t.description ?? '',
            priority: t.priority as 'low' | 'medium' | 'high', status_key: t.status_key,
            assignee_member_id: t.assignee_member_id ?? '', category_id: t.category_id ?? '',
            due_offset_days: t.due_offset_days !== null ? String(t.due_offset_days) : '',
            due_time: t.due_time ?? '',
          })),
        })));
      }
      setMembers((membersRes.data ?? []) as { id: string; name: string }[]);
      setCategories((catsRes.data ?? []) as { id: string; name: string; color: string }[]);
    } catch (e) { console.error('[AutomationsTab]', e); }
    setLoading(false);
  };

  useEffect(() => { void load(); }, [workspaceId]);

  const openNew = () => { setEditingRule(emptyRule()); setEditingIndex(null); };
  const openEdit = (rule: RuleForm, idx: number) => {
    setEditingRule({ ...rule, templates: rule.templates.map(t => ({ ...t })) });
    setEditingIndex(idx);
  };
  const closeEditor = () => { setEditingRule(null); setEditingIndex(null); };

  const saveRule = async () => {
    if (!editingRule || !editingRule.name_pattern.trim()) return;
    setSaving(true);
    try {
      const token = (await getFreshToken()) ?? '';
      const body = {
        workspaceId, clerkToken: token,
        name_pattern: editingRule.name_pattern.trim(),
        is_active: editingRule.is_active,
        templates: editingRule.templates.filter(t => t.title.trim()).map((t, i) => ({
          title: t.title.trim(),
          description: t.description.trim() || undefined,
          priority: t.priority, status_key: t.status_key,
          assignee_member_id: t.assignee_member_id || null,
          category_id: t.category_id || null,
          due_offset_days: t.due_offset_days !== '' ? Number(t.due_offset_days) : null,
          due_time: t.due_time.trim() || null,
          position: i,
        })),
      };
      const url = editingRule.id ? `/api/task-rules/${editingRule.id}` : '/api/task-rules';
      const method = editingRule.id ? 'PUT' : 'POST';
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) { const e = await res.json() as { error: string }; toast.error(e.error); return; }
      toast.success(editingRule.id ? 'Rule updated' : 'Rule created');
      closeEditor(); void load();
    } catch (e) { toast.error('Failed to save rule'); console.error(e); }
    setSaving(false);
  };

  const deleteRule = async (idx: number) => {
    const rule = rules[idx];
    if (!rule?.id) return;
    const token = (await getFreshToken()) ?? '';
    const res = await fetch(`/api/task-rules/${rule.id}`, { method: 'DELETE', headers: { 'x-clerk-token': token } });
    if (res.ok) { toast.success('Rule deleted'); void load(); }
    else toast.error('Failed to delete rule');
    setConfirmDeleteIdx(null);
  };

  const updateTemplate = (idx: number, patch: Partial<TaskTemplateForm>) => {
    if (!editingRule) return;
    setEditingRule({ ...editingRule, templates: editingRule.templates.map((t, i) => i === idx ? { ...t, ...patch } : t) });
  };

  if (loading) return <div className="flex items-center justify-center py-12"><div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Automations</h2>
          <p className="text-sm text-muted-foreground mt-0.5">When a meeting title matches a pattern, tasks are created automatically.</p>
        </div>
        <Button onClick={openNew} size="sm"><Plus className="w-4 h-4 mr-1" />New Rule</Button>
      </div>

      {rules.length === 0 && !editingRule && (
        <Card className="p-10 text-center border-dashed">
          <p className="text-sm text-muted-foreground/60 mb-3">No automation rules yet.</p>
          <Button variant="outline" onClick={openNew}><Plus className="w-4 h-4 mr-2" />Create your first rule</Button>
        </Card>
      )}

      {rules.map((rule, idx) => (
        <Card key={rule.id ?? idx} className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium">Title contains</span>
                <code className="px-2 py-0.5 bg-muted rounded text-xs font-mono">{rule.name_pattern}</code>
                <Badge variant={rule.is_active ? 'default' : 'secondary'} className="text-[10px]">{rule.is_active ? 'Active' : 'Paused'}</Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Creates {rule.templates.length} task{rule.templates.length !== 1 ? 's' : ''}: {rule.templates.slice(0, 3).map(t => t.title).join(', ')}{rule.templates.length > 3 ? ` +${rule.templates.length - 3} more` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <Button variant="ghost" size="sm" onClick={() => openEdit(rule, idx)}><Edit className="w-3.5 h-3.5" /></Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDeleteIdx(idx)} className="text-destructive hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button>
            </div>
          </div>
        </Card>
      ))}

      <Dialog open={!!editingRule} onOpenChange={(o) => { if (!o) closeEditor(); }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingRule?.id ? 'Edit Rule' : 'New Automation Rule'}</DialogTitle></DialogHeader>
          {editingRule && (
            <div className="space-y-5">
              <div>
                <label className="text-sm font-medium mb-1.5 block">When meeting title contains</label>
                <Input placeholder="e.g. Weekly Sync, REPP, 1:1" value={editingRule.name_pattern}
                  onChange={(e) => setEditingRule({ ...editingRule, name_pattern: e.target.value })} />
                <p className="text-xs text-muted-foreground/60 mt-1">Case-insensitive substring match.</p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setEditingRule({ ...editingRule, is_active: !editingRule.is_active })}
                  className={`relative w-9 h-5 rounded-full transition-colors ${editingRule.is_active ? 'bg-primary' : 'bg-muted'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${editingRule.is_active ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
                <span className="text-sm">{editingRule.is_active ? 'Active' : 'Paused'}</span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-semibold">Tasks to create</label>
                  <Button variant="outline" size="sm" onClick={() => setEditingRule({ ...editingRule, templates: [...editingRule.templates, emptyTemplate()] })}>
                    <Plus className="w-3.5 h-3.5 mr-1" />Add task
                  </Button>
                </div>
                <div className="space-y-3">
                  {editingRule.templates.map((tmpl, ti) => (
                    <Card key={ti} className="p-4 bg-muted/20 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-muted-foreground">Task {ti + 1}</span>
                        {editingRule.templates.length > 1 && (
                          <button onClick={() => setEditingRule({ ...editingRule, templates: editingRule.templates.filter((_, i) => i !== ti) })} className="text-muted-foreground/40 hover:text-destructive">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Title *</label>
                        <Input placeholder="Task title" value={tmpl.title} onChange={(e) => updateTemplate(ti, { title: e.target.value })} className="h-8 text-sm" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs font-medium mb-1 block">Priority</label>
                          <Select value={tmpl.priority} onValueChange={(v: 'low'|'medium'|'high') => updateTemplate(ti, { priority: v })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="low">Low</SelectItem>
                              <SelectItem value="medium">Medium</SelectItem>
                              <SelectItem value="high">High</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <label className="text-xs font-medium mb-1 block">Initial status</label>
                          <Select value={tmpl.status_key} onValueChange={(v) => updateTemplate(ti, { status_key: v })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="backlog">Backlog</SelectItem>
                              <SelectItem value="not-started">To Do</SelectItem>
                              <SelectItem value="in-progress">In Progress</SelectItem>
                              <SelectItem value="completed">Done</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs font-medium mb-1 block">Assign to</label>
                          <Select value={tmpl.assignee_member_id || '_none'} onValueChange={(v) => updateTemplate(ti, { assignee_member_id: v === '_none' ? '' : v })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="_none">Unassigned</SelectItem>
                              {members.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <label className="text-xs font-medium mb-1 block">Category</label>
                          <Select value={tmpl.category_id || '_none'} onValueChange={(v) => updateTemplate(ti, { category_id: v === '_none' ? '' : v })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="None" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="_none">No category</SelectItem>
                              {categories.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  <div className="flex items-center gap-1.5"><div className={`w-2.5 h-2.5 ${c.color} rounded-full`} />{c.name}</div>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs font-medium mb-1 block">Days before (−) / after (+) meeting</label>
                          <Input type="number" placeholder="e.g. -1" value={tmpl.due_offset_days}
                            onChange={(e) => updateTemplate(ti, { due_offset_days: e.target.value })} className="h-8 text-xs" />
                          <p className="text-[10px] text-muted-foreground/50 mt-0.5">Leave blank for no due date</p>
                        </div>
                        <div>
                          <label className="text-xs font-medium mb-1 block">At time (optional)</label>
                          <Input type="time" value={tmpl.due_time} onChange={(e) => updateTemplate(ti, { due_time: e.target.value })} className="h-8 text-xs" />
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <Button onClick={() => void saveRule()} disabled={!editingRule.name_pattern.trim() || saving} className="flex-1">
                  {saving ? 'Saving…' : editingRule.id ? 'Save Changes' : 'Create Rule'}
                </Button>
                <Button variant="outline" onClick={closeEditor}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteIdx !== null}
        title="Delete rule?"
        description="All task templates in this rule will be deleted."
        confirmLabel="Delete" destructive
        onConfirm={() => { if (confirmDeleteIdx !== null) void deleteRule(confirmDeleteIdx); }}
        onCancel={() => setConfirmDeleteIdx(null)}
      />
    </div>
  );
}


// ─── Shared color picker ──────────────────────────────────────────────────────

function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {colorOptions.map((color) => (
        <button
          key={color.value}
          title={color.label}
          aria-label={color.label}
          type="button"
          className={`w-8 h-8 ${color.value} rounded-full border-2 transition-transform ${
            value === color.value ? 'border-foreground scale-110' : 'border-transparent'
          }`}
          onClick={() => onChange(color.value)}
        />
      ))}
    </div>
  );
}
