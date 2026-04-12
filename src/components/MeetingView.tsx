/**
 * MeetingView — unified meeting page
 *
 * Hero card at the top (countdown, duration, attendees, join link, project).
 * Two tabs: Prep (pre-meeting) and Debrief (post-meeting).
 * Defaults to the tab that matches isPast, but user can switch freely.
 * Inline "+ Add action item" in Prep to create tasks without leaving the page.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft, Clock, Users, Calendar, ExternalLink,
  CheckSquare, Plus, Sparkles, Loader2, X,
} from 'lucide-react';
import { Button } from './ui/button';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { PreMeetingTab } from './PreMeetingTab';
import { DebriefView } from './DebriefView';
import { toast } from 'sonner';

interface MeetingViewProps {
  meetingId: string;
  onBack: () => void;
  onViewTasks: () => void;
}

// ─── Countdown helpers ────────────────────────────────────────────────────────

function getCountdown(rawStart?: string): { label: string; urgent: boolean; past: boolean } {
  if (!rawStart) return { label: '', urgent: false, past: false };
  const diff = new Date(rawStart).getTime() - Date.now();
  const abs = Math.abs(diff);
  const past = diff < 0;

  const mins = Math.floor(abs / 60000);
  const hrs = Math.floor(abs / 3600000);
  const days = Math.floor(abs / 86400000);

  let label = '';
  if (mins < 1) label = past ? 'Just ended' : 'Starting now';
  else if (mins < 60) label = past ? `Ended ${mins}m ago` : `In ${mins}m`;
  else if (hrs < 24) label = past ? `Ended ${hrs}h ago` : `In ${hrs}h`;
  else label = past ? `${days}d ago` : `In ${days}d`;

  return { label, urgent: !past && mins <= 30, past };
}

function formatDuration(mins?: number): string {
  if (!mins) return '';
  if (mins < 60) return `${mins} min`;
  if (mins % 60 === 0) return `${mins / 60} hr`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

// ─── Hero card ────────────────────────────────────────────────────────────────

function MeetingHero({ meetingId, onBack }: { meetingId: string; onBack: () => void }) {
  const { getMeeting } = useMeetingStore();
  const { tasks } = useTaskStore();
  const meeting = getMeeting(meetingId);

  const [countdown, setCountdown] = useState(() => getCountdown(meeting?.rawStart));
  useEffect(() => {
    const interval = setInterval(() => setCountdown(getCountdown(meeting?.rawStart)), 30000);
    return () => clearInterval(interval);
  }, [meeting?.rawStart]);

  if (!meeting) return null;

  const linkedTaskCount = tasks.filter((t) => t.meetingId === meetingId && t.status !== 'completed').length;

  return (
    <div className="bg-card border-b border-border">
      <div className="max-w-3xl mx-auto px-4 pt-4 pb-5">
        {/* Back + title row */}
        <div className="flex items-start gap-3 mb-4">
          <Button variant="ghost" size="sm" onClick={onBack} className="rounded-full w-9 h-9 p-0 flex-shrink-0 mt-0.5">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-foreground leading-tight truncate">{meeting.title}</h1>
            <div className="flex items-center gap-2 mt-1 flex-wrap text-sm text-muted-foreground">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {meeting.date}
              </span>
              <span className="text-muted-foreground/40">·</span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {meeting.time}
                {meeting.durationMinutes ? ` · ${formatDuration(meeting.durationMinutes)}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Info strip */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* Countdown pill */}
          {countdown.label && (
            <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${
              countdown.urgent
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-500'
                : countdown.past
                ? 'bg-muted border-border text-muted-foreground'
                : 'bg-primary/10 border-primary/20 text-primary'
            }`}>
              <Clock className="w-3 h-3" />
              {countdown.label}
            </span>
          )}

          {/* Duration */}
          {meeting.durationMinutes && (
            <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              {formatDuration(meeting.durationMinutes)}
            </span>
          )}

          {/* Project */}
          {meeting.project && meeting.project !== 'Calendar' && (
            <span className={`text-xs text-white px-2 py-0.5 rounded-full ${meeting.projectColor}`}>
              {meeting.project}
            </span>
          )}

          {/* Linked tasks */}
          {linkedTaskCount > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              <CheckSquare className="w-3 h-3" />
              {linkedTaskCount} open task{linkedTaskCount !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Attendees row */}
        {meeting.attendees.length > 0 && (
          <div className="flex items-center gap-2 mt-3">
            <Users className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
            <div className="flex -space-x-2">
              {meeting.attendees.slice(0, 6).map((a) => (
                <Avatar key={a.id} className="w-7 h-7 border-2 border-card">
                  <AvatarImage src={a.avatar} alt={a.name} />
                  <AvatarFallback className="text-[10px]">{a.name[0]}</AvatarFallback>
                </Avatar>
              ))}
              {meeting.attendees.length > 6 && (
                <div className="w-7 h-7 rounded-full bg-muted border-2 border-card flex items-center justify-center text-[10px] font-medium text-muted-foreground">
                  +{meeting.attendees.length - 6}
                </div>
              )}
            </div>
            <span className="text-xs text-muted-foreground ml-1">
              {meeting.attendees.map((a) => a.name).slice(0, 3).join(', ')}
              {meeting.attendees.length > 3 ? ` +${meeting.attendees.length - 3} more` : ''}
            </span>
          </div>
        )}

        {/* Join button — prominent */}
        {meeting.zoomJoinUrl && !meeting.isPast && (
          <a
            href={meeting.zoomJoinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex items-center justify-center gap-2 w-full sm:w-auto sm:inline-flex px-5 py-2.5 rounded-xl font-semibold text-sm bg-blue-500 hover:bg-blue-600 text-white transition-colors shadow-sm"
          >
            <span className="text-base leading-none">📹</span>
            Join Meeting
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </a>
        )}
      </div>
    </div>
  );
}

// ─── Quick action item bar (Prep tab) ─────────────────────────────────────────

function QuickActionItem({ meetingId }: { meetingId: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { addTask } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();

  const handleOpen = () => {
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleSubmit = useCallback(async () => {
    const title = text.trim();
    if (!title) return;
    const wsId = currentWorkspace()?.id ?? 'default';
    await addTask(
      {
        title,
        assignedBy: { name: user.name, avatar: user.avatar },
        dueDate: '',
        priority: 'medium',
        status: 'not-started',
        meetingId,
        workspaceId: wsId,
      },
      user.id,
      wsId
    );
    toast.success('Action item added');
    setText('');
    setOpen(false);
  }, [text, meetingId, addTask, user, currentWorkspace]);

  if (!open) {
    return (
      <button
        onClick={handleOpen}
        className="flex items-center gap-2 w-full text-left px-4 py-3 rounded-xl border border-dashed border-border text-sm text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors group"
      >
        <Plus className="w-4 h-4 group-hover:text-primary" />
        Add action item
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2 px-1">
      <Input
        ref={inputRef}
        placeholder="What needs to happen…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void handleSubmit();
          if (e.key === 'Escape') { setOpen(false); setText(''); }
        }}
        className="flex-1"
      />
      <Button size="sm" onClick={() => void handleSubmit()} disabled={!text.trim()}>
        Add
      </Button>
      <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setText(''); }}>
        <X className="w-4 h-4" />
      </Button>
    </div>
  );
}

// ─── AI-gated premium nudge (for future AI empty state) ──────────────────────

function PrepEmptyNudge() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
      <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
        <Sparkles className="w-5 h-5 text-primary" />
      </div>
      <div>
        <p className="text-sm font-medium text-foreground mb-1">No prep yet</p>
        <p className="text-xs text-muted-foreground max-w-xs">
          Add questions, notes, or files to get ready for this meeting.
        </p>
      </div>
    </div>
  );
}

// ─── Tab bar ──────────────────────────────────────────────────────────────────

type Tab = 'prep' | 'debrief';

function TabBar({ active, onChange, isPast }: { active: Tab; onChange: (t: Tab) => void; isPast: boolean }) {
  return (
    <div className="sticky top-0 z-20 bg-background border-b border-border">
      <div className="max-w-3xl mx-auto px-4 flex">
        {(['prep', 'debrief'] as Tab[]).map((tab) => {
          const isActive = active === tab;
          const label = tab === 'prep' ? '📋 Prep' : '🎯 Debrief';
          const hint = tab === 'prep'
            ? (isPast ? 'Past prep' : 'Pre-meeting')
            : (isPast ? 'Wrap-up' : 'Coming after');
          return (
            <button
              key={tab}
              onClick={() => onChange(tab)}
              className={`relative flex flex-col items-start px-4 py-3 text-sm font-medium transition-colors flex-1 sm:flex-none sm:min-w-[120px] ${
                isActive
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
              <span className="text-[10px] font-normal mt-0.5 opacity-60">{hint}</span>
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main MeetingView ─────────────────────────────────────────────────────────

export function MeetingView({ meetingId, onBack, onViewTasks }: MeetingViewProps) {
  const { getMeeting } = useMeetingStore();
  const meeting = getMeeting(meetingId);

  const defaultTab: Tab = meeting?.isPast ? 'debrief' : 'prep';
  const [activeTab, setActiveTab] = useState<Tab>(defaultTab);

  // If meeting flips isPast (real-time update), keep tab meaningful
  useEffect(() => {
    setActiveTab(meeting?.isPast ? 'debrief' : 'prep');
  }, [meeting?.isPast]);

  if (!meeting) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Back
        </Button>
        <p className="mt-4 text-muted-foreground text-sm">Meeting not found.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Hero */}
      <MeetingHero meetingId={meetingId} onBack={onBack} />

      {/* Tab bar */}
      <TabBar active={activeTab} onChange={setActiveTab} isPast={meeting.isPast} />

      {/* Tab content */}
      <div className="flex-1">
        {activeTab === 'prep' ? (
          <div>
            {/* Inline action item creator — pinned just below the tab bar */}
            <div className="max-w-3xl mx-auto px-4 pt-4 pb-2">
              <QuickActionItem meetingId={meetingId} />
            </div>

            <PreMeetingTab
              meetingId={meetingId}
              onBack={onBack}
              onViewTasks={onViewTasks}
              hideHeader
            />
          </div>
        ) : (
          <DebriefView
            meetingId={meetingId}
            onBack={onBack}
            hideHeader
          />
        )}
      </div>
    </div>
  );
}

// Re-export for import convenience
export { PrepEmptyNudge };
