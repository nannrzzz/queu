-- =============================================================================
-- Pass 53: Add project_id and category to notes
-- =============================================================================
-- Lets users link a note to a project and tag it with a category
-- (the same categories table tasks use). Both are nullable.
-- =============================================================================

alter table notes
  add column if not exists project_id uuid references projects(id) on delete set null,
  add column if not exists category text;

create index if not exists notes_project_idx  on notes(project_id);
create index if not exists notes_category_idx on notes(category);
