import { useEffect, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { supabase } from '@/lib/supabase';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';

interface BetaGateProps {
  children: React.ReactNode;
}

type GateState = 'checking' | 'allowed' | 'waitlist' | 'waitlist-submitted';

export function BetaGate({ children }: BetaGateProps) {
  const { user } = useUser();
  const getFreshToken = useGetFreshClerkToken();
  const [state, setState] = useState<GateState>('checking');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let retryTimer: number | null = null;

    const showWaitlist = () => {
      const userEmail = user.primaryEmailAddress?.emailAddress ?? '';
      setEmail(userEmail);
      setName([user.firstName, user.lastName].filter(Boolean).join(' '));
      setState('waitlist');
    };

    const run = async () => {
      if (cancelled) return;
      const clerkToken = (await getFreshToken()) ?? '';
      if (!clerkToken) {
        retryTimer = window.setTimeout(() => {
          void run();
        }, 100);
        return;
      }

      const res = await fetch('/api/beta-gate/status', {
        headers: { Authorization: `Bearer ${clerkToken}` },
      }).catch(() => null);

      if (cancelled) return;

      if (!res || !res.ok) {
        showWaitlist();
        return;
      }

      const data = await res.json().catch(() => ({} as { allowed?: boolean; reason?: string }));
      if (cancelled) return;

      if (data.allowed) {
        setState('allowed');
        return;
      }

      showWaitlist();
    };

    void run();
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSubmitting(true);
    try {
      const { error } = await supabase
        .from('waitlist')
        .upsert({ name: name.trim(), email: email.trim().toLowerCase() }, { onConflict: 'email' });
      if (error) throw error;
      setState('waitlist-submitted');
    } catch {
      toast.error('Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (state === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state === 'allowed') {
    return <>{children}</>;
  }

  // Waitlist screens
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md text-center">
        {/* Logo */}
        <div className="w-14 h-14 bg-gradient-to-r from-primary to-secondary rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
          <span className="text-white font-bold text-2xl">Q</span>
        </div>

        {state === 'waitlist-submitted' ? (
          <>
            <h1 className="text-2xl font-bold text-foreground mb-3">You're on the list 🎉</h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              We'll email you at <span className="font-medium text-foreground">{email}</span> when
              your spot is ready. Queu is growing fast — we'll be in touch soon.
            </p>
            <div className="mt-8 p-4 rounded-xl bg-muted border border-border text-left">
              <p className="text-xs font-semibold text-foreground mb-1">What is Queu?</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Queu is a mobile-first meeting prep and debrief app — built for people who run too many meetings
                and want to actually remember what happened in them.
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 mb-5">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              <span className="text-xs font-semibold text-primary">Private Beta</span>
            </div>
            <h1 className="text-2xl font-bold text-foreground mb-3">Queu is invite-only right now</h1>
            <p className="text-muted-foreground text-sm leading-relaxed mb-8">
              We're onboarding a small group of early users. Drop your info below and we'll reach out when your spot opens up.
            </p>

            <form onSubmit={handleWaitlistSubmit} className="space-y-3 text-left">
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  required
                  className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !name.trim() || !email.trim()}
                className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Joining...' : 'Request Early Access'}
              </button>
            </form>

            <p className="text-xs text-muted-foreground mt-6">
              Already have an invite?{' '}
              <a href="mailto:jared@nolanventuresco.com" className="text-primary hover:underline">
                Contact us
              </a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
