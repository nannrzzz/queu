/**
 * ProjectMembersPanel
 *
 * Shared component — used in both ProjectsView (inline on each project card)
 * and Settings (existing usage). Lets owners add/remove workspace members
 * from a project to control visibility.
 *
 * Owners/Admins always see all projects — this panel grants access to Members.
 */

import { useState, useEffect } from 'react';
import { UserPlus, X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/api';
import { useUserStore } from '@/store/useUserStore';
import { toast } from 'sonner';

interface WsMember { id: string; name: string; email: string; avatar: string | null; }
interface ProjMember { id: string; member_id: string; name: string; avatar: string | null; }
interface WsGroup { id: string; name: string; color: string; }
interface ProjGroup { id: string; group_id: string; name: string; color: string; }
interface ProjectMemberRow {
  id: string;
  member_id: string;
  workspace_members?: { name: string; avatar: string | null } | null;
}
interface ProjectGroupRow {
  id: string;
  group_id: string;
  workspace_groups?: { name: string; color: string } | null;
}

interface ProjectMembersPanelProps {
  projectId: string;
  workspaceId: string;
  isOwner: boolean;
  /** If true, renders expanded by default (e.g. in ProjectsView inline) */
  defaultOpen?: boolean;
  /** Optional className for the outer wrapper */
  className?: string;
}

export function ProjectMembersPanel({
  projectId,
  workspaceId,
  isOwner,
  defaultOpen = false,
  className = '',
}: ProjectMembersPanelProps) {
  const { user } = useUserStore();
  const [open, setOpen] = useState(defaultOpen);
  const [wsMembers, setWsMembers] = useState<WsMember[]>([]);
  const [projMembers, setProjMembers] = useState<ProjMember[]>([]);
  const [wsGroups, setWsGroups] = useState<WsGroup[]>([]);
  const [projGroups, setProjGroups] = useState<ProjGroup[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    const [wmRes, pmRes, wgRes, pgRes] = await Promise.all([
      supabase.from('workspace_members').select('id, name, email, avatar').eq('workspace_id', workspaceId).eq('status', 'active').order('name'),
      supabase.from('project_members').select('id, member_id, workspace_members(name, avatar)').eq('project_id', projectId),
      supabase.from('workspace_groups').select('id, name, color').eq('workspace_id', workspaceId).order('name'),
      supabase.from('project_groups').select('id, group_id, workspace_groups(name, color)').eq('project_id', projectId),
    ]);
    setWsMembers((wmRes.data ?? []).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      email: r.email as string,
      avatar: r.avatar as string | null,
    })));
    setProjMembers(
      ((pmRes.data ?? []) as unknown as ProjectMemberRow[]).map((r) => {
        const workspaceMember = Array.isArray((r as { workspace_members?: unknown }).workspace_members)
          ? ((r as { workspace_members?: Array<{ name: string; avatar: string | null }> }).workspace_members?.[0] ?? null)
          : ((r as { workspace_members?: { name: string; avatar: string | null } | null }).workspace_members ?? null);
        return {
          id: r.id as string,
          member_id: r.member_id as string,
          name: workspaceMember?.name ?? 'Unknown',
          avatar: workspaceMember?.avatar ?? null,
        };
      })
    );
    setWsGroups((wgRes.data ?? []).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      color: r.color as string,
    })));
    setProjGroups(
      ((pgRes.data ?? []) as unknown as ProjectGroupRow[]).map((r) => {
        const workspaceGroup = Array.isArray((r as { workspace_groups?: unknown }).workspace_groups)
          ? ((r as { workspace_groups?: Array<{ name: string; color: string }> }).workspace_groups?.[0] ?? null)
          : ((r as { workspace_groups?: { name: string; color: string } | null }).workspace_groups ?? null);
        return {
          id: r.id as string,
          group_id: r.group_id as string,
          name: workspaceGroup?.name ?? 'Unknown',
          color: workspaceGroup?.color ?? 'bg-blue-500',
        };
      })
    );
    setLoading(false);
  };

  useEffect(() => {
    if (open) void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectId]);

  const addGroup = async (groupId: string, groupName: string) => {
    const { error } = await supabase.from('project_groups').insert({ project_id: projectId, group_id: groupId });
    if (error) { toast.error('Failed to add group'); return; }
    toast.success(`${groupName} group added to project`);
    await load();
  };

  const removeGroup = async (projGroupId: string, groupName: string) => {
    const { error } = await supabase.from('project_groups').delete().eq('id', projGroupId);
    if (error) { toast.error('Failed to remove group'); return; }
    toast.success(`${groupName} removed from project`);
    await load();
  };

  const addMember = async (memberId: string, memberName: string) => {
    const { error } = await supabase
      .from('project_members')
      .insert({ project_id: projectId, member_id: memberId });
    if (error) { toast.error('Failed to add member'); return; }

    // Notify the added member
    const wsMember = wsMembers.find((m) => m.id === memberId);
    if (wsMember) {
      void supabase.from('notifications').insert({
        user_id: wsMember.email,
        actor_name: user.name,
        actor_avatar: user.avatar ?? null,
        type: 'project_added',
        meeting_id: projectId,
        meeting_title: memberName,
        content: `${user.name} added you to a project.`,
      });
    }
    toast.success(`${memberName} added to project`);
    void logActivity({ workspaceId, eventType: 'project_member_added', entityTitle: memberName, projectId });
    await load();
  };

  const removeMember = async (projMemberId: string, memberName: string) => {
    const { error } = await supabase
      .from('project_members')
      .delete()
      .eq('id', projMemberId);
    if (error) { toast.error('Failed to remove member'); return; }
    toast.success(`${memberName} removed from project`);
    void logActivity({ workspaceId, eventType: 'project_member_removed', entityTitle: memberName, projectId });
    await load();
  };

  const assignedIds = new Set(projMembers.map((m) => m.member_id));
  const available = wsMembers.filter((m) => !assignedIds.has(m.id));

  return (
    <div className={`border-t border-border/50 pt-3 mt-3 ${className}`}>
      {/* Toggle header */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full text-left"
      >
        <UserPlus className="w-3.5 h-3.5 flex-shrink-0" />
        <span className="font-medium">Team access</span>

        {/* Member avatar stack — visible even when collapsed */}
        {projMembers.length > 0 && (
          <div className="flex items-center -space-x-1.5 ml-1">
            {projMembers.slice(0, 4).map((m) => (
              <Avatar key={m.id} className="w-5 h-5 border border-card ring-1 ring-background">
                <AvatarImage src={m.avatar ?? undefined} alt={m.name} />
                <AvatarFallback className="text-[8px]">{m.name?.[0] ?? '?'}</AvatarFallback>
              </Avatar>
            ))}
            {projMembers.length > 4 && (
              <div className="w-5 h-5 rounded-full bg-muted border border-card flex items-center justify-center text-[8px] text-muted-foreground font-medium">
                +{projMembers.length - 4}
              </div>
            )}
          </div>
        )}

        {projMembers.length === 0 && isOwner && (
          <span className="text-xs text-muted-foreground/50 ml-1">No members yet</span>
        )}

        <span className="ml-auto text-muted-foreground/40 text-xs">
          {open ? '▲' : '▼'}
        </span>
      </button>

      {/* Expanded panel */}
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground/60">
            Admins and owners see all projects. Members below can also see this project.
          </p>

          {loading ? (
            <div className="flex items-center gap-2 py-1">
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-muted-foreground">Loading…</span>
            </div>
          ) : (
            <>
              {/* Current member chips */}
              {projMembers.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {projMembers.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center gap-1.5 bg-muted/60 border border-border rounded-full pl-1 pr-2 py-1"
                    >
                      <Avatar className="w-5 h-5 flex-shrink-0">
                        <AvatarImage src={m.avatar ?? undefined} alt={m.name} />
                        <AvatarFallback className="text-[9px]">{m.name?.[0] ?? '?'}</AvatarFallback>
                      </Avatar>
                      <span className="text-xs font-medium text-foreground">{m.name}</span>
                      {isOwner && (
                        <button
                          onClick={() => void removeMember(m.id, m.name)}
                          className="text-muted-foreground/50 hover:text-red-500 transition-colors ml-0.5"
                          title={`Remove ${m.name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Add member dropdown — owners only */}
              {isOwner && available.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    className="flex-1 text-xs border border-border rounded-lg px-2 py-1.5 bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    defaultValue=""
                    onChange={(e) => {
                      const id = e.target.value;
                      if (!id) return;
                      const member = wsMembers.find((m) => m.id === id);
                      if (member) void addMember(id, member.name);
                      e.target.value = '';
                    }}
                  >
                    <option value="" disabled>Add a member…</option>
                    {available.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {projMembers.length === 0 && available.length === 0 && (
                <p className="text-xs text-muted-foreground/50 italic">
                  No active workspace members to add.
                </p>
              )}
              {projMembers.length === 0 && available.length > 0 && isOwner && (
                <p className="text-xs text-muted-foreground/50 italic">
                  Only admins and owners can see this project right now.
                </p>
              )}

              {/* Read-only for non-owners */}
              {!isOwner && projMembers.length === 0 && (
                <p className="text-xs text-muted-foreground/50 italic">
                  No members added yet.
                </p>
              )}

              {/* ── Groups section ───────────────────────────────────── */}
              {wsGroups.length > 0 && (
                <div className="pt-3 mt-3 border-t border-border/40">
                  <p className="text-xs font-medium text-muted-foreground mb-2">Groups with access</p>

                  {/* Current groups */}
                  {projGroups.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      {projGroups.map((g) => (
                        <div key={g.id} className="flex items-center gap-1.5 bg-muted/60 border border-border rounded-full pl-2 pr-2 py-1">
                          <div className={`w-2.5 h-2.5 rounded-full ${g.color} flex-shrink-0`} />
                          <span className="text-xs font-medium text-foreground">{g.name}</span>
                          {isOwner && (
                            <button
                              onClick={() => void removeGroup(g.id, g.name)}
                              className="text-muted-foreground/50 hover:text-red-500 transition-colors ml-0.5"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {projGroups.length === 0 && (
                    <p className="text-xs text-muted-foreground/50 italic mb-2">No groups added yet.</p>
                  )}

                  {/* Add group dropdown — owners only */}
                  {isOwner && (() => {
                    const assignedGroupIds = new Set(projGroups.map((g) => g.group_id));
                    const availableGroups = wsGroups.filter((g) => !assignedGroupIds.has(g.id));
                    return availableGroups.length > 0 ? (
                      <select
                        className="w-full text-xs border border-border rounded-lg px-2 py-1.5 bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                        defaultValue=""
                        onChange={(e) => {
                          const id = e.target.value;
                          if (!id) return;
                          const group = wsGroups.find((g) => g.id === id);
                          if (group) void addGroup(id, group.name);
                          e.target.value = '';
                        }}
                      >
                        <option value="" disabled>Add a group…</option>
                        {availableGroups.map((g) => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                      </select>
                    ) : null;
                  })()}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
