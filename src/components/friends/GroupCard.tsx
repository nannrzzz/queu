import { Edit, MoreVertical, Trash2, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { getInitials } from '@/lib/initials';
import type { Group, Member } from './types';

interface Props {
  group: Group;
  members: Member[];
  isOwner: boolean;
  onEditGroup: (group: Group) => void;
  onDeleteGroup: (groupId: string) => void;
  onRemoveMemberFromGroup: (groupId: string, memberId: string) => void;
  onAddMemberToGroup: (groupId: string, memberId: string) => void;
}

export function GroupCard({
  group,
  members,
  isOwner,
  onEditGroup,
  onDeleteGroup,
  onRemoveMemberFromGroup,
  onAddMemberToGroup,
}: Props) {
  const groupMembers = members.filter((m) => m.groups.includes(group.id));

  return (
    <Card className="p-6">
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
            <DropdownMenuItem onClick={() => onEditGroup(group)}>
              <Edit className="w-4 h-4 mr-2" />
              Edit Group
            </DropdownMenuItem>
            <DropdownMenuItem className="text-red-600" onClick={() => onDeleteGroup(group.id)}>
              <Trash2 className="w-4 h-4 mr-2" />
              Delete Group
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {group.description && <p className="text-sm text-muted-foreground mb-4">{group.description}</p>}

      <div className="flex flex-wrap gap-2 mb-3">
        {groupMembers.map((m) => (
          <div key={m.id} className="flex items-center gap-1.5 bg-muted/60 border border-border rounded-full pl-1 pr-2 py-1">
            <Avatar className="w-5 h-5 flex-shrink-0">
              <AvatarImage src={m.avatar ?? undefined} alt={m.name} />
              <AvatarFallback className="text-[9px]">{getInitials(m.name)}</AvatarFallback>
            </Avatar>
            <span className="text-xs font-medium text-foreground">{m.name}</span>
            {isOwner && (
              <button
                onClick={() => onRemoveMemberFromGroup(group.id, m.id)}
                className="text-muted-foreground/50 hover:text-red-500 transition-colors ml-0.5"
                title={`Remove ${m.name} from group`}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
        {groupMembers.length === 0 && <p className="text-xs text-muted-foreground/50 italic">No members yet.</p>}
      </div>

      {isOwner && (() => {
        const notInGroup = members.filter((m) => !m.groups.includes(group.id) && m.status === 'active');
        return notInGroup.length > 0 ? (
          <Select
            value=""
            onValueChange={(memberId) => {
              if (memberId) onAddMemberToGroup(group.id, memberId);
            }}
          >
            <SelectTrigger className="text-xs h-8">
              <SelectValue placeholder="Add a member…" />
            </SelectTrigger>
            <SelectContent>
              {notInGroup.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  <div className="flex items-center gap-2">
                    <Avatar className="w-5 h-5">
                      <AvatarImage src={m.avatar ?? undefined} />
                      <AvatarFallback className="text-[9px]">{getInitials(m.name)}</AvatarFallback>
                    </Avatar>
                    {m.name}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null;
      })()}
    </Card>
  );
}
