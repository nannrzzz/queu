# Queu MCP API

Queu exposes a Model Context Protocol (MCP) server at `POST /api/mcp` that lets AI assistants like Claude Desktop, OpenClaw, and ChatGPT Connectors read + write your tasks, meetings, projects, notes, and brain dumps.

## Resources & prompts (recommended)

Queu's MCP server exposes two resources and three prompts. Most clients (Claude Desktop, Cursor) auto-discover these.

**Resources** — context the AI reads on connect:
- `queu://docs/concepts` — data model + conventions
- `queu://docs/onboarding-script` — playbook for AI-driven workspace setup

**Prompts** — clickable starter prompts in the user's MCP client:
- `onboard_me_to_queu` — kicks off the AI-driven workspace setup flow
- `whats_on_my_plate` — daily briefing summary
- `capture_brain_dump` — submit thoughts, AI extracts tasks/notes

When a user opens an MCP-aware client and Queu is connected, they should see the prompts in a menu/dropdown. The resources are pulled into context automatically by clients that support resource discovery.

## Authentication

### OAuth 2.1 (recommended for end-user apps)

Use MCP OAuth for interactive clients like Claude Desktop and ChatGPT Connectors.

1. Discover the server metadata at `GET /.well-known/oauth-authorization-server`
2. Register a client with `POST /oauth/register`
3. Send users through `GET /oauth/authorize` with PKCE (`code_challenge_method=S256` required)
4. Exchange the authorization code at `POST /oauth/token`
5. Refresh tokens with the `refresh_token` grant
6. Revoke tokens with `POST /oauth/revoke`

OAuth access tokens are workspace-scoped and short-lived.

### Personal Access Tokens (recommended for scripts/CLI)

Every request requires a Bearer token in the `Authorization` header:

```text
Authorization: Bearer queu_pat_<your-token>
```

Tokens are workspace-scoped — each token can only act in ONE workspace. Generate tokens at **Settings → API → New Token**.

## Transport

Standard JSON-RPC 2.0 over HTTP POST. Single requests and batch arrays both supported.

## Methods

### `initialize`
Returns server info + protocol version. Some clients call this first.

### `tools/list`
Returns the list of available tools and their JSON schemas.

### `tools/call`
Invokes a specific tool. Body shape:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "list_tasks",
    "arguments": { "status": "not-started" }
  }
}
```

## Available tools

| Tool | Type | Description |
|------|------|-------------|
| `list_tasks` | read | List tasks with optional status / priority filter |
| `list_meetings` | read | List meetings filtered by timeframe |
| `list_projects` | read | List projects in the workspace |
| `get_briefing` | read | Snapshot of today's plate (meetings + due-today + overdue + brain dumps) |
| `search` | read | Cross-entity keyword search |
| `whoami` | read | Connected user, workspace, scopes, tier, and new-workspace hint |
| `update_workspace` | admin | Rename / recolor / retune the current workspace |
| `create_category` | write | Create a workspace category |
| `create_template` | write | Create a reusable meeting template |
| `set_home_layout` | admin | Save the workspace home widget order and visibility |
| `bulk_create_tasks` | write | Create up to 50 tasks atomically |
| `create_task` | write | Create a new task |
| `update_task` | write | Update an existing task |
| `complete_task` | write | Mark a task as completed |
| `create_meeting` | write | Create a meeting |
| `create_project` | write | Create a project |
| `brain_dump` | write | Submit text → AI extracts tasks/notes for review |

## Recommended onboarding flow

For AI clients onboarding a new user:
1. Call `whoami` first — check `is_new_workspace` to decide scaffolding aggressiveness
2. Ask the user about their work/life: roles, recurring projects, common task types
3. Call `update_workspace` to set name/color/event_label/brain_dump_default_due based on user input
4. Call `create_category` for each top-level category the user mentioned
5. Call `create_project` for each ongoing initiative
6. Call `create_template` for any recurring meeting types they described
7. Call `bulk_create_tasks` to seed the workspace with concrete first-week tasks
8. Call `set_home_layout` to configure widgets for their workflow (e.g. tasks-heavy users get tasks-due-today first)

## Tier limits

Free post-trial users get no MCP access. Lower paid tiers get read-only MCP. Pro gets full access.

For now, all beta users get `trial` tier with full access.

## Rate limits

- 60 calls per minute per token
- 429 response is JSON-RPC error code `-32000` with `data.retryAfter` (seconds)

## Audit log

Every call is logged to `mcp_audit_log`. View activity at **Settings → API**.

## Example: Claude Desktop config

```json
{
  "mcpServers": {
    "queu": {
      "url": "https://queu.app/api/mcp",
      "headers": {
        "Authorization": "Bearer queu_pat_..."
      }
    }
  }
}
```
