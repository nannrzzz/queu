export interface DbProject {
  id: string;
  name: string;
  color: string;
  description: string | null;
  status: 'active' | 'completed' | 'on-hold';
  created_at?: string;
}

export type ProjectStatus = DbProject['status'];
export type ProjectSort = 'recent-activity' | 'name-asc' | 'project-age';
export type ProjectViewMode = 'cards' | 'grid' | 'board';

export interface ProjectSnapshot {
  meetingCount: number;
  taskCount: number;
  completedTaskCount: number;
  completedThisWeek: number;
  openBlockers: number;
  lastMeetingRaw?: string;
  lastActivity: number;
}

export const PROJECT_STATUSES: ProjectStatus[] = ['active', 'on-hold', 'completed'];

export interface MeetingRule {
  id: string;
  name_pattern: string;
  project_id: string;
  project_name?: string;
}

export function formatMeetingWhen(date: string, time: string): string {
  if (!time || time.toLowerCase() === 'all day') return `${date} · All day`;
  return `${date} · ${time}`;
}
