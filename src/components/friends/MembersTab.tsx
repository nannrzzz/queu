import { CheckSquare, Search, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import type { Group, Member, ProjectOption } from './types';
import { MemberCard } from './MemberCard';

interface PendingInvite {
  id: string;
  email: string;
  name: string | null;
  invite_token: string;
  created_at: string;
}

interface Props {
  members: Member[];
  allMembers: Member[];
  groups: Group[];
  projects: ProjectOption[];
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  selectedGroup: string;
  setSelectedGroup: (value: string) => void;
  statusFilter: 'all' | 'active' | 'pending' | 'inactive';
  setStatusFilter: (value: 'all' | 'active' | 'pending' | 'inactive') => void;
  sortBy: 'joined' | 'name' | 'status';
  setSortBy: (value: 'joined' | 'name' | 'status') => void;
  isOwner: boolean;
  isDuplicate: (email: string) => boolean;
  meetings: Array<any>;
  resendingId: string | null;
  expandedMeetingHistoryId: string | null;
  setExpandedMeetingHistoryId: (value: string | null) => void;
  onEditMember: (member: Member) => void;
  onDeleteMember: (memberId: string) => void;
  onResendInvite: (member: Member) => void;
  onCopyInviteLink?: (member: Member) => void;
  pendingInvites: PendingInvite[];
  onResendPendingInvite: (invite: PendingInvite) => void;
  onCopyPendingInviteLink: (invite: PendingInvite) => void;
  onToggleMemberRole: (member: Member) => void;
  onToggleMemberGroup: (memberId: string, groupId: string, currentlyIn: boolean) => void;
  onToggleMemberProject: (memberId: string, projectId: string, currentlyIn: boolean) => void;
  onOpenMemberDetail: (member: Member) => void;
  onUpdateMember: (id: string, updates: Partial<Member>) => Promise<void>;
  bulkMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleBulk: () => void;
  onBulkAddToGroup: (groupId: string) => void;
  onBulkDeleteRequest: () => void;
  onClearBulk: () => void;
}

export function MembersTab({
  members,
  allMembers,
  groups,
  projects,
  searchTerm,
  setSearchTerm,
  selectedGroup,
  setSelectedGroup,
  statusFilter,
  setStatusFilter,
  sortBy,
  setSortBy,
  isOwner,
  isDuplicate,
  meetings,
  resendingId,
  expandedMeetingHistoryId,
  setExpandedMeetingHistoryId,
  onEditMember,
  onDeleteMember,
  onResendInvite,
  onCopyInviteLink,
  pendingInvites,
  onResendPendingInvite,
  onCopyPendingInviteLink,
  onToggleMemberRole,
  onToggleMemberGroup,
  onToggleMemberProject,
  onOpenMemberDetail,
  onUpdateMember,
  bulkMode,
  selectedIds,
  onToggleSelect,
  onToggleBulk,
  onBulkAddToGroup,
  onBulkDeleteRequest,
  onClearBulk,
}: Props) {
  const statusCounts = {
    all: allMembers.length + pendingInvites.length,
    active: allMembers.filter((m) => m.status === 'active').length,
    pending: pendingInvites.length,
    inactive: allMembers.filter((m) => m.status === 'inactive').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-4 items-center">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
          <Input
            placeholder="Search members..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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
          <Select value={sortBy} onValueChange={(value) => setSortBy(value as typeof sortBy)}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Sort: Joined date" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="joined">Joined date</SelectItem>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="status">Status</SelectItem>
            </SelectContent>
          </Select>
          <Button variant={bulkMode ? 'default' : 'outline'} onClick={onToggleBulk}>
            {bulkMode ? <X className="w-4 h-4 mr-2" /> : <CheckSquare className="w-4 h-4 mr-2" />}
            {bulkMode ? 'Done' : 'Select'}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'active', 'pending', 'inactive'] as const).map((key) => {
          const active = statusFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted text-muted-foreground border-border hover:bg-muted/70'
              }`}
            >
              <span>{key.charAt(0).toUpperCase() + key.slice(1)}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? 'bg-primary-foreground/15' : 'bg-background/70'}`}>
                {statusCounts[key] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {pendingInvites.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Pending invites</h2>
            <span className="text-xs text-muted-foreground">{pendingInvites.length}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingInvites.map((invite) => (
              <Card key={invite.id} className="p-4 flex items-center justify-between gap-3 border-dashed">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{invite.name ?? invite.email}</p>
                  <p className="text-xs text-muted-foreground truncate">{invite.email}</p>
                  <p className="text-[10px] text-muted-foreground/60 mt-1">Sent {new Date(invite.created_at).toLocaleDateString()}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Button variant="outline" size="sm" onClick={() => onResendPendingInvite(invite)}>
                    Resend
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onCopyPendingInviteLink(invite)}>
                    Copy link
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {bulkMode && (
        <div className="sticky top-0 z-20 rounded-xl border border-border bg-background/95 backdrop-blur px-4 py-3 flex flex-wrap items-center gap-3 shadow-sm">
          <span className="text-sm font-medium">{selectedIds.size} selected</span>
          <Select value="" onValueChange={(groupId) => { if (groupId) onBulkAddToGroup(groupId); }}>
            <SelectTrigger className="h-8 w-44 text-xs" disabled={selectedIds.size === 0 || groups.length === 0}>
              <SelectValue placeholder="Add to group…" />
            </SelectTrigger>
            <SelectContent>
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
          <Button variant="destructive" size="sm" onClick={onBulkDeleteRequest} disabled={selectedIds.size === 0}>
            Remove
          </Button>
          <Button variant="outline" size="sm" onClick={onClearBulk}>
            Clear
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {members.map((member) => (
          <MemberCard
            key={member.id}
            member={member}
            groups={groups}
            projects={projects}
            meetings={meetings}
            isOwner={isOwner}
            isDuplicate={isDuplicate(member.email)}
            resending={resendingId === member.id}
            expandedMeetingHistoryId={expandedMeetingHistoryId}
            onOpenDetail={() => onOpenMemberDetail(member)}
            bulkMode={bulkMode}
            selected={selectedIds.has(member.id)}
            onToggleSelect={onToggleSelect}
            onToggleMeetingHistory={setExpandedMeetingHistoryId}
            onEditMember={onEditMember}
            onResendInvite={onResendInvite}
            onCopyInviteLink={onCopyInviteLink}
            onDeleteMember={onDeleteMember}
            onToggleMemberRole={onToggleMemberRole}
            onToggleMemberGroup={onToggleMemberGroup}
            onToggleMemberProject={onToggleMemberProject}
          />
        ))}
        {members.length === 0 && statusFilter !== 'pending' && (
          <p className="text-sm text-muted-foreground col-span-3 py-8 text-center">No members found.</p>
        )}
      </div>
    </div>
  );
}
