import { Component, type ReactNode, type ErrorInfo } from 'react';
import { AlertTriangle, RefreshCw, Copy, Check, Mail } from 'lucide-react';
import { Button } from './ui/button';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorId: string;
  copied: boolean;
}

function generateErrorId(): string {
  // Short readable ID: timestamp + random — easy to quote in a bug report
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `Q-${ts}-${rand}`;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorId: '', copied: false };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error, errorId: generateErrorId() };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const msg = error?.message ?? '';
    const isChunkError = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i.test(msg);
    if (isChunkError) {
      const KEY = 'queu:chunk-reload-at';
      const last = Number(sessionStorage.getItem(KEY) || 0);
      if (Date.now() - last > 10_000) {
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
        return;
      }
    }
    console.error('[ErrorBoundary]', error, info);
  }

  reset = () => {
    this.setState({ hasError: false, error: null, errorId: '', copied: false });
  };

  copyError = () => {
    const { error, errorId } = this.state;
    const text = [
      `Error ID: ${errorId}`,
      `Message: ${error?.message ?? 'Unknown'}`,
      `Stack: ${error?.stack?.split('\n').slice(0, 4).join(' | ') ?? 'N/A'}`,
      `Time: ${new Date().toISOString()}`,
      `URL: ${window.location.href}`,
    ].join('\n');
    navigator.clipboard.writeText(text).then(() => {
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2000);
    }).catch(() => {/* clipboard not available */});
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      const { error, errorId, copied } = this.state;

      // Friendly message mapping — translate common JS errors to plain English
      const friendlyMessage = (() => {
        const msg = error?.message ?? '';
        if (msg.includes('Cannot read propert')) return "Something loaded in the wrong order. This is usually fixed by refreshing.";
        if (msg.includes('NetworkError') || msg.includes('fetch')) return "We couldn't reach the server. Check your connection and try again.";
        if (msg.includes('not a function')) return "An unexpected app state caused a crash. Refreshing usually fixes this.";
        if (msg.includes('Supabase') || msg.includes('supabase')) return "We had trouble connecting to the database. Try again in a moment.";
        return "Something unexpected happened. Refreshing usually fixes it.";
      })();

      return (
        <div className="flex flex-col items-center justify-center min-h-[300px] p-8 text-center max-w-md mx-auto">
          <div className="w-14 h-14 rounded-full bg-destructive/10 flex items-center justify-center mb-5">
            <AlertTriangle className="w-7 h-7 text-destructive" />
          </div>

          <h3 className="font-semibold text-foreground text-lg mb-2">Something went wrong</h3>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            {friendlyMessage}
          </p>

          <div className="flex gap-2 mb-6">
            <Button onClick={this.reset}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Try again
            </Button>
            <Button variant="outline" onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>

          {/* Bug report section */}
          <div className="w-full bg-muted/40 border border-border rounded-xl p-4 text-left">
            <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">
              Bug report info
            </p>
            <p className="text-xs text-muted-foreground mb-1">
              If this keeps happening, send us this error code:
            </p>
            <div className="flex items-center gap-2 mt-2">
              <code className="flex-1 text-xs font-mono bg-background border border-border rounded px-2 py-1.5 text-foreground truncate">
                {errorId}
              </code>
              <button
                onClick={this.copyError}
                className="flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 px-2 py-1.5 rounded border border-border bg-background hover:bg-muted transition-colors flex-shrink-0"
                title="Copy full error details"
              >
                {copied
                  ? <><Check className="w-3.5 h-3.5" />Copied</>
                  : <><Copy className="w-3.5 h-3.5" />Copy</>
                }
              </button>
            </div>
            <a
              href={supportMailto({
                subject: `Queu bug report ${errorId}`,
                body: `Error ID: ${errorId}\nWhat happened: \n\n(Tip: click "Copy" above and paste the details here.)`,
              })}
              className="inline-flex items-center gap-1.5 mt-3 text-xs text-primary hover:text-primary/80"
            >
              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
              Email {SUPPORT_EMAIL}
            </a>
            <p className="text-[10px] text-muted-foreground/50 mt-2">
              Copying includes the error ID, message, and timestamp — nothing personal.
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
