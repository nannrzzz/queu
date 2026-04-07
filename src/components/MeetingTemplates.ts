export interface MeetingTemplate {
  id: string;
  name: string;
  icon: string; // emoji
  description: string;
  defaultDuration: number; // minutes
  questions: string[]; // pre-populated prep questions
}

export const MEETING_TEMPLATES: MeetingTemplate[] = [
  {
    id: "one-on-one",
    name: "1:1",
    icon: "🤝",
    description: "Regular check-in with a team member",
    defaultDuration: 30,
    questions: [
      "What are your wins since our last 1:1?",
      "Any blockers I can help remove?",
      "How are you feeling about your current workload?",
      "What do you need from me this week?",
    ],
  },
  {
    id: "standup",
    name: "Daily Standup",
    icon: "⚡",
    description: "Quick daily sync",
    defaultDuration: 15,
    questions: [
      "What did you complete yesterday?",
      "What are you working on today?",
      "Any blockers?",
    ],
  },
  {
    id: "kickoff",
    name: "Project Kickoff",
    icon: "🚀",
    description: "Start a new project or initiative",
    defaultDuration: 60,
    questions: [
      "What is the goal and success criteria for this project?",
      "Who are the key stakeholders?",
      "What are the major milestones and timeline?",
      "What risks should we plan for?",
      "What decisions need to be made today?",
    ],
  },
  {
    id: "retro",
    name: "Retrospective",
    icon: "🔁",
    description: "Team reflection and improvement",
    defaultDuration: 60,
    questions: [
      "What went well?",
      "What could have gone better?",
      "What should we start doing?",
      "What should we stop doing?",
      "What is our one key action item?",
    ],
  },
  {
    id: "planning",
    name: "Planning Session",
    icon: "🗺️",
    description: "Sprint, quarterly, or project planning",
    defaultDuration: 90,
    questions: [
      "What are our priorities for this period?",
      "What capacity do we have?",
      "What dependencies or blockers should we plan around?",
      "How will we measure success?",
    ],
  },
  {
    id: "brainstorm",
    name: "Brainstorm",
    icon: "💡",
    description: "Generative ideation session",
    defaultDuration: 60,
    questions: [
      "What problem are we trying to solve?",
      "What constraints should we keep in mind?",
      "What has already been tried?",
    ],
  },
  {
    id: "client-review",
    name: "Client Review",
    icon: "📊",
    description: "Present work or progress to a client",
    defaultDuration: 60,
    questions: [
      "What are we presenting today?",
      "What decisions or approvals do we need?",
      "What questions might the client ask?",
      "What is our desired outcome?",
    ],
  },
];
