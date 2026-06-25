-- AI chat persistence (#6). scope column included now for Pass B.
create table if not exists ai_conversations (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  workspace_id text,
  scope        text not null default 'workspace' check (scope in ('workspace','account')),
  title        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists ai_conversations_user_ws_idx on ai_conversations(user_id, workspace_id, updated_at desc);

create table if not exists ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references ai_conversations(id) on delete cascade,
  role            text not null check (role in ('user','assistant')),
  content         text not null,
  created_at      timestamptz not null default now()
);
create index if not exists ai_messages_conversation_idx on ai_messages(conversation_id, created_at);

alter table ai_conversations enable row level security;
alter table ai_messages enable row level security;
