# Queu MCP API

Queu exposes a Model Context Protocol (MCP) server at `POST /api/mcp` that lets AI assistants like Claude Desktop, OpenClaw, and ChatGPT Connectors read + write your tasks, meetings, projects, notes, and brain dumps.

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
| `create_task` | write | Create a new task |
| `update_task` | write | Update an existing task |
| `complete_task` | write | Mark a task as completed |
| `create_meeting` | write | Create a meeting |
| `create_project` | write | Create a project |
| `brain_dump` | write | Submit text → AI extracts tasks/notes for review |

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
