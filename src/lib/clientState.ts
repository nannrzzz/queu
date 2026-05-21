import { usePreferencesStore } from '@/store/usePreferencesStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { scopedClientKey, setPersistedClientUserId } from './clientStateScope';

const RAW_SESSION_KEYS = [
  'queu-screen',
  'queu-meeting-id',
  'queu_pending_workspace_invite',
  'queu_personal_workspace_id',
  'queu_personal_workspace_name',
  'queu_personal_workspace_setup',
  'queu_personal_workspace_seen',
  'queu_personal_nudge_shown',
];

const RAW_LOCAL_KEYS = [
  'queu:selected-calendars',
  'queu-cmdk-recent',
  'queu:daily-brief',
  'queu_personal_nudge_dismissed',
];

const LOCAL_PREFIXES_TO_CLEAR = [
  'queu:quickcopy-recents:',
  'queu:quickcopy-usage:',
];

export function clearPersistedClientState(userId?: string) {
  const scopedUserId = userId ?? useUserStore.getState().user.id;

  useUserStore.persist.clearStorage();
  usePreferencesStore.persist.clearStorage();
  useTaskStore.persist.clearStorage();
  useMeetingStore.persist.clearStorage();
  useWorkspaceStore.persist.clearStorage();

  useUserStore.setState({ user: { id: '', name: '', email: '', avatar: '' } });
  usePreferencesStore.setState({
    confettiOnComplete: true,
    tasksDefaultView: 'kanban',
    pinnedTaskIds: [],
    digestSchedule: { enabled: false, day: 'monday', time: '08:00' },
    defaultWorkspaceId: null,
  });
  useTaskStore.setState({ tasks: [], isLoaded: false });
  useMeetingStore.setState({ meetings: [], isLoaded: false });
  useWorkspaceStore.setState({ workspaces: [], currentWorkspaceId: '', isLoaded: false });

  const scopedLocalKeys = [
    scopedClientKey('queu-selected-calendars', scopedUserId),
    scopedClientKey('queu-cmdk-recent', scopedUserId),
    scopedClientKey('queu-daily-brief', scopedUserId),
  ];

  for (const key of [...RAW_SESSION_KEYS, ...scopedLocalKeys]) {
    sessionStorage.removeItem(key);
  }
  for (const key of RAW_LOCAL_KEYS) {
    localStorage.removeItem(key);
  }
  for (let i = localStorage.length - 1; i >= 0; i -= 1) {
    const key = localStorage.key(i);
    if (key && LOCAL_PREFIXES_TO_CLEAR.some((prefix) => key.startsWith(prefix))) {
      localStorage.removeItem(key);
    }
  }

  delete (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token;
  setPersistedClientUserId('');
}

export async function rehydratePersistedClientState() {
  await Promise.all([
    useUserStore.persist.rehydrate(),
    usePreferencesStore.persist.rehydrate(),
    useTaskStore.persist.rehydrate(),
    useMeetingStore.persist.rehydrate(),
    useWorkspaceStore.persist.rehydrate(),
  ]);
}

