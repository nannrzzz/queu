import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';

const mockCreateClient = vi.hoisted(() => vi.fn());
const mockAssertWorkspaceMember = vi.hoisted(() => vi.fn());

vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateClient,
}));

vi.mock('../../lib/auth.ts', () => ({
  assertWorkspaceMember: mockAssertWorkspaceMember,
  verifyClerkJwt: vi.fn(),
}));

import { triggerTaskRules } from '../taskRules.ts';

type SelectResponse = { data: unknown; error: unknown };

interface SupabaseScenario {
  meetingTaskRules?: SelectResponse;
  workspaceMembers?: SelectResponse;
  categories?: SelectResponse;
  insertErrors?: Record<string, unknown>;
}

interface InsertCall {
  table: string;
  rows: unknown;
}

function createSupabaseMock(scenario: SupabaseScenario = {}) {
  const insertCalls: InsertCall[] = [];

  const resolveSelect = (table: string): SelectResponse => {
    if (table === 'meeting_task_rules') return scenario.meetingTaskRules ?? { data: [], error: null };
    if (table === 'workspace_members') return scenario.workspaceMembers ?? { data: [], error: null };
    if (table === 'categories') return scenario.categories ?? { data: [], error: null };
    return { data: [], error: null };
  };

  const from = vi.fn((table: string) => {
    const builder: {
      select: (columns: string) => typeof builder;
      eq: (column: string, value: unknown) => typeof builder;
      in: (column: string, value: unknown[]) => typeof builder;
      insert: (rows: unknown) => Promise<{ data: null; error: unknown }>;
      then: (
        onFulfilled?: (value: SelectResponse) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) => Promise<unknown>;
    } = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      insert: async (rows: unknown) => {
        insertCalls.push({ table, rows });
        return { data: null, error: scenario.insertErrors?.[table] ?? null };
      },
      then: (onFulfilled, onRejected) =>
        Promise.resolve(resolveSelect(table)).then(onFulfilled, onRejected),
    };

    return builder;
  });

  return {
    client: { from },
    insertCalls,
    from,
  };
}

describe('triggerTaskRules', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-18T15:00:00.000Z'));
    mockAssertWorkspaceMember.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  test('title that does not match any rule pattern creates no tasks', async () => {
    const supabase = createSupabaseMock({
      meetingTaskRules: {
        data: [
          {
            id: 'rule-1',
            name_pattern: 'standup',
            meeting_task_templates: [
              {
                title: 'Write notes',
                priority: 'medium',
                status_key: 'not-started',
                position: 0,
              },
            ],
          },
        ],
        error: null,
      },
    });
    mockCreateClient.mockReturnValue(supabase.client);

    await triggerTaskRules({
      userId: 'user-1',
      workspaceId: 'ws-1',
      meetingId: 'meeting-1',
      meetingTitle: 'Quarterly Planning',
      meetingRawStart: '2026-06-20T10:00:00.000Z',
    });

    expect(supabase.insertCalls.filter((call) => call.table === 'tasks')).toHaveLength(0);
  });

  test('matching title creates templated tasks ordered by position and resolves assignee fields', async () => {
    const supabase = createSupabaseMock({
      meetingTaskRules: {
        data: [
          {
            id: 'rule-1',
            name_pattern: 'StandUp',
            meeting_task_templates: [
              {
                title: 'Second',
                description: 'after first',
                priority: 'high',
                status_key: 'in-progress',
                assignee_member_id: 'member-2',
                due_offset_days: 3,
                position: 2,
              },
              {
                title: 'First',
                description: 'before second',
                priority: 'medium',
                status_key: 'not-started',
                assignee_member_id: 'member-1',
                due_offset_days: 0,
                position: 0,
              },
            ],
          },
        ],
        error: null,
      },
      workspaceMembers: {
        data: [
          { id: 'member-1', name: 'Alex Rivera', avatar: 'https://example.com/alex.png' },
          { id: 'member-2', name: 'Jamie Chen', avatar: null },
        ],
        error: null,
      },
    });
    mockCreateClient.mockReturnValue(supabase.client);

    await triggerTaskRules({
      userId: 'user-1',
      workspaceId: 'ws-1',
      meetingId: 'meeting-1',
      meetingTitle: 'Engineering STANDUP',
      meetingRawStart: '2026-06-20T10:00:00.000Z',
    });

    const taskInsertCalls = supabase.insertCalls.filter((call) => call.table === 'tasks');
    expect(taskInsertCalls).toHaveLength(1);

    const insertedRows = taskInsertCalls[0].rows as Array<Record<string, unknown>>;
    expect(insertedRows).toHaveLength(2);

    expect(insertedRows[0]).toMatchObject({
      title: 'First',
      assignee_name: 'Alex Rivera',
      assignee_avatar: 'https://example.com/alex.png',
      due_date: '2026-06-20',
      meeting_id: 'meeting-1',
      created_at: '2026-06-18T15:00:00.000Z',
      updated_at: '2026-06-18T15:00:00.000Z',
    });
    expect(insertedRows[0].id).toEqual(expect.any(String));

    expect(insertedRows[1]).toMatchObject({
      title: 'Second',
      assignee_name: 'Jamie Chen',
      assignee_avatar: null,
      due_date: '2026-06-23',
      meeting_id: 'meeting-1',
      created_at: '2026-06-18T15:00:00.000Z',
      updated_at: '2026-06-18T15:00:00.000Z',
    });
    expect(insertedRows[1].id).toEqual(expect.any(String));
  });

  test('non-member user returns early without writes', async () => {
    const supabase = createSupabaseMock({
      meetingTaskRules: {
        data: [
          {
            id: 'rule-1',
            name_pattern: 'standup',
            meeting_task_templates: [
              {
                title: 'Should not create',
                priority: 'medium',
                status_key: 'not-started',
                position: 0,
              },
            ],
          },
        ],
        error: null,
      },
    });
    mockCreateClient.mockReturnValue(supabase.client);
    mockAssertWorkspaceMember.mockResolvedValue(false);

    await triggerTaskRules({
      userId: 'user-1',
      workspaceId: 'ws-1',
      meetingId: 'meeting-1',
      meetingTitle: 'Engineering standup',
      meetingRawStart: '2026-06-20T10:00:00.000Z',
    });

    expect(supabase.from).not.toHaveBeenCalledWith('meeting_task_rules');
    expect(supabase.insertCalls.filter((call) => call.table === 'tasks')).toHaveLength(0);
  });

  test('matching rule with no templates is skipped', async () => {
    const supabase = createSupabaseMock({
      meetingTaskRules: {
        data: [
          {
            id: 'rule-1',
            name_pattern: 'standup',
            meeting_task_templates: [],
          },
        ],
        error: null,
      },
    });
    mockCreateClient.mockReturnValue(supabase.client);

    await triggerTaskRules({
      userId: 'user-1',
      workspaceId: 'ws-1',
      meetingId: 'meeting-1',
      meetingTitle: 'Engineering standup',
      meetingRawStart: '2026-06-20T10:00:00.000Z',
    });

    expect(supabase.insertCalls.filter((call) => call.table === 'tasks')).toHaveLength(0);
  });
});
