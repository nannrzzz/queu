import type { ReactNode } from 'react';
import Spinner from './Spinner';

type DataStateProps = {
  isLoaded: boolean;
  isEmpty: boolean;
  loading?: ReactNode;
  empty: ReactNode;
  children: ReactNode;
  /**
   * When set, the initial load failed. Renders an inline retry banner instead
   * of the (misleading) empty state, so a network/JWT/RLS failure doesn't look
   * like "you have no data". Wire this from the store's `loadError`.
   */
  error?: string | null;
  /** Retry handler for the error banner (e.g. the store's loadFromSupabase). */
  onRetry?: () => void;
};

function LoadErrorBanner({ onRetry }: { onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-6 py-8 text-center"
    >
      <h3 className="text-sm font-semibold text-foreground">Couldn’t load this</h3>
      <p className="max-w-sm text-sm text-muted-foreground">
        This is usually a network or connection hiccup — your data is safe.
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function DataState({ isLoaded, isEmpty, loading, empty, children, error, onRetry }: DataStateProps) {
  // Error wins over empty: a failed load must not masquerade as "no data".
  const content = !isLoaded
    ? (loading ?? <Spinner size="md" />)
    : error
      ? <LoadErrorBanner onRetry={onRetry} />
      : isEmpty
        ? empty
        : children;
  const centered = !isLoaded || Boolean(error);
  return <div className={`w-full ${centered ? 'flex justify-center' : ''}`.trim()}>{content}</div>;
}
