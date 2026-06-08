import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Building, Home, Plus, ChevronsRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { canCreateAnotherWorkspace } from '@/lib/plan';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import type { Workspace } from '@/store/types';
import { UpgradePrompt } from '@/components/billing/UpgradePrompt';
import { colorOptions, colorProps } from './WorkspaceSwitcher';
import { Button } from './ui/button';
import { ColorWheelPicker } from './ui/color-wheel-picker';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';

interface WorkspaceMemberRow {
  id: string;
  workspace_id: string;
  status: string | null;
  role: string | null;
  tab_order: number | null;
}

interface WorkspaceMetaRow {
  id: string;
  owner_id: string;
  created_at: string;
}

const workspaceIcons = {
  work: Building,
  personal: Home,
} as const;

function SortableWorkspaceTab({
  workspace,
  active,
  onSelect,
}: {
  workspace: Workspace;
  active: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: workspace.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const color = colorProps(workspace.color);

  return (
    <button
      ref={setNodeRef}
      style={style}
      type="button"
      onClick={onSelect}
      {...attributes}
      {...listeners}
      className={`group relative flex h-10 min-w-[120px] items-center gap-2 rounded-t-lg border border-b-0 px-3 text-sm transition-colors ${
        active ? 'max-w-[360px]' : 'max-w-[220px]'
      } ${
        active
          ? 'border-border bg-background text-foreground'
          : 'border-transparent bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground'
      } ${isDragging ? 'opacity-70' : ''}`}
    >
      <span
        className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${color.className}`}
        style={color.style}
      />
      <span className={`font-medium ${active ? '' : 'truncate'}`}>{workspace.name}</span>
      {active && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary"
        />
      )}
    </button>
  );
}

function CreateWorkspaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { addWorkspaceWithGate, setCurrentWorkspace, workspaces, currentWorkspaceId } = useWorkspaceStore();
  const { user, accountBilling } = useUserStore();

  const [name, setName] = useState('');
  const [type, setType] = useState<Workspace['type']>('work');
  const [color, setColor] = useState(colorOptions[1]?.value ?? 'bg-blue-500');
  const [serverQuota, setServerQuota] = useState<{ owned?: number; quota?: number } | null>(null);

  const ownedCount = useMemo(
    () => workspaces.filter((workspace) => workspace.ownerId === user.id).length,
    [workspaces, user.id]
  );
  const canCreate = canCreateAnotherWorkspace(ownedCount, accountBilling);
  const quotaNote = accountBilling?.tier === 'pro'
    ? 'Need more? Pro = 5 workspaces. Upgrade to Professional for 10.'
    : 'Free includes 1 workspace. Pro includes 5 workspaces, AI on 1.';
  const showUpgradePrompt = !canCreate || serverQuota !== null;
  const quotaStatus = serverQuota?.quota && Number.isFinite(serverQuota.quota)
    ? `Current: ${serverQuota.owned ?? ownedCount}/${serverQuota.quota}`
    : `Current: ${ownedCount}/${accountBilling?.workspaceQuota ?? 1}`;
  const checkoutWorkspaceId = currentWorkspaceId || workspaces.find((workspace) => workspace.ownerId === user.id)?.id;

  const reset = () => {
    setName('');
    setType('work');
    setColor(colorOptions[1]?.value ?? 'bg-blue-500');
    setServerQuota(null);
  };

  const handleCreate = async () => {
    if (!name.trim() || !user.id || showUpgradePrompt) return;
    try {
      const ws = await addWorkspaceWithGate(
        {
          name: name.trim(),
          type,
          color,
          memberCount: 1,
        },
        user.id
      );
      setCurrentWorkspace(ws.id);
      reset();
      onOpenChange(false);
    } catch (err) {
      const quotaError = err as Error & { code?: string; owned?: number; quota?: number };
      if (quotaError.code === 'feature_locked_workspace_quota') {
        setServerQuota({ owned: quotaError.owned, quota: quotaError.quota });
        return;
      }
      console.error('[WorkspaceTabs] create workspace failed:', err);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create New Workspace</DialogTitle>
        </DialogHeader>

        {showUpgradePrompt ? (
          <div className="space-y-3">
            <UpgradePrompt
              workspaceId={checkoutWorkspaceId}
              title="Workspace Limit Reached"
              note={`${quotaStatus}. ${quotaNote}`}
            />
            <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>
              Close
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="mb-2 block text-sm font-medium">Name</label>
              <Input
                placeholder="e.g., Work, Personal"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreate();
                }}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">Type</label>
              <Select value={type} onValueChange={(value: Workspace['type']) => setType(value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="work">Work</SelectItem>
                  <SelectItem value="personal">Personal</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">Color</label>
              <ColorWheelPicker value={color} onChange={setColor} />
            </div>

            <div className="flex gap-2 pt-2">
              <Button className="flex-1" onClick={() => void handleCreate()} disabled={!name.trim()}>
                Create Workspace
              </Button>
              <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function estimateTabWidth(name: string): number {
  return Math.max(120, Math.min(220, 56 + name.length * 8));
}

export function WorkspaceTabs() {
  const { user } = useUserStore();
  const { workspaces, currentWorkspaceId, setCurrentWorkspace } = useWorkspaceStore();

  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const memberMapRef = useRef<Map<string, WorkspaceMemberRow>>(new Map());
  const workspaceMetaRef = useRef<Map<string, WorkspaceMetaRow>>(new Map());

  const workspaceById = useMemo(() => {
    const map = new Map<string, Workspace>();
    for (const workspace of workspaces) map.set(workspace.id, workspace);
    return map;
  }, [workspaces]);

  const orderedWorkspaces = useMemo(
    () => orderedIds.map((id) => workspaceById.get(id)).filter((w): w is Workspace => Boolean(w)),
    [orderedIds, workspaceById]
  );

  useEffect(() => {
    setOrderedIds((prev) => {
      const prevExisting = prev.filter((id) => workspaceById.has(id));
      const missing = workspaces.map((w) => w.id).filter((id) => !prevExisting.includes(id));
      return [...prevExisting, ...missing];
    });
  }, [workspaceById, workspaces]);

  useEffect(() => {
    if (!user.id || workspaces.length === 0) return;

    const workspaceIds = workspaces.map((workspace) => workspace.id);
    let cancelled = false;

    const loadOrder = async () => {
      const [{ data: memberRows, error: memberError }, { data: workspaceRows, error: workspaceError }] = await Promise.all([
        supabase
          .from('workspace_members')
          .select('id, workspace_id, status, role, tab_order')
          .eq('user_id', user.id)
          .in('workspace_id', workspaceIds),
        supabase
          .from('workspaces')
          .select('id, owner_id, created_at')
          .in('id', workspaceIds),
      ]);

      if (cancelled) return;

      if (memberError) {
        console.error('[WorkspaceTabs] membership load error:', memberError.message);
      }
      if (workspaceError) {
        console.error('[WorkspaceTabs] workspace meta load error:', workspaceError.message);
      }

      const memberMap = new Map<string, WorkspaceMemberRow>();
      for (const row of ((memberRows ?? []) as WorkspaceMemberRow[])) {
        const current = memberMap.get(row.workspace_id);
        if (!current || (current.status !== 'active' && row.status === 'active')) {
          memberMap.set(row.workspace_id, row);
        }
      }
      memberMapRef.current = memberMap;

      const workspaceMeta = new Map<string, WorkspaceMetaRow>();
      for (const row of ((workspaceRows ?? []) as WorkspaceMetaRow[])) {
        workspaceMeta.set(row.id, row);
      }
      workspaceMetaRef.current = workspaceMeta;

      const sorted = [...workspaces].sort((a, b) => {
        const aRow = memberMap.get(a.id);
        const bRow = memberMap.get(b.id);
        const aOrder = aRow?.status === 'active' && typeof aRow.tab_order === 'number' ? aRow.tab_order : null;
        const bOrder = bRow?.status === 'active' && typeof bRow.tab_order === 'number' ? bRow.tab_order : null;

        if (aOrder !== null && bOrder !== null) return aOrder - bOrder;
        if (aOrder !== null) return -1;
        if (bOrder !== null) return 1;

        const aCreated = workspaceMeta.get(a.id)?.created_at ?? '';
        const bCreated = workspaceMeta.get(b.id)?.created_at ?? '';
        if (aCreated !== bCreated) return aCreated.localeCompare(bCreated);

        return a.name.localeCompare(b.name);
      });

      setOrderedIds(sorted.map((workspace) => workspace.id));
    };

    void loadOrder();

    return () => {
      cancelled = true;
    };
  }, [user.id, workspaces]);

  const persistTabOrder = useCallback(
    async (nextIds: string[]) => {
      if (!user.id) return;

      await Promise.all(
        nextIds.map(async (workspaceId, tabOrder) => {
          const memberRow = memberMapRef.current.get(workspaceId);

          if (memberRow) {
            if (memberRow.tab_order === tabOrder) return;
            const { error } = await supabase
              .from('workspace_members')
              .update({ tab_order: tabOrder })
              .eq('id', memberRow.id);

            if (error) {
              console.error('[WorkspaceTabs] tab_order update failed:', error.message);
              return;
            }

            memberMapRef.current.set(workspaceId, { ...memberRow, tab_order: tabOrder });
            return;
          }

          const meta = workspaceMetaRef.current.get(workspaceId);
          if (!meta || meta.owner_id !== user.id) return;

          const { data: inserted, error } = await supabase
            .from('workspace_members')
            .insert({
              workspace_id: workspaceId,
              user_id: user.id,
              name: user.name || 'Owner',
              email: user.email || `${user.id}@local.invalid`,
              avatar: user.avatar || null,
              role: 'owner',
              status: 'active',
              tab_order: tabOrder,
            })
            .select('id, workspace_id, status, role, tab_order')
            .maybeSingle();

          if (error) {
            console.error('[WorkspaceTabs] owner row insert failed:', error.message);
            return;
          }

          if (inserted) {
            memberMapRef.current.set(workspaceId, inserted as WorkspaceMemberRow);
          }
        })
      );
    },
    [user.avatar, user.email, user.id, user.name]
  );

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setOrderedIds((current) => {
      const oldIndex = current.indexOf(active.id as string);
      const newIndex = current.indexOf(over.id as string);
      if (oldIndex < 0 || newIndex < 0) return current;

      const next = arrayMove(current, oldIndex, newIndex);
      void persistTabOrder(next);
      return next;
    });
  };

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setContainerWidth(entry.contentRect.width);
    });

    resizeObserver.observe(node);
    setContainerWidth(node.clientWidth);

    return () => resizeObserver.disconnect();
  }, []);

  const visibleCount = useMemo(() => {
    if (orderedWorkspaces.length === 0) return 0;
    if (!containerWidth || containerWidth <= 0) return orderedWorkspaces.length;

    const plusWidth = 48;
    const overflowWidth = 48;
    let used = plusWidth;
    let count = 0;

    for (let i = 0; i < orderedWorkspaces.length; i += 1) {
      const remainingAfter = orderedWorkspaces.length - (i + 1);
      const reserve = remainingAfter > 0 ? overflowWidth : 0;
      const tabWidth = estimateTabWidth(orderedWorkspaces[i]?.name ?? '');
      if (used + tabWidth + reserve > containerWidth) break;
      used += tabWidth;
      count += 1;
    }

    if (count === 0) return 1;
    return Math.min(count, orderedWorkspaces.length);
  }, [containerWidth, orderedWorkspaces]);

  const visibleTabs = orderedWorkspaces.slice(0, visibleCount);
  const overflowTabs = orderedWorkspaces.slice(visibleCount);

  return (
    <>
      <div
        ref={containerRef}
        className="hidden items-center gap-2 border-b border-border bg-background px-4 py-1 md:flex"
      >
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={visibleTabs.map((workspace) => workspace.id)} strategy={horizontalListSortingStrategy}>
            <div className="flex min-w-0 flex-1 items-end gap-1 overflow-hidden">
              {visibleTabs.map((workspace) => (
                <SortableWorkspaceTab
                  key={workspace.id}
                  workspace={workspace}
                  active={workspace.id === currentWorkspaceId}
                  onSelect={() => setCurrentWorkspace(workspace.id)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        {overflowTabs.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" className="h-9 w-10 rounded-full px-0" title="More workspaces">
                <ChevronsRight className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {overflowTabs.map((workspace) => {
                const Icon = workspaceIcons[workspace.type] ?? Building;
                const color = colorProps(workspace.color);
                return (
                  <DropdownMenuItem key={workspace.id} onClick={() => setCurrentWorkspace(workspace.id)}>
                    <div className="flex w-full items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${color.className}`} style={color.style} />
                      <span className="flex-1 truncate">{workspace.name}</span>
                      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Button
          type="button"
          variant="outline"
          className="h-9 rounded-full px-3"
          onClick={() => setShowCreate(true)}
          title="Create workspace"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      <CreateWorkspaceDialog open={showCreate} onOpenChange={setShowCreate} />
    </>
  );
}
