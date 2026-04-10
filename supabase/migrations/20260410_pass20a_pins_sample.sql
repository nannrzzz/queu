-- ============================================================
-- Pass 20A: Pinned notes + sample data flags
-- Safe to run multiple times (IF NOT EXISTS / add column if not exists)
-- ============================================================

-- Pin support for notes (Quick Copies)
alter table notes
  add column if not exists is_pinned boolean not null default false;

-- Sample data flag — lets us filter/delete sample items easily
alter table notes
  add column if not exists is_sample boolean not null default false;

alter table tasks
  add column if not exists is_sample boolean not null default false;

-- meetings table may or may not exist under that name; guard carefully
do $$ begin
  if exists (select 1 from information_schema.tables where table_name = 'meetings') then
    if not exists (
      select 1 from information_schema.columns
      where table_name = 'meetings' and column_name = 'is_sample'
    ) then
      alter table meetings add column is_sample boolean not null default false;
    end if;
  end if;
end $$;
