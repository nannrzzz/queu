import { useEffect, useState } from 'react';
import { X, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/useUserStore';
import changelogData from '../../public/changelog.json';

const LOCAL_KEY = 'queu:whatsNew:lastSeenVersion';

interface ChangelogEntry {
  date: string;
  title: string;
  items: string[];
}

interface Changelog {
  version: string;
  entries: ChangelogEntry[];
}

export function WhatsNewPopup() {
  const { user } = useUserStore();
  const [show, setShow] = useState(false);
  const [entries, setEntries] = useState<ChangelogEntry[]>([]);
  const [latestVersion, setLatestVersion] = useState('');

  useEffect(() => {
    if (!user?.id) return;
    void checkAndShow();
  }, [user?.id]);

  async function checkAndShow() {
    try {
      // 1. Load the changelog (bundled at build time)
      const data: Changelog = changelogData as Changelog;
      if (!data.entries?.length) return;

      setLatestVersion(data.version);

      try {
        const localSeen = localStorage.getItem(LOCAL_KEY);
        if (localSeen === data.version) return;
      } catch {
        /* ignore (private mode, etc.) */
      }

      // 2. Check what version the user last saw
      const { data: row } = await supabase
        .from('user_changelog_seen')
        .select('last_seen_version')
        .eq('user_id', user.id)
        .maybeSingle();

      const lastSeen = (row as { last_seen_version: string } | null)?.last_seen_version ?? null;

      if (lastSeen === data.version) return; // Already seen this version

      // 3. Collect entries newer than what the user last saw
      const newEntries = lastSeen
        ? data.entries.filter((e) => e.date > lastSeen)
        : data.entries;

      if (!newEntries.length) return;

      setEntries(newEntries);
      setShow(true);
    } catch (e) {
      console.error('[WhatsNewPopup]', e);
    }
  }

  async function dismiss() {
    setShow(false);
    if (!user?.id || !latestVersion) return;
    try {
      try {
        if (latestVersion) localStorage.setItem(LOCAL_KEY, latestVersion);
      } catch {
        /* ignore */
      }
      await supabase.from('user_changelog_seen').upsert(
        { user_id: user.id, last_seen_version: latestVersion, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      );
    } catch (e) {
      console.error('[WhatsNewPopup] upsert failed', e);
    }
  }

  if (!show || !entries.length) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={dismiss} />

      {/* Card */}
      <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-primary/15 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">What's New in Queu</h2>
              <p className="text-xs text-muted-foreground">Since your last visit</p>
            </div>
          </div>
          <button
            onClick={dismiss}
            className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Entries */}
        <div className="px-5 py-4 space-y-5 max-h-[60vh] overflow-y-auto">
          {entries.map((entry) => (
            <div key={entry.date}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-semibold text-primary uppercase tracking-wide">
                  {new Date(entry.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
                <div className="flex-1 h-px bg-border" />
              </div>
              <p className="text-sm font-medium text-foreground mb-2">{entry.title}</p>
              <ul className="space-y-1.5">
                {entry.items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/60 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 pb-5 pt-3 border-t border-border">
          <button
            onClick={dismiss}
            className="w-full h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
          >
            Got it, let's go!
          </button>
        </div>
      </div>
    </div>
  );
}
