-- Pass 23: In-app notifications
-- Simple notification feed for prep tab activity (questions, notes, files added by collaborators)

create table if not exists notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,           -- recipient
  actor_name   text not null,           -- who triggered it
  actor_avatar text,
  type         text not null,           -- 'prep_question' | 'prep_note' | 'prep_file'
  meeting_id   text not null,
  meeting_title text not null,
  content      text not null,           -- preview of the item
  is_read      boolean not null default false,
  created_at   timestamptz not null default now()
);

create index if not exists notifications_user_unread_idx
  on notifications(user_id, is_read, created_at desc);

alter table notifications enable row level security;

create policy "notifications_select" on notifications
  for select using (user_id = auth.uid()::text);

create policy "notifications_insert" on notifications
  for insert with check (true); -- server inserts on behalf of any user

create policy "notifications_update" on notifications
  for update using (user_id = auth.uid()::text);
