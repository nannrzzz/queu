import { useWorkspaceStore } from '@/store/useWorkspaceStore';

/**
 * Returns the singular and plural label for a meeting/event in the current workspace.
 * - personal workspace → "Event" / "Events"
 * - other workspace with custom label → that label / that label + "s"
 * - everything else → "Meeting" / "Meetings"
 */
export function useEventLabel(): { singular: string; plural: string } {
  const ws = useWorkspaceStore((s) => {
    const found = s.workspaces.find((w) => w.id === s.currentWorkspaceId);
    return found ?? s.workspaces[0];
  });

  if (!ws) return { singular: 'Meeting', plural: 'Meetings' };

  if (ws.type === 'personal') return { singular: 'Event', plural: 'Events' };

  if (ws.type === 'other' && ws.eventLabel) {
    const label = ws.eventLabel.trim();
    const plural = label.endsWith('s') ? label : `${label}s`;
    return { singular: label, plural };
  }

  return { singular: 'Meeting', plural: 'Meetings' };
}
