import { useEffect, useMemo, useState } from 'react';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';

interface McpUsageResponse {
  summary: {
    calls7d: number;
    calls30d: number;
    success: number;
    error: number;
    rateLimited: number;
    uniqueUsers: number;
    topTools: Array<{ tool: string; count: number }>;
  };
  recent: Array<{
    id: string;
    tool_name: string;
    result_status: string;
    user_id: string | null;
    workspace_id: string | null;
    duration_ms: number | null;
    error_message: string | null;
    created_at: string;
  }>;
  tokens: Array<{
    id: string;
    name: string;
    token_prefix: string;
    user_id: string | null;
    workspace_id: string | null;
    last_used_at: string | null;
    created_at: string;
    revoked_at: string | null;
  }>;
}

function formatUserId(userId: string | null): string {
  if (!userId) return '—';
  if (userId.length <= 16) return userId;
  return `${userId.slice(0, 8)}...${userId.slice(-4)}`;
}

function formatDateTime(value: string | null): string {
  if (!value) return 'never';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '—';
  return new Date(value).toLocaleString();
}

function getStatusClasses(status: string): string {
  if (status === 'success') return 'bg-green-500/10 text-green-400 border-green-500/20';
  if (status === 'error') return 'bg-red-500/10 text-red-400 border-red-500/20';
  if (status === 'rate_limited') return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
  return 'bg-muted text-muted-foreground border-border';
}

export function McpUsagePanel() {
  const getFreshToken = useGetFreshClerkToken();
  const [data, setData] = useState<McpUsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const loadUsage = async () => {
      setLoading(true);
      setHasError(false);

      try {
        const clerkToken = await getFreshToken();
        if (!clerkToken) throw new Error('Missing Clerk token');

        const response = await fetch('/api/admin/mcp-usage', {
          headers: { Authorization: `Bearer ${clerkToken}` },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const payload = (await response.json()) as McpUsageResponse;
        if (isMounted) setData(payload);
      } catch (err) {
        console.error('[McpUsagePanel] Failed to load MCP usage', err);
        if (isMounted) setHasError(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadUsage();
    return () => {
      isMounted = false;
    };
  }, [getFreshToken]);

  const sortedTokens = useMemo(() => {
    if (!data) return [];
    return [...data.tokens].sort((a, b) => {
      if (Boolean(a.revoked_at) !== Boolean(b.revoked_at)) return a.revoked_at ? 1 : -1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [data]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (hasError || !data) {
    return (
      <Card className="p-4">
        <p className="text-sm font-medium text-foreground">Couldn't load MCP usage</p>
        <p className="text-xs text-muted-foreground mt-1">Please try again in a moment.</p>
      </Card>
    );
  }

  const statusTotal = data.summary.success + data.summary.error + data.summary.rateLimited;
  const successRate = (data.summary.success / Math.max(1, statusTotal)) * 100;
  const topToolCount = data.summary.topTools[0]?.count ?? 1;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-5 text-center">
          <p className="text-2xl font-bold text-foreground">{data.summary.calls7d}</p>
          <p className="text-xs text-muted-foreground mt-1">Calls (7d)</p>
        </Card>
        <Card className="p-5 text-center">
          <p className="text-2xl font-bold text-foreground">{data.summary.calls30d}</p>
          <p className="text-xs text-muted-foreground mt-1">Calls (30d)</p>
        </Card>
        <Card className="p-5 text-center">
          <p className="text-2xl font-bold text-foreground">{successRate.toFixed(1)}%</p>
          <p className="text-xs text-muted-foreground mt-1">Success Rate</p>
        </Card>
        <Card className="p-5 text-center">
          <p className="text-2xl font-bold text-foreground">{data.summary.uniqueUsers}</p>
          <p className="text-xs text-muted-foreground mt-1">Unique Users</p>
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-foreground mb-3">Top tools (30d)</h3>
        {data.summary.topTools.length === 0 ? (
          <p className="text-sm text-muted-foreground">No MCP calls in the last 30 days.</p>
        ) : (
          <div className="space-y-3">
            {data.summary.topTools.map((toolRow) => {
              const widthPct = (toolRow.count / topToolCount) * 100;
              return (
                <div key={toolRow.tool}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-foreground font-mono">{toolRow.tool}</span>
                    <span className="text-muted-foreground">{toolRow.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-2 rounded-full bg-primary/70" style={{ width: `${widthPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-foreground mb-3">Issued tokens</h3>
        {sortedTokens.length === 0 ? (
          <p className="text-sm text-muted-foreground">No personal access tokens found.</p>
        ) : (
          <div className="space-y-2">
            {sortedTokens.map((token) => (
              <div
                key={token.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{token.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">{token.token_prefix}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="font-mono">{formatUserId(token.user_id)}</span>
                  <span>Last used {formatDateTime(token.last_used_at)}</span>
                  <span>Created {formatDateTime(token.created_at)}</span>
                  <Badge className={token.revoked_at ? 'bg-red-500/10 text-red-400 border-red-500/20' : 'bg-green-500/10 text-green-400 border-green-500/20'}>
                    {token.revoked_at ? 'Revoked' : 'Active'}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-foreground mb-3">Recent activity</h3>
        {data.recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">No MCP activity recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {data.recent.map((event) => (
              <div key={event.id} className="rounded-lg border border-border px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                  <span className="text-muted-foreground">{formatDateTime(event.created_at)}</span>
                  <span className="text-foreground font-mono">{event.tool_name}</span>
                  <Badge className={getStatusClasses(event.result_status)}>
                    {event.result_status}
                  </Badge>
                  <span className="font-mono text-muted-foreground">{formatUserId(event.user_id)}</span>
                  <span className="text-muted-foreground">
                    {event.duration_ms == null ? '—' : `${event.duration_ms} ms`}
                  </span>
                </div>
                {event.error_message && (
                  <p className="text-xs text-red-400">{event.error_message}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
