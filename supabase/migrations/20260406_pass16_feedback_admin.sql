-- =============================================================================
-- Pass 16 — Feedback + Admin tables
-- =============================================================================

-- ─── Feedback ─────────────────────────────────────────────────────────────────

create table if not exists feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  user_email  text,
  user_name   text,
  type        text not null check (type in ('bug', 'feature')),
  title       text not null,
  description text,
  status      text not null default 'new'
    check (status in ('new', 'reviewed', 'planned', 'done', 'wont-fix')),
  created_at  timestamptz default now()
);

alter table feedback enable row level security;

create policy "feedback: users can submit"
  on feedback for insert
  with check (user_id = auth.uid()::text);

create policy "feedback: users can read own"
  on feedback for select
  using (user_id = auth.uid()::text);

create policy "feedback: admins can read all"
  on feedback for select
  using (auth.uid()::text in (select user_id from admins));

create policy "feedback: admins can update status"
  on feedback for update
  using (auth.uid()::text in (select user_id from admins));

-- ─── Admins ───────────────────────────────────────────────────────────────────

create table if not exists admins (
  user_id    text primary key,
  email      text,
  created_at timestamptz default now()
);

alter table admins enable row level security;

-- Anyone can read (needed for frontend admin check)
create policy "admins: public read"
  on admins for select
  using (true);

-- Seed your admin account
insert into admins (user_id, email)
values ('user_3BomSdEmKQKh8Z9ttCq6kcH5hIY', 'jared@nolanventuresco.com')
on conflict (user_id) do nothing;

-- ─── Feature flag write access for admins ────────────────────────────────────

create policy "feature_flags: admins can write"
  on feature_flags for all
  using (auth.uid()::text in (select user_id from admins))
  with check (auth.uid()::text in (select user_id from admins));

create policy "user_flags: admins can write all"
  on user_flags for all
  using (auth.uid()::text in (select user_id from admins))
  with check (auth.uid()::text in (select user_id from admins));
