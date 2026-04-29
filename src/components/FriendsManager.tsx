import { useState, useEffect } from 'react';
import { Plus, Search, Users, Edit, Trash2, UserPlus, Mail, MoreVertical, NotebookPen, Calendar, ChevronDown, ChevronUp, ShieldCheck, User, Pencil } from 'lucide-react';
import { useMeetingStore } from '@/store/useMeetingStore';
import { Textarea } from './ui/textarea';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';
import { useIsWorkspaceOwner } from '@/hooks/useWorkspaceRole';
import { toast } from 'sonner';
import { ConfirmDialog } from './ui/confirm-dialog';

interface Member {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  status: 'active' | 'inactive' | 'pending';
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
  groups: string[]; // group ids (joined client-side)
  private_notes: string | null;
}

interface Group {
  id: string;
  name: string;
  color: string;
  description: string | null;
}

// ─── DB row shapes ────────────────────────────────────────────────────────────

interface DbMember {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  status: 'active' | 'inactive' | 'pending';
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
  private_notes: string | null;
}

interface DbGroup {
  id: string;
  name: string;
  color: string;
  description: string | null;
}

interface DbMemberGroup {
  member_id: string;
  group_id: string;
}

function formatJoinedDate(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return 'Today';
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

export function FriendsManager() {
  const { currentWorkspace } = useWorkspaceStore();
  const { user } = useUserStore();
  const activeWorkspace = currentWorkspace();
  const workspaceId = activeWorkspace?.id ?? 'default';
  const isOwner = useIsWorkspaceOwner(activeWorkspace?.id);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const { meetings } = useMeetingStore();
  const [expandedMeetingHistoryId, setExpandedMeetingHistoryId] = useState<string | null>(null);

  const [members, setMembers] = useState<Member[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [showCreateGroupDialog, setShowCreateGroupDialog] = useState(false);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteGroups, setInviteGroups] = useState<string[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDescription, setNewGroupDescription] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('bg-blue-500');

  // Edit state
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);

  const colorOptions = [
    'bg-blue-500', 'bg-purple-500', 'bg-green-500', 'bg-orange-500',
    'bg-red-500', 'bg-pink-500', 'bg-indigo-500', 'bg-teal-500',
  ];

  // ─── Load ──────────────────────────────────────────────────────────────────

  async function loadAll() {
    const [membersRes, groupsRes, memberGroupsRes] = await Promise.all([
      supabase
        .from('workspace_members')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('joined_at', { ascending: false }),
      supabase
        .from('workspace_groups')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true }),
      supabase
        .from('workspace_member_groups')
        .select('member_id, group_id'),
    ]);

    if (membersRes.error) console.error('[FriendsManager] loadMembers:', membersRes.error);
    if (groupsRes.error) console.error('[FriendsManager] loadGroups:', groupsRes.error);
    if (memberGroupsRes.error) console.error('[FriendsManager] loadMemberGroups:', memberGroupsRes.error);

    const dbMembers = (membersRes.data ?? []) as DbMember[];
    const dbGroups = (groupsRes.data ?? []) as DbGroup[];
    const dbMemberGroups = (memberGroupsRes.data ?? []) as DbMemberGroup[];

    setGroups(dbGroups);

    const membersWithGroups: Member[] = dbMembers.map((m) => ({
      ...m,
      role: (m.role ?? 'member') as Member['role'],
      groups: dbMemberGroups
        .filter((mg) => mg.member_id === m.id)
        .map((mg) => mg.group_id),
      private_notes: m.private_notes ?? null,
    }));
    setMembers(membersWithGroups);
  }

  useEffect(() => {
    void loadAll();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  // ─── Members CRUD ──────────────────────────────────────────────────────────

  async function sendInvite() {
    if (!inviteEmail.trim()) return;
    const { data, error } = await supabase
      .from('workspace_members')
      .insert({
        workspace_id: workspaceId,
        name: inviteName.trim() || inviteEmail.split('@')[0],
        email: inviteEmail.trim(),
        status: 'pending',
      })
      .select()
      .single();

    if (error) { console.error('[FriendsManager] sendInvite:', error); toast.error('Failed to invite member'); return; }

    // Add group memberships if selected
    if (inviteGroups.length > 0 && data) {
      const memberId = (data as DbMember).id;
      await supabase.from('workspace_member_groups').insert(
        inviteGroups.map((gid) => ({ member_id: memberId, group_id: gid }))
      );
    }

    setInviteEmail('');
    setInviteName('');
    setInviteGroups([]);
    setShowInviteDialog(false);

    // Send the invite email with a token via the new workspace invite endpoint
    try {
      await fetch('/api/workspace/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          email: inviteEmail.trim(),
          toName: inviteName.trim() || undefined,
          inviterName: user.name || 'Someone',
          workspaceName: activeWorkspace?.name ?? 'Queu',
        }),
      });
    } catch {
      // Email failure is non-fatal — member row is already created
      console.warn('[FriendsManager] invite email failed');
    }

    // In-app notification for the invited person (best-effort, non-fatal)
    // We use their email as user_id placeholder until they accept and get a real clerk ID
    void supabase.from('notifications').insert({
      user_id: inviteEmail.trim(),
      actor_name: user.name,
      actor_avatar: user.avatar ?? null,
      type: 'workspace_invite',
      meeting_id: workspaceId,        // reuse meeting_id field for workspace context
      meeting_title: activeWorkspace?.name ?? 'a workspace',
      content: `${user.name} invited you to join ${activeWorkspace?.name ?? 'a workspace'} on Queu.`,
    });

    toast.success('Invite sent!');
    await loadAll();
  }

  async function updateMember() {
    if (!editingMember || !editingMember.name.trim()) return;
    const { error } = await supabase.from('workspace_members').update({
      name: editingMember.name,
      email: editingMember.email,
      status: editingMember.status,
      private_notes: editingMember.private_notes || null,
    }).eq('id', editingMember.id);
    if (error) { toast.error('Failed to update member'); return; }
    setEditingMember(null);
    toast.success('Member updated');
    await loadAll();
  }

  async function deleteMember(id: string) {
    const { error } = await supabase.from('workspace_members').delete().eq('id', id);
    if (error) { toast.error('Failed to remove member'); return; }
    toast.success('Member removed');
    await loadAll();
  }

  async function updateMemberRole(id: string, role: 'admin' | 'member') {
    const { error } = await supabase
      .from('workspace_members')
      .update({ role })
      .eq('id', id);
    if (error) { toast.error('Failed to update role'); return; }
    toast.success(`Role updated to ${role === 'admin' ? 'Admin' : 'Member'}`);
    await loadAll();
  }

  // ─── Groups CRUD ───────────────────────────────────────────────────────────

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
    await loadAll();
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
    await loadAll();
  }

  async function resendInvite(member: Member) {
    setResendingId(member.id);
    try {
      const res = await fetch('/api/workspace/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          email: member.email,
          toName: member.name,
          inviterName: user.name || 'Someone',
          workspaceName: activeWorkspace?.name ?? 'Queu',
        }),
      });
      if (!res.ok) throw new Error('Failed to resend');
      toast.success(`Invite resent to ${member.email}`);
    } catch {
      toast.error('Failed to resend invite');
    } finally {
      setResendingId(null);
    }
  }

  async function deleteGroup(id: string) {
    const { error } = await supabase.from('workspace_groups').delete().eq('id', id);
    if (error) { toast.error('Failed to delete group'); return; }
    toast.success('Group deleted');
    await loadAll();
  }

  // ─── Member ↔ Group membership ─────────────────────────────────────────────

  async function toggleMemberGroup(memberId: string, groupId: string, currentlyIn: boolean) {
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
    // Optimistic local update — no full reload needed
    setMembers((prev) => prev.map((m) => {
      if (m.id !== memberId) return m;
      const newGroups = currentlyIn
        ? m.groups.filter((g) => g !== groupId)
        : [...m.groups, groupId];
      return { ...m, groups: newGroups };
    }));
  }

  async function addMemberToGroup(groupId: string, memberId: string) {
    const { error } = await supabase
      .from('workspace_member_groups')
      .insert({ member_id: memberId, group_id: groupId });
    if (error) { toast.error('Failed to add member to group'); return; }
    setMembers((prev) => prev.map((m) => {
      if (m.id !== memberId) return m;
      return { ...m, groups: [...m.groups, groupId] };
    }));
    toast.success('Member added to group');
  }

  async function removeMemberFromGroup(groupId: string, memberId: string) {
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
  }

  // ─── Filtered members ─────────────────────────────────────────────────────

  const filteredMembers = members.filter((member) => {
    const matchesSearch =
      member.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      member.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesGroup = selectedGroup === 'all' || member.groups.includes(selectedGroup);
    return matchesSearch && matchesGroup;
  });

  // Detect duplicate emails (same email, multiple rows)
  const emailCounts = members.reduce((acc, m) => {
    const key = m.email.toLowerCase();
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  const isDuplicate = (email: string) => (emailCounts[email.toLowerCase()] ?? 0) > 1;

  const getStatusColor = (status: Member['status']) => {
    switch (status) {
      case 'active': return 'bg-green-500/15 text-green-400';
      case 'pending': return 'bg-yellow-500/15 text-yellow-400';
      case 'inactive': return 'bg-muted text-foreground';
      default: return 'bg-muted text-foreground';
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Friends & Members</h1>
          <p className="text-muted-foreground">
            {activeWorkspace?.name ?? 'Workspace'} — manage members and groups
          </p>
        </div>

        <div className="flex gap-3">
          <Dialog open={showCreateGroupDialog} onOpenChange={setShowCreateGroupDialog}>
            <DialogTrigger asChild>
              <Button variant="outline">
                <Users className="w-4 h-4 mr-2" />
                Create Group
              </Button>
            </DialogTrigger>
          </Dialog>

          <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
            <DialogTrigger asChild>
              <Button>
                <UserPlus className="w-4 h-4 mr-2" />
                Invite Member
              </Button>
            </DialogTrigger>
          </Dialog>
        </div>
      </div>

      <Tabs defaultValue="members" className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
        </TabsList>

        {/* ─── Members Tab ───────────────────────────────────────────────── */}
        <TabsContent value="members" className="space-y-6">
          <div className="flex gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
              <Input
                placeholder="Search members..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>

            <Select value={selectedGroup} onValueChange={setSelectedGroup}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Filter by group" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Members</SelectItem>
                {groups.map((group) => (
                  <SelectItem key={group.id} value={group.id}>
                    <div className="flex items-center gap-2">
                      <div className={`w-3 h-3 ${group.color} rounded-full`} />
                      {group.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredMembers.map((member) => (
              <Card key={member.id} className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <Avatar className="w-12 h-12">
                      <AvatarImage src={member.avatar ?? undefined} alt={member.name} />
                      <AvatarFallback>{member.name.split(' ').map((n) => n[0]).join('')}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-medium text-foreground">{member.name}</h3>
                        {member.private_notes && (
                          <button
                            title="Private notes"
                            onClick={() => setEditingMember(member)}
                            className="text-muted-foreground hover:text-primary transition-colors"
                          >
                            <NotebookPen className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm text-muted-foreground">{member.email}</p>
                        {isDuplicate(member.email) && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-pointer"
                            title="Duplicate entry — click to remove this one"
                            onClick={() => isOwner && setConfirmDeleteMemberId(member.id)}
                          >
                            ⚠ Duplicate
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="w-8 h-8 p-0">
                        <MoreVertical className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setEditingMember(member)}>
                        <Edit className="w-4 h-4 mr-2" />
                        Edit Member
                      </DropdownMenuItem>
                      {member.status === 'pending' && (
                        <DropdownMenuItem
                          onClick={() => void resendInvite(member)}
                          disabled={resendingId === member.id}
                        >
                          <Mail className="w-4 h-4 mr-2" />
                          {resendingId === member.id ? 'Sending…' : 'Resend Invite'}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        className="text-red-600"
                        onClick={() => setConfirmDeleteMemberId(member.id)}
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Remove Member
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Status</span>
                    <Badge variant="secondary" className={getStatusColor(member.status)}>
                      {member.status}
                    </Badge>
                  </div>

                  {/* Role — owners can toggle admin/member */}
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Role</span>
                    {member.role === 'owner' ? (
                      <Badge variant="secondary" className="bg-primary/10 text-primary">
                        <ShieldCheck className="w-3 h-3 mr-1" />Owner
                      </Badge>
                    ) : isOwner ? (
                      <button
                        onClick={() => void updateMemberRole(member.id, member.role === 'admin' ? 'member' : 'admin')}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border shadow-sm cursor-pointer transition-all hover:scale-105 active:scale-95 ${
                          member.role === 'admin'
                            ? 'bg-amber-500/10 border-amber-500/50 text-amber-500 hover:bg-amber-500/25 hover:border-amber-500'
                            : 'bg-muted border-border/70 text-muted-foreground hover:bg-muted/60 hover:border-primary/40 hover:text-foreground'
                        }`}
                        title={member.role === 'admin' ? 'Click to make Member' : 'Click to make Admin'}
                      >
                        {member.role === 'admin'
                          ? <><ShieldCheck className="w-3 h-3" />Admin<Pencil className="w-2.5 h-2.5 opacity-50" /></>
                          : <><User className="w-3 h-3" />Member<Pencil className="w-2.5 h-2.5 opacity-50" /></>}
                      </button>
                    ) : (
                      <Badge variant="secondary" className={member.role === 'admin' ? 'bg-amber-500/10 text-amber-500' : 'bg-muted text-muted-foreground'}>
                        {member.role === 'admin' ? <><ShieldCheck className="w-3 h-3 mr-1" />Admin</> : <><User className="w-3 h-3 mr-1" />Member</>}
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-2">
                    <span className="text-sm text-muted-foreground">Groups</span>
                    {groups.length === 0 ? (
                      <p className="text-xs text-muted-foreground/50 italic">No groups yet — create one in the Groups tab.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {groups.map((group) => {
                          const inGroup = member.groups.includes(group.id);
                          return isOwner ? (
                            <button
                              key={group.id}
                              onClick={() => void toggleMemberGroup(member.id, group.id, inGroup)}
                              title={inGroup ? `Remove from ${group.name}` : `Add to ${group.name}`}
                              className={`inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full border transition-colors ${
                                inGroup
                                  ? 'border-transparent bg-primary/10 text-primary font-medium'
                                  : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
                              }`}
                            >
                              <div className={`w-2 h-2 ${group.color} rounded-full flex-shrink-0`} />
                              {group.name}
                              {inGroup && <span className="text-primary/60 font-bold leading-none">✓</span>}
                            </button>
                          ) : inGroup ? (
                            <Badge key={group.id} variant="outline" className="text-xs">
                              <div className={`w-2 h-2 ${group.color} rounded-full mr-1`} />
                              {group.name}
                            </Badge>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-muted-foreground pt-2 border-t">
                    Joined {formatJoinedDate(member.joined_at)}
                  </div>

                  {/* Meeting history */}
                  {(() => {
                    const sharedMeetings = meetings.filter((m) =>
                      m.attendees.some((a) => a.name.toLowerCase() === member.name.toLowerCase()) ||
                      (member.email && m.attendees.some((a) =>
                        'email' in a && (a as {email?: string}).email?.toLowerCase() === member.email.toLowerCase()
                      ))
                    ).sort((a, b) => new Date(b.rawStart ?? 0).getTime() - new Date(a.rawStart ?? 0).getTime());

                    if (sharedMeetings.length === 0) return null;
                    const isOpen = expandedMeetingHistoryId === member.id;

                    return (
                      <div className="pt-2 border-t">
                        <button
                          className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors w-full"
                          onClick={() => setExpandedMeetingHistoryId(isOpen ? null : member.id)}
                        >
                          <Calendar className="w-3 h-3" />
                          {sharedMeetings.length} shared meeting{sharedMeetings.length !== 1 ? 's' : ''}
                          {isOpen ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
                        </button>
                        {isOpen && (
                          <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-border">
                            {sharedMeetings.slice(0, 5).map((m) => (
                              <div key={m.id} className="text-xs text-muted-foreground">
                                <span className="font-medium text-foreground">{m.title}</span>
                                <span className="ml-1 text-muted-foreground/60">{m.date}</span>
                              </div>
                            ))}
                            {sharedMeetings.length > 5 && (
                              <p className="text-[10px] text-muted-foreground/50">+{sharedMeetings.length - 5} more</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </Card>
            ))}
            {filteredMembers.length === 0 && (
              <p className="text-sm text-muted-foreground col-span-3 py-8 text-center">No members found.</p>
            )}
          </div>
        </TabsContent>

        {/* ─── Groups Tab ────────────────────────────────────────────────── */}
        <TabsContent value="groups" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {groups.map((group) => {
              const groupMembers = members.filter((m) => m.groups.includes(group.id));
              return (
                <Card key={group.id} className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 ${group.color} rounded-lg flex items-center justify-center`}>
                        <Users className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <h3 className="font-medium text-foreground">{group.name}</h3>
                        <p className="text-sm text-muted-foreground">{groupMembers.length} members</p>
                      </div>
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm" className="w-8 h-8 p-0">
                          <MoreVertical className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditingGroup(group)}>
                          <Edit className="w-4 h-4 mr-2" />
                          Edit Group
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-red-600"
                          onClick={() => setConfirmDeleteGroupId(group.id)}
                        >
                          <Trash2 className="w-4 h-4 mr-2" />
                          Delete Group
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {group.description && (
                    <p className="text-sm text-muted-foreground mb-4">{group.description}</p>
                  )}

                  {/* Member chips — click to remove (owners only) */}
                  <div className="flex flex-wrap gap-2 mb-3">
                    {groupMembers.map((m) => (
                      <div key={m.id} className="flex items-center gap-1.5 bg-muted/60 border border-border rounded-full pl-1 pr-2 py-1">
                        <Avatar className="w-5 h-5 flex-shrink-0">
                          <AvatarImage src={m.avatar ?? undefined} alt={m.name} />
                          <AvatarFallback className="text-[9px]">{m.name?.[0] ?? '?'}</AvatarFallback>
                        </Avatar>
                        <span className="text-xs font-medium text-foreground">{m.name}</span>
                        {isOwner && (
                          <button
                            onClick={() => void removeMemberFromGroup(group.id, m.id)}
                            className="text-muted-foreground/50 hover:text-red-500 transition-colors ml-0.5"
                            title={`Remove ${m.name} from group`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                    {groupMembers.length === 0 && (
                      <p className="text-xs text-muted-foreground/50 italic">No members yet.</p>
                    )}
                  </div>

                  {/* Add member dropdown — owners only */}
                  {isOwner && (() => {
                    const notInGroup = members.filter((m) => !m.groups.includes(group.id) && m.status === 'active');
                    return notInGroup.length > 0 ? (
                      <select
                        className="w-full text-xs border border-border rounded-lg px-2 py-1.5 bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                        defaultValue=""
                        onChange={(e) => {
                          const mid = e.target.value;
                          if (!mid) return;
                          void addMemberToGroup(group.id, mid);
                          e.target.value = '';
                        }}
                      >
                        <option value="" disabled>Add a member…</option>
                        {notInGroup.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                    ) : null;
                  })()}
                </Card>
              );
            })}
            {groups.length === 0 && (
              <p className="text-sm text-muted-foreground col-span-3 py-8 text-center">No groups yet. Create one to get started.</p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* ─── Invite Member Dialog ─────────────────────────────────────────── */}
      <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite New Member</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Name</label>
              <Input
                placeholder="Full name"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Email Address</label>
              <Input
                type="email"
                placeholder="colleague@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Add to Groups (Optional)</label>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {groups.map((group) => (
                  <label
                    key={group.id}
                    className="flex items-center gap-3 p-2 hover:bg-muted/30 rounded cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={inviteGroups.includes(group.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setInviteGroups([...inviteGroups, group.id]);
                        } else {
                          setInviteGroups(inviteGroups.filter((id) => id !== group.id));
                        }
                      }}
                      className="rounded"
                    />
                    <div className={`w-4 h-4 ${group.color} rounded`} />
                    <span className="text-sm">{group.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-4">
              <Button onClick={sendInvite} className="flex-1">
                <Mail className="w-4 h-4 mr-2" />
                Send Invite
              </Button>
              <Button variant="outline" onClick={() => setShowInviteDialog(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Create Group Dialog ──────────────────────────────────────────── */}
      <Dialog open={showCreateGroupDialog} onOpenChange={setShowCreateGroupDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Group</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Group Name</label>
              <Input
                placeholder="e.g., Marketing Team, Developers, etc."
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Description (Optional)</label>
              <Input
                placeholder="Brief description of the group's purpose"
                value={newGroupDescription}
                onChange={(e) => setNewGroupDescription(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Color</label>
              <div className="flex flex-wrap gap-2">
                {colorOptions.map((color) => (
                  <button
                    key={color}
                    className={`w-8 h-8 ${color} rounded-full border-2 ${
                      newGroupColor === color ? 'border-foreground' : 'border-border'
                    }`}
                    onClick={() => setNewGroupColor(color)}
                  />
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-4">
              <Button onClick={createGroup} className="flex-1">Create Group</Button>
              <Button variant="outline" onClick={() => setShowCreateGroupDialog(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Edit Member Dialog ───────────────────────────────────────────── */}
      <Dialog open={!!editingMember} onOpenChange={(open) => { if (!open) setEditingMember(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Member</DialogTitle>
          </DialogHeader>
          {editingMember && (
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Name</label>
                <Input
                  value={editingMember.name}
                  onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Email</label>
                <Input
                  value={editingMember.email}
                  onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Status</label>
                <Select
                  value={editingMember.status}
                  onValueChange={(v) => setEditingMember({ ...editingMember, status: v as Member['status'] })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Private notes (only you can see)</label>
                <Textarea
                  rows={3}
                  placeholder="Notes about this person..."
                  value={editingMember.private_notes ?? ''}
                  onChange={(e) => setEditingMember({ ...editingMember, private_notes: e.target.value })}
                />
              </div>
              <div className="flex gap-2 pt-4">
                <Button onClick={updateMember} className="flex-1">Save Changes</Button>
                <Button variant="outline" onClick={() => setEditingMember(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Edit Group Dialog ────────────────────────────────────────────── */}
      <Dialog open={!!editingGroup} onOpenChange={(open) => { if (!open) setEditingGroup(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Group</DialogTitle>
          </DialogHeader>
          {editingGroup && (
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Group Name</label>
                <Input
                  value={editingGroup.name}
                  onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Description</label>
                <Input
                  value={editingGroup.description ?? ''}
                  onChange={(e) => setEditingGroup({ ...editingGroup, description: e.target.value })}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block">Color</label>
                <div className="flex flex-wrap gap-2">
                  {colorOptions.map((color) => (
                    <button
                      key={color}
                      className={`w-8 h-8 ${color} rounded-full border-2 ${
                        editingGroup.color === color ? 'border-foreground' : 'border-border'
                      }`}
                      onClick={() => setEditingGroup({ ...editingGroup, color })}
                    />
                  ))}
                </div>
              </div>
              <div className="flex gap-2 pt-4">
                <Button onClick={updateGroup} className="flex-1">Save Changes</Button>
                <Button variant="outline" onClick={() => setEditingGroup(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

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
    </div>
  );
}
