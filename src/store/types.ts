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
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  assignedBy: {
    name: string;
    avatar: string;
  };
  dueDate: string;
  priority: 'low' | 'medium' | 'high';
  status: 'backlog' | 'not-started' | 'in-progress' | 'completed';
  category?: string;
  project?: string;
  meetingId?: string;
  workspaceId?: string;
  assignee?: {
    name: string;
    avatar: string;
  };
}

export interface Workspace {
  id: string;
  name: string;
  type: 'work' | 'personal' | 'church' | 'hobby' | 'other';
  color: string;
  memberCount: number;
  description?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar: string;
}
