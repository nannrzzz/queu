interface PromptEntry {
  name: string;
  description: string;
  arguments: Array<{ name: string; description: string; required: boolean }>;
  buildMessages: (args: Record<string, string>) => Array<{ role: 'user'; content: { type: 'text'; text: string } }>;
}

const PROMPTS: PromptEntry[] = [
  {
    name: 'onboard_me_to_queu',
    description: 'Have your AI walk you through setting up Queu — it asks about how you work, then scaffolds your workspace with the right categories, projects, templates, and starter tasks.',
    arguments: [],
    buildMessages: () => [{
      role: 'user',
      content: {
        type: 'text',
        text: 'I just connected my AI to Queu via MCP. Please help me onboard.\n\nSteps you should follow:\n1. Read the queu://docs/concepts and queu://docs/onboarding-script resources for context.\n2. Call the whoami tool to check my current workspace state.\n3. Follow the onboarding script — ask me about my work or personal life, then scaffold my workspace.\n\nStart now.',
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
