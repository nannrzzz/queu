-- Migration: add category_id to meetings
alter table meetings add column if not exists category_id uuid references categories(id) on delete set null;
