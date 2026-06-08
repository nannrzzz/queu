import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { freshAuthHeaders } from '@/lib/api';
import { isPro, planLabel } from '@/lib/plan';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

type StripeRedirectResponse = {
  url?: string;
  error?: string;
};

async function postStripeRedirect(path: string, workspaceId: string): Promise<string> {
  const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify({ workspaceId }),
  });

  const data = (await res.json().catch(() => ({}))) as StripeRedirectResponse;
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  if (!data.url) {
    throw new Error('Missing redirect URL from server');
  }

  return data.url;
}

export function BillingTab() {
  const workspace = useWorkspaceStore((state) => state.currentWorkspace());
  const workspaceId = workspace?.id ?? '';
  const [loadingAction, setLoadingAction] = useState<'checkout' | 'portal' | null>(null);

  const isWorkspacePro = isPro(workspace);
  const renewsLabel = useMemo(() => {
    if (!workspace?.planRenewsAt) return null;
    const dt = new Date(workspace.planRenewsAt);
    if (Number.isNaN(dt.getTime())) return null;
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }, [workspace?.planRenewsAt]);

  const openCheckout = async () => {
    if (!workspaceId) {
      toast.error('No active workspace selected');
      return;
    }

    setLoadingAction('checkout');
    try {
      const url = await postStripeRedirect('/api/stripe/checkout', workspaceId);
      window.location.href = url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start checkout');
    } finally {
      setLoadingAction(null);
    }
  };

  const openPortal = async () => {
    if (!workspaceId) {
      toast.error('No active workspace selected');
      return;
    }

    setLoadingAction('portal');
    try {
      const url = await postStripeRedirect('/api/stripe/portal', workspaceId);
      window.location.href = url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to open billing portal');
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <Card className="p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Billing</h2>
          <p className="text-sm text-muted-foreground">Current plan: {planLabel(workspace)}</p>
          {isWorkspacePro && renewsLabel && (
            <p className="text-sm text-muted-foreground mt-1">Renews on {renewsLabel}</p>
          )}
        </div>

        {!isWorkspacePro ? (
          <Button onClick={openCheckout} disabled={loadingAction !== null || !workspaceId}>
            {loadingAction === 'checkout' ? 'Redirecting...' : 'Upgrade to Pro - $19/mo'}
          </Button>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button onClick={openPortal} disabled={loadingAction !== null || !workspaceId}>
              {loadingAction === 'portal' ? 'Redirecting...' : 'Manage subscription'}
            </Button>
            <Button variant="secondary" onClick={openPortal} disabled={loadingAction !== null || !workspaceId}>
              {loadingAction === 'portal' ? 'Redirecting...' : 'Cancel plan'}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
