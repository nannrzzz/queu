import { deleteClerkUser } from './clerk.ts';
import { supabaseAdmin } from './supabase.ts';
import { getStripeClient } from '../routes/stripe.ts';

interface OwnedWorkspaceRow {
  id: string;
  name: string;
  stripe_subscription_id: string | null;
}

interface WorkspaceMemberRow {
  id: string;
  workspace_id: string;
  user_id: string;
  name: string;
  email: string;
}

export interface DeletionPreviewMember {
  memberId: string;
  userId: string;
  name: string;
  email: string;
}

export interface DeletionPreviewWorkspace {
  id: string;
  name: string;
  requiresChoice: boolean;
  otherActiveMembers: DeletionPreviewMember[];
}

export interface DeletionPreviewResponse {
  ownedWorkspaces: DeletionPreviewWorkspace[];
  hasStripeSubscription: boolean;
}

export interface AccountDeletionDisposition {
  workspaceId: string;
  action: 'transfer' | 'delete';
  newOwnerMemberId?: string;
}

export interface DeleteAccountRequestBody {
  confirm?: unknown;
  dispositions?: unknown;
}

interface OwnedWorkspaceContext extends DeletionPreviewWorkspace {
  stripeSubscriptionId: string | null;
}

interface TransferWorkspacePlan {
  workspaceId: string;
  newOwnerUserId: string;
  newOwnerMemberId: string;
}

interface DeletionPlan {
  transferWorkspaces: TransferWorkspacePlan[];
  deleteWorkspaceIds: string[];
}

interface DeletionErrorPayload {
  error: string;
  unresolved?: Array<{ id: string; name: string }>;
}

export class AccountDeletionValidationError extends Error {
  public readonly payload: DeletionErrorPayload;

  constructor(payload: DeletionErrorPayload) {
    super(payload.error);
    this.payload = payload;
  }
}

function assertNoError(step: string, error: { message: string } | null): void {
  if (error) {
    throw new Error(`${step}: ${error.message}`);
  }
}

function normalizeDisposition(value: unknown): AccountDeletionDisposition | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as {
    workspaceId?: unknown;
    action?: unknown;
    newOwnerMemberId?: unknown;
  };

  if (typeof row.workspaceId !== 'string') return null;
  if (row.action !== 'transfer' && row.action !== 'delete') return null;

  return {
    workspaceId: row.workspaceId,
    action: row.action,
    newOwnerMemberId: typeof row.newOwnerMemberId === 'string' ? row.newOwnerMemberId : undefined,
  };
}

async function getOwnedWorkspaceContexts(userId: string): Promise<OwnedWorkspaceContext[]> {
  const admin = supabaseAdmin as any;
  const { data: ownedRows, error: ownedError } = await admin
    .from('workspaces')
    .select('id, name, stripe_subscription_id')
    .eq('owner_id', userId);
  assertNoError('load_owned_workspaces', ownedError);

  const owned = ((ownedRows ?? []) as OwnedWorkspaceRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    stripe_subscription_id: row.stripe_subscription_id ?? null,
  }));
  if (!owned.length) return [];

  const workspaceIds = owned.map((workspace) => workspace.id);
  const { data: memberRows, error: membersError } = await admin
    .from('workspace_members')
    .select('id, workspace_id, user_id, name, email')
    .in('workspace_id', workspaceIds)
    .eq('status', 'active')
    .not('user_id', 'is', null)
    .neq('user_id', userId);
  assertNoError('load_other_active_members', membersError);

  const membersByWorkspace = new Map<string, DeletionPreviewMember[]>();
  for (const member of (memberRows ?? []) as WorkspaceMemberRow[]) {
    const current = membersByWorkspace.get(member.workspace_id) ?? [];
    current.push({
      memberId: member.id,
      userId: member.user_id,
      name: member.name,
      email: member.email,
    });
    membersByWorkspace.set(member.workspace_id, current);
  }

  return owned.map((workspace) => {
    const otherActiveMembers = membersByWorkspace.get(workspace.id) ?? [];
    return {
      id: workspace.id,
      name: workspace.name,
      requiresChoice: otherActiveMembers.length > 0,
      otherActiveMembers,
      stripeSubscriptionId: workspace.stripe_subscription_id,
    };
  });
}

function resolveDeletionPlan(
  ownedWorkspaces: OwnedWorkspaceContext[],
  rawDispositions: unknown
): DeletionPlan {
  if (!Array.isArray(rawDispositions)) {
    throw new AccountDeletionValidationError({ error: 'invalid_dispositions' });
  }

  const dispositions = rawDispositions
    .map((value) => normalizeDisposition(value))
    .filter((value): value is AccountDeletionDisposition => value !== null);

  if (dispositions.length !== rawDispositions.length) {
    throw new AccountDeletionValidationError({ error: 'invalid_dispositions' });
  }

  const dispositionsByWorkspace = new Map<string, AccountDeletionDisposition[]>();
  for (const disposition of dispositions) {
    const current = dispositionsByWorkspace.get(disposition.workspaceId) ?? [];
    current.push(disposition);
    dispositionsByWorkspace.set(disposition.workspaceId, current);
  }

  const unresolved = ownedWorkspaces
    .filter((workspace) => workspace.requiresChoice)
    .filter((workspace) => (dispositionsByWorkspace.get(workspace.id) ?? []).length === 0)
    .map((workspace) => ({ id: workspace.id, name: workspace.name }));

  if (unresolved.length > 0) {
    throw new AccountDeletionValidationError({
      error: 'unresolved_workspaces',
      unresolved,
    });
  }

  const transferWorkspaces: TransferWorkspacePlan[] = [];
  const deleteWorkspaceIds = new Set<string>();

  for (const workspace of ownedWorkspaces) {
    if (!workspace.requiresChoice) {
      deleteWorkspaceIds.add(workspace.id);
      continue;
    }

    const workspaceDispositions = dispositionsByWorkspace.get(workspace.id) ?? [];
    if (workspaceDispositions.length !== 1) {
      throw new AccountDeletionValidationError({ error: 'invalid_dispositions' });
    }

    const disposition = workspaceDispositions[0];
    if (disposition.action === 'delete') {
      deleteWorkspaceIds.add(workspace.id);
      continue;
    }

    const targetMember = workspace.otherActiveMembers.find(
      (member) => member.memberId === disposition.newOwnerMemberId
    );
    if (!targetMember) {
      throw new AccountDeletionValidationError({ error: 'invalid_transfer_target' });
    }

    transferWorkspaces.push({
      workspaceId: workspace.id,
      newOwnerUserId: targetMember.userId,
      newOwnerMemberId: targetMember.memberId,
    });
  }

  return {
    transferWorkspaces,
    deleteWorkspaceIds: Array.from(deleteWorkspaceIds),
  };
}

export async function buildDeletionPreview(userId: string): Promise<DeletionPreviewResponse> {
  const ownedWorkspaces = await getOwnedWorkspaceContexts(userId);
  const admin = supabaseAdmin as any;
  const { data: billing, error: billingError } = await admin
    .from('account_billing')
    .select('stripe_subscription_id')
    .eq('user_id', userId)
    .maybeSingle();
  assertNoError('load_account_billing', billingError);

  const hasBillingSubscription = Boolean(
    (billing as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id
  );
  const hasWorkspaceSubscription = ownedWorkspaces.some((workspace) => Boolean(workspace.stripeSubscriptionId));

  return {
    ownedWorkspaces: ownedWorkspaces.map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
      requiresChoice: workspace.requiresChoice,
      otherActiveMembers: workspace.otherActiveMembers,
    })),
    hasStripeSubscription: hasBillingSubscription || hasWorkspaceSubscription,
  };
}

async function reassignWorkspaceContent(
  table: 'tasks' | 'projects' | 'meetings' | 'notes',
  userId: string,
  workspaceId: string,
  newOwnerUserId: string
): Promise<void> {
  const admin = supabaseAdmin as any;
  const { error } = await admin
    .from(table)
    .update({ user_id: newOwnerUserId })
    .eq('user_id', userId)
    .eq('workspace_id', workspaceId);
  assertNoError(`transfer_${table}_${workspaceId}`, error);
}

async function deleteByUserId(table: string, userId: string): Promise<void> {
  const admin = supabaseAdmin as any;
  const { error } = await admin.from(table).delete().eq('user_id', userId);
  assertNoError(`delete_${table}`, error);
}

export async function deleteAccountWithDispositions(
  userId: string,
  body: DeleteAccountRequestBody
): Promise<{ clerkDeleted: boolean }> {
  if (body.confirm !== 'DELETE') {
    throw new AccountDeletionValidationError({ error: 'confirm_mismatch' });
  }

  console.log('[account/delete] step 1: resolve owned workspaces and dispositions');
  const ownedWorkspaces = await getOwnedWorkspaceContexts(userId);
  const { transferWorkspaces, deleteWorkspaceIds } = resolveDeletionPlan(
    ownedWorkspaces,
    body.dispositions ?? []
  );

  console.log('[account/delete] step 2: process transfers first', {
    count: transferWorkspaces.length,
  });
  for (const transfer of transferWorkspaces) {
    await reassignWorkspaceContent('tasks', userId, transfer.workspaceId, transfer.newOwnerUserId);
    await reassignWorkspaceContent('projects', userId, transfer.workspaceId, transfer.newOwnerUserId);
    await reassignWorkspaceContent('meetings', userId, transfer.workspaceId, transfer.newOwnerUserId);
    await reassignWorkspaceContent('notes', userId, transfer.workspaceId, transfer.newOwnerUserId);

    const admin = supabaseAdmin as any;
    const { error: workspaceError } = await admin
      .from('workspaces')
      .update({
        owner_id: transfer.newOwnerUserId,
        plan: 'free',
        plan_status: 'canceled',
        stripe_subscription_id: null,
        stripe_customer_id: null,
      })
      .eq('id', transfer.workspaceId);
    assertNoError(`transfer_workspace_owner_${transfer.workspaceId}`, workspaceError);

    const { error: memberError } = await admin
      .from('workspace_members')
      .update({ role: 'owner' })
      .eq('id', transfer.newOwnerMemberId);
    assertNoError(`transfer_workspace_member_role_${transfer.workspaceId}`, memberError);
  }

  console.log('[account/delete] step 3: delete chosen/solo owned workspaces', {
    count: deleteWorkspaceIds.length,
  });
  if (deleteWorkspaceIds.length > 0) {
    const admin = supabaseAdmin as any;
    const { error } = await admin.from('workspaces').delete().in('id', deleteWorkspaceIds);
    assertNoError('delete_owned_workspaces', error);
  }

  console.log('[account/delete] step 4: cancel stripe subscription (best-effort)');
  try {
    const admin = supabaseAdmin as any;
    const { data: billingRow, error: billingError } = await admin
      .from('account_billing')
      .select('stripe_subscription_id')
      .eq('user_id', userId)
      .maybeSingle();
    assertNoError('load_billing_for_cancel', billingError);

    const stripeSubscriptionId = (billingRow as { stripe_subscription_id?: string | null } | null)
      ?.stripe_subscription_id;
    if (stripeSubscriptionId) {
      const stripe = getStripeClient();
      if (stripe) {
        await stripe.subscriptions.cancel(stripeSubscriptionId);
      }
    }
  } catch (error) {
    console.error('[account/delete] step 4 failed (continuing)', error);
  }

  console.log('[account/delete] step 5: delete remaining user-authored content');
  const admin = supabaseAdmin as any;
  const { error: taskAssigneesError } = await admin
    .from('task_assignees')
    .delete()
    .eq('assignee_user_id', userId);
  assertNoError('delete_task_assignees', taskAssigneesError);

  const { data: aiConversationRows, error: aiConversationSelectError } = await admin
    .from('ai_conversations')
    .select('id')
    .eq('user_id', userId);
  assertNoError('select_ai_conversations', aiConversationSelectError);

  const aiConversationIds = ((aiConversationRows ?? []) as Array<{ id: string }>).map((row) => row.id);
  if (aiConversationIds.length > 0) {
    const { error: aiMessagesError } = await admin
      .from('ai_messages')
      .delete()
      .in('conversation_id', aiConversationIds);
    assertNoError('delete_ai_messages', aiMessagesError);
  }

  const { error: aiConversationsDeleteError } = await admin
    .from('ai_conversations')
    .delete()
    .eq('user_id', userId);
  assertNoError('delete_ai_conversations', aiConversationsDeleteError);

  await deleteByUserId('brain_dump_items', userId);
  await deleteByUserId('brain_dump_sessions', userId);
  await deleteByUserId('tasks', userId);
  await deleteByUserId('meetings', userId);
  await deleteByUserId('projects', userId);
  await deleteByUserId('notes', userId);

  console.log('[account/delete] step 6: delete workspace memberships');
  await deleteByUserId('workspace_members', userId);

  console.log('[account/delete] step 7: delete personal tables');
  await deleteByUserId('user_integrations', userId);
  await deleteByUserId('user_templates', userId);
  await deleteByUserId('user_flags', userId);
  await deleteByUserId('user_changelog_seen', userId);
  await deleteByUserId('user_calendar_selections', userId);
  await deleteByUserId('personal_access_tokens', userId);
  await deleteByUserId('feedback', userId);
  await deleteByUserId('notifications', userId);
  await deleteByUserId('account_billing', userId);

  console.log('[account/delete] step 8: delete clerk user (best-effort)');
  let clerkDeleted = false;
  try {
    await deleteClerkUser(userId);
    clerkDeleted = true;
  } catch (error) {
    console.error('[account/delete] step 8 failed (continuing)', error);
  }

  console.log('[account/delete] step 9: completed');
  return { clerkDeleted };
}
