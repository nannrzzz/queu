import { Calendar, CheckSquare, ChevronDown, ChevronUp, Edit, Link, Mail, MoreVertical, NotebookPen, Pencil, ShieldCheck, Square, Trash2, User } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { getInitials } from '@/lib/initials';
import { relativeShort } from '@/lib/relativeTime';
import type { Member, Group, ProjectOption } from './types';

interface Props {
  member: Member;
  groups: Group[];
  projects: ProjectOption[];
  meetings: Array<any>;
  isOwner: boolean;
  isDuplicate: boolean;
  resending: boolean;
  expandedMeetingHistoryId: string | null;
  bulkMode?: boolean;
  selected?: boolean;
  onOpenDetail?: () => void;
  onToggleSelect?: (id: string) => void;
  onToggleMeetingHistory: (memberId: string) => void;
  onEditMember: (member: Member) => void;
  onResendInvite: (member: Member) => void;
  onCopyInviteLink?: (member: Member) => void;
  onDeleteMember: (memberId: string) => void;
  onToggleMemberRole: (member: Member) => void;
  onToggleMemberGroup: (memberId: string, groupId: string, currentlyIn: boolean) => void;
  onToggleMemberProject: (memberId: string, projectId: string, currentlyIn: boolean) => void;
}

function getStatusColor(status: Member['status']) {
  switch (status) {
    case 'active': return 'bg-green-500/15 text-green-400';
    case 'pending': return 'bg-yellow-500/15 text-yellow-400';
    case 'inactive': return 'bg-muted text-foreground';
    default: return 'bg-muted text-foreground';
  }
}

export function MemberCard({
  member,
  groups,
  projects,
  meetings,
  isOwner,
  isDuplicate,
  resending,
  expandedMeetingHistoryId,
  bulkMode = false,
  selected = false,
  onOpenDetail,
  onToggleSelect,
  onToggleMeetingHistory,
  onEditMember,
  onResendInvite,
  onCopyInviteLink,
  onDeleteMember,
  onToggleMemberRole,
  onToggleMemberGroup,
  onToggleMemberProject,
}: Props) {
  const sharedMeetings = meetings.filter((m) =>
    m.attendees.some((a: any) => a.name.toLowerCase() === member.name.toLowerCase()) ||
    (member.email && m.attendees.some((a: any) =>
      'email' in a && (a as { email?: string }).email?.toLowerCase() === member.email.toLowerCase()
    ))
  ).sort((a, b) => new Date(b.rawStart ?? 0).getTime() - new Date(a.rawStart ?? 0).getTime());
  const isOpen = expandedMeetingHistoryId === member.id;

  const handleCardClick = () => {
    if (bulkMode) {
      onToggleSelect?.(member.id);
      return;
    }
    onOpenDetail?.();
  };

  return (
    <Card
      className={`p-6 ${bulkMode || onOpenDetail ? 'cursor-pointer' : ''} ${selected ? 'ring-2 ring-primary' : ''}`}
      onClick={handleCardClick}
    >
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          {bulkMode ? (
            <div className="mt-0.5 text-primary">
              {selected ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
            </div>
          ) : null}
          <Avatar className="w-12 h-12">
            <AvatarImage src={member.avatar ?? undefined} alt={member.name} />
            <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
          </Avatar>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="font-medium text-foreground">{member.name}</h3>
              {member.private_notes && (
                <button
                  title="Private notes"
                  onClick={(e) => { e.stopPropagation(); onEditMember(member); }}
                  className="text-muted-foreground hover:text-primary transition-colors"
                >
                  <NotebookPen className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm text-muted-foreground">{member.email}</p>
              {isDuplicate && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-pointer"
                  title="Duplicate entry — click to remove this one"
                  onClick={(e) => { e.stopPropagation(); if (isOwner) onDeleteMember(member.id); }}
                >
                  ⚠ Duplicate
                </span>
              )}
            </div>
          </div>
        </div>

        {!bulkMode && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="w-8 h-8 p-0" onClick={(e) => e.stopPropagation()}>
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onEditMember(member); }}>
                <Edit className="w-4 h-4 mr-2" />
                Edit Member
              </DropdownMenuItem>
              {member.status === 'pending' && (
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onResendInvite(member); }} disabled={resending}>
                  <Mail className="w-4 h-4 mr-2" />
                  {resending ? 'Sending…' : 'Resend Invite'}
                </DropdownMenuItem>
              )}
              {member.status === 'pending' && onCopyInviteLink && (
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onCopyInviteLink(member); }}>
                  <Link className="w-4 h-4 mr-2" />
                  Copy invite link
                </DropdownMenuItem>
              )}
              <DropdownMenuItem className="text-red-600" onClick={(e) => { e.stopPropagation(); onDeleteMember(member.id); }}>
                <Trash2 className="w-4 h-4 mr-2" />
                Remove Member
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Status</span>
          <Badge variant="secondary" className={getStatusColor(member.status)}>
            {member.status}
          </Badge>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Role</span>
          {member.role === 'owner' ? (
            <Badge variant="secondary" className="bg-primary/10 text-primary">
              <ShieldCheck className="w-3 h-3 mr-1" />Owner
            </Badge>
          ) : isOwner ? (
            <button
              onClick={(e) => { e.stopPropagation(); onToggleMemberRole(member); }}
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
                    onClick={(e) => { e.stopPropagation(); onToggleMemberGroup(member.id, group.id, inGroup); }}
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

        <div className="space-y-2">
          <span className="text-sm text-muted-foreground">Projects</span>
          {projects.length === 0 ? (
            <p className="text-xs text-muted-foreground/50 italic">No projects yet — create one in Projects.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {projects.map((project) => {
                const hasAccess = member.projects.includes(project.id);
                return isOwner ? (
                  <button
                    key={project.id}
                    onClick={(e) => { e.stopPropagation(); onToggleMemberProject(member.id, project.id, hasAccess); }}
                    title={hasAccess ? `Revoke access to ${project.name}` : `Grant access to ${project.name}`}
                    className={`inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full border transition-colors ${
                      hasAccess
                        ? 'border-transparent bg-primary/10 text-primary font-medium'
                        : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
                    }`}
                  >
                    <div className={`w-2 h-2 ${project.color} rounded-full flex-shrink-0`} />
                    {project.name}
                    {hasAccess && <span className="text-primary/60 font-bold leading-none">✓</span>}
                  </button>
                ) : hasAccess ? (
                  <Badge key={project.id} variant="outline" className="text-xs">
                    <div className={`w-2 h-2 ${project.color} rounded-full mr-1`} />
                    {project.name}
                  </Badge>
                ) : null;
              })}
            </div>
          )}
        </div>

        <div className="text-xs text-muted-foreground pt-2 border-t">
          Joined {relativeShort(member.joined_at)}
        </div>

        <div className="pt-2 border-t">
          <button
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors w-full"
            onClick={(e) => { e.stopPropagation(); onToggleMeetingHistory(member.id); }}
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
      </div>
    </Card>
  );
}
