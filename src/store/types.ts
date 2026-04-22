export interface Attendee {
  id: string;
  name: string;
  avatar: string;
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
  assignee?: {
    name: string;
    avatar: string;
  };
  assignedToMemberId?: string;  // FK to workspace_members.id
  assigneeUserId?: string;      // Clerk user ID of assignee (works for owners too)
  contextNote?: string;         // context for the assignee
  sourceMeetingId?: string;     // which meeting this task came from
}

export interface Workspace {
  id: string;
  name: string;
  type: 'work' | 'personal' | 'hobby' | 'other';
  color: string;
  memberCount: number;
  description?: string;
  /** Custom label for meetings/events. Derived automatically for personal ("Event"),
   *  manually set for other types via the custom terminology field. */
  eventLabel?: string;
  /** If true, this workspace is selected automatically on login */
  isDefault?: boolean;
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
}

export interface MeetingDebrief {
  id: string;
  meetingId: string;
  userId: string;
  workspaceId: string;
  entryType: "notes" | "topics" | "ai";
  rawInput?: string;
  topics: DebriefTopic[];
  broadSummary: string;
  openLoops: DebriefLoop[];
  actionItems: DebriefActionItem[];
}
