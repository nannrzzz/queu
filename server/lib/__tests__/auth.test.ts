import { describe, test, expect, beforeEach, vi } from 'vitest';

const mockVerifyToken = vi.hoisted(() => vi.fn());
const mockCreateClient = vi.hoisted(() => vi.fn());

vi.mock('@clerk/backend', () => ({
  verifyToken: mockVerifyToken,
  createClerkClient: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateClient,
}));

import { assertWorkspaceMember, assertWorkspaceAdmin, requireMember } from '../auth.ts';

type SelectResponse = { data: unknown; error: unknown };

function makeSupabase(responses: Record<string, SelectResponse>) {
  const from = vi.fn((table: string) => {
    const builder: any = {
      select: () => builder,
      eq: () => builder,
      maybeSingle: async () => responses[table] ?? { data: null, error: null },
    };
    return builder;
  });

  return { from } as any;
}

function makeRes() {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

describe('assertWorkspaceMember', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('returns true when user is the workspace owner', async () => {
    const supabase = makeSupabase({
      workspaces: { data: { owner_id: 'user-1' }, error: null },
    });

    await expect(assertWorkspaceMember(supabase, 'user-1', 'ws-1')).resolves.toBe(true);
  });

  test('returns true when user is an active member but not owner', async () => {
    const supabase = makeSupabase({
      workspaces: { data: { owner_id: 'other' }, error: null },
      workspace_members: { data: { id: 'm1' }, error: null },
    });

    await expect(assertWorkspaceMember(supabase, 'user-1', 'ws-1')).resolves.toBe(true);
  });

  test('returns false when user is not an active member', async () => {
    const supabase = makeSupabase({
      workspaces: { data: { owner_id: 'other' }, error: null },
      workspace_members: { data: null, error: null },
    });

    await expect(assertWorkspaceMember(supabase, 'user-1', 'ws-1')).resolves.toBe(false);
  });

  test('returns false when workspaceId is empty', async () => {
    await expect(assertWorkspaceMember(makeSupabase({}), 'user-1', '')).resolves.toBe(false);
  });
});

describe('assertWorkspaceAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('returns true when user is workspace owner', async () => {
    const supabase = makeSupabase({
      workspaces: { data: { owner_id: 'user-1' }, error: null },
    });

    await expect(assertWorkspaceAdmin(supabase, 'user-1', 'ws-1')).resolves.toBe(true);
  });

  test('returns true for admin member', async () => {
    const supabase = makeSupabase({
      workspaces: { data: { owner_id: 'other' }, error: null },
      workspace_members: { data: { role: 'admin' }, error: null },
    });

    await expect(assertWorkspaceAdmin(supabase, 'user-1', 'ws-1')).resolves.toBe(true);
  });

  test('returns false for plain member role', async () => {
    const supabase = makeSupabase({
      workspaces: { data: { owner_id: 'other' }, error: null },
      workspace_members: { data: { role: 'member' }, error: null },
    });

    await expect(assertWorkspaceAdmin(supabase, 'user-1', 'ws-1')).resolves.toBe(false);
  });

  test('returns false for non-member', async () => {
    const supabase = makeSupabase({
      workspaces: { data: { owner_id: 'other' }, error: null },
      workspace_members: { data: null, error: null },
    });

    await expect(assertWorkspaceAdmin(supabase, 'user-1', 'ws-1')).resolves.toBe(false);
  });
});

describe('requireMember', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('returns 401 when authorization header is missing', async () => {
    const req: any = { headers: {}, body: { workspaceId: 'ws-1' } };
    const res = makeRes();
    const next = vi.fn();

    const mw = requireMember();
    await mw(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    expect(next).not.toHaveBeenCalled();
  });

  test('returns 401 when token verification fails', async () => {
    mockVerifyToken.mockRejectedValue(new Error('bad'));
    const req: any = { headers: { authorization: 'Bearer x' }, body: { workspaceId: 'ws-1' } };
    const res = makeRes();
    const next = vi.fn();

    const mw = requireMember();
    await mw(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    expect(next).not.toHaveBeenCalled();
  });

  test('returns 400 when workspaceId is missing', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'user-1' });
    const req: any = { headers: { authorization: 'Bearer x' }, body: {} };
    const res = makeRes();
    const next = vi.fn();

    const mw = requireMember();
    await mw(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'workspaceId required' });
    expect(next).not.toHaveBeenCalled();
  });

  test('returns 403 when verified user is not a workspace member', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'user-1' });
    mockCreateClient.mockReturnValue(
      makeSupabase({
        workspaces: { data: { owner_id: 'other' }, error: null },
        workspace_members: { data: null, error: null },
      })
    );

    const req: any = { headers: { authorization: 'Bearer x' }, body: { workspaceId: 'ws-1' } };
    const res = makeRes();
    const next = vi.fn();

    const mw = requireMember();
    await mw(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'Not a member of this workspace' });
    expect(next).not.toHaveBeenCalled();
  });

  test('calls next and stamps auth fields for valid member', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'user-1' });
    mockCreateClient.mockReturnValue(
      makeSupabase({
        workspaces: { data: { owner_id: 'other' }, error: null },
        workspace_members: { data: { id: 'm1' }, error: null },
      })
    );

    const req: any = { headers: { authorization: 'Bearer x' }, body: { workspaceId: 'ws-1' } };
    const res = makeRes();
    const next = vi.fn();

    const mw = requireMember();
    await mw(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.authUserId).toBe('user-1');
    expect(req.workspaceId).toBe('ws-1');
    expect(res.status).not.toHaveBeenCalled();
  });
});
