import * as chrono from 'chrono-node';

export interface ParsedTaskInput {
  cleanTitle: string;
  dueDate: string | null;
  dueDateLabel: string | null;
  assigneeMatch: string | null;
  projectMatch: string | null;
}

export interface ParseContext {
  members: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; name: string }>;
}

export interface ResolvedTaskInput extends ParsedTaskInput {
  assigneeId: string | null;
  assigneeName: string | null;
  projectId: string | null;
  projectName: string | null;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collapseWhitespace(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function formatLocalDate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSameLocalDate(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function friendlyDateLabel(date: Date) {
  const today = new Date();
  if (isSameLocalDate(date, today)) return 'Today';
  if (isSameLocalDate(date, addDays(today, 1))) return 'Tomorrow';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function parseSmartTaskInput(raw: string): ParsedTaskInput {
  const input = raw ?? '';
  const assigneeMatch = (input.match(/@[\w-]+/)?.[0]?.slice(1) ?? null)?.toLowerCase() ?? null;
  const projectMatch = (input.match(/#[\w-]+/)?.[0]?.slice(1) ?? null)?.toLowerCase() ?? null;

  let working = input.replace(/@[\w-]+/g, ' ').replace(/#[\w-]+/g, ' ');

  const results = chrono.parse(working, new Date(), { forwardDate: true });
  let dueDate: string | null = null;
  let dueDateLabel: string | null = null;

  if (results.length > 0) {
    const date = results[0].start.date();
    dueDate = formatLocalDate(date);
    dueDateLabel = friendlyDateLabel(date);
    const matchedText = results[0].text;
    if (matchedText) {
      working = working.replace(new RegExp(escapeRegExp(matchedText)), ' ');
    }
  }

  const clean = collapseWhitespace(working);

  return {
    cleanTitle: clean || input.trim(),
    dueDate,
    dueDateLabel,
    assigneeMatch,
    projectMatch,
  };
}

export function resolveTaskInput(parsed: ParsedTaskInput, ctx: ParseContext): ResolvedTaskInput {
  const assigneeMatch = parsed.assigneeMatch;
  const projectMatch = parsed.projectMatch;

  let assigneeId: string | null = null;
  let assigneeName: string | null = null;
  if (assigneeMatch) {
    for (const member of ctx.members) {
      const name = member.name.toLowerCase();
      const firstName = name.split(' ')[0];
      if (firstName === assigneeMatch || name.startsWith(assigneeMatch) || name.includes(assigneeMatch)) {
        assigneeId = member.id;
        assigneeName = member.name;
        break;
      }
    }
  }

  let projectId: string | null = null;
  let projectName: string | null = null;
  if (projectMatch) {
    for (const project of ctx.projects) {
      const name = project.name.toLowerCase();
      const compactName = name.replace(/[\s-]+/g, '');
      const compactMatch = projectMatch.replace(/[\s-]+/g, '');
      if (
        name === projectMatch
        || name.startsWith(projectMatch)
        || name.replace(/\s+/g, '') === projectMatch
        || compactName === compactMatch
      ) {
        projectId = project.id;
        projectName = project.name;
        break;
      }
    }
  }

  return {
    ...parsed,
    assigneeId,
    assigneeName,
    projectId,
    projectName,
  };
}
