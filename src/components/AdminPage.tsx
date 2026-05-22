import { useEffect, useState } from 'react';
import { Bug, Lightbulb, Users, ToggleLeft, ToggleRight, CheckCircle, Clock, X, BarChart3, Mail, Send, UserPlus, List } from 'lucide-react';
import { useUserStore } from '@/store/useUserStore';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

interface Feedback {
  id: string;
  user_id: string;
  user_email: string | null;
  user_name: string | null;
  type: 'bug' | 'feature';
  title: string;
  description: string | null;
  status: 'new' | 'reviewed' | 'planned' | 'done' | 'wont-fix';
  created_at: string;
}

interface ClerkUser {
  id: string;
  name: string | null;
  email: string | null;
  imageUrl: string | null;
  createdAt: string;
  lastSignIn: string | null;
}

interface UserRow {
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  task_count: number;
  note_count: number;
  created_at: string;
}

interface FeatureFlag {
  name: string;
  enabled: boolean;
  description: string | null;
}

interface UserFlag {
  user_id: string;
  feature: string;
  enabled: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  new: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  reviewed: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20',
  planned: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  done: 'bg-green-500/10 text-green-400 border-green-500/20',
  'wont-fix': 'bg-muted text-muted-foreground border-border',
};

interface WaitlistEntry {
  id: string;
  name: string;
  email: string;
  invited: boolean;
  invited_at: string | null;
  created_at: string;
}

interface BetaInvite {
  id: string;
  email: string;
  invited_by: string;
  accepted: boolean;
  accepted_at: string | null;
  created_at: string;
}

export function AdminPage() {
  const [tab, setTab] = useState<'feedback' | 'users' | 'invites' | 'flags' | 'stats'>('feedback');
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [clerkUsers, setClerkUsers] = useState<ClerkUser[]>([]);
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [userFlags, setUserFlags] = useState<UserFlag[]>([]);
  const [stats, setStats] = useState({ users: 0, tasks: 0, notes: 0, brainDumps: 0 });
  const [newFlagName, setNewFlagName] = useState('');
  const [loading, setLoading] = useState(true);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [betaInvites, setBetaInvites] = useState<BetaInvite[]>([]);
  const [manualInviteEmail, setManualInviteEmail] = useState('');
  const [manualInviteName, setManualInviteName] = useState('');
  const [sendingInvite, setSendingInvite] = useState<string | null>(null);
  const { user: currentUser } = useUserStore();

  useEffect(() => {
    if (!currentUser.id) return; // wait for store to hydrate
    void loadAll(currentUser.id);
  }, [currentUser.id]);

  const loadAll = async (userId: string) => {
    setLoading(true);
    await Promise.all([loadFeedback(), loadUsers(), loadClerkUsers(userId), loadFlags(), loadStats(), loadInviteData(userId)]);
    setLoading(false);
  };

  const loadInviteData = async (_userId: string) => {
    // Pass 64 hardened the beta-invite routes to require a verified Clerk JWT
    // instead of an unauthenticated x-user-id header. Send Bearer token.
    const clerkToken = (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token;
    if (!clerkToken) { console.warn('[AdminPage] loadInviteData: no Clerk token yet'); return; }
    const authHeaders = { 'Authorization': `Bearer ${clerkToken}` };
    const [waitlistRes, invitesRes] = await Promise.all([
      fetch('/api/beta-invite/waitlist', { headers: authHeaders }),
      fetch('/api/beta-invite/list', { headers: authHeaders }),
    ]);
    if (waitlistRes.ok) {
      const d = await waitlistRes.json() as { waitlist: WaitlistEntry[] };
      setWaitlist(d.waitlist ?? []);
    }
    if (invitesRes.ok) {
      const d = await invitesRes.json() as { invites: BetaInvite[] };
      setBetaInvites(d.invites ?? []);
    }
  };

  const sendInvite = async (email: string, name: string, key: string) => {
    setSendingInvite(key);
    try {
      const clerkToken = (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token;
      if (!clerkToken) throw new Error('No Clerk token available');
      const res = await fetch('/api/beta-invite/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${clerkToken}`,
        },
        body: JSON.stringify({
          email,
          name,
          inviterName: currentUser.name || 'The Queu Team',
        }),
      });
      if (!res.ok) throw new Error('Failed');
      toast.success(`Invite sent to ${email}`);
      await loadInviteData(currentUser.id);
      setManualInviteEmail('');
      setManualInviteName('');
    } catch {
      toast.error('Failed to send invite');
    } finally {
      setSendingInvite(null);
    }
  };

  const loadClerkUsers = async (_userId: string) => {
    try {
      const clerkToken = (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token;
      if (!clerkToken) { console.warn('[AdminPage] No Clerk token available'); return; }
      const res = await fetch('/api/admin/users', {
        headers: { 'Authorization': `Bearer ${clerkToken}` },
      });
      if (!res.ok) {
        console.warn('[AdminPage] /api/admin/users returned', res.status);
        return;
      }
      const data = await res.json() as { users: ClerkUser[] };
      setClerkUsers(data.users ?? []);
    } catch (err) {
      console.error('[AdminPage] Failed to load Clerk users', err);
    }
  };

  const loadFeedback = async () => {
    const { data } = await supabase
      .from('feedback')
      .select('*')
      .order('created_at', { ascending: false });
    setFeedback((data ?? []) as Feedback[]);
  };

  const loadUsers = async () => {
    // Aggregate user info from tasks (users may not have a profile table yet)
    const { data: taskData } = await supabase
      .from('tasks')
      .select('user_id, created_at');

    const { data: noteData } = await supabase
      .from('notes')
      .select('user_id');

    if (!taskData) return;

    const userMap = new Map<string, UserRow>();
    for (const t of taskData) {
      const uid = t.user_id as string;
      if (!userMap.has(uid)) {
        userMap.set(uid, {
          user_id: uid,
          user_name: null,
          user_email: null,
          task_count: 0,
          note_count: 0,
          created_at: t.created_at as string,
        });
      }
      userMap.get(uid)!.task_count += 1;
      // Track earliest created_at as "joined"
      if (new Date(t.created_at as string) < new Date(userMap.get(uid)!.created_at)) {
        userMap.get(uid)!.created_at = t.created_at as string;
      }
    }
    for (const n of noteData ?? []) {
      const uid = n.user_id as string;
      if (userMap.has(uid)) userMap.get(uid)!.note_count += 1;
    }

    // Enrich with feedback user info as fallback
    for (const f of feedback) {
      if (userMap.has(f.user_id)) {
        userMap.get(f.user_id)!.user_name ??= f.user_name;
        userMap.get(f.user_id)!.user_email ??= f.user_email;
      }
    }

    setUsers(Array.from(userMap.values()).sort((a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    ));
  };

  const loadFlags = async () => {
    const [{ data: fData }, { data: uData }] = await Promise.all([
      supabase.from('feature_flags').select('*').order('name'),
      supabase.from('user_flags').select('*').order('feature'),
    ]);
    setFlags((fData ?? []) as FeatureFlag[]);
    setUserFlags((uData ?? []) as UserFlag[]);
  };

  const loadStats = async () => {
    const [{ count: userCount }, { count: taskCount }, { count: noteCount }, { count: dumpCount }] =
      await Promise.all([
        supabase.from('tasks').select('user_id', { count: 'exact', head: true }),
        supabase.from('tasks').select('*', { count: 'exact', head: true }),
        supabase.from('notes').select('*', { count: 'exact', head: true }),
        supabase.from('brain_dump_sessions').select('*', { count: 'exact', head: true }),
      ]);

    // Unique users from tasks
    const { data: uniqueUsers } = await supabase.from('tasks').select('user_id');
    const uniqueCount = new Set((uniqueUsers ?? []).map((r) => r.user_id as string)).size;

    setStats({
      users: uniqueCount,
      tasks: taskCount ?? 0,
      notes: noteCount ?? 0,
      brainDumps: dumpCount ?? 0,
    });
  };

  const updateFeedbackStatus = async (id: string, status: Feedback['status']) => {
    await supabase.from('feedback').update({ status }).eq('id', id);
    setFeedback((prev) => prev.map((f) => f.id === id ? { ...f, status } : f));
    toast.success('Status updated');
  };

  const toggleGlobalFlag = async (name: string, enabled: boolean) => {
    const { error } = await supabase
      .from('feature_flags')
      .upsert({ name, enabled }, { onConflict: 'name' });
    if (error) { toast.error('Failed to update flag'); return; }
    setFlags((prev) => prev.map((f) => f.name === name ? { ...f, enabled } : f));
    toast.success(`${name} ${enabled ? 'enabled' : 'disabled'} globally`);
  };

  const createFlag = async () => {
    if (!newFlagName.trim()) return;
    const { error } = await supabase
      .from('feature_flags')
      .insert({ name: newFlagName.trim(), enabled: true });
    if (error) { toast.error('Failed to create flag'); return; }
    setNewFlagName('');
    await loadFlags();
    toast.success('Flag created');
  };

  const toggleUserFlag = async (userId: string, feature: string, enabled: boolean) => {
    await supabase.from('user_flags').upsert({ user_id: userId, feature, enabled }, { onConflict: 'user_id,feature' });
    await loadFlags();
    toast.success(`User flag updated`);
  };

  const tabs = [
    { id: 'feedback', label: 'Feedback', icon: Bug },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'invites', label: 'Invites', icon: UserPlus },
    { id: 'flags', label: 'Feature Flags', icon: ToggleRight },
    { id: 'stats', label: 'Stats', icon: BarChart3 },
  ] as const;

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Admin</h1>
          <p className="text-muted-foreground text-sm mt-1">Queu internal dashboard</p>
        </div>
        <Badge variant="outline" className="text-xs text-destructive border-destructive/30">Internal only</Badge>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-muted p-1 rounded-lg w-fit mb-6">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors ${
              tab === id ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />{label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* ── Feedback ── */}
          {tab === 'feedback' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm text-muted-foreground">{feedback.length} submissions</p>
                <div className="flex gap-2 text-xs text-muted-foreground">
                  {(['new','reviewed','planned','done','wont-fix'] as const).map((s) => (
                    <span key={s} className={`px-2 py-0.5 rounded-full border ${STATUS_COLORS[s]}`}>{s}</span>
                  ))}
                </div>
              </div>
              {feedback.length === 0 && (
                <p className="text-muted-foreground text-sm text-center py-12">No feedback yet.</p>
              )}
              {feedback.map((f) => (
                <Card key={f.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 mt-0.5">
                      {f.type === 'bug'
                        ? <Bug className="w-4 h-4 text-destructive" />
                        : <Lightbulb className="w-4 h-4 text-primary" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <p className="font-medium text-foreground text-sm">{f.title}</p>
                        <Select
                          value={f.status}
                          onValueChange={(v) => void updateFeedbackStatus(f.id, v as Feedback['status'])}
                        >
                          <SelectTrigger className="h-6 text-xs w-28 flex-shrink-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="new">New</SelectItem>
                            <SelectItem value="reviewed">Reviewed</SelectItem>
                            <SelectItem value="planned">Planned</SelectItem>
                            <SelectItem value="done">Done</SelectItem>
                            <SelectItem value="wont-fix">Won't Fix</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {f.description && (
                        <p className="text-xs text-muted-foreground mb-2 whitespace-pre-wrap">{f.description}</p>
                      )}
                      <div className="flex items-center gap-3 text-xs text-muted-foreground/60">
                        <span>{f.user_name ?? f.user_email ?? f.user_id}</span>
                        <span>{new Date(f.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* ── Users ── */}
          {tab === 'users' && (() => {
            // Merge Clerk users (authoritative for name/email) with activity data from Supabase
            const totalCount = Math.max(clerkUsers.length, users.length);
            // Build a map from Supabase activity
            const activityMap = new Map(users.map((u) => [u.user_id, u]));
            // Use Clerk list as primary; fall back to Supabase-only users
            const allIds = new Set([
              ...clerkUsers.map((c) => c.id),
              ...users.map((u) => u.user_id),
            ]);
            const clerkMap = new Map(clerkUsers.map((c) => [c.id, c]));

            const merged = Array.from(allIds).map((id) => {
              const clerk = clerkMap.get(id);
              const activity = activityMap.get(id);
              return {
                id,
                name: clerk?.name ?? activity?.user_name ?? null,
                email: clerk?.email ?? activity?.user_email ?? null,
                createdAt: clerk?.createdAt ?? activity?.created_at ?? '',
                lastSignIn: clerk?.lastSignIn ?? null,
                taskCount: activity?.task_count ?? 0,
                noteCount: activity?.note_count ?? 0,
              };
            }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

            return (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground mb-4">{merged.length} user{merged.length !== 1 ? 's' : ''}</p>
                {merged.length === 0 && (
                  <p className="text-muted-foreground text-sm text-center py-12">No users yet.</p>
                )}
                {merged.map((u) => (
                  <Card key={u.id} className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-foreground text-sm">
                          {u.name ?? <span className="text-muted-foreground italic">Unknown</span>}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                          <Mail className="w-3 h-3 flex-shrink-0" />
                          {u.email ?? <span className="italic">No email</span>}
                        </p>
                        <p className="text-[10px] text-muted-foreground/40 mt-1 font-mono truncate">{u.id}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1 text-xs text-muted-foreground flex-shrink-0">
                        <span>{u.taskCount} tasks</span>
                        <span>{u.noteCount} notes</span>
                        <span>Joined {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}</span>
                        {u.lastSignIn && (
                          <span className="text-muted-foreground/60">Last seen {new Date(u.lastSignIn).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                        )}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            );
          })()}

          {/* ── Invites ── */}
          {tab === 'invites' && (
            <div className="space-y-8">

              {/* Manual invite */}
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-3">Send an Invite</h3>
                <Card className="p-4 space-y-3">
                  <Input
                    placeholder="Email address"
                    type="email"
                    value={manualInviteEmail}
                    onChange={(e) => setManualInviteEmail(e.target.value)}
                    className="text-sm"
                  />
                  <div className="flex gap-2">
                    <Input
                      placeholder="Name (optional)"
                      value={manualInviteName}
                      onChange={(e) => setManualInviteName(e.target.value)}
                      className="text-sm flex-1"
                    />
                    <Button
                      onClick={() => void sendInvite(manualInviteEmail, manualInviteName, 'manual')}
                      disabled={!manualInviteEmail.trim() || sendingInvite === 'manual'}
                      className="flex items-center gap-1.5 flex-shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingInvite === 'manual' ? 'Sending...' : 'Invite'}
                    </Button>
                  </div>
                </Card>
              </div>

              {/* Waitlist */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <List className="w-4 h-4 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">Waitlist</h3>
                  <span className="text-xs text-muted-foreground">({waitlist.length})</span>
                </div>
                {waitlist.length === 0 ? (
                  <p className="text-muted-foreground text-sm text-center py-8">No waitlist signups yet.</p>
                ) : (
                  <div className="space-y-2">
                    {waitlist.map((w) => (
                      <Card key={w.id} className="p-4">
                        <div className="flex items-center justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-foreground text-sm">{w.name}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                              <Mail className="w-3 h-3" />{w.email}
                            </p>
                            <p className="text-[10px] text-muted-foreground/50 mt-0.5">
                              Signed up {new Date(w.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                            </p>
                          </div>
                          {w.invited ? (
                            <span className="text-xs text-green-500 font-medium flex-shrink-0">Invited ✓</span>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => void sendInvite(w.email, w.name, w.id)}
                              disabled={sendingInvite === w.id}
                              className="flex items-center gap-1.5 flex-shrink-0"
                            >
                              <Send className="w-3 h-3" />
                              {sendingInvite === w.id ? 'Sending...' : 'Invite'}
                            </Button>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>

              {/* Sent invites */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Send className="w-4 h-4 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">Sent Invites</h3>
                  <span className="text-xs text-muted-foreground">({betaInvites.length})</span>
                </div>
                {betaInvites.length === 0 ? (
                  <p className="text-muted-foreground text-sm text-center py-8">No invites sent yet.</p>
                ) : (
                  <div className="space-y-2">
                    {betaInvites.map((inv) => (
                      <Card key={inv.id} className="p-4">
                        <div className="flex items-center justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-foreground font-medium flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-muted-foreground" />{inv.email}
                            </p>
                            <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                              Invited by {inv.invited_by} · {new Date(inv.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                            </p>
                          </div>
                          <span className={`text-xs font-medium flex-shrink-0 ${
                            inv.accepted ? 'text-green-500' : 'text-muted-foreground'
                          }`}>
                            {inv.accepted ? 'Accepted ✓' : 'Pending'}
                          </span>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>

            </div>
          )}

          {/* ── Feature Flags ── */}
          {tab === 'flags' && (
            <div className="space-y-6">
              {/* Global flags */}
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-3">Global Flags</h3>
                <div className="space-y-2">
                  {flags.map((f) => (
                    <Card key={f.name} className="p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-foreground text-sm font-mono">{f.name}</p>
                          {f.description && <p className="text-xs text-muted-foreground mt-0.5">{f.description}</p>}
                        </div>
                        <button onClick={() => void toggleGlobalFlag(f.name, !f.enabled)}>
                          {f.enabled
                            ? <ToggleRight className="w-8 h-8 text-primary" />
                            : <ToggleLeft className="w-8 h-8 text-muted-foreground" />}
                        </button>
                      </div>
                    </Card>
                  ))}
                </div>
                <div className="flex gap-2 mt-3">
                  <Input
                    placeholder="new-feature-name"
                    value={newFlagName}
                    onChange={(e) => setNewFlagName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void createFlag()}
                    className="font-mono text-sm"
                  />
                  <Button onClick={createFlag} disabled={!newFlagName.trim()}>Add Flag</Button>
                </div>
              </div>

              {/* Per-user overrides */}
              {userFlags.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-foreground mb-3">User Overrides</h3>
                  <div className="space-y-2">
                    {userFlags.map((uf) => {
                      const clerkUser = clerkUsers.find((u) => u.id === uf.user_id);
                      const activityUser = users.find((u) => u.user_id === uf.user_id);
                      const displayName = clerkUser?.name ?? clerkUser?.email ?? activityUser?.user_name ?? activityUser?.user_email ?? uf.user_id.slice(0, 20) + '…';
                      return (
                      <Card key={`${uf.user_id}-${uf.feature}`} className="p-3">
                        <div className="flex items-center justify-between text-sm">
                          <div>
                            <span className="text-foreground/80">{displayName}</span>
                            <span className="mx-2 text-muted-foreground">→</span>
                            <span className="font-mono text-primary">{uf.feature}</span>
                          </div>
                          <button onClick={() => void toggleUserFlag(uf.user_id, uf.feature, !uf.enabled)}>
                            {uf.enabled
                              ? <ToggleRight className="w-7 h-7 text-primary" />
                              : <ToggleLeft className="w-7 h-7 text-muted-foreground" />}
                          </button>
                        </div>
                      </Card>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Stats ── */}
          {tab === 'stats' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Users', value: stats.users, icon: Users },
                { label: 'Tasks Created', value: stats.tasks, icon: CheckCircle },
                { label: 'Notes Created', value: stats.notes, icon: Clock },
                { label: 'Brain Dumps', value: stats.brainDumps, icon: Lightbulb },
              ].map(({ label, value, icon: Icon }) => (
                <Card key={label} className="p-5 text-center">
                  <Icon className="w-6 h-6 text-primary mx-auto mb-2" />
                  <p className="text-3xl font-bold text-foreground">{value}</p>
                  <p className="text-xs text-muted-foreground mt-1">{label}</p>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
