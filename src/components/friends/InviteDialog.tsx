import { Mail } from 'lucide-react';
import { Button } from '../ui/button';
import { DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Textarea } from '../ui/textarea';
import type { Group } from './types';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: Group[];
  projects: { id: string; name: string }[];
  inviteEmail: string;
  setInviteEmail: (value: string) => void;
  inviteGroups: string[];
  setInviteGroups: (value: string[] | ((prev: string[]) => string[])) => void;
  inviteProjects: string[];
  setInviteProjects: (value: string[] | ((prev: string[]) => string[])) => void;
  onSendInvite: (emails: string[]) => void;
}

export function InviteDialog({
  open,
  onOpenChange,
  groups,
  projects,
  inviteEmail,
  setInviteEmail,
  inviteGroups,
  setInviteGroups,
  inviteProjects,
  setInviteProjects,
  onSendInvite,
}: Props) {
  const emails = inviteEmail
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const validEmails = emails.filter((email) => EMAIL_RE.test(email));
  const invalidCount = emails.length - validEmails.length;

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Invite New Member</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <div>
          <label className="text-sm font-medium mb-2 block">Email address(es)</label>
          <Textarea
            placeholder="colleague@example.com, teammate@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="min-h-28"
            autoFocus
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {validEmails.length} valid{invalidCount > 0 ? `, ${invalidCount} invalid` : ''}
            <span className="text-muted-foreground/60"> · Separate with commas, semicolons, or new lines</span>
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground/70">
            Their name will populate when they accept and sign up.
          </p>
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
        {projects.length > 0 && (
          <div>
            <label className="text-sm font-medium mb-2 block">Add to Projects (Optional)</label>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {projects.map((project) => (
                <label
                  key={project.id}
                  className="flex items-center gap-3 p-2 hover:bg-muted/30 rounded cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={inviteProjects.includes(project.id)}
                    onChange={(e) => {
                      if (e.target.checked) setInviteProjects([...inviteProjects, project.id]);
                      else setInviteProjects(inviteProjects.filter((id) => id !== project.id));
                    }}
                    className="rounded"
                  />
                  <span className="text-sm">{project.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="flex gap-2 pt-4">
          <Button onClick={() => onSendInvite(validEmails)} className="flex-1" disabled={validEmails.length === 0}>
            <Mail className="w-4 h-4 mr-2" />
            {validEmails.length > 1 ? `Send ${validEmails.length} invites` : 'Send Invite'}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        </div>
      </div>
    </DialogContent>
  );
}
