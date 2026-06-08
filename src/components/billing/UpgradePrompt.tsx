import { useState } from 'react';
import { toast } from 'sonner';
import { freshAuthHeaders } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface StripeRedirectResponse {
  url?: string;
  error?: string;
}

interface UpgradePromptProps {
  workspaceId?: string;
  title?: string;
  description?: string;
  note?: string;
  ctaLabel?: string;
}

async function startCheckout(workspaceId: string): Promise<string> {
  const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/stripe/checkout', {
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

export function UpgradePrompt({
  workspaceId,
  title = 'Upgrade to Pro',
  description = 'Pro — $19/mo. 5 workspaces, AI on 1, 14-day free trial. Cancel anytime.',
  note,
  ctaLabel = 'Upgrade to Pro',
}: UpgradePromptProps) {
  const [loading, setLoading] = useState(false);

  const onUpgrade = async () => {
    if (!workspaceId) {
      toast.error('No active workspace selected');
      return;
    }

    setLoading(true);
    try {
      const url = await startCheckout(workspaceId);
      window.location.href = url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start checkout');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="p-5 space-y-3">
      <div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="text-sm text-muted-foreground mt-1">{description}</p>
        {note && <p className="text-sm text-muted-foreground mt-2">{note}</p>}
      </div>
      <Button onClick={() => void onUpgrade()} disabled={loading || !workspaceId}>
        {loading ? 'Redirecting...' : ctaLabel}
      </Button>
    </Card>
  );
}
