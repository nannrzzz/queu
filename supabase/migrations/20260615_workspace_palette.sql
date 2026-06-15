-- Pass P1 — Workspace color palettes (presets + custom-builder foundation)
-- Additive + nullable: a null palette_id reproduces today's default (brand) look exactly,
-- so existing rows are unaffected and this is safe to apply before or after the app code ships.
--
-- palette_id:    a preset id (see src/lib/theme/palettes.ts), the sentinel 'custom', or null (default / no theme)
-- custom_palette: the custom palette colors (light/dark brand + neutral) when palette_id = 'custom' (P2 custom builder)
--
-- Editing is OWNER-ONLY and PREMIUM-gated in the app layer; the existing workspaces RLS
-- (owner_id = current_setting('app.user_id')) already scopes who can update these columns.

alter table workspaces
  add column if not exists palette_id text,
  add column if not exists custom_palette jsonb;

comment on column workspaces.palette_id is
  'Selected color palette: a preset id, ''custom'', or null (default/no theme). Premium + owner-editable.';
comment on column workspaces.custom_palette is
  'Custom palette colors (light/dark brand + neutral tint) when palette_id = ''custom''. Populated by the P2 custom builder.';
