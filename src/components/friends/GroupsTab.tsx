import type { Group, Member } from './types';
import { GroupCard } from './GroupCard';

interface Props {
  groups: Group[];
  members: Member[];
  isOwner: boolean;
  onEditGroup: (group: Group) => void;
  onDeleteGroup: (groupId: string) => void;
  onRemoveMemberFromGroup: (groupId: string, memberId: string) => void;
  onAddMemberToGroup: (groupId: string, memberId: string) => void;
}

export function GroupsTab({
  groups,
  members,
  isOwner,
  onEditGroup,
  onDeleteGroup,
  onRemoveMemberFromGroup,
  onAddMemberToGroup,
}: Props) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {groups.map((group) => (
          <GroupCard
            key={group.id}
            group={group}
            members={members}
            isOwner={isOwner}
            onEditGroup={onEditGroup}
            onDeleteGroup={onDeleteGroup}
            onRemoveMemberFromGroup={onRemoveMemberFromGroup}
            onAddMemberToGroup={onAddMemberToGroup}
          />
        ))}
        {groups.length === 0 && (
          <p className="text-sm text-muted-foreground col-span-3 py-8 text-center">No groups yet. Create one to get started.</p>
        )}
      </div>
    </div>
  );
}
