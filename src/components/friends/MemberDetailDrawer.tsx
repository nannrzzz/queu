import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Edit2, Mail, ShieldCheck, Trash2, User, X } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { getInitials } from '@/lib/initials';
import { relativeShort } from '@/lib/relativeTime';
import type { Group, Member } from './types';

interface MemberDetailDrawerProps {
  member: Member | null;
  isOwner: boolean;
  currentUserId: string;
  groups: Group[];
  meetings: Array<any>;
  onClose: () => void;
  onEdit: (member: Member) => void;
  onRemove: (member: Member) => void;
  onLeaveWorkspace?: () => void;
  workspaceName: string;
  onToggleGroup: (memberId: string, groupId: string, currentlyIn: boolean) => void;
  onUpdateMember: (id: string, updates: Partial<Member>) => Promise<void>;
}

function statusClass(status: Member['status']) {
  switch (status) {
    case 'active': return 'bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/20';
    case 'pending': return 'bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/20';
    case 'inactive': return 'bg-muted text-muted-foreground border-border';
    default: return 'bg-muted text-muted-foreground border-border';
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-3 border-b border-border/60 last:border-0">
      <div className="text-xs font-medium text-muted-foreground mb-1.5">{label}</div>
      {children}
    </div>
  );
}

export function MemberDetailDrawer({
  member,
  isOwner,
  currentUserId,
  groups,
  meetings,
  onClose,
  onEdit,
  onRemove,
  onLeaveWorkspace,
  workspaceName,
  onToggleGroup,
  onUpdateMember,
}: MemberDetailDrawerProps) {
  const [expandedMeetings, setExpandedMeetings] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (!member) return;
    setExpandedMeetings(false);
    setNotesDraft(member.private_notes ?? '');
  }, [member]);

  const sharedMeetings = useMemo(() => {
    if (!member) return [];
    return meetings
      .filter((meeting) => {
        const attendees = Array.isArray(meeting.attendees) ? meeting.attendees : [];
        return attendees.some((attendee: any) => {
          const attendeeName = (attendee?.name ?? '').toLowerCase();
          const attendeeEmail = (attendee?.email ?? '').toLowerCase();
          return attendeeName === member.name.toLowerCase() || attendeeEmail === member.email.toLowerCase();
        });
      })
      .sort((a, b) => new Date(b.rawStart ?? b.date ?? 0).getTime() - new Date(a.rawStart ?? a.date ?? 0).getTime());
  }, [member, meetings]);

  // Save private notes on blur (see handleSaveNotes below).
  // Previously this effect debounced on every keystroke, but combined with the
  // onBlur handler it produced a loop of "Private notes saved" toasts whenever
  // the parent re-rendered with a new `member` reference.


  if (!member) return null;

  const isSelf = member.id === currentUserId || member.user_id === currentUserId;
  const canEditRole = isOwner && member.role !== 'owner' && !isSelf;
  const canEditStatus = isOwner && member.role !== 'owner';
  const canEditNotes = isOwner;

  const handleCopyEmail = async () => {
    await navigator.clipboard.writeText(member.email);
    toast.success('Email copied');
  };

  const handleSaveNotes = async () => {
    if (!canEditNotes) return;
    const next = notesDraft.trim() ? notesDraft : null;
    const prev = member.private_notes ?? null;
    if (next === prev) return; // no-op: don't toast if nothing changed
    await onUpdateMember(member.id, { private_notes: next });
    toast.success('Private notes saved');
  };

  const handleRoleChange = async (value: string) => {
    const nextRole = value as Member['role'];
    if (nextRole === member.role) return;
    await onUpdateMember(member.id, { role: nextRole });
    toast.success('Role updated');
  };

  const handleStatusChange = async (value: string) => {
    const nextStatus = value as Member['status'];
    if (nextStatus === member.status) return;
    await onUpdateMember(member.id, { status: nextStatus });
    toast.success('Status updated');
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm" onClick={onClose} />

      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-md bg-card border-l border-border shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between p-5 border-b border-border/70">
        <div className="flex items-start gap-3 flex-1 min-w-0">
            <Avatar className="w-12 h-12">
              <AvatarImage src={member.avatar ?? undefined} alt={member.name} />
              <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold leading-snug text-foreground">{member.name}</h2>
                <Badge variant="secondary" className={statusClass(member.status)}>{member.status}</Badge>
                {member.role === 'owner' ? (
                  <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20"><ShieldCheck className="w-3 h-3 mr-1" />Owner</Badge>
                ) : (
                  <Badge variant="secondary" className={member.role === 'admin' ? 'bg-amber-500/10 text-amber-600 border-amber-500/20' : 'bg-muted text-muted-foreground border-border'}>
                    {member.role === 'admin' ? <><ShieldCheck className="w-3 h-3 mr-1" />Admin</> : <><User className="w-3 h-3 mr-1" />Member</>}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground mt-1 break-all">{member.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="ml-2 p-1 rounded hover:bg-muted transition-colors flex-shrink-0">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="rounded-lg border border-border/60 p-4 space-y-0">
            <Row label="Email">
              <div className="flex items-center gap-2">
                <span className="text-sm text-foreground break-all flex-1 min-w-0">{member.email}</span>
                <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => void handleCopyEmail()}>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />Copy
                </Button>
              </div>
            </Row>

            <Row label="Role">
              {canEditRole ? (
                <Select value={member.role} onValueChange={(value) => void handleRoleChange(value)}>
                  <SelectTrigger className="h-8 w-full text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="member">Member</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <div className="text-sm text-muted-foreground">{member.role === 'owner' ? 'Owner' : member.role}</div>
              )}
            </Row>

            <Row label="Status">
              {canEditStatus ? (
                <Select value={member.status} onValueChange={(value) => void handleStatusChange(value)}>
                  <SelectTrigger className="h-8 w-full text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <div className="text-sm text-muted-foreground capitalize">{member.status}</div>
              )}
            </Row>

            <Row label="Joined">
              <div className="text-sm text-foreground">{relativeShort(member.joined_at)}</div>
            </Row>

            <Row label="Groups">
              {groups.length === 0 ? (
                <p className="text-sm text-muted-foreground">No groups yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {groups.map((group) => {
                    const inGroup = member.groups.includes(group.id);
                    if (!isOwner) {
                      return inGroup ? (
                        <Badge key={group.id} variant="outline" className="text-xs">
                          <span className={`w-2 h-2 rounded-full mr-1.5 ${group.color}`} />
                          {group.name}
                        </Badge>
                      ) : null;
                    }
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => onToggleGroup(member.id, group.id, inGroup)}
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-full border transition-colors ${inGroup ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/40'}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${group.color}`} />
                        {group.name}
                        {inGroup && <Check className="w-3 h-3" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </Row>

            <Row label={`Shared meetings (${sharedMeetings.length})`}>
              <button
                type="button"
                className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
                onClick={() => setExpandedMeetings((open) => !open)}
              >
                {expandedMeetings ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {sharedMeetings.length === 1 ? '1 shared meeting' : `${sharedMeetings.length} shared meetings`}
              </button>
              {expandedMeetings && (
                <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-border">
                  {sharedMeetings.length === 0 ? (
                    <p className="text-xs text-muted-foreground/60">No shared meetings yet.</p>
                  ) : sharedMeetings.slice(0, 6).map((meeting) => (
                    <div key={meeting.id} className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{meeting.title}</span>
                      <span className="ml-1 text-muted-foreground/60">{meeting.date ?? relativeShort(meeting.rawStart ?? meeting.created_at ?? '')}</span>
                    </div>
                  ))}
                  {sharedMeetings.length > 6 && <p className="text-[10px] text-muted-foreground/50">+{sharedMeetings.length - 6} more</p>}
                </div>
              )}
            </Row>

            <Row label="Private notes">
              <Textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                onBlur={() => void handleSaveNotes()}
                disabled={!canEditNotes}
                placeholder="Add notes about this member…"
                className="min-h-28 text-sm"
              />
            </Row>
          </div>
        </div>

        <div className="p-4 border-t border-border/70 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => { onClose(); onEdit(member); }}>
            <Edit2 className="w-4 h-4 mr-2" />Edit details
          </Button>
          {isSelf && member.role !== 'owner' ? (
            <Button variant="destructive" className="flex-1" onClick={() => setConfirmLeave(true)}>
              Leave workspace
            </Button>
          ) : !isSelf ? (
            <Button variant="destructive" className="flex-1" onClick={() => setConfirmRemove(true)}>
              <Trash2 className="w-4 h-4 mr-2" />Remove
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        title="Remove this member?"
        description="They will lose access to this workspace."
        confirmLabel="Remove"
        destructive
        onConfirm={() => { setConfirmRemove(false); onRemove(member); onClose(); }}
        onCancel={() => setConfirmRemove(false)}
      />
      <ConfirmDialog
        open={confirmLeave}
        title={`Leave ${workspaceName}?`}
        description="You'll lose access to all tasks, notes, projects, and meetings in this workspace. Items you created will remain visible to other members but you won't be able to edit them. This cannot be undone."
        confirmLabel="Leave workspace"
        destructive
        onConfirm={() => { setConfirmLeave(false); onLeaveWorkspace?.(); onClose(); }}
        onCancel={() => setConfirmLeave(false)}
      />
    </>
  );
}
