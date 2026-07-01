import type { Database } from '../../src/lib/database';
import { getClerkUser } from './auth.ts';
import { supabaseAdmin } from './supabase.ts';

type PublicTables = Database['public']['Tables'];
type TableName = keyof PublicTables;
type TableRow<T extends TableName> = PublicTables[T]['Row'];

interface AccountExportProfile {
  id: string;
  name?: string | null;
  email?: string | null;
  createdAt?: string | null;
  lastSignInAt?: string | null;
}

interface PersonalAccessTokenExportRow {
  id: string;
  name: string;
  token_prefix: string;
  workspace_id: string;
  scope: string | null;
  last_used_at: string | null;
  created_at: string;
  revoked_at: string | null;
}

interface UserIntegrationExportRow {
  user_id: string;
  provider: string;
  expires_at: string | null;
  metadata: unknown | null;
  updated_at: string | null;
  created_at: string | null;
}

interface QueryErrorShape {
  message: string;
}

export interface AccountDataExport {
  exported_at: string;
  user_id: string;
  profile: AccountExportProfile;
  account_billing: TableRow<'account_billing'> | null;
  workspaces_owned: TableRow<'workspaces'>[];
  workspace_memberships: TableRow<'workspace_members'>[];
  projects: TableRow<'projects'>[];
  tasks: TableRow<'tasks'>[];
  meetings: TableRow<'meetings'>[];
  notes: TableRow<'notes'>[];
  brain_dump_sessions: TableRow<'brain_dump_sessions'>[];
  brain_dump_items: TableRow<'brain_dump_items'>[];
  ai_conversations: TableRow<'ai_conversations'>[];
  ai_messages: TableRow<'ai_messages'>[];
  feedback: TableRow<'feedback'>[];
  notifications: TableRow<'notifications'>[];
  integrations: UserIntegrationExportRow[];
  templates: TableRow<'user_templates'>[];
  flags: TableRow<'user_flags'>[];
  changelog_seen: TableRow<'user_changelog_seen'>[];
  calendar_selections: TableRow<'user_calendar_selections'>[];
  personal_access_tokens: PersonalAccessTokenExportRow[];
  _warnings?: string[];
}

const ACCOUNT_BILLING_USER_KEY: keyof TableRow<'account_billing'> = 'user_id';
const WORKSPACES_OWNER_KEY: keyof TableRow<'workspaces'> = 'owner_id';
const WORKSPACE_MEMBERS_USER_KEY: keyof TableRow<'workspace_members'> = 'user_id';
const NOTES_USER_KEY: keyof TableRow<'notes'> = 'user_id';
const BRAIN_DUMP_SESSIONS_USER_KEY: keyof TableRow<'brain_dump_sessions'> = 'user_id';
const AI_CONVERSATIONS_USER_KEY: keyof TableRow<'ai_conversations'> = 'user_id';
const FEEDBACK_USER_KEY: keyof TableRow<'feedback'> = 'user_id';
const NOTIFICATIONS_USER_KEY: keyof TableRow<'notifications'> = 'user_id';
const USER_INTEGRATIONS_USER_KEY: keyof TableRow<'user_integrations'> = 'user_id';
const USER_TEMPLATES_USER_KEY: keyof TableRow<'user_templates'> = 'user_id';
const USER_FLAGS_USER_KEY: keyof TableRow<'user_flags'> = 'user_id';
const USER_CHANGELOG_SEEN_USER_KEY: keyof TableRow<'user_changelog_seen'> = 'user_id';
const USER_CALENDAR_SELECTIONS_USER_KEY: keyof TableRow<'user_calendar_selections'> = 'user_id';
const PERSONAL_ACCESS_TOKENS_USER_KEY: keyof TableRow<'personal_access_tokens'> = 'user_id';
const PROJECTS_USER_KEY: keyof TableRow<'projects'> = 'user_id';
const TASKS_USER_KEY: keyof TableRow<'tasks'> = 'user_id';
const MEETINGS_USER_KEY: keyof TableRow<'meetings'> = 'user_id';
const BRAIN_DUMP_ITEMS_SESSION_KEY: keyof TableRow<'brain_dump_items'> = 'session_id';
const AI_MESSAGES_CONVERSATION_KEY: keyof TableRow<'ai_messages'> = 'conversation_id';

function formatAsIso(value: unknown): string | null {
  if (!(typeof value === 'string' || typeof value === 'number' || value instanceof Date)) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function toWarning(label: string, reason: unknown): string {
  const message = reason instanceof Error ? reason.message : String(reason);
  return `${label}: ${message}`;
}

async function safeArrayQuery<T>(
  label: string,
  warnings: string[],
  query: () => Promise<{ data: T[] | null; error: QueryErrorShape | null }>
): Promise<T[]> {
  try {
    const { data, error } = await query();
    if (error) {
      warnings.push(toWarning(label, error.message));
      return [];
    }
    return data ?? [];
  } catch (err) {
    warnings.push(toWarning(label, err));
    return [];
  }
}

async function safeSingleQuery<T>(
  label: string,
  warnings: string[],
  query: () => Promise<{ data: T | null; error: QueryErrorShape | null }>
): Promise<T | null> {
  try {
    const { data, error } = await query();
    if (error) {
      warnings.push(toWarning(label, error.message));
      return null;
    }
    return data;
  } catch (err) {
    warnings.push(toWarning(label, err));
    return null;
  }
}

export async function collectAccountData(userId: string): Promise<AccountDataExport> {
  const warnings: string[] = [];

  let profile: AccountExportProfile = { id: userId };
  try {
    const clerkUser = await getClerkUser(userId);
    if (clerkUser) {
      const firstName = clerkUser.firstName?.trim() ?? '';
      const lastName = clerkUser.lastName?.trim() ?? '';
      const fullName = `${firstName} ${lastName}`.trim();
      const email =
        clerkUser.emailAddresses.find((entry) => entry.id === clerkUser.primaryEmailAddressId)?.emailAddress ??
        clerkUser.emailAddresses[0]?.emailAddress ??
        null;

      profile = {
        id: clerkUser.id,
        name: fullName || null,
        email,
        createdAt: formatAsIso(clerkUser.createdAt),
        lastSignInAt: formatAsIso(clerkUser.lastSignInAt),
      };
    } else {
      warnings.push('profile: failed to load Clerk user, falling back to user id only');
    }
  } catch (err) {
    warnings.push(toWarning('profile', err));
  }

  const [
    account_billing,
    workspaces_owned,
    workspace_memberships,
    notes,
    brain_dump_sessions,
    ai_conversations,
    feedback,
    notifications,
    integrations,
    templates,
    flags,
    changelog_seen,
    calendar_selections,
    personal_access_tokens,
    projects,
    tasks,
    meetings,
  ] = await Promise.all([
    safeSingleQuery<TableRow<'account_billing'>>('account_billing', warnings, async () => (
      supabaseAdmin
        .from('account_billing')
        .select('*')
        .eq(ACCOUNT_BILLING_USER_KEY, userId)
        .maybeSingle()
    )),
    safeArrayQuery<TableRow<'workspaces'>>('workspaces', warnings, async () => (
      supabaseAdmin
        .from('workspaces')
        .select('*')
        .eq(WORKSPACES_OWNER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'workspace_members'>>('workspace_members', warnings, async () => (
      supabaseAdmin
        .from('workspace_members')
        .select('*')
        .eq(WORKSPACE_MEMBERS_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'notes'>>('notes', warnings, async () => (
      supabaseAdmin
        .from('notes')
        .select('*')
        .eq(NOTES_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'brain_dump_sessions'>>('brain_dump_sessions', warnings, async () => (
      supabaseAdmin
        .from('brain_dump_sessions')
        .select('*')
        .eq(BRAIN_DUMP_SESSIONS_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'ai_conversations'>>('ai_conversations', warnings, async () => (
      supabaseAdmin
        .from('ai_conversations')
        .select('*')
        .eq(AI_CONVERSATIONS_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'feedback'>>('feedback', warnings, async () => (
      supabaseAdmin
        .from('feedback')
        .select('*')
        .eq(FEEDBACK_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'notifications'>>('notifications', warnings, async () => (
      supabaseAdmin
        .from('notifications')
        .select('*')
        .eq(NOTIFICATIONS_USER_KEY, userId)
    )),
    safeArrayQuery<UserIntegrationExportRow>('user_integrations', warnings, async () => (
      supabaseAdmin
        .from('user_integrations')
        .select('user_id, provider, expires_at, metadata, updated_at, created_at')
        .eq(USER_INTEGRATIONS_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'user_templates'>>('user_templates', warnings, async () => (
      supabaseAdmin
        .from('user_templates')
        .select('*')
        .eq(USER_TEMPLATES_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'user_flags'>>('user_flags', warnings, async () => (
      supabaseAdmin
        .from('user_flags')
        .select('*')
        .eq(USER_FLAGS_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'user_changelog_seen'>>('user_changelog_seen', warnings, async () => (
      supabaseAdmin
        .from('user_changelog_seen')
        .select('*')
        .eq(USER_CHANGELOG_SEEN_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'user_calendar_selections'>>('user_calendar_selections', warnings, async () => (
      supabaseAdmin
        .from('user_calendar_selections')
        .select('*')
        .eq(USER_CALENDAR_SELECTIONS_USER_KEY, userId)
    )),
    safeArrayQuery<PersonalAccessTokenExportRow>('personal_access_tokens', warnings, async () => {
      const { data, error } = await supabaseAdmin
        .from('personal_access_tokens')
        .select('id, name, token_prefix, workspace_id, scope, last_used_at, created_at, revoked_at')
        .eq(PERSONAL_ACCESS_TOKENS_USER_KEY, userId);

      return {
        data: data as unknown as PersonalAccessTokenExportRow[] | null,
        error: error as QueryErrorShape | null,
      };
    }),
    safeArrayQuery<TableRow<'projects'>>('projects', warnings, async () => (
      supabaseAdmin
        .from('projects')
        .select('*')
        .eq(PROJECTS_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'tasks'>>('tasks', warnings, async () => (
      supabaseAdmin
        .from('tasks')
        .select('*')
        .eq(TASKS_USER_KEY, userId)
    )),
    safeArrayQuery<TableRow<'meetings'>>('meetings', warnings, async () => (
      supabaseAdmin
        .from('meetings')
        .select('*')
        .eq(MEETINGS_USER_KEY, userId)
    )),
  ]);

  const brainDumpSessionIds = brain_dump_sessions.map((row) => row.id);
  const aiConversationIds = ai_conversations.map((row) => row.id);

  const [brain_dump_items, ai_messages] = await Promise.all([
    brainDumpSessionIds.length > 0
      ? safeArrayQuery<TableRow<'brain_dump_items'>>('brain_dump_items', warnings, async () => (
        supabaseAdmin
          .from('brain_dump_items')
          .select('*')
          .in(BRAIN_DUMP_ITEMS_SESSION_KEY, brainDumpSessionIds)
      ))
      : Promise.resolve([] as TableRow<'brain_dump_items'>[]),
    aiConversationIds.length > 0
      ? safeArrayQuery<TableRow<'ai_messages'>>('ai_messages', warnings, async () => (
        supabaseAdmin
          .from('ai_messages')
          .select('*')
          .in(AI_MESSAGES_CONVERSATION_KEY, aiConversationIds)
      ))
      : Promise.resolve([] as TableRow<'ai_messages'>[]),
  ]);

  const exportData: AccountDataExport = {
    exported_at: new Date().toISOString(),
    user_id: userId,
    profile,
    account_billing,
    workspaces_owned,
    workspace_memberships,
    projects,
    tasks,
    meetings,
    notes,
    brain_dump_sessions,
    brain_dump_items,
    ai_conversations,
    ai_messages,
    feedback,
    notifications,
    integrations,
    templates,
    flags,
    changelog_seen,
    calendar_selections,
    personal_access_tokens,
  };

  if (warnings.length > 0) {
    exportData._warnings = warnings;
  }

  return exportData;
}
