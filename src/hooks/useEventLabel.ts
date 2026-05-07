import { useWorkspaceStore } from '@/store/useWorkspaceStore';

/**
 * Returns the singular and plural label for a meeting/event in the current workspace.
 * - everything else → "Meeting" / "Meetings"
 */
export function useEventLabel(): { singular: string; plural: string } {
  const ws = useWorkspaceStore((s) => {
    const found = s.workspaces.find((w) => w.id === s.currentWorkspaceId);
    return found ?? s.workspaces[0];
  });

  if (!ws) return { singular: 'Meeting', plural: 'Meetings' };

  return { singular: 'Meeting', plural: 'Meetings' };
}
