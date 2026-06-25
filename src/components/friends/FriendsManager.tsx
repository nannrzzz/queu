import { useEffect, useState } from 'react';
import { Users, UserPlus } from 'lucide-react';
import { useMeetingStore } from '@/store/useMeetingStore';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { useIsWorkspaceOwner } from '@/hooks/useWorkspaceRole';
import { logActivity } from '@/lib/api';
import { toast } from 'sonner';
import { useWorkspaceReferenceData } from '@/hooks/useWorkspaceReferenceData';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { MembersTab } from './MembersTab';
import { GroupsTab } from './GroupsTab';
import { InviteDialog } from './InviteDialog';
import { CreateGroupDialog } from './CreateGroupDialog';
import { EditMemberDialog } from './EditMemberDialog';
import { EditGroupDialog } from './EditGroupDialog';
import { MemberDetailDrawer } from './MemberDetailDrawer';
import type { DbMember, DbMemberGroup, Group, Member, ProjectOption } from './types';

interface PendingInvite {
  id: string;
  email: string;
  name: string | null;
  invite_token: string;
  created_at: string;
}

export function FriendsManager() {
  const { currentWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();
  const activeWorkspace = currentWorkspace();
  const workspaceId = activeWorkspace?.id ?? 'default';
  const isOwner = useIsWorkspaceOwner(activeWorkspace?.id);
  const getFreshToken = useGetFreshClerkToken();
  const { meetings } = useMeetingStore();
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [expandedMeetingHistoryId, setExpandedMeetingHistoryId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<'joined' | 'name' | 'status'>('joined');
  const [filtersHydrated, setFiltersHydrated] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [showCreateGroupDialog, setShowCreateGroupDialog] = useState(false);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);
  const [confirmBulkDeleteIds, setConfirmBulkDeleteIds] = useState<string[] | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteGroups, setInviteGroups] = useState<string[]>([]);
  const [inviteProjects, setInviteProjects] = useState<string[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDescription, setNewGroupDescription] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('bg-blue-500');
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [drawerMember, setDrawerMember] = useState<Member | null>(null);

  const {
    groups: referenceGroups,
    projects: referenceProjects,
    memberGroups,
    projectMembers,
    refetch: refetchReferenceData,
  } = useWorkspaceReferenceData(workspaceId);
  const groups = referenceGroups as Group[];

  const colorOptions = [
    'bg-blue-500', 'bg-purple-500', 'bg-green-500', 'bg-orange-500',
    'bg-red-500', 'bg-pink-500', 'bg-indigo-500', 'bg-teal-500',
  ];
  const findMemberById = (memberId: string): Member | undefined => members.find((member) => member.id === memberId);
  const isOwnerMemberId = (memberId: string): boolean => findMemberById(memberId)?.role === 'owner';

  async function loadMembers() {
    if (!workspaceId || workspaceId === 'default') {
      setMembers([]);
      setPendingInvites([]);
      return;
    }

    const [membersRes, invitesRes] = await Promise.all([
      supabase
        .from('workspace_members')
        .select('*')
        .eq('workspace_id', workspaceId)
        .neq('status', 'pending')
        .order('joined_at', { ascending: false }),
      supabase
        .from('workspace_invites')
        .select('id, email, name, invite_token, created_at')
        .eq('workspace_id', workspaceId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
    ]);

    if (membersRes.error) console.error('[FriendsManager] loadMembers:', membersRes.error);
    if (invitesRes.error) console.error('[FriendsManager] loadPendingInvites:', invitesRes.error);

    const dbMembers = (membersRes.data ?? []) as DbMember[];
    const dbMemberGroups = (memberGroups ?? []).map((r: any) => ({
      member_id: r.member_id,
      group_id: r.group_id,
    })) as DbMemberGroup[];

    const membersWithGroups: Member[] = dbMembers.map((m) => ({
      ...m,
      role: (m.role ?? 'member') as Member['role'],
      groups: dbMemberGroups.filter((mg) => mg.member_id === m.id).map((mg) => mg.group_id),
      projects: (projectMembers ?? []).filter((pm) => pm.member_id === m.id).map((pm) => pm.project_id),
      private_notes: m.private_notes ?? null,
    }));

    setMembers(membersWithGroups);
    setPendingInvites((invitesRes.data ?? []) as PendingInvite[]);

    // Self-heal: any member whose name still equals their user_id is a
    // Pass G backfill placeholder. Refresh from Clerk via /api/users/profile
    // (the endpoint opportunistically updates the row server-side); then
    // re-fetch members so the new name shows up.
    const placeholderMembers = membersWithGroups.filter(
      (m) => m.user_id && m.name && m.name === m.user_id
    );
    if (placeholderMembers.length > 0) {
      try {
        const token = await getFreshToken();
        if (token) {
          await Promise.all(
            placeholderMembers.map((m) =>
              fetch(`/api/users/profile?userId=${encodeURIComponent(m.user_id!)}`, {
                headers: { Authorization: `Bearer ${token}` },
              }).catch(() => null)
            )
          );
          // Re-fetch members now that the rows are updated
          const { data: refreshed } = await supabase
            .from('workspace_members')
            .select('*')
            .eq('workspace_id', workspaceId)
            .neq('status', 'pending')
            .order('joined_at', { ascending: false });
          if (refreshed) {
            const refreshedWithGroups: Member[] = (refreshed as DbMember[]).map((m) => ({
              ...m,
              role: (m.role ?? 'member') as Member['role'],
              groups: dbMemberGroups.filter((mg) => mg.member_id === m.id).map((mg) => mg.group_id),
              projects: (projectMembers ?? []).filter((pm) => pm.member_id === m.id).map((pm) => pm.project_id),
              private_notes: m.private_notes ?? null,
            }));
            setMembers(refreshedWithGroups);
          }
        }
      } catch (err) {
        console.warn('[FriendsManager] profile self-heal failed:', err);
      }
    }
  }

  useEffect(() => {
    void loadMembers();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, memberGroups]);

  useEffect(() => {
    setBulkMode(false);
    setSelectedIds(new Set());
    setDrawerMember(null);
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId || workspaceId === 'default') {
      setStatusFilter('all');
      setSortBy('joined');
      setFiltersHydrated(true);
      return;
    }
    try {
      const storedFilter = window.localStorage.getItem(`queu:friends-filter:${workspaceId}`);
      if (storedFilter === 'active' || storedFilter === 'pending' || storedFilter === 'inactive') {
        setStatusFilter(storedFilter);
      } else {
        setStatusFilter('all');
      }
      const storedSort = window.localStorage.getItem(`queu:friends-sort:${workspaceId}`);
      if (storedSort === 'joined' || storedSort === 'name' || storedSort === 'status') {
        setSortBy(storedSort);
      } else {
        setSortBy('joined');
      }
    } catch {
      setStatusFilter('all');
      setSortBy('joined');
    } finally {
      setFiltersHydrated(true);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId || workspaceId === 'default' || !filtersHydrated) return;
    try {
      window.localStorage.setItem(`queu:friends-filter:${workspaceId}`, statusFilter);
      window.localStorage.setItem(`queu:friends-sort:${workspaceId}`, sortBy);
    } catch {
      // ignore storage failures
    }
  }, [workspaceId, statusFilter, sortBy, filtersHydrated]);

  async function sendInvites(emails: string[]) {
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const validEmails = emails.filter((email) => EMAIL_RE.test(email));
    if (validEmails.length === 0) {
      toast.error('Please enter at least one valid email address');
      return;
    }

    let success = 0;
    let fail = 0;
    const failedEmails: string[] = [];
    const clerkToken = (await getFreshToken()) ?? '';

    for (const email of validEmails) {
      try {
        const res = await fetch('/api/workspace/invite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(clerkToken ? { 'x-clerk-token': clerkToken } : {}) },
          body: JSON.stringify({
            workspaceId,
            email,
            projectIds: inviteProjects,
            inviterName: user.name || 'Someone',
            workspaceName: activeWorkspace?.name ?? 'Queu',
          }),
        });

        const data = await res.json().catch(() => ({} as { error?: string }));
        if (!res.ok) {
          console.error('[FriendsManager] invite error:', { email, error: data.error ?? 'Invite failed', response: data });
          throw new Error(data.error ?? 'Invite failed');
        }

        success += 1;
      } catch (error) {
        console.error('[FriendsManager] sendInvites:', error);
        fail += 1;
        failedEmails.push(email);
      }
    }

    setInviteEmail('');
    setInviteGroups([]);
    setInviteProjects([]);
    setShowInviteDialog(false);

    if (success > 0) {
      toast.success(`Sent ${success} invite${success !== 1 ? 's' : ''}`);
    }
    if (fail > 0) {
      toast.error(`Failed to invite: ${failedEmails.join(', ')}`);
    }
    await loadMembers();
    await refetchReferenceData();
  }

  async function updateMember() {
    if (!editingMember || !editingMember.name.trim()) return;
    if (editingMember.role === 'owner') {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase.from('workspace_members').update({
      name: editingMember.name,
      email: editingMember.email,
      status: editingMember.status,
      private_notes: editingMember.private_notes || null,
    }).eq('id', editingMember.id);
    if (error) { toast.error('Failed to update member'); return; }
    setEditingMember(null);
    toast.success('Member updated');
    await loadMembers();
  }

  async function updateMemberFields(id: string, updates: Partial<Member>) {
    if (isOwnerMemberId(id)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase.from('workspace_members').update(updates).eq('id', id);
    if (error) { toast.error('Failed to update member'); return; }
    await loadMembers();
  }

  async function deleteMember(id: string) {
    if (isOwnerMemberId(id)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase.from('workspace_members').delete().eq('id', id);
    if (error) { toast.error('Failed to remove member'); return; }
    toast.success('Member removed');
    setMembers((prev) => prev.filter((m) => m.id !== id));
    await loadMembers();
  }

  async function leaveWorkspace() {
    if (!drawerMember) return;
    const { error } = await supabase
      .from('workspace_members')
      .delete()
      .eq('id', drawerMember.id)
      .eq('user_id', user.id);
    if (error) { toast.error('Failed to leave workspace'); return; }
    toast.success('Left workspace');
    window.location.href = '/';
  }

  async function updateMemberRole(id: string, role: 'admin' | 'member') {
    if (isOwnerMemberId(id)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase
      .from('workspace_members')
      .update({ role })
      .eq('id', id);
    if (error) { toast.error('Failed to update role'); return; }
    toast.success(`Role updated to ${role === 'admin' ? 'Admin' : 'Member'}`);
    await loadMembers();
  }

  async function createGroup() {
    if (!newGroupName.trim()) return;
    const { error } = await supabase.from('workspace_groups').insert({
      workspace_id: workspaceId,
      name: newGroupName.trim(),
      description: newGroupDescription.trim() || null,
      color: newGroupColor,
    });
    if (error) { toast.error('Failed to create group'); return; }
    setNewGroupName('');
    setNewGroupDescription('');
    setNewGroupColor('bg-blue-500');
    setShowCreateGroupDialog(false);
    toast.success('Group created');
    await refetchReferenceData();
  }

  async function updateGroup() {
    if (!editingGroup || !editingGroup.name.trim()) return;
    const { error } = await supabase.from('workspace_groups').update({
      name: editingGroup.name,
      description: editingGroup.description,
      color: editingGroup.color,
    }).eq('id', editingGroup.id);
    if (error) { toast.error('Failed to update group'); return; }
    setEditingGroup(null);
    toast.success('Group updated');
    await refetchReferenceData();
  }

  async function resendInvite(invite: PendingInvite) {
    setResendingId(invite.id);
    try {
      const clerkToken = (await getFreshToken()) ?? '';
      const res = await fetch('/api/workspace/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(clerkToken ? { 'x-clerk-token': clerkToken } : {}) },
        body: JSON.stringify({
          workspaceId,
          email: invite.email,
          toName: invite.name ?? invite.email,
          inviterName: user.name || 'Someone',
          workspaceName: activeWorkspace?.name ?? 'Queu',
        }),
      });
      const data = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) throw new Error(data.error ?? 'Failed to resend');
      toast.success(`Invite resent to ${invite.email}`);
    } catch (error) {
      console.error('[FriendsManager] resendInvite:', error);
      toast.error('Failed to resend invite');
    } finally {
      setResendingId(null);
    }
  }

  async function resendInviteForMember(member: Member) {
    setResendingId(member.id);
    try {
      const clerkToken = (await getFreshToken()) ?? '';
      const res = await fetch('/api/workspace/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(clerkToken ? { 'x-clerk-token': clerkToken } : {}) },
        body: JSON.stringify({
          workspaceId,
          email: member.email,
          toName: member.name,
          inviterName: user.name || 'Someone',
          workspaceName: activeWorkspace?.name ?? 'Queu',
        }),
      });
      const data = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) throw new Error(data.error ?? 'Failed to resend');
      toast.success(`Invite resent to ${member.email}`);
    } catch (error) {
      console.error('[FriendsManager] resendInviteForMember:', error);
      toast.error('Failed to resend invite');
    } finally {
      setResendingId(null);
    }
  }

  async function copyInviteLink(invite: PendingInvite) {
    const url = `${window.location.origin}/?workspace_invite_token=${encodeURIComponent(invite.invite_token)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Invite link copied');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  }

  async function copyInviteLinkForMember(member: Member) {
    const { data, error } = await supabase
      .from('workspace_invites')
      .select('invite_token')
      .eq('workspace_id', workspaceId)
      .eq('email', member.email)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data?.invite_token) {
      toast.error('No active invite found — try resending first');
      return;
    }

    const url = `${window.location.origin}/?workspace_invite_token=${encodeURIComponent(data.invite_token)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Invite link copied');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  }

  async function deleteGroup(id: string) {
    const { error } = await supabase.from('workspace_groups').delete().eq('id', id);
    if (error) { toast.error('Failed to delete group'); return; }
    toast.success('Group deleted');
    await refetchReferenceData();
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearBulk = () => {
    setBulkMode(false);
    setSelectedIds(new Set());
  };

  const handleToggleBulk = () => {
    setBulkMode((prev) => !prev);
    setSelectedIds(new Set());
  };

  const handleBulkDeleteRequest = () => {
    if (selectedIds.size === 0) return;
    setConfirmBulkDeleteIds([...selectedIds]);
  };

  const handleBulkDelete = async () => {
    const ids = confirmBulkDeleteIds ?? [];
    if (ids.length === 0) return;
    const mutableIds = ids.filter((id) => !isOwnerMemberId(id));
    if (mutableIds.length !== ids.length) {
      toast.error('Cannot modify the workspace owner');
    }
    if (mutableIds.length === 0) {
      setConfirmBulkDeleteIds(null);
      return;
    }
    for (const id of mutableIds) {
      const { error } = await supabase.from('workspace_members').delete().eq('id', id);
      if (error) console.error(error);
    }
    toast.success(`Removed ${mutableIds.length} member${mutableIds.length !== 1 ? 's' : ''}`);
    setMembers((prev) => prev.filter((m) => !mutableIds.includes(m.id)));
    clearBulk();
    setConfirmBulkDeleteIds(null);
    await refetchReferenceData();
  };

  const handleBulkAddToGroup = async (groupId: string) => {
    const ids = [...selectedIds].filter((id) => !isOwnerMemberId(id));
    if (ids.length === 0) return;
    if (ids.length !== selectedIds.size) {
      toast.error('Cannot modify the workspace owner');
    }
    const rows = ids.map((member_id) => ({ member_id, group_id: groupId }));
    const { error } = await supabase
      .from('workspace_member_groups')
      .upsert(rows, { onConflict: 'member_id,group_id' });
    if (error) { toast.error('Failed to add to group'); return; }
    const groupName = groups.find((g) => g.id === groupId)?.name ?? 'group';
    setMembers((prev) => prev.map((m) => ids.includes(m.id) && !m.groups.includes(groupId) ? { ...m, groups: [...m.groups, groupId] } : m));
    toast.success(`Added ${ids.length} member${ids.length !== 1 ? 's' : ''} to ${groupName}`);
    clearBulk();
    await refetchReferenceData();
  };

  async function toggleMemberGroup(memberId: string, groupId: string, currentlyIn: boolean) {
    if (isOwnerMemberId(memberId)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    if (currentlyIn) {
      const { error } = await supabase
        .from('workspace_member_groups')
        .delete()
        .eq('member_id', memberId)
        .eq('group_id', groupId);
      if (error) { toast.error('Failed to remove from group'); return; }
    } else {
      const { error } = await supabase
        .from('workspace_member_groups')
        .insert({ member_id: memberId, group_id: groupId });
      if (error) { toast.error('Failed to add to group'); return; }
    }
    setMembers((prev) => prev.map((m) => {
      if (m.id !== memberId) return m;
      const newGroups = currentlyIn ? m.groups.filter((g) => g !== groupId) : [...m.groups, groupId];
      return { ...m, groups: newGroups };
    }));
    toast.success(currentlyIn ? 'Removed from group' : 'Added to group');
    await refetchReferenceData();
  }

  async function addMemberToGroup(groupId: string, memberId: string) {
    if (isOwnerMemberId(memberId)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase
      .from('workspace_member_groups')
      .insert({ member_id: memberId, group_id: groupId });
    if (error) { toast.error('Failed to add member to group'); return; }
    setMembers((prev) => prev.map((m) => {
      if (m.id !== memberId) return m;
      return { ...m, groups: [...m.groups, groupId] };
    }));
    toast.success('Member added to group');
    await refetchReferenceData();
  }

  async function removeMemberFromGroup(groupId: string, memberId: string) {
    if (isOwnerMemberId(memberId)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase
      .from('workspace_member_groups')
      .delete()
      .eq('member_id', memberId)
      .eq('group_id', groupId);
    if (error) { toast.error('Failed to remove member from group'); return; }
    setMembers((prev) => prev.map((m) => {
      if (m.id !== memberId) return m;
      return { ...m, groups: m.groups.filter((g) => g !== groupId) };
    }));
    toast.success('Member removed from group');
    await refetchReferenceData();
  }

  async function addMemberToProject(projectId: string, memberId: string) {
    if (isOwnerMemberId(memberId)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase
      .from('project_members')
      .insert({ project_id: projectId, member_id: memberId });
    if (error) { toast.error('Failed to grant project access'); return; }
    setMembers((prev) => prev.map((m) => {
      if (m.id !== memberId) return m;
      return { ...m, projects: [...m.projects, projectId] };
    }));
    toast.success('Project access granted');
    if (workspaceId && workspaceId !== 'default') {
      void logActivity({ workspaceId, eventType: 'project_member_added', entityTitle: findMemberById(memberId)?.name ?? 'a member', projectId });
    }
    await refetchReferenceData();
  }

  async function removeMemberFromProject(projectId: string, memberId: string) {
    if (isOwnerMemberId(memberId)) {
      toast.error('Cannot modify the workspace owner');
      return;
    }
    const { error } = await supabase
      .from('project_members')
      .delete()
      .eq('project_id', projectId)
      .eq('member_id', memberId);
    if (error) { toast.error('Failed to revoke project access'); return; }
    setMembers((prev) => prev.map((m) => {
      if (m.id !== memberId) return m;
      return { ...m, projects: m.projects.filter((p) => p !== projectId) };
    }));
    toast.success('Project access revoked');
    if (workspaceId && workspaceId !== 'default') {
      void logActivity({ workspaceId, eventType: 'project_member_removed', entityTitle: findMemberById(memberId)?.name ?? 'a member', projectId });
    }
    await refetchReferenceData();
  }

  function toggleMemberProject(memberId: string, projectId: string, currentlyIn: boolean) {
    if (currentlyIn) void removeMemberFromProject(projectId, memberId);
    else void addMemberToProject(projectId, memberId);
  }

  const emailCounts = members.reduce((acc, m) => {
    const key = m.email.toLowerCase();
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  const isDuplicate = (email: string) => (emailCounts[email.toLowerCase()] ?? 0) > 1;

  const filteredMembers = members
    .filter((m) => statusFilter === 'all' || m.status === statusFilter)
    .filter((m) => selectedGroup === 'all' || m.groups.includes(selectedGroup))
    .filter((m) => {
      const q = searchTerm.toLowerCase();
      return !q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const aOwner = a.role === 'owner';
      const bOwner = b.role === 'owner';
      if (aOwner && !bOwner) return -1;
      if (!aOwner && bOwner) return 1;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'status') return a.status.localeCompare(b.status);
      return new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime();
    });

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Members</h1>
          <p className="text-muted-foreground">{activeWorkspace?.name ?? 'Workspace'} — manage members and groups</p>
        </div>

        <div className="flex gap-3">
          <Button variant="outline" onClick={() => setShowCreateGroupDialog(true)}>
            <Users className="w-4 h-4 mr-2" />
            Create Group
          </Button>
          <Button onClick={() => setShowInviteDialog(true)}>
            <UserPlus className="w-4 h-4 mr-2" />
            Invite Member
          </Button>
        </div>
      </div>

      <Tabs defaultValue="members" className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
        </TabsList>

        <TabsContent value="members">
        <MembersTab
          allMembers={members}
          members={filteredMembers}
          groups={groups}
          projects={referenceProjects as ProjectOption[]}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            selectedGroup={selectedGroup}
            setSelectedGroup={setSelectedGroup}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
          sortBy={sortBy}
          setSortBy={setSortBy}
          isOwner={isOwner}
          isDuplicate={isDuplicate}
          meetings={meetings}
          resendingId={resendingId}
          expandedMeetingHistoryId={expandedMeetingHistoryId}
          setExpandedMeetingHistoryId={setExpandedMeetingHistoryId}
          onEditMember={(member) => {
            if (member.role === 'owner') {
              toast.error('Cannot modify the workspace owner');
              return;
            }
            setEditingMember(member);
          }}
          onDeleteMember={(id) => {
            if (isOwnerMemberId(id)) {
              toast.error('Cannot modify the workspace owner');
              return;
            }
            setConfirmDeleteMemberId(id);
          }}
          onResendInvite={resendInviteForMember}
          onCopyInviteLink={copyInviteLinkForMember}
          pendingInvites={pendingInvites}
          onResendPendingInvite={resendInvite}
          onCopyPendingInviteLink={copyInviteLink}
          onToggleMemberRole={(member) => void updateMemberRole(member.id, member.role === 'admin' ? 'member' : 'admin')}
          onToggleMemberGroup={toggleMemberGroup}
          onToggleMemberProject={toggleMemberProject}
          onOpenMemberDetail={(member) => setDrawerMember(member)}
          onUpdateMember={updateMemberFields}
            bulkMode={bulkMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleBulk={handleToggleBulk}
            onBulkAddToGroup={handleBulkAddToGroup}
            onBulkDeleteRequest={handleBulkDeleteRequest}
            onClearBulk={clearBulk}
          />
        </TabsContent>

        <TabsContent value="groups">
          <GroupsTab
            groups={groups}
            members={members}
            isOwner={isOwner}
            onEditGroup={setEditingGroup}
            onDeleteGroup={(id) => setConfirmDeleteGroupId(id)}
            onRemoveMemberFromGroup={removeMemberFromGroup}
            onAddMemberToGroup={addMemberToGroup}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
        <InviteDialog
          open={showInviteDialog}
          onOpenChange={setShowInviteDialog}
          groups={groups}
          projects={referenceProjects as { id: string; name: string }[]}
          inviteEmail={inviteEmail}
          setInviteEmail={setInviteEmail}
          inviteGroups={inviteGroups}
          setInviteGroups={setInviteGroups}
          inviteProjects={inviteProjects}
          setInviteProjects={setInviteProjects}
          onSendInvite={sendInvites}
        />
      </Dialog>

      <Dialog open={showCreateGroupDialog} onOpenChange={setShowCreateGroupDialog}>
        <CreateGroupDialog
          open={showCreateGroupDialog}
          onOpenChange={setShowCreateGroupDialog}
          newGroupName={newGroupName}
          setNewGroupName={setNewGroupName}
          newGroupDescription={newGroupDescription}
          setNewGroupDescription={setNewGroupDescription}
          newGroupColor={newGroupColor}
          setNewGroupColor={setNewGroupColor}
          colorOptions={colorOptions}
          onCreateGroup={createGroup}
        />
      </Dialog>

      <Dialog open={!!editingMember} onOpenChange={(open) => { if (!open) setEditingMember(null); }}>
        <EditMemberDialog
          editingMember={editingMember}
          setEditingMember={setEditingMember}
          onSave={updateMember}
          onOpenChange={(open) => { if (!open) setEditingMember(null); }}
        />
      </Dialog>

      <Dialog open={!!editingGroup} onOpenChange={(open) => { if (!open) setEditingGroup(null); }}>
        <EditGroupDialog
          editingGroup={editingGroup}
          setEditingGroup={setEditingGroup}
          onSave={updateGroup}
          onOpenChange={(open) => { if (!open) setEditingGroup(null); }}
          colorOptions={colorOptions}
        />
      </Dialog>

      <MemberDetailDrawer
        member={drawerMember}
        isOwner={isOwner}
        currentUserId={user.id}
        workspaceName={activeWorkspace?.name ?? 'this workspace'}
        groups={groups}
        meetings={meetings}
        onClose={() => setDrawerMember(null)}
        onEdit={(member) => {
          if (member.role === 'owner') {
            toast.error('Cannot modify the workspace owner');
            return;
          }
          setEditingMember(member);
        }}
        onRemove={(member) => {
          if (member.role === 'owner') {
            toast.error('Cannot modify the workspace owner');
            return;
          }
          void deleteMember(member.id);
        }}
        onLeaveWorkspace={leaveWorkspace}
        onToggleGroup={toggleMemberGroup}
        onUpdateMember={updateMemberFields}
      />

      <ConfirmDialog
        open={!!confirmDeleteMemberId}
        title="Remove this member?"
        description="They will lose access to this workspace."
        confirmLabel="Remove"
        destructive
        onConfirm={() => { if (confirmDeleteMemberId) void deleteMember(confirmDeleteMemberId); setConfirmDeleteMemberId(null); }}
        onCancel={() => setConfirmDeleteMemberId(null)}
      />
      <ConfirmDialog
        open={!!confirmDeleteGroupId}
        title="Delete this group?"
        description="Members will be unassigned."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDeleteGroupId) void deleteGroup(confirmDeleteGroupId); setConfirmDeleteGroupId(null); }}
        onCancel={() => setConfirmDeleteGroupId(null)}
      />
      <ConfirmDialog
        open={!!confirmBulkDeleteIds}
        title={confirmBulkDeleteIds ? `Remove ${confirmBulkDeleteIds.length} selected member${confirmBulkDeleteIds.length !== 1 ? 's' : ''}?` : 'Remove selected members?'}
        description="They will lose access to this workspace."
        confirmLabel="Remove"
        destructive
        onConfirm={() => void handleBulkDelete()}
        onCancel={() => setConfirmBulkDeleteIds(null)}
      />
    </div>
  );
}
