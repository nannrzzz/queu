-- Pass 50: Per-workspace home widget layout
alter table workspaces
  add column if not exists home_widget_layout jsonb;

comment on column workspaces.home_widget_layout is
  'JSON array of {id: string, enabled: boolean} entries describing the order and visibility of home widgets. Null = use type-based defaults.';
