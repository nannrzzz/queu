import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { freshAuthHeaders } from '@/lib/api';

interface UpgradePromptProps {
  feature: string;
  description?: string;
  workspaceId: string;
}

type StripeCheckoutResponse = {
  url?: string;
  error?: string;
};

async function startCheckout(workspaceId: string): Promise<string> {
  const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/stripe/checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify({ workspaceId }),
  });

  const data = (await res.json().catch(() => ({}))) as StripeCheckoutResponse;
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  if (!data.url) {
    throw new Error('Missing redirect URL from server');
  }

  return data.url;
}

export function UpgradePrompt({ feature, description, workspaceId }: UpgradePromptProps) {
  const [isLoading, setIsLoading] = useState(false);

  const openCheckout = async () => {
    if (!workspaceId) {
      toast.error('No workspace available to upgrade');
      return;
    }

    setIsLoading(true);
    try {
      const url = await startCheckout(workspaceId);
      window.location.href = url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start checkout');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="p-6 space-y-4">
      <div className="space-y-2">
        <h3 className="text-base font-semibold text-foreground">{feature} is a Pro feature</h3>
        <p className="text-sm text-muted-foreground">
          Upgrade to Pro - $19/mo. 14-day free trial. Cancel anytime.
        </p>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>

      <Button onClick={() => void openCheckout()} disabled={isLoading || !workspaceId}>
        {isLoading ? 'Redirecting...' : 'Start free trial'}
      </Button>
    </Card>
  );
}
