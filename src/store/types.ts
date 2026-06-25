import type { HomeWidgetConfig } from '@/lib/homeWidgets';

export interface Attendee {
  id: string;
  name: string;
  avatar: string;
}

export interface MeetingBrief {
  keyContext: string[];
  openLoops: string[];
  attendeeFocus: Array<{ name: string; focus: string }>;
  suggestedAgenda: string[];
}

export interface Meeting {
  id: string;
  title: string;
  date: string;
  time: string;
  project: string;
  projectColor: string;
  attendees: Attendee[];
  additionalAttendees?: number;
  isPast: boolean;
  rawStart?: string;
  projectId?: string; // FK to projects.id
  zoomMeetingId?: string;
  zoomJoinUrl?: string;
  recurrence?: string; // none | daily | weekly | biweekly | monthly
  recurrenceEndDate?: string; // ISO date
  durationMinutes?: number;
  googleEventId?: string; // Google Calendar event ID for updates
  location?: string | null;
  description?: string | null;
  briefData?: MeetingBrief | null;
  briefGeneratedAt?: string | null;
}

export interface TaskAssignee {
  id: string;               // task_assignees.id
  taskId: string;
  assigneeUserId: string;   // Clerk user ID
  memberId?: string;        // workspace_members.id (nullable)
  name: string;             // denormalized for display
  avatar?: string;
  status: 'pending' | 'accepted' | 'completed' | 'declined';
  assignedAt: string;
}

export interface Task {
  id: string;
  user_id?: string;             // Clerk ID of task creator (for notifications)
  title: string;
  description?: string;
  assignedBy: {
    name: string;
    avatar: string;
  };
  dueDate: string;
  priority: 'low' | 'medium' | 'high';
  status: 'requested' | 'backlog' | 'not-started' | 'in-progress' | 'completed';
  category?: string;
  /** @deprecated Use projectId instead. Kept for backwards compat until all writes use projectId. */
  project?: string;
  projectId?: string;           // UUID FK to projects.id
  meetingId?: string;
  workspaceId?: string;
  updatedAt?: string;
  completedAt?: string;
  assignee?: {
    name: string;
    avatar: string;
  };
  // Multi-assignee fields
  assignmentMode?: 'shared' | 'delegated' | null;  // null = solo task
  parentTaskId?: string;        // set on delegated child tasks
  taskAssignees?: TaskAssignee[]; // hydrated from task_assignees table
  // Legacy single-assignee fields (deprecated — stop writing, keep reading)
  /** @deprecated Use taskAssignees instead */
  assignedToMemberId?: string;  // FK to workspace_members.id
  /** @deprecated Use taskAssignees instead */
  assigneeUserId?: string;      // Clerk user ID of assignee
  contextNote?: string;         // context for the assignee
  sourceMeetingId?: string;     // which meeting this task came from
}

export interface Workspace {
  id: string;
  ownerId?: string;
  name: string;
  type: 'work' | 'personal';
  color: string;
  memberCount: number;
  description?: string;
  /** Custom label for meetings/events. Derived automatically for personal ("Event"),
   *  manually set for other types via the custom terminology field. */
  eventLabel?: string;
  brainDumpDefaultDue?: 'none' | 'today' | 'tomorrow' | 'this_week' | 'next_week';
  homeWidgetLayout?: HomeWidgetConfig[] | null;
  plan?: 'free' | 'pro';
  planStatus?: 'active' | 'past_due' | 'canceled' | 'trialing' | 'incomplete' | 'incomplete_expired' | 'unpaid';
  planRenewsAt?: string | null;
  planRenewedAt?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  paletteId?: string | null;
  customPalette?: unknown | null;
  aiEnabled?: boolean;
  aiMessagesThisPeriod?: number;
  /** If true, this workspace is selected automatically on login */
  isDefault?: boolean;
}

export interface AccountBilling {
  userId: string;
  tier: 'free' | 'pro' | 'professional';
  planStatus: 'active' | 'past_due' | 'canceled' | 'trialing' | 'incomplete' | 'incomplete_expired' | 'unpaid';
  workspaceQuota: number;
  aiWorkspaceQuota: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  planRenewedAt: string | null;
  planRenewsAt: string | null;
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar: string;
  role?: string;
  company?: string;
  workStyle?: string;
  timezone?: string;
}

export interface DebriefTopic {
  id: string;
  title: string;
  summary: string;
  outcome: string;
}

export interface DebriefLoop {
  id: string;
  text: string;
  status: "open" | "ignored" | "task";
}

export interface DebriefActionItem {
  id: string;
  text: string;
  status: "open" | "task";
  assigneeHint?: string | null;
  dueDateHint?: string | null;
}

export interface MeetingDebrief {
  id: string;
  meetingId: string;
  userId: string;
  workspaceId: string;
  entryType: "notes" | "topics" | "ai";
  status: 'manual' | 'pending_review' | 'approved' | 'dismissed';
  source: 'user' | 'auto_zoom';
  rawInput?: string;
  topics: DebriefTopic[];
  broadSummary: string;
  openLoops: DebriefLoop[];
  actionItems: DebriefActionItem[];
}
