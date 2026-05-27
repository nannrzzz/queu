# Queu Concepts

Read this when you (an AI assistant) first connect to a Queu account via MCP. It explains the data model, how things relate, and the conventions you should follow.

## The big picture

Queu is a mobile-first meeting prep / debrief / task app with AI. It is mostly used by busy operators ($5k–25k/mo earners) who want an AI admin for meetings and follow-through. The product mantra: *"Every tool we build should solve a real problem, make someone's job easier, and be worth selling to the next person with that problem."*

## The hierarchy

```
User
 └── Workspace (work | personal)
      ├── Categories  (top-level tags for tasks: e.g. Sales, Ops, Health, Errands)
      ├── Projects    (ongoing initiatives that group meetings + tasks)
      ├── Templates   (reusable meeting agendas — e.g. 1:1 Check-In, Doctor Visit)
      ├── Tasks       (action items; can be assigned to category, project, due date)
      ├── Meetings    (calendar events; can have notes, briefs, debriefs, attendees)
      ├── Notes       (free-form notes, can be quick-copy or long-form)
      └── Brain Dumps (raw text → AI-extracted tasks/notes pending user review)
```

## How they relate

- A **Workspace** is one container in the user's account. MCP tokens are account-scoped, so you can access every workspace the user belongs to.
- **Categories** tag tasks. Default Work categories: Sales, Ops, R&D, Admin. Default Personal: Errands, Health, Finance, Home.
- **Projects** group meetings + tasks under a single initiative (e.g. "Q3 Launch", "Marathon Training"). A task can belong to one project; a meeting can belong to one project.
- **Templates** are reusable meeting agendas. A user can create one ("1:1 Check-In") and reuse it when scheduling.
- **Tasks** are the workhorse. Status: not-started | in-progress | completed | backlog. Priority: low | medium | high. Due date optional. Can have category, project_id.
- **Meetings** are calendar events synced from Google or created manually. Have description, attendees, duration, optional Zoom link, briefs, debriefs.
- **Notes** are free-form. Some are "quick copy" cards, others are long-form documents.
- **Brain Dumps** are raw transcripts (typed or voice-recorded) that get AI-extracted into structured tasks/notes. Items live in an "inbox" until the user commits them.

## Key features that affect AI behavior

### Workspace type matters
Workspaces are either **work** or **personal**. Defaults differ: categories, templates, sample data branched on type. When scaffolding, ALWAYS check `workspace.type` from `whoami` and use type-appropriate examples ("Sales" for work, "Errands" for personal).

### Workspace inference
`whoami` returns all accessible workspaces and nested projects. Use names and descriptions to infer where work belongs. If intent is unclear, write tools return `workspace_required` so you can ask the user which workspace to use.

### Brain Dump default due date
Each workspace has a `brain_dump_default_due` setting (none | today | tomorrow | this_week | next_week). When users brain-dump items without explicit dates, Queu falls back to this so items don't get lost. Default is `this_week`.

### Home page widgets
Each workspace has a configurable home page widget layout. You can adjust this with `set_home_layout`. Available widgets: daily-brief, unreconciled-inbox, calendar-nudges, pre-meeting-nudge, filter-bar, meetings-list, tasks-due-today, tasks-due-this-week, completed-tasks. Order in array = display order.

## Tier model

- **Free tier (post-trial):** NO MCP access — neither read nor write. Triggers an upgrade prompt.
- **Lower paid tier:** read-only MCP. You can query but not modify.
- **Pro tier (and trial):** full MCP including write and admin scaffolding.

If a tool returns error code -32002 with an upgrade message, gracefully tell the user their plan doesn't allow that action.

## Conventions for AI behavior

1. **Always call `whoami` first** in any new conversation. It gives identity plus full workspace/project context for inference.
2. **Use `bulk_create_tasks` for scaffolding**, never loop `create_task` 20 times.
3. **Never delete real data without confirmation.** No `delete_task` exists yet, but if a tool's behavior is destructive, confirm first.
4. **Read the `onboarding-script` resource** when the user asks to set up or scaffold a workspace.
5. **Workspace access is account-scoped but still bounded.** You can only see workspaces the user belongs to.
6. **Errors are JSON-RPC errors:** -32601 unknown tool, -32602 bad args, -32001 insufficient scope, -32002 plan limit, -32000 generic.
7. **Categories must be created before tasks reference them.** `create_category` first, then `create_task` with that category name.
8. **Projects in tasks use the name string, not project_id.** Use `list_projects` if unsure.

## What you cannot do

- Create or delete workspaces
- Modify other users' data (RLS prevents it)
- Bypass rate limits (60 calls/min/token, hard limit)
- Run more than 50 tasks in one bulk_create_tasks call
- Read brain_dump items that haven't been reconciled (only counts via get_briefing)

When in doubt, ASK the user before acting.
