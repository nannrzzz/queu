interface PromptEntry {
  name: string;
  description: string;
  arguments: Array<{ name: string; description: string; required: boolean }>;
  buildMessages: (args: Record<string, string>) => Array<{ role: 'user'; content: { type: 'text'; text: string } }>;
}

const PROMPTS: PromptEntry[] = [
  {
    name: 'onboard_me_to_queu',
    description: 'Have your AI walk you through setting up Queu account context — it asks how you work, then scaffolds the right workspace with categories, projects, templates, and starter tasks.',
    arguments: [],
    buildMessages: () => [{
      role: 'user',
      content: {
        type: 'text',
        text: 'I just connected my AI to Queu via MCP. Please help me onboard.\n\nSteps you should follow:\n1. Read the queu://docs/concepts and queu://docs/onboarding-script resources for context.\n2. Call the whoami tool to load my full workspace/project account context.\n3. Follow the onboarding script — ask me about my work or personal life, then scaffold the right workspace.\n\nStart now.',
      },
    }],
  },
  {
    name: 'whats_on_my_plate',
    description: 'Get a quick snapshot of your day — meetings, due tasks, overdue items, and pending brain dumps.',
    arguments: [],
    buildMessages: () => [{
      role: 'user',
      content: {
        type: 'text',
        text: "Call the get_briefing tool and summarize what is on my plate today, formatted as a short, scannable list. Highlight overdue items first, then today's meetings, then today's tasks. Mention if I have unreconciled brain dumps.",
      },
    }],
  },
  {
    name: 'capture_brain_dump',
    description: 'Capture a free-form thought stream — your AI extracts tasks and notes and submits them to Queu for review.',
    arguments: [
      { name: 'thoughts', description: 'Free-form text of what is on your mind. Tasks, notes, ideas — all mixed together is fine.', required: true },
    ],
    buildMessages: (args) => [{
      role: 'user',
      content: {
        type: 'text',
        text: `Take the following free-form thoughts and submit them to Queu via the brain_dump tool. After it returns, summarize what was extracted in a short list grouped by task vs note.\n\nThoughts:\n${args.thoughts ?? ''}`,
      },
    }],
  },
  {
    name: 'morning_briefing',
    description: "Get a concise morning briefing of today's meetings, top tasks due, and anything overdue.",
    arguments: [],
    buildMessages: () => [{
      role: 'user',
      content: {
        type: 'text',
        text: "Call list_meetings for today only, then call list_tasks for items with status not-started or in-progress that are due today or overdue. Assemble a 5-bullet briefing. Keep it short and scannable, using meeting name + time-of-day style for meeting items.",
      },
    }],
  },
  {
    name: 'prep_for_next_meeting',
    description: 'Generate prep notes for a specific upcoming meeting. Pulls attendee context, related tasks, and prior debriefs.',
    arguments: [
      { name: 'meeting_id', description: 'Optional meeting ID. If omitted, resolve the next upcoming meeting first.', required: false },
    ],
    buildMessages: (args) => [{
      role: 'user',
      content: {
        type: 'text',
        text: `Prepare me for the next meeting.${args.meeting_id ? ` Use meeting_id=${args.meeting_id}.` : ' First call list_meetings and pick the next upcoming meeting.'} Pull related tasks, check for any prior notes or debriefs on the same series, then produce a 3-section prep doc with exactly these headings: Context, Open items to discuss, Outcomes to drive.`,
      },
    }],
  },
  {
    name: 'end_of_week_review',
    description: 'Summarize this week\'s completed work and surface what slipped.',
    arguments: [
      { name: 'workspace_id', description: 'Optional workspace ID to scope the review.', required: false },
    ],
    buildMessages: (args) => [{
      role: 'user',
      content: {
        type: 'text',
        text: `Review this week's work.${args.workspace_id ? ` Scope to workspace_id=${args.workspace_id}.` : ''} Call list_tasks for status=completed and updated_at this week, plus list_tasks for status=in-progress where due_date is before today. Produce three sections: Shipped this week, Slipping/at risk, Recommended focus next week.`,
      },
    }],
  },
  {
    name: 'weekly_status_for_team',
    description: 'Generate a clean status update suitable for posting to a team channel.',
    arguments: [],
    buildMessages: () => [{
      role: 'user',
      content: {
        type: 'text',
        text: "Use the same data as end_of_week_review, but format it as a Slack-friendly team update: bullet points only, no headers, concise, and end with one sentence naming next week's top priority.",
      },
    }],
  },
  {
    name: 'triage_inbox',
    description: "Help triage requested tasks (status='requested') by suggesting priorities and project assignments.",
    arguments: [],
    buildMessages: () => [{
      role: 'user',
      content: {
        type: 'text',
        text: "Call list_tasks with status='requested'. For each task, suggest a priority based on title and description signals, and suggest a project if one looks like a title match — first call list_projects to compare against existing projects. End by asking: 'Want me to apply these?'",
      },
    }],
  },
];

export function getRegisteredPrompts() {
  return PROMPTS.map((p) => ({
    name: p.name,
    description: p.description,
    arguments: p.arguments,
  }));
}

export async function getRegisteredPrompt(name: string, args: Record<string, string>) {
  const entry = PROMPTS.find((p) => p.name === name);
  if (!entry) return null;
  const required = entry.arguments.filter((a) => a.required);
  for (const r of required) {
    if (!args[r.name]) throw new Error(`missing required argument: ${r.name}`);
  }
  return {
    description: entry.description,
    messages: entry.buildMessages(args),
  };
}
