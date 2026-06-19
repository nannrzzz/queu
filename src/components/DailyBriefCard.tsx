import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { ai } from '@/lib/api';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { scopedClientKey } from '@/lib/clientStateScope';

interface DailyBriefCardProps {
  userName: string;
}

interface DailyBrief {
  headline: string;
  spokenBrief: string;
  focusBlock: string;
  bullets: string[];
}

interface CachedDailyBrief {
  date: string;
  brief: DailyBrief;
}

const cacheKey = () => scopedClientKey('queu-daily-brief');

function getTodayIso(): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today.toISOString().slice(0, 10);
}

function getTodayDateLabel(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function isDailyBrief(value: unknown): value is DailyBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as DailyBrief;
  return typeof brief.headline === 'string'
    && typeof brief.spokenBrief === 'string'
    && typeof brief.focusBlock === 'string'
    && Array.isArray(brief.bullets);
}

function readCachedBrief(): CachedDailyBrief | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(cacheKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDailyBrief>;
    if (typeof parsed.date !== 'string' || !isDailyBrief(parsed.brief)) return null;
    return { date: parsed.date, brief: parsed.brief };
  } catch {
    return null;
  }
}

function saveCachedBrief(date: string, brief: DailyBrief): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(cacheKey(), JSON.stringify({ date, brief } satisfies CachedDailyBrief));
}

function buildRequest(userName: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayIso = today.toISOString().slice(0, 10);
  const wsState = useWorkspaceStore.getState();
  const workspaceId =
    wsState.currentWorkspaceId
    || wsState.workspaces[0]?.id
    || '';
  const allMeetings = useMeetingStore.getState().meetings;
  const allTasks = useTaskStore.getState().tasks;

  const meetingsToday = allMeetings
    .filter((m) => m.rawStart && m.rawStart.slice(0, 10) === todayIso)
    .map((m) => ({
      title: m.title,
      time: new Date(m.rawStart!).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      attendees: m.attendees?.map((a) => a.name).slice(0, 4),
    }));

  const overdueTasks = allTasks
    .filter((t) => t.status !== 'completed' && t.dueDate && new Date(t.dueDate) < today)
    .map((t) => ({ title: t.title, dueDate: t.dueDate }));

  const dueTodayTasks = allTasks
    .filter((t) => t.status !== 'completed' && t.dueDate === todayIso)
    .map((t) => ({ title: t.title, assignee: t.assignee?.name }));

  const inProgressTasks = allTasks
    .filter((t) => t.status === 'in-progress')
    .map((t) => ({ title: t.title }));

  return {
    todayIso,
    payload: {
      workspaceId,
      userName,
      todayDate: getTodayDateLabel(),
      meetingsToday,
      overdueTasks: overdueTasks.slice(0, 8),
      dueTodayTasks: dueTodayTasks.slice(0, 8),
      inProgressTasks: inProgressTasks.slice(0, 8),
    },
    isEmpty:
      meetingsToday.length === 0
      && overdueTasks.length === 0
      && dueTodayTasks.length === 0
      && inProgressTasks.length === 0,
  };
}

export function DailyBriefCard({ userName }: DailyBriefCardProps) {
  const [brief, setBrief] = useState<DailyBrief | null>(null);
  const [status, setStatus] = useState<'empty' | 'loading' | 'loaded' | 'quiet'>('empty');
  const [supportsSpeech, setSupportsSpeech] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const cached = readCachedBrief();
    if (cached && cached.date === getTodayIso()) {
      setBrief(cached.brief);
      setStatus('loaded');
    }
  }, []);

  useEffect(() => {
    const hasSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
    setSupportsSpeech(hasSpeech);
    if (!hasSpeech) return;

    const synth = window.speechSynthesis;
    const updateVoices = () => setVoices(synth.getVoices());
    updateVoices();
    synth.onvoiceschanged = updateVoices;

    return () => {
      synth.onvoiceschanged = null;
      synth.cancel();
    };
  }, []);

  const generateBrief = async () => {
    const { todayIso, payload, isEmpty } = buildRequest(userName);

    if (!payload.workspaceId) {
      setBrief(null);
      setStatus('quiet');
      return;
    }

    if (isEmpty) {
      window.speechSynthesis?.cancel?.();
      setSpeaking(false);
      setPaused(false);
      setBrief(null);
      setStatus('quiet');
      return;
    }

    window.speechSynthesis?.cancel?.();
    setSpeaking(false);
    setPaused(false);

    const previousBrief = brief;
    setStatus('loading');
    try {
      const result = await ai.dailyBrief(payload);
      const nextBrief: DailyBrief = {
        headline: result.brief.headline ?? '',
        spokenBrief: result.brief.spokenBrief ?? '',
        focusBlock: result.brief.focusBlock ?? '',
        bullets: Array.isArray(result.brief.bullets)
          ? result.brief.bullets.filter((bullet): bullet is string => typeof bullet === 'string').slice(0, 6)
          : [],
      };
      setBrief(nextBrief);
      setStatus('loaded');
      saveCachedBrief(todayIso, nextBrief);
    } catch (error) {
      console.error('[DailyBriefCard] brief generation failed:', error);
      if (previousBrief) {
        setBrief(previousBrief);
        setStatus('loaded');
      } else {
        setBrief(null);
        setStatus('empty');
      }
    }
  };

  const handleSpeechToggle = () => {
    if (!supportsSpeech || !brief?.spokenBrief) return;
    const synth = window.speechSynthesis;

    if (synth.speaking && !synth.paused) {
      synth.pause();
      setPaused(true);
      return;
    }

    if (synth.paused) {
      synth.resume();
      setPaused(false);
      return;
    }

    synth.cancel();
    const utter = new SpeechSynthesisUtterance(brief.spokenBrief);
    utter.rate = 1.0;
    utter.pitch = 1.0;

    const preferred = voices.find(
      (voice) => voice.lang === 'en-US' && /Samantha|Google US English|Microsoft.*Aria/i.test(voice.name)
    );
    if (preferred) utter.voice = preferred;

    utter.onend = () => {
      setSpeaking(false);
      setPaused(false);
    };
    utter.onerror = () => {
      setSpeaking(false);
      setPaused(false);
    };

    setSpeaking(true);
    setPaused(false);
    synth.speak(utter);
  };

  useEffect(() => () => {
    window.speechSynthesis?.cancel?.();
  }, []);

  if (status === 'quiet') {
    return (
      <Card className="p-5 mb-4 bg-gradient-to-br from-purple-500/5 to-blue-500/5 border-purple-500/20">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="font-semibold text-foreground">Today's brief</span>
        </div>
        <p className="text-sm text-muted-foreground">Nothing on the calendar, no overdue tasks. Quiet day. ☕</p>
      </Card>
    );
  }

  if (status === 'loading') {
    return (
      <Card className="p-5 mb-4 bg-gradient-to-br from-purple-500/5 to-blue-500/5 border-purple-500/20">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="font-semibold text-foreground">Brewing your brief…</span>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Pulling meetings, tasks, and priorities together.
        </div>
      </Card>
    );
  }

  if (!brief) {
    return (
      <Card className="p-5 mb-4 bg-gradient-to-br from-purple-500/5 to-blue-500/5 border-purple-500/20">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="font-semibold text-foreground">Brief me on my day</span>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Get a 30-second AI summary of today's meetings, tasks, and priorities.
        </p>
        <Button onClick={() => void generateBrief()} className="w-full sm:w-auto">
          <Sparkles className="w-4 h-4" />
          Brief me
        </Button>
      </Card>
    );
  }

  return (
    <Card className="p-5 mb-4 bg-gradient-to-br from-purple-500/5 to-blue-500/5 border-purple-500/20">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-primary flex-shrink-0" />
          <span className="font-semibold text-foreground truncate">Today's brief</span>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {supportsSpeech && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={speaking && !paused ? 'Pause brief' : 'Play brief'}
              onClick={handleSpeechToggle}
              className={speaking && !paused ? 'text-blue-600 bg-blue-500/10 hover:bg-blue-500/15' : ''}
            >
              {speaking && !paused ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </Button>
          )}
          <Button type="button" size="icon" variant="ghost" aria-label="Regenerate brief" onClick={() => void generateBrief()}>
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {brief.headline && <div className="text-base font-semibold text-foreground">{brief.headline}</div>}
      {brief.focusBlock && (
        <div className="text-sm italic text-muted-foreground mt-2 pl-3 border-l-2 border-amber-500/40">
          {brief.focusBlock}
        </div>
      )}
      {brief.bullets.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {brief.bullets.slice(0, 6).map((bullet, index) => (
            <div key={`${bullet}-${index}`} className="text-sm text-foreground/80 flex gap-2">
              <span className="shrink-0">•</span>
              <span>{bullet}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
