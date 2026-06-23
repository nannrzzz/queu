import { supabase } from './supabase';
import type { Json } from './database';

/**
 * Injects sample data into a freshly-created workspace.
 * Creates one guided-tour "meeting" with pre-meeting notes + a debrief example,
 * plus sample tasks, categories, templates, and 1 sample note.
 * All items are clearly labeled "Sample" so the user can delete them.
 */
export async function injectSampleData(
  userId: string,
  workspaceId: string,
  workspaceType: 'work' | 'personal' = 'work'
) {
  try {
    // ─── Sample meeting ───────────────────────────────────────────────────────
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const tomorrowIso = tomorrow.toISOString();

    const tomorrowDate = new Date(tomorrowIso);
    const dateLabel = tomorrowDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timeLabel = tomorrowDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

    const meetingPayload = workspaceType === 'work'
      ? {
          title: '👋 Welcome to Queu — Getting Started Guide',
          description: 'This is a sample meeting to show you how Queu works. Tap it to explore the Pre-Meeting prep, take notes during, and generate a Debrief afterward. Delete it anytime.',
          attendees: [
            { id: 'sample-1', name: 'Alex Chen', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=alex' },
            { id: 'sample-2', name: 'Jordan Lee', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=jordan' },
          ],
        }
      : {
          title: '👋 Welcome to Queu — Personal Edition',
          description: 'Track errands, habits, and life admin in one place. Tap this sample meeting to see how Queu can help you stay on top of your day-to-day.',
          attendees: [{ id: 'sample-user', name: 'You', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=you' }],
        };

    const { data: meetingData } = await supabase.from('meetings').insert({
      user_id: userId,
      workspace_id: workspaceId,
      title: meetingPayload.title,
      description: meetingPayload.description,
      raw_start: tomorrowIso,
      date_label: dateLabel,
      time_label: timeLabel,
      duration_minutes: 30,
      attendees: meetingPayload.attendees,
      is_past: false,
      is_sample: true,
    }).select('id').single();

    const meetingId = meetingData?.id as string | undefined;

    if (meetingId) {
      const noteContent = workspaceType === 'work'
        ? [
            {
              title: '📋 Sample: Pre-Meeting Agenda',
              content: `Use this section to prep before a meeting.\n\n1. Review last action items\n2. Confirm agenda with attendees\n3. Note any open questions\n\n→ The AI can generate an agenda from your meeting title and attendees. Try the "Generate Agenda" button!`,
            },
            {
              title: '🎯 Sample: During-Meeting Notes',
              content: `Take notes here during the meeting.\n\nQueu auto-saves as you type. You can:\n• Flag open loops (things left unresolved)\n• Add action items inline\n• React and ask questions\n\n→ After the meeting, come back and hit "Start Debrief" to have AI summarize everything.`,
            },
          ]
        : [
            {
              title: '📋 Sample: Before You Start',
              content: `Use this space to capture the stuff you keep meaning to do.\n\n• errands\n• appointments\n• habits\n• life admin\n\n→ Queu helps you keep it all moving without holding it in your head.`,
            },
            {
              title: '🎯 Sample: During the Week',
              content: `Jot things down as they come up.\n\n• what needs a decision\n• what can wait\n• what needs a reminder\n\n→ Then come back and clean it up later when you have energy.`,
            },
          ];

      await supabase.from('notes').insert(
        noteContent.map((note) => ({
          user_id: userId,
          workspace_id: workspaceId,
          meeting_id: meetingId,
          type: 'note',
          title: note.title,
          content: note.content,
        }))
      );
    }

    // ─── Sample tasks ─────────────────────────────────────────────────────────
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    const today = new Date().toISOString().slice(0, 10);

    const sampleTasks = workspaceType === 'work'
      ? [
          {
            title: '✅ Sample Task: Try the Kanban board',
            description: 'Head to "All Tasks" and switch to Kanban view. Drag tasks between columns, click the priority dot to reprioritize, and use the project filter to focus.',
            priority: 'medium' as const,
            due_date: nextWeek.toISOString().slice(0, 10),
          },
          {
            title: '✅ Sample Task: Try a Brain Dump',
            description: 'Tap the ⚡ button in the bottom right and speak or type whatever is on your mind. Queu extracts tasks and notes automatically.',
            priority: 'high' as const,
            due_date: today,
          },
          {
            title: '✅ Sample Task: Invite a teammate',
            description: 'Go to Settings → Workspace, or tap Members, to invite someone. They\'ll get an email with a link to join your workspace.',
            priority: 'low' as const,
            due_date: nextWeek.toISOString().slice(0, 10),
          },
        ]
      : [
          {
            title: '✅ Plan the week — pick 3 priorities',
            description: 'Choose the three things that matter most this week. Keep it small enough that you actually do it.',
            priority: 'medium' as const,
            due_date: today,
          },
          {
            title: '✅ Brain Dump that thing rattling around your head',
            description: 'Get the noisy stuff out of your head and into Queu. One ugly list is better than twelve tabs.',
            priority: 'high' as const,
            due_date: today,
          },
          {
            title: '✅ Set a recurring reminder you keep forgetting',
            description: 'Make the repeat thing real so it stops living in your memory like a bad roommate.',
            priority: 'low' as const,
            due_date: nextWeek.toISOString().slice(0, 10),
          },
        ];

    await supabase.from('tasks').insert(
      sampleTasks.map((task) => ({
        user_id: userId,
        workspace_id: workspaceId,
        title: task.title,
        description: task.description,
        priority: task.priority,
        status: 'not-started' as const,
        due_date: task.due_date,
        assigned_by_name: 'Queu',
        assigned_by_avatar: '',
        is_sample: true,
      }))
    );

    // ─── Sample quick-copy note ───────────────────────────────────────────────
    await supabase.from('notes').insert({
      user_id: userId,
      workspace_id: workspaceId,
      type: 'quick-copy',
      title: workspaceType === 'work' ? '⚡ Sample Quick Copy: Meeting Intro' : '⚡ Quick Copy: Personal Mantra',
      content: workspaceType === 'work'
        ? `Hi team — quick agenda for today:\n1. Status updates (5 min)\n2. Blockers (5 min)\n3. Action items (5 min)\n\nFeel free to use this as a starting point and edit it to match your style.`
        : `Done > Perfect. One thing at a time.`,
      is_sample: true,
    });

    // ─── Default categories ───────────────────────────────────────────────────
    const defaultCategories = workspaceType === 'work'
      ? [
          { name: 'Sales', color: 'bg-blue-500' },
          { name: 'Operations', color: 'bg-emerald-500' },
          { name: 'R&D', color: 'bg-purple-500' },
          { name: 'Admin', color: 'bg-amber-500' },
        ]
      : [
          { name: 'Errands', color: 'bg-blue-500' },
          { name: 'Health', color: 'bg-emerald-500' },
          { name: 'Finance', color: 'bg-amber-500' },
          { name: 'Home', color: 'bg-rose-500' },
        ];

    await supabase.from('categories').insert(
      defaultCategories.map((c) => ({
        user_id: userId,
        workspace_id: workspaceId,
        name: c.name,
        color: c.color,
      }))
    );

    // ─── Default templates ────────────────────────────────────────────────────
    const defaultTemplates = workspaceType === 'work'
      ? [
          {
            name: '1:1 Check-In',
            icon: '💬',
            description: 'Keep recurring 1:1s focused and actionable.',
            default_duration: 30,
            questions: ['What is top of mind?', 'Any blockers?', 'What do you need from me?'],
          },
          {
            name: 'Sales Discovery',
            icon: '🧭',
            description: 'Capture qualification and next steps for prospects.',
            default_duration: 45,
            questions: ['What problem are they solving?', 'Who owns the decision?', 'What is the next step?'],
          },
          {
            name: 'Status Update',
            icon: '📈',
            description: 'Fast weekly updates for team or stakeholder syncs.',
            default_duration: 15,
            questions: ['What changed since last time?', 'What is blocked?', 'What needs attention now?'],
          },
        ]
      : [
          {
            name: 'Doctor Visit Notes',
            icon: '🩺',
            description: 'Keep symptoms, questions, and follow-ups in one place.',
            default_duration: 30,
            questions: ['What do I want to ask?', 'What changed since last time?', 'What is the next step?'],
          },
          {
            name: 'Recipe Notes',
            icon: '🍳',
            description: 'Track ingredients, swaps, and cooking notes.',
            default_duration: 20,
            questions: ['What ingredients do I need?', 'What should I do differently next time?'],
          },
        ];

    await supabase.from('user_templates').insert(
      defaultTemplates.map((template) => ({
        user_id: userId,
        name: template.name,
        icon: template.icon,
        description: template.description,
        default_duration: template.default_duration,
        questions: template.questions,
      }))
    );

  } catch (err) {
    // Non-fatal — sample data is best-effort
    console.warn('[sampleData] inject failed (non-fatal):', err);
  }
}
