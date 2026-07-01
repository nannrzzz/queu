export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = {
  Row: Row & Record<string, unknown>;
  Insert: Insert & Record<string, unknown>;
  Update: Update & Record<string, unknown>;
  Relationships: [];
};

interface WorkspaceRow {
  id: string;
  owner_id: string;
  name: string;
  type: 'work' | 'personal';
  color: string;
  member_count: number;
  created_at: string;
  user_id: string | null;
  event_label: string | null;
  home_widget_layout: Json[] | null;
  brain_dump_default_due: string | null;
  description: string | null;
}

interface WorkspaceMemberRow {
  id: string;
  workspace_id: string;
  user_id: string | null;
  name: string;
  email: string;
  avatar: string | null;
  status: string;
  joined_at: string;
  private_notes: string | null;
  role: string;
}

interface WorkspaceInviteRow {
  id: string;
  workspace_id: string;
  invite_token: string;
  email: string;
  name: string | null;
  invited_by: string;
  status: string;
  accepted_at: string | null;
  created_at: string;
  project_ids: string[] | null;
}

interface WorkspaceGroupRow {
  id: string;
  workspace_id: string;
  name: string;
  color: string;
  created_at: string;
}

interface WorkspaceMemberGroupRow {
  member_id: string;
  group_id: string;
}

interface KanbanColumnRow {
  id: string;
  workspace_id: string;
  name: string;
  status_key: string;
  color: string;
  position: number;
  is_default: boolean;
  created_at: string;
}

interface CategoryRow {
  id: string;
  workspace_id: string;
  name: string;
  color: string;
  description: string | null;
  created_at: string;
}

interface ProjectRow {
  id: string;
  workspace_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  color: string;
  status: string;
  created_at: string;
  user_id: string;
}

interface ProjectMemberRow {
  id: string;
  project_id: string;
  member_id: string;
  added_at: string;
}

interface ProjectGroupRow {
  id: string;
  project_id: string;
  group_id: string;
}

interface TaskAssigneeRow {
  id: string;
  task_id: string;
  assignee_user_id: string | null;
  member_id: string | null;
  status: 'pending' | 'accepted' | 'completed' | 'declined';
  assigned_at: string;
  creator_user_id: string | null;
  workspace_members?: { name: string; avatar: string | null } | null;
}

interface TaskRow {
  id: string;
  user_id: string;
  workspace_id: string;
  meeting_id: string | null;
  title: string;
  description: string | null;
  assigned_by_name: string | null;
  assigned_by_avatar: string | null;
  assignee_name: string | null;
  assignee_avatar: string | null;
  due_date: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'requested' | 'backlog' | 'not-started' | 'in-progress' | 'completed';
  category: string | null;
  project: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  is_sample: boolean;
  assigned_to_member_id: string | null;
  context_note: string | null;
  source_meeting_id: string | null;
  project_id: string | null;
  assignee_user_id: string | null;
  assignment_mode: 'shared' | 'delegated' | null;
  parent_task_id: string | null;
  task_assignees?: TaskAssigneeRow[];
}

interface MeetingRow {
  id: string;
  user_id: string;
  title: string;
  date_label: string;
  time_label: string;
  raw_start: string | null;
  project: string | null;
  project_color: string | null;
  is_past: boolean | null;
  attendees: Json[] | null;
  additional_attendees: number | null;
  calendar_id: string | null;
  created_at: string;
  updated_at: string;
  project_id: string | null;
  zoom_meeting_id: string | null;
  zoom_join_url: string | null;
  description: string | null;
  google_event_id: string | null;
  google_event_link: string | null;
  duration_minutes: number | null;
  recurrence: string | null;
  recurrence_end_date: string | null;
  category_id: string | null;
  brief_data: Json | null;
  brief_generated_at: string | null;
}

interface MeetingActivityRow {
  id: string;
  meeting_id: string;
  user_id: string;
  user_name: string;
  user_avatar: string | null;
  type: string;
  content: string;
  file_url: string | null;
  file_name: string | null;
  assigned_to_user_id: string | null;
  workspace_id: string | null;
  created_at: string;
}

interface MeetingActivityReactionRow {
  activity_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

interface MeetingRuleRow {
  id: string;
  user_id: string;
  workspace_id: string;
  target_workspace_id: string | null;
  name_pattern: string;
  project_id: string | null;
  created_at: string;
  projects?: { name: string; description: string | null } | null;
}

interface MeetingTaskRuleRow {
  id: string;
  user_id: string;
  workspace_id: string;
  name_pattern: string;
  is_active: boolean | null;
  created_at: string;
  meeting_task_templates?: MeetingTaskTemplateRow[];
}

interface MeetingTaskTemplateRow {
  id: string;
  rule_id: string;
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high';
  status_key: 'completed' | 'requested' | 'backlog' | 'not-started' | 'in-progress';
  assignee_member_id: string | null;
  category_id: string | null;
  due_offset_days: number | null;
  due_time: string | null;
  position: number;
}

interface NotificationRow {
  id: string;
  user_id: string;
  actor_name: string;
  actor_avatar: string | null;
  type: string;
  meeting_id: string | null;
  meeting_title: string | null;
  content: string;
  is_read: boolean;
  created_at: string;
  metadata: Json | null;
}

interface UserTemplateRow {
  id: string;
  user_id: string;
  name: string;
  icon: string;
  description: string;
  default_duration: number;
  questions: string[];
  created_at: string;
  updated_at: string;
}

interface BrainDumpSessionRow {
  id: string;
  user_id: string;
  workspace_id: string;
  transcript: string;
  status: string;
  created_at: string;
}

interface BrainDumpItemRow {
  id: string;
  session_id: string;
  user_id: string;
  workspace_id: string;
  type: 'task' | 'note';
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high';
  due_date: string | null;
  committed: boolean;
  created_at: string;
  reviewed_at: string | null;
  review_action: string | null;
}

interface PersonalAccessTokenRow {
  id: string;
  user_id: string;
  workspace_id: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface McpAuditLogRow {
  id: string;
  token_id: string;
  user_id: string;
  workspace_id: string;
  tool_name: string;
  args: Json | null;
  result_status: string;
  error_message: string | null;
  duration_ms: number | null;
  created_at: string;
}

interface AiSuggestionAuditRow {
  id: string;
  user_id: string;
  workspace_id: string;
  source: 'brain_dump' | 'debrief' | 'pre_meeting';
  source_id: string | null;
  suggestion: string;
  action: 'accepted' | 'rejected' | 'edited';
  created_at: string;
}

interface AiConversationRow {
  id: string;
  user_id: string;
  workspace_id: string | null;
  scope: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

interface AiMessageRow {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  created_at: string;
}

interface OAuthClientRow {
  id: string;
  client_id: string;
  client_secret_hash: string | null;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: string;
  scope: string;
  software_id: string | null;
  software_version: string | null;
  logo_uri: string | null;
  client_uri: string | null;
  registration_access_token_hash: string | null;
  created_at: string;
}

interface OAuthAuthorizationCodeRow {
  id: string;
  code: string;
  client_id: string;
  user_id: string;
  workspace_id: string;
  redirect_uri: string;
  scope: string;
  code_challenge: string;
  code_challenge_method: string;
  expires_at: string;
  used_at: string | null;
  access_token_id: string | null;
  refresh_token_id: string | null;
  created_at: string;
}

interface OAuthAccessTokenRow {
  id: string;
  token_hash: string;
  client_id: string;
  user_id: string;
  workspace_id: string;
  scope: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

interface OAuthRefreshTokenRow {
  id: string;
  token_hash: string;
  client_id: string;
  user_id: string;
  workspace_id: string;
  scope: string;
  expires_at: string;
  revoked_at: string | null;
  rotated_to: string | null;
  parent_token_id: string | null;
  created_at: string;
}

interface OAuthStateRow {
  state: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

interface UserIntegrationRow {
  user_id: string;
  provider: string;
  access_token: string | null;
  refresh_token: string | null;
  expires_at: string | null;
  metadata: Json | null;
  updated_at: string | null;
  created_at: string | null;
}

interface WorkspaceInviteRow {
  id: string;
  workspace_id: string;
  invite_token: string;
  email: string;
  name: string | null;
  invited_by: string;
  status: string;
  accepted_at: string | null;
  created_at: string;
  project_ids: string[] | null;
}

interface MeetingInviteRow {
  id: string;
  meeting_id: string;
  invited_by: string;
  email: string;
  name: string | null;
  status: 'pending' | 'accepted' | 'declined';
  invite_token: string;
  user_id: string | null;
  is_queu_user: boolean | null;
  created_at: string;
  updated_at: string | null;
}

interface FeedbackRow {
  id: string;
  user_id: string;
  user_email: string | null;
  user_name: string | null;
  type: string;
  title: string;
  description: string | null;
  status: string;
  created_at: string;
}

interface FeatureFlagRow {
  name: string;
  enabled: boolean;
  description: string | null;
}

interface FathomImportRow {
  id: string;
  user_id: string;
  fathom_recording_id: number | null;
  title: string;
  summary_markdown: string | null;
  transcript_text: string | null;
  fathom_url: string | null;
  meeting_url: string | null;
  share_url: string | null;
  recorded_at: string | null;
  matched_meeting_id: string | null;
  workspace_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

interface FathomActionSuggestionRow {
  id: string;
  import_id: string;
  user_id: string;
  title: string;
  assignee_name: string | null;
  playback_url: string | null;
  source_timestamp: string | null;
  completed: boolean;
  status: string;
  accepted_task_id: string | null;
  created_at: string;
}

interface UserFlagRow {
  user_id: string;
  feature: string;
  enabled: boolean;
}

interface WaitlistRow {
  id: string;
  name: string;
  email: string;
  invited: boolean;
  invited_at: string | null;
  created_at: string;
}

interface UserChangelogSeenRow {
  user_id: string;
  last_seen_version: string;
  updated_at: string;
}

interface UserCalendarSelectionsRow {
  user_id: string;
  calendar_ids: string[];
  updated_at: string;
}

interface NoteShareRow {
  id: string;
  note_id: string;
  shared_type: 'member' | 'group';
  shared_with_id: string;
  created_at: string;
}

interface BetaInviteRow {
  id: string;
  email: string;
  invited_by: string;
  accepted: boolean;
  accepted_at: string | null;
  created_at: string;
  name: string | null;
}

interface MeetingDebriefRow {
  id: string;
  meeting_id: string;
  user_id: string;
  workspace_id: string;
  entry_type: 'notes' | 'topics' | 'ai';
  status: string;
  source: string;
  raw_input: string | null;
  topics: Json[] | null;
  broad_summary: string | null;
  open_loops: Json[] | null;
  action_items: Json[] | null;
  created_at: string;
  updated_at: string;
}

interface WorkspaceActivityRow {
  id: string;
  workspace_id: string;
  actor_user_id: string;
  actor_name: string;
  actor_avatar: string | null;
  event_type: string;
  entity_id: string | null;
  project_id: string | null;
  entity_title: string | null;
  detail: string | null;
  created_at: string;
}

interface NotesRow {
  id: string;
  user_id: string;
  workspace_id: string;
  meeting_id: string | null;
  type: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  is_pinned: boolean;
  is_sample: boolean;
  visibility: string;
  project_id: string | null;
  category: string | null;
}

interface AccountBillingRow {
  user_id: string;
  tier: 'free' | 'pro' | 'professional';
  plan_status: 'active' | 'past_due' | 'canceled' | 'trialing' | 'incomplete' | 'incomplete_expired' | 'unpaid';
  workspace_quota: number;
  ai_workspace_quota: number;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan_renewed_at: string | null;
  plan_renews_at: string | null;
  trial_used_at: string | null;
  created_at: string;
  updated_at: string;
}

interface WorkspaceAiStateRow {
  workspace_id: string;
  ai_enabled: boolean;
  ai_messages_this_period: number;
  ai_period_started_at: string;
  last_auto_prep_at: string | null;
  updated_at: string;
}

interface StripeEventRow {
  id: string;
  type: string;
  workspace_id: string | null;
  customer_id: string | null;
  subscription_id: string | null;
  payload: Json;
  received_at: string;
  processed_at: string | null;
}

export interface Database {
  public: {
    Tables: {
      account_billing: Table<AccountBillingRow>;
      beta_invites: Table<BetaInviteRow>;
      brain_dump_items: Table<BrainDumpItemRow>;
      brain_dump_sessions: Table<BrainDumpSessionRow>;
      categories: Table<CategoryRow>;
      ai_conversations: Table<AiConversationRow>;
      ai_messages: Table<AiMessageRow>;
      ai_suggestion_audit: Table<AiSuggestionAuditRow>;
      fathom_imports: Table<FathomImportRow>;
      fathom_action_suggestions: Table<FathomActionSuggestionRow>;
      feature_flags: Table<FeatureFlagRow>;
      feedback: Table<FeedbackRow>;
      kanban_columns: Table<KanbanColumnRow>;
      meeting_activity: Table<MeetingActivityRow>;
      meeting_activity_reactions: Table<MeetingActivityReactionRow>;
      meeting_debrief: Table<MeetingDebriefRow>;
      meeting_invites: Table<MeetingInviteRow>;
      meeting_rules: Table<MeetingRuleRow>;
      meeting_task_rules: Table<MeetingTaskRuleRow>;
      meeting_task_templates: Table<MeetingTaskTemplateRow>;
      meetings: Table<MeetingRow>;
      mcp_audit_log: Table<McpAuditLogRow>;
      notes: Table<NotesRow>;
      note_shares: Table<NoteShareRow>;
      notifications: Table<NotificationRow>;
      oauth_access_tokens: Table<OAuthAccessTokenRow>;
      oauth_authorization_codes: Table<OAuthAuthorizationCodeRow>;
      oauth_clients: Table<OAuthClientRow>;
      oauth_refresh_tokens: Table<OAuthRefreshTokenRow>;
      oauth_state: Table<OAuthStateRow>;
      personal_access_tokens: Table<PersonalAccessTokenRow>;
      project_groups: Table<ProjectGroupRow>;
      project_members: Table<ProjectMemberRow>;
      projects: Table<ProjectRow>;
      task_assignees: Table<TaskAssigneeRow>;
      tasks: Table<TaskRow>;
      user_changelog_seen: Table<UserChangelogSeenRow>;
      user_calendar_selections: Table<UserCalendarSelectionsRow>;
      user_flags: Table<UserFlagRow>;
      user_integrations: Table<UserIntegrationRow>;
      user_templates: Table<UserTemplateRow>;
      waitlist: Table<WaitlistRow>;
      workspace_groups: Table<WorkspaceGroupRow>;
      workspace_invites: Table<WorkspaceInviteRow>;
      workspace_member_groups: Table<WorkspaceMemberGroupRow>;
      workspace_members: Table<WorkspaceMemberRow>;
      workspace_activity: Table<WorkspaceActivityRow>;
      workspace_ai_state: Table<WorkspaceAiStateRow>;
      workspaces: Table<WorkspaceRow>;
      stripe_events: Table<StripeEventRow>;
    };
    Views: Record<string, never>;
    Functions: {
      increment_ai_messages: {
        Args: { p_workspace_id: string };
        Returns: number;
      };
      increment_ai_messages_by: {
        Args: { p_workspace_id: string; p_count: number };
        Returns: number;
      };
      set_workspace_ai_enabled: {
        Args: { p_workspace_id: string; p_enabled: boolean };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
