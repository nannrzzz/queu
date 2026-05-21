import { scopedClientKey } from './clientStateScope';

/**
 * Quick Copy template variable utilities.
 *
 * Templates use {variable_name} syntax, e.g.:
 *   "Hi {name}, thanks for hopping on about {topic}."
 *
 * Variables must:
 *   - Start with a letter or underscore
 *   - Contain only letters, digits, and underscores
 *   - Be 1-30 characters long
 *
 * This restriction lets users include literal `{` braces (e.g. in JSON snippets)
 * without false positives — only well-formed identifier-like patterns trigger.
 */

const VAR_PATTERN = /\{([a-zA-Z_][a-zA-Z0-9_]{0,29})\}/g;

export interface VariableInfo {
  name: string;
  /** Position(s) where this variable appears in the template (for multi-occurrence highlighting later). */
  occurrences: number;
}

/**
 * Extract an ordered, deduplicated list of variable names from a template string.
 * Order is determined by first appearance in the template.
 */
export function extractVariables(template: string): VariableInfo[] {
  if (!template) return [];
  const seen = new Map<string, number>();
  const matches = template.match(VAR_PATTERN);
  if (!matches) return [];
  for (const raw of matches) {
    const name = raw.slice(1, -1); // strip { }
    seen.set(name, (seen.get(name) ?? 0) + 1);
  }
  return Array.from(seen.entries()).map(([name, occurrences]) => ({ name, occurrences }));
}

/**
 * Fill a template with the provided variable values. Unfilled variables are left
 * as `{name}` so users can see what they missed.
 */
export function fillTemplate(template: string, values: Record<string, string>): string {
  if (!template) return '';
  return template.replace(VAR_PATTERN, (match, varName: string) => {
    const v = values[varName];
    return v !== undefined && v.length > 0 ? v : match;
  });
}

/**
 * localStorage key for remembering last-used variable values per workspace.
 * We store the last 3 unique values per variable name.
 */
const RECENT_VALUES_KEY = (wsId: string) => scopedClientKey(`queu:quickcopy-recents:${wsId}`);

export interface RecentVariableValues {
  // map of variable name -> array of recent values (most recent first, max 3)
  [varName: string]: string[];
}

export function loadRecentValues(wsId: string): RecentVariableValues {
  if (typeof window === 'undefined' || !wsId) return {};
  try {
    const raw = window.localStorage.getItem(RECENT_VALUES_KEY(wsId));
    return raw ? (JSON.parse(raw) as RecentVariableValues) : {};
  } catch {
    return {};
  }
}

export function saveRecentValues(wsId: string, recents: RecentVariableValues): void {
  if (typeof window === 'undefined' || !wsId) return;
  try {
    window.localStorage.setItem(RECENT_VALUES_KEY(wsId), JSON.stringify(recents));
  } catch {
    /* swallow quota errors */
  }
}

/**
 * Record a successful fill — pushes each value to the front of its variable's
 * recents list, keeping the list deduplicated and capped at 3.
 */
export function recordFill(wsId: string, values: Record<string, string>): void {
  if (!wsId) return;
  const recents = loadRecentValues(wsId);
  for (const [name, value] of Object.entries(values)) {
    if (!value) continue;
    const existing = recents[name] ?? [];
    const filtered = existing.filter((v) => v !== value);
    recents[name] = [value, ...filtered].slice(0, 3);
  }
  saveRecentValues(wsId, recents);
}

/**
 * Per-Quick-Copy usage counter (localStorage).
 * Used to display "Used N times" on the card.
 */
const USAGE_KEY = (wsId: string) => scopedClientKey(`queu:quickcopy-usage:${wsId}`);

export interface QuickCopyUsage {
  [noteId: string]: { count: number; lastUsed: string }; // lastUsed = ISO timestamp
}

export function loadUsage(wsId: string): QuickCopyUsage {
  if (typeof window === 'undefined' || !wsId) return {};
  try {
    const raw = window.localStorage.getItem(USAGE_KEY(wsId));
    return raw ? (JSON.parse(raw) as QuickCopyUsage) : {};
  } catch {
    return {};
  }
}

export function recordUsage(wsId: string, noteId: string): QuickCopyUsage {
  if (!wsId || !noteId) return {};
  const usage = loadUsage(wsId);
  const entry = usage[noteId] ?? { count: 0, lastUsed: '' };
  usage[noteId] = {
    count: entry.count + 1,
    lastUsed: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(USAGE_KEY(wsId), JSON.stringify(usage));
  } catch {
    /* swallow */
  }
  return usage;
}
