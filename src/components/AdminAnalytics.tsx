import { useEffect, useMemo, useState } from 'react';
import { Activity, Building, CreditCard, DollarSign, Sparkles, UserCheck, Users } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { Button } from './ui/button';
import { Card } from './ui/card';

interface AdminAnalyticsResponse {
  totals: {
    signups: number;
    activeUsers7d: number;
    activeUsers30d: number;
    workspaces: number;
    aiWorkspaces: number;
    tasks: number;
    notes: number;
    brainDumps: number;
    meetings: number;
  };
  payingCustomers: number;
  plans: {
    free: number;
    pro: number;
    professional: number;
  };
  planStatus: Record<string, number>;
  mrr: number | null;
  signupsSeries: Array<{ date: string; count: number }>;
  usageSeries: Array<{ date: string; tasks: number; notes: number; meetings: number }>;
}

function formatPlanStatus(status: string): string {
  if (!status) return 'Unknown';
  return status
    .replace(/_/g, ' ')
    .replace(/^\w/, (char) => char.toUpperCase());
}

export function AdminAnalytics() {
  const getFreshToken = useGetFreshClerkToken();
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const loadAnalytics = async () => {
      setLoading(true);
      setHasError(false);

      try {
        const clerkToken = await getFreshToken();
        if (!clerkToken) throw new Error('Missing Clerk token');

        const response = await fetch('/api/admin/analytics', {
          headers: { Authorization: `Bearer ${clerkToken}` },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const payload = await response.json() as AdminAnalyticsResponse;
        if (isMounted) setData(payload);
      } catch (err) {
        console.error('[AdminAnalytics] Failed to load analytics', err);
        if (isMounted) setHasError(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadAnalytics();
    return () => { isMounted = false; };
  }, [getFreshToken]);

  const statusSummary = useMemo(() => {
    if (!data || data.payingCustomers === 0) return '';
    const parts = Object.entries(data.planStatus)
      .filter(([, count]) => count > 0)
      .map(([status, count]) => `${formatPlanStatus(status)} ${count}`);
    return parts.join(' · ');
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
        <p className="text-sm font-medium text-foreground">Couldn't load analytics</p>
        <p className="text-xs text-muted-foreground mt-1">Please try again in a moment.</p>
      </Card>
    );
  }

  const posthogUrl = import.meta.env.VITE_POSTHOG_PROJECT_URL || 'https://us.posthog.com';
  const signupsTotal = Math.max(0, data.totals.signups);
  const mrrDisplay = data.mrr?.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) ?? null;
  const arrDisplay = data.mrr != null
    ? (data.mrr * 12).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
    : null;
  const planRows = [
    { label: 'Free', count: data.plans.free, barClass: 'bg-muted-foreground/40' },
    { label: 'Pro', count: data.plans.pro, barClass: 'bg-blue-600/80' },
    { label: 'Professional', count: data.plans.professional, barClass: 'bg-primary/80' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Signups', value: data.totals.signups, icon: Users },
          { label: 'Active (7d)', value: data.totals.activeUsers7d, icon: Activity },
          { label: 'Active (30d)', value: data.totals.activeUsers30d, icon: UserCheck },
          { label: 'Paying', value: data.payingCustomers, icon: CreditCard },
          { label: 'Workspaces', value: data.totals.workspaces, icon: Building },
          { label: 'AI Workspaces', value: data.totals.aiWorkspaces, icon: Sparkles },
        ].map(({ label, value, icon: Icon }) => (
          <Card key={label} className="p-5 text-center">
            <Icon className="w-5 h-5 text-primary mx-auto mb-2" />
            <p className="text-2xl font-bold text-foreground">{value}</p>
            <p className="text-xs text-muted-foreground mt-1">{label}</p>
          </Card>
        ))}
      </div>

      <Card className="p-5">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-foreground">Signups (last 90 days)</h3>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={data.signupsSeries}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={24} />
            <YAxis allowDecimals={false} width={28} />
            <Tooltip />
            <Area type="monotone" dataKey="count" stroke="#7C3AED" fill="#7C3AED" fillOpacity={0.15} />
          </AreaChart>
        </ResponsiveContainer>
      </Card>

      <Card className="p-5">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-foreground">Activity (last 30 days)</h3>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data.usageSeries}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={20} />
            <YAxis allowDecimals={false} width={32} />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="tasks" stroke="#7C3AED" dot={false} />
            <Line type="monotone" dataKey="notes" stroke="#2563EB" dot={false} />
            <Line type="monotone" dataKey="meetings" stroke="#059669" dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Plans</h3>
          <div className="space-y-4">
            {data.mrr != null ? (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-2xl font-bold text-foreground">${mrrDisplay}</p>
                  <p className="text-xs text-muted-foreground mt-1">MRR</p>
                  <p className="text-xs text-muted-foreground mt-1">${arrDisplay} ARR</p>
                </div>
                <DollarSign className="w-4 h-4 text-muted-foreground mt-1" />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Connect Stripe to see revenue.</p>
            )}

            <div className="border-t border-border pt-4 space-y-3">
              {planRows.map((row) => {
                const widthPct = signupsTotal > 0 ? (row.count / signupsTotal) * 100 : 0;
                return (
                  <div key={row.label}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="text-foreground">{row.label}</span>
                      <span className="text-muted-foreground">{row.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className={`h-2 rounded-full ${row.barClass}`} style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 text-xs text-muted-foreground">
            {data.payingCustomers === 0
              ? 'No paying customers yet.'
              : statusSummary || 'No plan status data yet.'}
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-2">Behavioral analytics</h3>
            <p className="text-sm text-muted-foreground">
              Funnels, retention, session replay, and event-level analytics live in PostHog.
            </p>
          </div>
          <div>
            <Button asChild>
              <a href={posthogUrl} target="_blank" rel="noopener noreferrer">Open PostHog ↗</a>
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
