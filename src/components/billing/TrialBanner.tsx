import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { freshAuthHeaders } from '@/lib/api';
import { isAccountPro } from '@/lib/plan';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { Button } from '@/components/ui/button';

interface StripeRedirectResponse {
  url?: string;
  error?: string;
}

const DISMISS_KEY = 'queu-trial-banner-dismissed-until';
const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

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

function dismissedRecently(): boolean {
  if (typeof window === 'undefined') return false;
  const raw = window.localStorage.getItem(DISMISS_KEY);
  if (!raw) return false;
  const until = Number(raw);
  return Number.isFinite(until) && until > Date.now();
}

export function TrialBanner() {
  const { user, accountBilling } = useUserStore();
  const { currentWorkspaceId, workspaces } = useWorkspaceStore();

  const checkoutWorkspaceId =
    currentWorkspaceId || workspaces.find((workspace) => workspace.ownerId === user.id)?.id;

  const [hidden, setHidden] = useState(() => dismissedRecently());
  const [loading, setLoading] = useState(false);

  const onDismiss = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_MS));
    }
    setHidden(true);
  };

  const onStart = async () => {
    if (!checkoutWorkspaceId) return;

    setLoading(true);
    try {
      const url = await startCheckout(checkoutWorkspaceId);
      window.location.href = url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start checkout');
    } finally {
      setLoading(false);
    }
  };

  if (!user.id || isAccountPro(accountBilling) || !checkoutWorkspaceId || hidden) {
    return null;
  }

  return (
    <div className="flex items-center justify-between gap-3 border-b border-primary/20 bg-primary/10 px-4 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="truncate text-sm text-foreground">
          <span className="font-semibold">Try Queu Pro free for 14 days</span>
          <span className="text-muted-foreground"> — full AI, auto-prep & briefings. $0 today, cancel anytime.</span>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button size="sm" onClick={() => void onStart()} disabled={loading || !checkoutWorkspaceId}>
          {loading ? 'Redirecting...' : 'Start free trial'}
        </Button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
