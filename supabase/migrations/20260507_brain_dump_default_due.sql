-- Pass Brain Dump: workspace-level default due date for brain dump items
alter table workspaces
  add column if not exists brain_dump_default_due text not null default 'this_week';

-- Allowed values enforced in app: 'none' | 'today' | 'tomorrow' | 'this_week' | 'next_week'
comment on column workspaces.brain_dump_default_due is
  'Fallback due date applied to brain dump items the AI did not infer a date for. Values: none|today|tomorrow|this_week|next_week';
