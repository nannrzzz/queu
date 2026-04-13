import { supabase } from './supabase';

/**
 * Injects sample data into a freshly-created workspace.
 * Creates one guided-tour "meeting" with pre-meeting notes + a debrief example,
 * plus 3 sample tasks and 1 sample note.
 * All items are clearly labeled "Sample" so the user can delete them.
 */
export async function injectSampleData(userId: string, workspaceId: string) {
  try {
    // ─── Sample meeting ───────────────────────────────────────────────────────
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const tomorrowIso = tomorrow.toISOString();

    const tomorrowDate = new Date(tomorrowIso);
    const dateLabel = tomorrowDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timeLabel = tomorrowDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

    const { data: meetingData } = await supabase.from('meetings').insert({
      user_id: userId,
      workspace_id: workspaceId,
      title: '👋 Welcome to Queu — Getting Started Guide',
      description: 'This is a sample meeting to show you how Queu works. Tap it to explore the Pre-Meeting prep, take notes during, and generate a Debrief afterward. Delete it anytime.',
      raw_start: tomorrowIso,
      date_label: dateLabel,
      time_label: timeLabel,
      duration_minutes: 30,
      attendees: [
        { id: 'sample-1', name: 'Alex Chen', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=alex' },
        { id: 'sample-2', name: 'Jordan Lee', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=jordan' },
      ],
      is_past: false,
      is_sample: true,
    }).select('id').single();

    const meetingId = meetingData?.id as string | undefined;

    if (meetingId) {
      // Pre-meeting notes attached to the sample meeting
      await supabase.from('notes').insert([
        {
          user_id: userId,
          workspace_id: workspaceId,
          meeting_id: meetingId,
          type: 'note',
          title: '📋 Sample: Pre-Meeting Agenda',
          content: `Use this section to prep before a meeting.\n\n1. Review last action items\n2. Confirm agenda with attendees\n3. Note any open questions\n\n→ The AI can generate an agenda from your meeting title and attendees. Try the "Generate Agenda" button!`,
        },
        {
          user_id: userId,
          workspace_id: workspaceId,
          meeting_id: meetingId,
          type: 'note',
          title: '🎯 Sample: During-Meeting Notes',
          content: `Take notes here during the meeting.\n\nQueu auto-saves as you type. You can:\n• Flag open loops (things left unresolved)\n• Add action items inline\n• React and ask questions\n\n→ After the meeting, come back and hit "Start Debrief" to have AI summarize everything.`,
        },
      ]);
    }

    // ─── Sample tasks ─────────────────────────────────────────────────────────
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);

    await supabase.from('tasks').insert([
      {
        user_id: userId,
        workspace_id: workspaceId,
        title: '✅ Sample Task: Try the Kanban board',
        description: 'Head to "All Tasks" and switch to Kanban view. Drag tasks between columns, click the priority dot to reprioritize, and use the project filter to focus.',
        priority: 'medium',
        status: 'not-started',
        due_date: nextWeek.toISOString().slice(0, 10),
        assigned_by_name: 'Queu',
        assigned_by_avatar: '',
        is_sample: true,
      },
      {
        user_id: userId,
        workspace_id: workspaceId,
        title: '✅ Sample Task: Try a Brain Dump',
        description: 'Tap the ⚡ button in the bottom right and speak or type whatever is on your mind. Queu extracts tasks and notes automatically.',
        priority: 'high',
        status: 'not-started',
        due_date: new Date().toISOString().slice(0, 10),
        assigned_by_name: 'Queu',
        assigned_by_avatar: '',
        is_sample: true,
      },
      {
        user_id: userId,
        workspace_id: workspaceId,
        title: '✅ Sample Task: Invite a teammate',
        description: 'Go to Settings → Workspace, or tap Friends, to invite someone. They\'ll get an email with a link to join your workspace.',
        priority: 'low',
        status: 'not-started',
        due_date: nextWeek.toISOString().slice(0, 10),
        assigned_by_name: 'Queu',
        assigned_by_avatar: '',
        is_sample: true,
      },
    ]);

    // ─── Sample quick-copy note ───────────────────────────────────────────────
    await supabase.from('notes').insert({
      user_id: userId,
      workspace_id: workspaceId,
      type: 'quick-copy',
      title: '⚡ Sample Quick Copy: Meeting Intro',
      content: `Hi team — quick agenda for today:\n1. Status updates (5 min)\n2. Blockers (5 min)\n3. Action items (5 min)\n\nFeel free to use this as a starting point and edit it to match your style.`,
      is_sample: true,
    });

  } catch (err) {
    // Non-fatal — sample data is best-effort
    console.warn('[sampleData] inject failed (non-fatal):', err);
  }
}
