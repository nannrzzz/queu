import { useState, useEffect, useMemo } from "react";
import { bestEffort } from '@/lib/bestEffort';
import {
  ArrowLeft, Copy, Check, CheckSquare, Edit2, Plus, X, Sparkles, FileText, LayoutList, Send, Loader2,
} from "lucide-react";
import { useMeetingStore } from "../store/useMeetingStore";
import { useTaskStore } from "../store/useTaskStore";
import { useUserStore } from "../store/useUserStore";
import { useWorkspaceStore } from "../store/useWorkspaceStore";
import { useFeature } from "../hooks/useFeature";
import { supabase } from "../lib/supabase";
import { emailApi, aiDebrief, zoom, brainDump, logActivity } from "@/lib/api";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { NoteDrawer, renderNoteContent } from "./ui/NoteDrawer";
import { toast } from "sonner";
import { parseSmartTaskInput, resolveTaskInput } from "@/lib/parseSmartTaskInput";
import { formatMeetingWhen } from "@/lib/meetingFormat";
import type {
  MeetingDebrief, DebriefTopic, DebriefLoop, DebriefActionItem,
} from "../store/types";
import type { Json } from "@/lib/database";

interface DebriefViewProps {
  meetingId: string;
  onBack: () => void;
  hideHeader?: boolean;
}

// ─── Copy button with flash ────────────────────────────────────────────────────

function CopyButton({ getText, label = "Copy", onCopied }: { getText: () => string; label?: string; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getText());
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Failed to copy");
    }
  };
  return (
    <Button variant="ghost" size="sm" onClick={handleCopy} className="text-muted-foreground hover:text-foreground/80">
      {copied ? <Check className="w-4 h-4 mr-1 text-success" /> : <Copy className="w-4 h-4 mr-1" />}
      {copied ? "Copied!" : label}
    </Button>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

export function DebriefView({ meetingId, onBack, hideHeader = false }: DebriefViewProps) {
  const { getMeeting } = useMeetingStore();
  const { addTask } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const aiDebriefEnabled = useFeature("ai-debrief");

  const meeting = getMeeting(meetingId);
  const workspaceId = currentWorkspace()?.id ?? "default";

  const [debrief, setDebrief] = useState<MeetingDebrief | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedActionIds, setSelectedActionIds] = useState<Set<string>>(new Set());

  // Modal states
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [showTopicsModal, setShowTopicsModal] = useState(false);
  const [showAIModal, setShowAIModal] = useState(false);
  const [showAddLoopModal, setShowAddLoopModal] = useState(false);
  const [showAddActionModal, setShowAddActionModal] = useState(false);
  const [showTaskModal, setShowTaskModal] = useState(false);

  // Form state
  const [members, setMembers] = useState<Array<{ id: string; user_id: string; name: string }>>([]);
  const [notesInput, setNotesInput] = useState("");
  const [topicsInput, setTopicsInput] = useState<DebriefTopic[]>([
    { id: "t1", title: "", summary: "", outcome: "" },
  ]);
  const [aiInput, setAIInput] = useState("");
  const [aiLoading, setAILoading] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [fetchingTranscript, setFetchingTranscript] = useState(false);
  const [newLoopText, setNewLoopText] = useState("");
  const [newActionText, setNewActionText] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskAssigneeUserId, setTaskAssigneeUserId] = useState<string | null>(null);
  const [taskDueDate, setTaskDueDate] = useState<string>("");
  const [taskCallback, setTaskCallback] = useState<(() => void) | null>(null);

  // ─── Load existing debrief on mount ─────────────────────────────────────────

  useEffect(() => {
    async function load() {
      if (!user.id) { setLoading(false); return; }
      // Use maybeSingle so the 'no debrief yet' case returns null instead of
      // PostgREST 406. Old behavior (.single()) was the source of the 406s
      // Jared saw in the console when opening a fresh meeting.
      const { data } = await supabase
        .from("meeting_debrief")
        .select("*")
        .eq("meeting_id", meetingId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (data) {
        setDebrief({
          id: data.id as string,
          meetingId: data.meeting_id as string,
          userId: data.user_id as string,
          workspaceId: data.workspace_id as string,
          entryType: data.entry_type as MeetingDebrief["entryType"],
          status: (data.status as MeetingDebrief['status']) ?? 'manual',
          source: (data.source as MeetingDebrief['source']) ?? 'user',
          rawInput: (data.raw_input as string | null) ?? undefined,
          topics: (data.topics as unknown as DebriefTopic[]) ?? [],
          broadSummary: (data.broad_summary as string) ?? "",
          openLoops: (data.open_loops as unknown as DebriefLoop[]) ?? [],
          actionItems: (data.action_items as unknown as DebriefActionItem[]) ?? [],
        });
      }
      setLoading(false);
    }
    void load();
  }, [meetingId, user.id]);

  useEffect(() => {
    if (!workspaceId || workspaceId === "default") return;
    void supabase
      .from("workspace_members")
      .select("id, user_id, name")
      .eq("workspace_id", workspaceId)
      .eq("status", "active")
      .order("name")
      .then(({ data }) => setMembers((data ?? []) as typeof members));
  }, [workspaceId]);

  const workspaceMembersResolved = useMemo(
    () => members.map((m) => ({ id: m.id, name: m.name })),
    [members]
  );
  const isPendingReview = debrief?.status === 'pending_review';
  const pendingSelectedCount = selectedActionIds.size;

  useEffect(() => {
    if (!debrief || debrief.status !== 'pending_review') {
      setSelectedActionIds(new Set());
      return;
    }
    setSelectedActionIds(new Set(debrief.actionItems.map((item) => item.id)));
  }, [debrief?.id, debrief?.status]);

  function getMemberUserId(memberId: string, list: Array<{ id: string; user_id: string }>): string | null {
    return list.find((m) => m.id === memberId)?.user_id ?? null;
  }

  function resolveActionItem(item: DebriefActionItem) {
    const synthetic = [
      item.text,
      item.assigneeHint ? `@${item.assigneeHint}` : "",
      item.dueDateHint ? item.dueDateHint : "",
    ].filter(Boolean).join(" ");
    const parsed = parseSmartTaskInput(synthetic);
    return resolveTaskInput(parsed, {
      members: workspaceMembersResolved,
      projects: [],
    });
  }

  // ─── Persist helper ──────────────────────────────────────────────────────────

  async function saveDebrief(updated: MeetingDebrief) {
    setDebrief(updated);
    const payload: Record<string, unknown> = {
      meeting_id: updated.meetingId,
      user_id: updated.userId,
      workspace_id: updated.workspaceId,
      entry_type: updated.entryType,
      status: updated.status,
      source: updated.source,
      raw_input: updated.rawInput ?? null,
      topics: updated.topics as unknown as Json,
      broad_summary: updated.broadSummary,
      open_loops: updated.openLoops as unknown as Json,
      action_items: updated.actionItems as unknown as Json,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("meeting_debrief").upsert(payload, { onConflict: "meeting_id,user_id" });
    if (error) {
      console.error("[DebriefView] saveDebrief error:", error);
      toast.error("Failed to save debrief");
    }
  }

  function makeBase(entryType: MeetingDebrief["entryType"]): MeetingDebrief {
    return {
      id: "",
      meetingId,
      userId: user.id,
      workspaceId,
      entryType,
      status: 'manual',
      source: 'user',
      topics: [],
      broadSummary: "",
      openLoops: [],
      actionItems: [],
    };
  }

  // ─── Entry handlers ──────────────────────────────────────────────────────────

  async function handleSaveNotes() {
    if (!notesInput.trim()) return;
    const d = { ...makeBase("notes"), rawInput: notesInput.trim() };
    await saveDebrief(d);
    setShowNotesModal(false);
    setNotesInput("");
  }

  async function handleSaveTopics() {
    const valid = topicsInput.filter((t) => t.title.trim());
    if (!valid.length) return;
    const d = { ...makeBase("topics"), topics: valid };
    await saveDebrief(d);
    setShowTopicsModal(false);
    setTopicsInput([{ id: "t1", title: "", summary: "", outcome: "" }]);
  }

  async function handleFetchTranscript() {
    if (!meeting?.zoomMeetingId) return;
    setFetchingTranscript(true);
    try {
      const { transcript } = await zoom.getTranscript(meeting.zoomMeetingId, user.id);
      setAIInput(transcript);
      setShowAIModal(true);
      toast.success("Transcript loaded — review and submit for AI debrief");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to fetch transcript");
    } finally {
      setFetchingTranscript(false);
    }
  }

  async function handleAISubmit() {
    if (!aiInput.trim() || !meeting) return;
    setAILoading(true);
    try {
      const result = await aiDebrief(meeting.title, meeting.date, aiInput.trim());
      const d: MeetingDebrief = {
        ...makeBase("ai"),
        topics: result.topics as DebriefTopic[],
        broadSummary: result.broadSummary,
        openLoops: result.openLoops.map((l) => ({ ...l, status: "open" as const })),
        actionItems: result.actionItems.map((a) => ({ ...a, status: "open" as const })),
      };
      await saveDebrief(d);
      setShowAIModal(false);
      setAIInput("");
    } catch {
      toast.error("AI debrief failed. Check that the server is running.");
    } finally {
      setAILoading(false);
    }
  }

  // ─── Open loops helpers ──────────────────────────────────────────────────────

  async function addLoop() {
    if (!newLoopText.trim() || !debrief) return;
    const loop: DebriefLoop = {
      id: `l${Date.now()}`,
      text: newLoopText.trim(),
      status: "open",
    };
    const updated = { ...debrief, openLoops: [...debrief.openLoops, loop] };
    await saveDebrief(updated);
    setNewLoopText("");
    setShowAddLoopModal(false);
  }

  async function toggleLoopIgnore(id: string) {
    if (!debrief) return;
    const updated = {
      ...debrief,
      openLoops: debrief.openLoops.map((l) =>
        l.id === id ? { ...l, status: l.status === "ignored" ? "open" as const : "ignored" as const } : l
      ),
    };
    await saveDebrief(updated);
  }

  async function deleteLoop(id: string) {
    if (!debrief) return;
    const updated = { ...debrief, openLoops: debrief.openLoops.filter((l) => l.id !== id) };
    await saveDebrief(updated);
  }

  async function deleteAction(id: string) {
    if (!debrief) return;
    const action = debrief.actionItems.find((a) => a.id === id);
    if (action) {
      void brainDump.audit({
        userId: user.id,
        workspaceId,
        source: 'debrief',
        sourceId: id,
        suggestion: action.text,
        action: 'rejected',
      }).catch(bestEffort('[Debrief] side-effect'));
    }
    const updated = { ...debrief, actionItems: debrief.actionItems.filter((a) => a.id !== id) };
    await saveDebrief(updated);
  }

  async function markLoopAsTask(id: string) {
    if (!debrief) return;
    const updated = {
      ...debrief,
      openLoops: debrief.openLoops.map((l) =>
        l.id === id ? { ...l, status: "task" as const } : l
      ),
    };
    await saveDebrief(updated);
  }

  // ─── Action item helpers ─────────────────────────────────────────────────────

  async function addAction() {
    if (!newActionText.trim() || !debrief) return;
    const item: DebriefActionItem = {
      id: `a${Date.now()}`,
      text: newActionText.trim(),
      status: "open",
    };
    const updated = { ...debrief, actionItems: [...debrief.actionItems, item] };
    await saveDebrief(updated);
    setNewActionText("");
    setShowAddActionModal(false);
  }

  async function markActionAsTask(id: string) {
    if (!debrief) return;
    const updated = {
      ...debrief,
      actionItems: debrief.actionItems.map((a) =>
        a.id === id ? { ...a, status: "task" as const } : a
      ),
    };
    await saveDebrief(updated);
  }

  async function sendAllActionsToTasks() {
    if (!debrief) return;
    const pending = debrief.actionItems.filter((a) => a.status !== 'task');
    if (!pending.length) { toast('All action items already sent to tasks'); return; }
    await Promise.all(pending.map((a) => {
      const resolved = resolveActionItem(a);
      const userId = resolved.assigneeId ? getMemberUserId(resolved.assigneeId, members) : null;
      return addTask(
        {
          title: resolved.cleanTitle || a.text,
          assignedBy: { name: user.name, avatar: user.avatar },
          dueDate: resolved.dueDate ?? '',
          priority: 'medium',
          status: 'not-started',
          meetingId,
          workspaceId,
          ...(userId ? { assigneeUserId: userId } : {}),
        },
        user.id, workspaceId
      ).then(() => {
        void brainDump.audit({
          userId: user.id,
          workspaceId,
          source: 'debrief',
          sourceId: a.id,
          suggestion: a.text,
          action: 'accepted',
        }).catch(bestEffort('[Debrief] side-effect'));
      });
    }));
    const updated = { ...debrief, actionItems: debrief.actionItems.map((a) => ({ ...a, status: 'task' as const })) };
    await saveDebrief(updated);
    toast.success(`${pending.length} action item${pending.length !== 1 ? 's' : ''} sent to Tasks`);
  }

  function togglePendingAction(id: string) {
    setSelectedActionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function approvePendingDebrief() {
    if (!debrief) return;
    const selected = debrief.actionItems.filter((item) => selectedActionIds.has(item.id));
    if (selected.length === 0) return;

    await Promise.all(selected.map((item) => {
      const resolved = resolveActionItem(item);
      const assigneeUserId = resolved.assigneeId ? getMemberUserId(resolved.assigneeId, members) : null;
      return addTask(
        {
          title: resolved.cleanTitle || item.text,
          assignedBy: { name: user.name, avatar: user.avatar },
          dueDate: resolved.dueDate ?? '',
          priority: 'medium',
          status: 'not-started',
          meetingId,
          workspaceId,
          ...(assigneeUserId ? { assigneeUserId } : {}),
        },
        user.id,
        workspaceId
      );
    }));

    const updated: MeetingDebrief = {
      ...debrief,
      status: 'approved',
      actionItems: debrief.actionItems.map((item) =>
        selectedActionIds.has(item.id) ? { ...item, status: 'task' as const } : item
      ),
    };
    await saveDebrief(updated);
    toast.success(`Added ${selected.length} task${selected.length !== 1 ? 's' : ''}`);
  }

  async function dismissPendingDebrief() {
    if (!debrief) return;
    await saveDebrief({ ...debrief, status: 'dismissed' });
    toast.success('Debrief dismissed');
  }

  // ─── Task creation dialog ────────────────────────────────────────────────────

  function openTaskModal(text: string, onCreated: () => void, prefill?: { assigneeUserId?: string | null; dueDate?: string }) {
    setTaskTitle(text);
    setTaskAssigneeUserId(prefill?.assigneeUserId ?? null);
    setTaskDueDate(prefill?.dueDate ?? '');
    setTaskCallback(() => onCreated);
    setShowTaskModal(true);
  }

  async function handleCreateTask() {
    if (!taskTitle.trim()) return;
    await addTask(
      {
        title: taskTitle.trim(),
        assignedBy: { name: user.name, avatar: user.avatar },
        dueDate: taskDueDate,
        priority: "medium",
        status: "not-started",
        meetingId,
        workspaceId,
        ...(taskAssigneeUserId ? { assigneeUserId: taskAssigneeUserId } : {}),
      },
      user.id,
      workspaceId
    );
    toast.success("Task created");
    if (taskCallback) taskCallback();
    setShowTaskModal(false);
    setTaskTitle("");
    setTaskAssigneeUserId(null);
    setTaskDueDate('');
    setTaskCallback(null);
  }

  // ─── Inline edit for broad summary ──────────────────────────────────────────

  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState("");

  async function saveSummary() {
    if (!debrief) return;
    const updated = { ...debrief, broadSummary: summaryDraft };
    await saveDebrief(updated);
    setEditingSummary(false);
  }

  // ─── Re-open notes modal pre-filled ─────────────────────────────────────────

  function openEditNotes() {
    setNotesInput(debrief?.rawInput ?? "");
    setShowNotesModal(true);
  }

  function openEditTopics() {
    setTopicsInput(
      debrief?.topics?.length
        ? debrief.topics
        : [{ id: "t1", title: "", summary: "", outcome: "" }]
    );
    setShowTopicsModal(true);
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Back
        </Button>
        <p className="mt-4 text-muted-foreground">Meeting not found.</p>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-4 md:space-y-6">
      {/* Header — hidden when embedded in MeetingView */}
      {!hideHeader && (
      <div className="flex items-start gap-4">
        <Button variant="ghost" size="sm" onClick={onBack} aria-label="Back" className="mt-1">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-semibold text-foreground">{meeting.title}</h1>
            <Badge variant="secondary" className="bg-muted text-muted-foreground text-xs">Past Meeting</Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">{formatMeetingWhen(meeting.date, meeting.time)}</p>
          {debrief && (
            <div className="mt-2">
              <CopyButton
                label="Copy Summary"
                onCopied={() => toast.success("Summary copied!")}
                getText={() => {
                  const lines: string[] = [];
                  lines.push(`📋 ${meeting.title} — ${meeting.date}`);
                  if (debrief.broadSummary) {
                    lines.push('');
                    lines.push('Summary:');
                    lines.push(debrief.broadSummary);
                  }
                  if (debrief.topics.length > 0) {
                    lines.push('');
                    lines.push('Key Topics:');
                    for (const t of debrief.topics) {
                      lines.push(`• ${t.title}${t.outcome ? ': ' + t.outcome : ''}`);
                    }
                  }
                  if (debrief.actionItems.length > 0) {
                    lines.push('');
                    lines.push('Action Items:');
                    for (const a of debrief.actionItems) {
                      lines.push(`• ${a.text}`);
                    }
                  }
                  const openLoops = debrief.openLoops.filter((l) => l.status === 'open');
                  if (openLoops.length > 0) {
                    lines.push('');
                    lines.push('Open Loops:');
                    for (const l of openLoops) {
                      lines.push(`• ${l.text}`);
                    }
                  }
                  return lines.join('\n');
                }}
              />
              <Button
                variant="ghost"
                size="sm"
                disabled={isSendingEmail}
                onClick={async () => {
                  if (!debrief) return;
                  const attendeeEmails = meeting.attendees
                    .map((a) => ('email' in a ? (a as {email?: string}).email : undefined))
                    .filter(Boolean) as string[];
                  if (!attendeeEmails.length) {
                    toast.error('No attendee emails on this meeting');
                    return;
                  }
                  setIsSendingEmail(true);
                  try {
                    const { sent } = await emailApi.sendDebrief({
                      meetingId: meeting.id,
                      meetingTitle: meeting.title,
                      meetingDate: meeting.date,
                      broadSummary: debrief.broadSummary,
                      topics: debrief.topics,
                      actionItems: debrief.actionItems,
                      openLoops: debrief.openLoops,
                      attendeeEmails,
                      senderName: user.name,
                    });
                    toast.success(`Summary emailed to ${sent} attendee${sent !== 1 ? 's' : ''}`);
                    void logActivity({
                      workspaceId,
                      eventType: 'meeting_debriefed',
                      entityId: meeting.id,
                      entityTitle: meeting.title,
                      projectId: (meeting as { projectId?: string | null }).projectId ?? null,
                    });
                  } catch {
                    toast.error('Failed to send — check RESEND_API_KEY is set');
                  } finally {
                    setIsSendingEmail(false);
                  }
                }}
                className="text-muted-foreground hover:text-foreground/80"
              >
                {isSendingEmail
                  ? <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  : <Send className="w-4 h-4 mr-1" />}
                {isSendingEmail ? 'Sending…' : 'Email Summary'}
              </Button>
            </div>
          )}
        </div>
      </div>
      )}{/* end hideHeader */}

      {/* Entry state — no debrief yet */}
      {!debrief && (
        <Card className="p-6">
          <p className="text-sm text-muted-foreground mb-4">How would you like to add your debrief?</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
            <button
              onClick={() => setShowNotesModal(true)}
              className="flex flex-col items-center gap-2 p-4 border rounded-lg hover:bg-muted/30 transition-colors text-center"
            >
              <FileText className="w-6 h-6 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground/80">Add Notes</span>
              <span className="text-xs text-muted-foreground/60">Paste free-form notes</span>
            </button>
            <button
              onClick={() => setShowTopicsModal(true)}
              className="flex flex-col items-center gap-2 p-4 border rounded-lg hover:bg-info/10 hover:border-info/20 transition-colors text-center"
            >
              <LayoutList className="w-6 h-6 text-info" />
              <span className="text-sm font-medium text-foreground/80">Topic Breakdown</span>
              <span className="text-xs text-muted-foreground/60">Structure by topic</span>
            </button>
            <button
              onClick={() => aiDebriefEnabled && setShowAIModal(true)}
              className={`flex flex-col items-center gap-2 p-4 border rounded-lg transition-colors text-center ${
                aiDebriefEnabled
                  ? "hover:bg-primary/10 hover:border-primary/20"
                  : "opacity-50 cursor-not-allowed"
              }`}
            >
              <Sparkles className="w-6 h-6 text-primary" />
              <span className="text-sm font-medium text-foreground/80">AI Debrief</span>
              <span className="text-xs text-muted-foreground/60">Paste notes or transcript</span>
            </button>
            {meeting?.zoomMeetingId && (
              <button
                onClick={() => void handleFetchTranscript()}
                disabled={fetchingTranscript}
                className="flex flex-col items-center gap-2 p-4 border rounded-lg hover:bg-info/10 hover:border-info/20 transition-colors text-center disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {fetchingTranscript
                  ? <Loader2 className="w-6 h-6 text-info animate-spin" />
                  : <span className="text-2xl leading-none">📹</span>}
                <span className="text-sm font-medium text-foreground/80">Zoom Transcript</span>
                <span className="text-xs text-muted-foreground/60">
                  {fetchingTranscript ? 'Fetching…' : 'Pull from recording'}
                </span>
              </button>
            )}
          </div>
        </Card>
      )}

      {/* Output sections */}
      {debrief && (
        <div className="space-y-4">
          {isPendingReview && (
            <Card className="p-5 border-info/30 bg-info/5">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div>
                  <h2 className="font-semibold text-foreground">Review Auto-Debrief</h2>
                  <p className="text-xs text-muted-foreground">Select action items to turn into tasks. Nothing is created until you approve.</p>
                </div>
                <Badge variant="secondary" className="bg-info/15 text-info border border-info/30">Pending Review</Badge>
              </div>

              {!!debrief.broadSummary && (
                <p className="text-sm text-foreground/80 mb-4">{debrief.broadSummary}</p>
              )}

              <div className="space-y-2">
                {debrief.actionItems.length === 0 && (
                  <p className="text-sm text-muted-foreground/70 italic">No action items were extracted.</p>
                )}
                {debrief.actionItems.map((item) => (
                  <label key={`pending-${item.id}`} className="flex items-start gap-3 p-2 rounded-md border border-border/60 bg-card">
                    <input
                      type="checkbox"
                      checked={selectedActionIds.has(item.id)}
                      onChange={() => togglePendingAction(item.id)}
                      className="mt-1"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground/90">{item.text}</p>
                      {(item.assigneeHint || item.dueDateHint) && (
                        <p className="text-xs text-muted-foreground mt-1">
                          {[item.assigneeHint ? `Assignee: ${item.assigneeHint}` : '', item.dueDateHint ? `Due: ${item.dueDateHint}` : '']
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      )}
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex gap-2 pt-4">
                <Button
                  onClick={() => void approvePendingDebrief()}
                  className="flex-1"
                  disabled={pendingSelectedCount === 0}
                >
                  Add {pendingSelectedCount} Task{pendingSelectedCount === 1 ? '' : 's'}
                </Button>
                <Button variant="outline" onClick={() => void dismissPendingDebrief()}>
                  Dismiss
                </Button>
              </div>
            </Card>
          )}

          {/* ① Topics */}
          {(debrief.entryType === "topics" || debrief.entryType === "ai") && debrief.topics.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-foreground">Topics</h2>
                <div className="flex gap-1">
                  <CopyButton
                    label="Copy All"
                    getText={() =>
                      debrief.topics
                        .map((t) => `${t.title}\n  ${t.summary}\n  → ${t.outcome}`)
                        .join("\n\n")
                    }
                  />
                  <Button variant="ghost" size="sm" onClick={openEditTopics}>
                    <Edit2 className="w-4 h-4 mr-1" /> Edit
                  </Button>
                </div>
              </div>
              <div className="space-y-4">
                {debrief.topics.map((topic) => (
                  <div key={topic.id}>
                    <p className="font-medium text-foreground">{topic.title}</p>
                    {topic.summary && (
                      <p className="text-sm text-muted-foreground ml-4 mt-1">{topic.summary}</p>
                    )}
                    {topic.outcome && (
                      <p className="text-sm italic text-muted-foreground ml-4 mt-0.5">{topic.outcome}</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* ② Notes / Broad Summary */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-foreground">
                {debrief.entryType === "notes" ? "Notes" : "Summary"}
              </h2>
              <div className="flex gap-1">
                {debrief.entryType === "notes" ? (
                  <>
                    <CopyButton getText={() => debrief.rawInput ?? ""} />
                    <Button variant="ghost" size="sm" onClick={openEditNotes}>
                      <Edit2 className="w-4 h-4 mr-1" /> Edit
                    </Button>
                  </>
                ) : (
                  <>
                    <CopyButton getText={() => debrief.broadSummary} />
                    {editingSummary ? (
                      <Button variant="ghost" size="sm" onClick={saveSummary}>
                        <Check className="w-4 h-4 mr-1" /> Save
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => { setSummaryDraft(debrief.broadSummary); setEditingSummary(true); }}
                      >
                        <Edit2 className="w-4 h-4 mr-1" /> Edit
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
            {debrief.entryType === "notes" ? (
              <div className="text-sm text-foreground/80">{renderNoteContent(debrief.rawInput ?? "")}</div>
            ) : editingSummary ? (
              <Textarea
                value={summaryDraft}
                onChange={(e) => setSummaryDraft(e.target.value)}
                className="text-sm resize-none"
                rows={4}
              />
            ) : (
              <p className="text-sm text-foreground/80">{debrief.broadSummary || <span className="text-muted-foreground/60 italic">No summary yet.</span>}</p>
            )}
          </Card>

          {/* ③ Open Loops */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-foreground">Open Loops</h2>
              <div className="flex gap-1">
                <CopyButton
                  label="Copy"
                  getText={() =>
                    debrief.openLoops
                      .filter((l) => l.status !== "ignored")
                      .map((l) => `• ${l.text}`)
                      .join("\n")
                  }
                />
                <Button variant="ghost" size="sm" onClick={() => setShowAddLoopModal(true)}>
                  <Plus className="w-4 h-4 mr-1" /> Add
                </Button>
              </div>
            </div>
            {debrief.openLoops.length === 0 && (
              <p className="text-sm text-muted-foreground/60 italic">No open loops.</p>
            )}
            <div className="space-y-2">
              {debrief.openLoops.map((loop) => (
                <div
                  key={loop.id}
                  className={`flex items-start justify-between gap-2 py-1.5 ${
                    loop.status === "ignored" ? "opacity-40" : ""
                  }`}
                >
                  <span className={`text-sm flex-1 ${loop.status === "ignored" ? "line-through text-muted-foreground/60" : "text-foreground/80"}`}>
                    {loop.text}
                  </span>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {loop.status === "task" ? (
                      <span className="text-xs text-success flex items-center gap-1">
                        <Check className="w-3 h-3" /> Task
                      </span>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-muted-foreground/60 hover:text-muted-foreground"
                          onClick={() => toggleLoopIgnore(loop.id)}
                        >
                          {loop.status === "ignored" ? "Un-ignore" : "Ignore"}
                        </Button>
                        {loop.status !== "ignored" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs text-info hover:text-info/80"
                            onClick={() =>
                              openTaskModal(loop.text, () => {
                                void markLoopAsTask(loop.id);
                              })
                            }
                          >
                            Add Task
                          </Button>
                        )}
                        <button
                          onClick={() => void deleteLoop(loop.id)}
                          className="p-1 rounded text-muted-foreground/30 hover:text-destructive transition-colors"
                          title="Remove"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* ④ Action Items */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-foreground">Action Items</h2>
              <div className="flex gap-1">
                <CopyButton
                  label="Copy"
                  getText={() =>
                    debrief.actionItems
                      .map((a) => `• ${a.text}`)
                      .join("\n")
                  }
                />
                {!isPendingReview && debrief.actionItems.some((a) => a.status !== 'task') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-success hover:text-success/90 hover:bg-success/10"
                    onClick={() => void sendAllActionsToTasks()}
                  >
                    <CheckSquare className="w-3.5 h-3.5 mr-1" />Send all to Tasks
                  </Button>
                )}
                {!isPendingReview && (
                  <Button variant="ghost" size="sm" onClick={() => setShowAddActionModal(true)}>
                    <Plus className="w-4 h-4 mr-1" /> Add
                  </Button>
                )}
              </div>
            </div>
            {debrief.actionItems.length === 0 && (
              <p className="text-sm text-muted-foreground/60 italic">No action items.</p>
            )}
            <div className="space-y-2">
              {debrief.actionItems.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-2 py-1.5">
                  <div className="flex-1 min-w-0">
                    <span className="text-sm text-foreground/80">{item.text}</span>
                    {(() => {
                      if (item.status === 'task') return null;
                      const resolved = resolveActionItem(item);
                      if (!resolved.dueDate && !resolved.assigneeId && !resolved.assigneeMatch) return null;
                      return (
                        <div className="flex flex-wrap gap-1 mt-1 text-[11px]">
                          {resolved.assigneeId && (
                            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-success/10 border border-success/30 text-success">
                              → {resolved.assigneeName}
                            </span>
                          )}
                          {resolved.assigneeMatch && !resolved.assigneeId && (
                            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-warning/10 border border-warning/30 text-warning">
                              → @{resolved.assigneeMatch} (no match)
                            </span>
                          )}
                          {resolved.dueDateLabel && (
                            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-info/10 border border-info/30 text-info">
                              {resolved.dueDateLabel}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {item.status === "task" ? (
                      <span className="text-xs text-success flex items-center gap-1">
                        <Check className="w-3 h-3" /> Task
                      </span>
                    ) : isPendingReview ? (
                      <span className="text-xs text-muted-foreground">Pending review</span>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-info hover:text-info/80"
                          onClick={() => {
                            const resolved = resolveActionItem(item);
                            const userId = resolved.assigneeId ? getMemberUserId(resolved.assigneeId, members) : null;
                            openTaskModal(
                              resolved.cleanTitle || item.text,
                              () => {
                                void markActionAsTask(item.id);
                                void brainDump.audit({
                                  userId: user.id,
                                  workspaceId,
                                  source: 'debrief',
                                  sourceId: item.id,
                                  suggestion: item.text,
                                  action: 'accepted',
                                }).catch(bestEffort('[Debrief] side-effect'));
                              },
                              { assigneeUserId: userId, dueDate: resolved.dueDate ?? '' }
                            );
                          }}
                        >
                          Add Task
                        </Button>
                        <button
                          onClick={() => void deleteAction(item.id)}
                          className="p-1 rounded text-muted-foreground/30 hover:text-destructive transition-colors"
                          title="Remove"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* ─── Modals ─────────────────────────────────────────────────────────────── */}

      {/* Notes drawer */}
      <NoteDrawer
        open={showNotesModal}
        onOpenChange={setShowNotesModal}
        title="Debrief Notes"
        placeholder="Write your debrief notes here…"
        value={notesInput}
        onChange={setNotesInput}
        onSave={handleSaveNotes}
      />

      {/* Topics modal */}
      <Dialog open={showTopicsModal} onOpenChange={setShowTopicsModal}>
        <DialogContent className="sm:max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Topic Breakdown</DialogTitle></DialogHeader>
          <div className="space-y-4">
            {topicsInput.map((topic, i) => (
              <div key={topic.id} className="border rounded-lg p-4 space-y-3 relative">
                {topicsInput.length > 1 && (
                  <button
                    className="absolute top-2 right-2 text-muted-foreground/60 hover:text-muted-foreground"
                    onClick={() => setTopicsInput((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Title</label>
                  <Input
                    placeholder="Topic title"
                    value={topic.title}
                    onChange={(e) =>
                      setTopicsInput((prev) =>
                        prev.map((t, idx) => idx === i ? { ...t, title: e.target.value } : t)
                      )
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Summary</label>
                  <Textarea
                    placeholder="What was discussed?"
                    value={topic.summary}
                    rows={2}
                    className="resize-none"
                    onChange={(e) =>
                      setTopicsInput((prev) =>
                        prev.map((t, idx) => idx === i ? { ...t, summary: e.target.value } : t)
                      )
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Outcome</label>
                  <Input
                    placeholder="Decision or conclusion"
                    value={topic.outcome}
                    onChange={(e) =>
                      setTopicsInput((prev) =>
                        prev.map((t, idx) => idx === i ? { ...t, outcome: e.target.value } : t)
                      )
                    }
                  />
                </div>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setTopicsInput((prev) => [
                  ...prev,
                  { id: `t${Date.now()}`, title: "", summary: "", outcome: "" },
                ])
              }
            >
              <Plus className="w-4 h-4 mr-2" /> Add Topic
            </Button>
          </div>
          <div className="flex gap-2 pt-2">
            <Button
              onClick={handleSaveTopics}
              className="flex-1"
              disabled={!topicsInput.some((t) => t.title.trim())}
            >
              Save
            </Button>
            <Button variant="outline" onClick={() => setShowTopicsModal(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* AI modal */}
      <Dialog open={showAIModal} onOpenChange={setShowAIModal}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>AI Debrief</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground bg-muted/30 rounded p-2">
            Zoom transcript pull coming soon. For now, paste your notes or transcript below.
          </p>
          <Textarea
            placeholder="Paste your notes or transcript…"
            value={aiInput}
            onChange={(e) => setAIInput(e.target.value)}
            rows={10}
            className="resize-none"
          />
          <div className="flex gap-2 pt-2">
            <Button
              onClick={handleAISubmit}
              className="flex-1 bg-primary hover:bg-primary/90"
              disabled={!aiInput.trim() || aiLoading}
            >
              {aiLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Analyzing…
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4" /> Generate Debrief
                </span>
              )}
            </Button>
            <Button variant="outline" onClick={() => setShowAIModal(false)} disabled={aiLoading}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add open loop modal */}
      <Dialog open={showAddLoopModal} onOpenChange={setShowAddLoopModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add Open Loop</DialogTitle></DialogHeader>
          <Input
            placeholder="Describe the open question or unresolved issue…"
            value={newLoopText}
            onChange={(e) => setNewLoopText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addLoop()}
          />
          <div className="flex gap-2 pt-2">
            <Button onClick={addLoop} className="flex-1" disabled={!newLoopText.trim()}>Add</Button>
            <Button variant="outline" onClick={() => setShowAddLoopModal(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add action item modal */}
      <Dialog open={showAddActionModal} onOpenChange={setShowAddActionModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add Action Item</DialogTitle></DialogHeader>
          <Input
            placeholder="Describe the action item…"
            value={newActionText}
            onChange={(e) => setNewActionText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addAction()}
          />
          <div className="flex gap-2 pt-2">
            <Button onClick={addAction} className="flex-1" disabled={!newActionText.trim()}>Add</Button>
            <Button variant="outline" onClick={() => setShowAddActionModal(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Task create modal */}
      <Dialog open={showTaskModal} onOpenChange={setShowTaskModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Create Task</DialogTitle></DialogHeader>
          <Input
            value={taskTitle}
            aria-label="Task title"
            onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="Task title"
            onKeyDown={(e) => e.key === "Enter" && handleCreateTask()}
          />
          <div className="flex gap-2 pt-2">
            <Button onClick={handleCreateTask} className="flex-1" disabled={!taskTitle.trim()}>Save</Button>
            <Button variant="outline" onClick={() => setShowTaskModal(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
