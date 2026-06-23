import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface WorkspaceMember { id: string; user_id?: string; name: string; avatar: string | null; }
export interface Category { id: string; name: string; color: string; }
export interface Project { id: string; name: string; color: string; }
export interface WorkspaceGroup { id: string; name: string; color: string; }
export interface WorkspaceMemberGroup { member_id: string; group_id: string; }
export interface ProjectMemberLink { member_id: string; project_id: string; }

export interface WorkspaceReferenceData {
  members: WorkspaceMember[];
  categories: Category[];
  projects: Project[];
  groups: WorkspaceGroup[];
  memberGroups: WorkspaceMemberGroup[];
  projectMembers: ProjectMemberLink[];
  loaded: boolean;
}

/**
 * Loads the standard workspace reference data (members, categories, projects, groups, member-group mappings)
 * for the given workspace ID. Caches per workspace in-memory for the session — same wsId across components
 * will share the cached result rather than re-fetching.
 *
 * Re-fetches when wsId changes. Call refetch() to force a fresh load (e.g. after a CRUD action on one
 * of these tables).
 */

// Module-level cache, keyed by wsId. Cleared on full page reload.
const cache: Record<string, WorkspaceReferenceData> = {};
const inflight: Record<string, Promise<WorkspaceReferenceData>> = {};

async function fetchAll(wsId: string): Promise<WorkspaceReferenceData> {
  const [membersRes, categoriesRes, projectsRes, groupsRes, mgRes, pmRes] = await Promise.all([
    supabase.from('workspace_members').select('id, user_id, name, avatar').eq('workspace_id', wsId).eq('status', 'active').order('name'),
    supabase.from('categories').select('id, name, color').eq('workspace_id', wsId).order('name'),
    supabase.from('projects').select('id, name, color').eq('workspace_id', wsId).order('name'),
    supabase.from('workspace_groups').select('id, name, color').eq('workspace_id', wsId).order('name'),
    supabase.from('workspace_member_groups').select('member_id, group_id, workspace_groups!inner(workspace_id)').eq('workspace_groups.workspace_id', wsId),
    supabase.from('project_members').select('member_id, project_id, projects!inner(workspace_id)').eq('projects.workspace_id', wsId),
  ]);
  return {
    members: (membersRes.data ?? []) as WorkspaceMember[],
    categories: (categoriesRes.data ?? []) as Category[],
    projects: (projectsRes.data ?? []) as Project[],
    groups: (groupsRes.data ?? []) as WorkspaceGroup[],
    memberGroups: ((mgRes.data ?? []) as Array<{ member_id: string; group_id: string }>).map((r) => ({ member_id: r.member_id, group_id: r.group_id })),
    projectMembers: ((pmRes.data ?? []) as Array<{ member_id: string; project_id: string }>).map((r) => ({ member_id: r.member_id, project_id: r.project_id })),
    loaded: true,
  };
}

export function useWorkspaceReferenceData(wsId: string | null | undefined) {
  const [data, setData] = useState<WorkspaceReferenceData>(() => ({
    members: [], categories: [], projects: [], groups: [], memberGroups: [], projectMembers: [], loaded: false,
  }));

  useEffect(() => {
    if (!wsId || wsId === 'default') {
      setData({ members: [], categories: [], projects: [], groups: [], memberGroups: [], projectMembers: [], loaded: false });
      return;
    }
    if (cache[wsId]) {
      setData(cache[wsId]);
      return;
    }
    let cancelled = false;
    if (!inflight[wsId]) {
      inflight[wsId] = fetchAll(wsId)
        .then((d) => { cache[wsId] = d; delete inflight[wsId]; return d; })
        .catch((e) => { delete inflight[wsId]; throw e; });
    }
    inflight[wsId]
      .then((d) => { if (!cancelled) setData(d); })
      .catch((err) => { if (!cancelled) console.error('[useWorkspaceReferenceData]', err); });
    return () => { cancelled = true; };
  }, [wsId]);

  const refetch = async () => {
    if (!wsId || wsId === 'default') return;
    delete cache[wsId];
    delete inflight[wsId];
    const d = await fetchAll(wsId);
    cache[wsId] = d;
    setData(d);
  };

  return { ...data, refetch };
}
