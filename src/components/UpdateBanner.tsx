import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useVersionCheck } from '@/lib/useVersionCheck';

export function UpdateBanner() {
  const { updateAvailable } = useVersionCheck();
  const [dismissed, setDismissed] = useState(false);

  if (!updateAvailable || dismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-[70] w-[min(92vw,24rem)] rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-foreground">A new version of Queu is available.</p>
          <Button
            size="sm"
            className="mt-2"
            onClick={() => window.location.reload()}
          >
            Refresh
          </Button>
        </div>
        <button
          type="button"
          aria-label="Dismiss update banner"
          onClick={() => setDismissed(true)}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
