export type HomeWidgetId =
  | 'daily-brief'
  | 'weekly-digest'
  | 'unreconciled-inbox'
  | 'calendar-nudges'
  | 'pre-meeting-nudge'
  | 'filter-bar'
  | 'meetings-list'
  | 'tasks-due-today'
  | 'tasks-due-this-week'
  | 'completed-tasks';

export interface HomeWidgetConfig {
  id: HomeWidgetId;
  enabled: boolean;
}

export interface HomeWidgetMeta {
  id: HomeWidgetId;
  label: string;
  description: string;
  /** Workspace types where this widget is enabled by default. */
  defaultForTypes: Array<'work' | 'personal'>;
  /**
   * If true, the widget cannot be hidden (e.g. core utility).
   * Soft locks: users can reorder but not toggle off.
   */
  required?: boolean;
}

export const WIDGET_REGISTRY: Record<HomeWidgetId, HomeWidgetMeta> = {
  'daily-brief': {
    id: 'daily-brief',
    label: 'Daily Brief',
    description: 'AI-generated overview of your day.',
    defaultForTypes: ['work', 'personal'],
  },
  'weekly-digest': {
    id: 'weekly-digest',
    label: 'Weekly Digest',
    description: 'Your week at a glance — meetings, tasks, and brain dumps.',
    defaultForTypes: ['work', 'personal'],
  },
  'unreconciled-inbox': {
    id: 'unreconciled-inbox',
    label: 'Unreconciled Brain Dumps',
    description: 'Surface pending brain dump items waiting for review.',
    defaultForTypes: ['work', 'personal'],
  },
  'calendar-nudges': {
    id: 'calendar-nudges',
    label: 'Calendar Connection',
    description: 'Connect Google Calendar / show sync errors.',
    defaultForTypes: ['work'],
  },
  'pre-meeting-nudge': {
    id: 'pre-meeting-nudge',
    label: 'Pre-Meeting Nudge',
    description: 'Banner reminding you about meetings starting soon.',
    defaultForTypes: ['work'],
  },
  'filter-bar': {
    id: 'filter-bar',
    label: 'Filter Bar',
    description: 'Today / This Week / Project / Custom filters.',
    defaultForTypes: ['work', 'personal'],
    required: true,
  },
  'meetings-list': {
    id: 'meetings-list',
    label: 'Meetings',
    description: 'Upcoming or past meetings list.',
    defaultForTypes: ['work'],
  },
  'tasks-due-today': {
    id: 'tasks-due-today',
    label: 'Due Today',
    description: 'Tasks due today, prioritized.',
    defaultForTypes: ['work', 'personal'],
  },
  'tasks-due-this-week': {
    id: 'tasks-due-this-week',
    label: 'Due This Week',
    description: 'Tasks due before end of week.',
    defaultForTypes: ['work', 'personal'],
  },
  'completed-tasks': {
    id: 'completed-tasks',
    label: 'Completed',
    description: 'Recently completed tasks (collapsed by default).',
    defaultForTypes: ['work', 'personal'],
  },
};

export const DEFAULT_ORDER: HomeWidgetId[] = [
  'daily-brief',
  'weekly-digest',
  'unreconciled-inbox',
  'calendar-nudges',
  'pre-meeting-nudge',
  'filter-bar',
  'meetings-list',
  'tasks-due-today',
  'tasks-due-this-week',
  'completed-tasks',
];

/**
 * Returns the default widget config for a given workspace type.
 * Personal workspaces hide work-only widgets like calendar nudges and meetings.
 */
export function defaultLayoutFor(type: 'work' | 'personal'): HomeWidgetConfig[] {
  return DEFAULT_ORDER.map((id) => ({
    id,
    enabled: WIDGET_REGISTRY[id].defaultForTypes.includes(type),
  }));
}

/** Merge any saved layout with the registry: keeps user order, adds new widgets at end. */
export function mergeLayout(
  saved: HomeWidgetConfig[] | null | undefined,
  workspaceType: 'work' | 'personal'
): HomeWidgetConfig[] {
  const fallback = defaultLayoutFor(workspaceType);
  if (!saved || !Array.isArray(saved) || saved.length === 0) return fallback;

  const seen = new Set<HomeWidgetId>();
  const merged: HomeWidgetConfig[] = [];

  for (const entry of saved) {
    if (!entry || typeof entry.id !== 'string') continue;
    if (!(entry.id in WIDGET_REGISTRY)) continue;
    if (seen.has(entry.id as HomeWidgetId)) continue;
    seen.add(entry.id as HomeWidgetId);
    merged.push({ id: entry.id as HomeWidgetId, enabled: !!entry.enabled });
  }

  // Append any registry entries the saved layout didn't include
  for (const id of DEFAULT_ORDER) {
    if (!seen.has(id)) {
      merged.push({ id, enabled: WIDGET_REGISTRY[id].defaultForTypes.includes(workspaceType) });
    }
  }

  return merged;
}
