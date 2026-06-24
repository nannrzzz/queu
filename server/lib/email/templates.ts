import { renderEmailLayout } from './layout.ts';

export interface MeetingInviteData {
  toName?: string; inviterName: string; meetingTitle: string;
  meetingDate: string; meetingTime: string; ctaUrl: string; ctaLabel?: string;
}
export function meetingInviteEmail(d: MeetingInviteData): { subject: string; html: string } {
  const body = `
    <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">Hi${d.toName ? ` ${d.toName}` : ''},</p>
    <p style="margin:0 0 28px;color:#111827;font-size:16px;line-height:1.6;"><strong>${d.inviterName}</strong> invited you to <strong>${d.meetingTitle}</strong> on <strong>${d.meetingDate}</strong> at <strong>${d.meetingTime}</strong>.<br><br>Create a free Queu account to see the meeting agenda, prep notes, and action items.</p>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:20px 24px;margin-bottom:28px;">
      <p style="margin:0 0 4px;font-size:18px;font-weight:700;color:#111827;">${d.meetingTitle}</p>
      <p style="margin:0;font-size:14px;color:#6b7280;">📅 ${d.meetingDate} &nbsp;·&nbsp; 🕐 ${d.meetingTime}</p>
    </div>`;
  return {
    subject: `${d.inviterName} invited you to ${d.meetingTitle}`,
    html: renderEmailLayout({ heading: 'Meeting Invitation', bodyHtml: body, cta: { label: d.ctaLabel ?? 'View Meeting', url: d.ctaUrl }, previewText: `${d.inviterName} invited you to ${d.meetingTitle}` }),
  };
}

export interface WorkspaceInviteData {
  toName?: string; inviterName: string; workspaceName: string; ctaUrl: string;
}
export function workspaceInviteEmail(d: WorkspaceInviteData): { subject: string; html: string } {
  const body = `
    <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">Hi${d.toName ? ` ${d.toName}` : ''},</p>
    <p style="margin:0 0 28px;color:#111827;font-size:16px;line-height:1.6;"><strong>${d.inviterName}</strong> invited you to join the <strong>${d.workspaceName}</strong> workspace on Queu — shared meetings, tasks, and prep in one place.</p>`;
  return {
    subject: `${d.inviterName} invited you to ${d.workspaceName} on Queu`,
    html: renderEmailLayout({ heading: 'Workspace Invitation', bodyHtml: body, cta: { label: 'Join Workspace', url: d.ctaUrl }, previewText: `Join ${d.workspaceName} on Queu` }),
  };
}

export interface TrialEndingData {
  toName?: string; endDate: string; billingUrl: string;
}
export function trialEndingEmail(d: TrialEndingData): { subject: string; html: string } {
  const body = `
    <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">Hi${d.toName ? ` ${d.toName}` : ''},</p>
    <p style="margin:0 0 28px;color:#111827;font-size:16px;line-height:1.6;">Your Queu trial ends on <strong>${d.endDate}</strong>. Add a payment method to keep your workspaces, AI prep, and integrations running without interruption.</p>`;
  return {
    subject: `Your Queu trial ends ${d.endDate}`,
    html: renderEmailLayout({ heading: 'Your trial is ending', bodyHtml: body, cta: { label: 'Manage Billing', url: d.billingUrl }, previewText: `Your Queu trial ends ${d.endDate}` }),
  };
}

export interface EmailPreviewEntry { id: string; label: string; subject: string; html: string; }
export function getEmailPreviews(): EmailPreviewEntry[] {
  const meeting = meetingInviteEmail({ toName: 'Alex', inviterName: 'Jared Nolan', meetingTitle: 'Q3 Roadmap Sync', meetingDate: 'Thu, Jun 26', meetingTime: '2:00 PM CDT', ctaUrl: 'https://www.queu.app' });
  const workspace = workspaceInviteEmail({ toName: 'Alex', inviterName: 'Jared Nolan', workspaceName: 'REPP Ops', ctaUrl: 'https://www.queu.app' });
  const trial = trialEndingEmail({ toName: 'Alex', endDate: 'Jun 30, 2026', billingUrl: 'https://www.queu.app' });
  return [
    { id: 'meeting-invite', label: 'Meeting Invitation', subject: meeting.subject, html: meeting.html },
    { id: 'workspace-invite', label: 'Workspace Invitation', subject: workspace.subject, html: workspace.html },
    { id: 'trial-ending', label: 'Trial Ending', subject: trial.subject, html: trial.html },
  ];
}
